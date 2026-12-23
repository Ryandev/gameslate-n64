import type { GameState, NpcActor, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, LEVELS_OPEN_BYTES } from './addresses.js';
import { ANIMALS } from './animals.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './decomp.js';
import { CELL_SLOTS, cellFingerprint, cellsSet, OPEN_SET, placementSlot, PROGRESS_SET, tasksSet, wordToBytes } from './flag-sets.js';
import { LEVELS, levelId } from './levels.js';
import { CELL_LEVELS, PROGRESS_COMPLETED, TASKS_PER_LEVEL } from './missions.js';

/*
 * Space Station Silicon Valley, US (ROM header NSVE, version 0). The level, the score and the
 * levels open come from a TAS replay (addresses.ts); Evo's animal and the others in the level come
 * from the mkst/sssv decomp's structs (decomp.ts), checked against the same replay.
 */

export const GAME_ID = 'space-station-silicon-valley';

/* the `level` byte's values outside play that the replay showed (addresses.ts) */
const BANK_SELECT = 0x00;
const INTRO = 0x24;
/* gAnimalState.animals[50] (struct050 in the decomp's structs.h) */
const ANIMAL_SLOTS = 50;
/* an Animal's first bytes: position and yRotation */
const ANIMAL_HEAD_BYTES = 0x30;
/* Pos is 16.16 fixed point */
const FIXED_ONE = 0x10000;
/* SIN()/COS() index gSineTable256 with (s16)yRotation & 0xFF: 256 steps a turn */
const ROTATION_MASK = 0xff;
const ROTATION_STEPS = 256;
/* the terrain grid D_803C0740 that sample_ground_height_at_xz reads: 72 x 128 cells of 64 units */
export const WORLD_X_END = 72 * 64;
export const WORLD_Z_END = 128 * 64;
/*
 * Evo's Escape: the replay's snapshots at frames 85000-95000 kept gCurrentAnimalIndex on the
 * microchip at (288, 6624) while the screen showed Evo in a hyena or a piranha, so the slot
 * doesn't follow the animal he's in there. His position and the other animals are left out
 * rather than shown wrong.
 */
const EVOS_ESCAPE = 0x17;
/*
 * Every species' maxHealth: func_802C7C80, its only writer, sets 0x7F for all of them, and the
 * game clamps to it (spawn_animal, energy pick-ups). ScriptHawk's 0x82 isn't the game's.
 */
export const ENERGY_MAX = 0x7f;
const RDRAM_START = 0x80000000;
const RDRAM_END = 0x80800000;

/**
 * Evo's shell suit, a bit a piece in the save (func_8039BBB8_7AD268 sets one as each region's last
 * zone is completed). The game's own menus draw all four, faint until they're back
 * (func_803967D4_7A7E84), so Items shows all four slots too.
 */
export const SUIT_PIECES = [
    { id: 'suit-head', label: 'Head', mask: C.EVO_HEAD },
    { id: 'suit-torso', label: 'Torso', mask: C.EVO_TORSO },
    { id: 'suit-arms', label: 'Arms', mask: C.EVO_ARMS },
    { id: 'suit-legs', label: 'Legs', mask: C.EVO_LEGS },
] as const;

/** One animal slot of gAnimalState, as a poll reads it. */
export interface SsvAnimal {
    type: number;
    /** world units: x and z across the ground, y up */
    x: number;
    z: number;
    y: number;
    yRotation: number;
    movementMode: number;
    /** Info.health, 0..ENERGY_MAX in play (a hacked save's as read) */
    health: number;
}

/** What one poll reads. */
export interface SsvRaw {
    level: number;
    score: number;
    levelsOpen: number[];
    /** D_80204280: the level init_level last loaded */
    loadedLevel: number;
    /** LevelConfig.ready: 1 once init_level has finished */
    ready: number;
    /** gCurrentAnimalIndex: the slot Evo controls */
    current: number;
    /** the first gNumAnimalsInLevel slots (null for one the game leaves empty), or null when the level isn't running */
    animals: Array<SsvAnimal | null> | null;
    /** per placement, the fingerprint of the live power cell in its slot or 0 (flag-sets.ts), or null when the level isn't running */
    cells: number[] | null;
    /** gPlayerEeprom.level: each level's Progress byte (missions.ts) */
    progress: number[];
    /** gPlayerEeprom.evoPartsCollected: a bit for each suit piece back (SUIT_PIECES) */
    suit: number;
    /** gTasksCompleted and gGameState.powercells (this visit), or null when the level isn't running */
    visit: { tasks: number; powerCells: number } | null;
}

const base = (asOf: number): Omit<GameState, 'phase' | 'locationId'> => ({
    provenance: { source: 'ram', asOf },
    position: null,
    objectives: {},
    flags: {},
    counters: {},
});

function openCount(bytes: readonly number[]): number {
    const bad = bytes.findIndex(b => b !== 0 && b !== 1);
    if (bad >= 0) throw new Error(`level-open byte ${bad} is ${bytes[bad]}, not 0 or 1`);
    return bytes.filter(b => b === 1).length;
}

/** The level is loaded and its animals are placed: init_level sets both after load_level_data. */
export const levelRunning = (raw: Pick<SsvRaw, 'level' | 'loadedLevel' | 'ready'>) =>
    LEVELS.has(raw.level) && raw.loadedLevel === raw.level && raw.ready === 1;

function place(a: SsvAnimal): { x: number; y: number; z: number; headingDeg: number } {
    if (!(a.x >= 0 && a.x < WORLD_X_END && a.z >= 0 && a.z < WORLD_Z_END))
        throw new Error(`an animal at (${a.x}, ${a.z}) is off the terrain grid`);
    return { x: a.x, y: a.y, z: a.z, headingDeg: ((a.yRotation & ROTATION_MASK) * 360) / ROTATION_STEPS };
}

/* a type the game doesn't define names that one animal by its number; the rest of the state is kept */
function animalName(type: number): string {
    return ANIMALS.get(type) ?? `animal #${type}`;
}

/** Every animal but Evo's, skipping those the game's own draw loop (func_802C8878) skips. */
function others(animals: ReadonlyArray<SsvAnimal | null>, current: number): NpcActor[] {
    const npcs: NpcActor[] = [];
    animals.forEach((a, slot) => {
        if (!a || slot === current || a.type === C.EVO_TRANSFER || a.movementMode === C.MOVEMENT_MODE_DELETED) return;
        const off = a.movementMode === C.MOVEMENT_MODE_DEACTIVATED ? ' (switched off)' : '';
        npcs.push({ id: `animal-${slot}`, label: `${animalName(a.type)}${off}`, ...place(a) });
    });
    return npcs;
}

/* npcs stay undefined (not tracked) unless the animals were read and Evo's slot is known */
function actors(raw: SsvRaw): { position: Position3D | null; npcs?: NpcActor[] } | null {
    if (!raw.animals) return null;
    const evo = raw.animals[raw.current];
    if (!evo) throw new Error(`Evo's slot ${raw.current} holds no animal (${raw.animals.length} in the level)`);
    /* the slot isn't the animal Evo is in there, so the one he is in would show as an npc */
    if (raw.level === EVOS_ESCAPE) return { position: null };
    return { position: place(evo), npcs: others(raw.animals, raw.current) };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function ssvState(raw: SsvRaw, asOf: number): GameState {
    if (raw.levelsOpen.length !== LEVELS_OPEN_BYTES)
        throw new Error(`${raw.levelsOpen.length} level-open bytes, not ${LEVELS_OPEN_BYTES}`);
    const levelsOpen = openCount(raw.levelsOpen);
    if (raw.level === INTRO) return { ...base(asOf), phase: 'title', locationId: 'intro' };
    if (raw.level === BANK_SELECT) return { ...base(asOf), phase: 'menu', locationId: 'bank-select' };
    if (!LEVELS.has(raw.level)) throw new Error(`level byte 0x${raw.level.toString(16)} isn't a level`);
    if ((raw.animals || raw.cells) && !levelRunning(raw)) throw new Error('level objects read while the level is not running');
    if (raw.cells && raw.cells.length !== CELL_SLOTS) throw new Error(`${raw.cells.length} object slots, not ${CELL_SLOTS}`);
    if (raw.visit && !levelRunning(raw)) throw new Error('the visit read while the level is not running');
    if (raw.visit) checkVisit(raw.level);
    if (raw.progress.length !== LEVELS.size) throw new Error(`${raw.progress.length} progress bytes, not ${LEVELS.size}`);
    return {
        ...base(asOf),
        phase: 'in_stage',
        locationId: levelId(raw.level),
        counters: { score: raw.score, levelsOpen, ...saved(raw.progress), ...visitCounters(raw), ...energy(raw) },
        inventory: SUIT_PIECES.filter(p => (raw.suit & p.mask) !== 0).map(p => p.id),
        flagSets: {
            [OPEN_SET]: raw.levelsOpen,
            [PROGRESS_SET]: raw.progress,
            ...(raw.cells ? { [cellsSet(raw.level)]: raw.cells } : {}),
            ...(raw.visit ? { [tasksSet(raw.level)]: wordToBytes(raw.visit.tasks) } : {}),
        },
        ...actors(raw),
    };
}

/*
 * Every level has a task count. The cells this visit (at most a level's 15 in play) and the task
 * bits (the brief's, in play) are sent as the game holds them: a hacked save's are the game's own
 * (decided 2026-12-17, fail-loud.md); a task bit past the brief names no task, so no mission reads it.
 */
function checkVisit(level: number): void {
    if (!TASKS_PER_LEVEL.has(level)) throw new Error(`level ${level} has no task count`);
}

/* the Progress byte's high nibble: the most cells taken in one visit */
const CELL_NIBBLE_SHIFT = 4;

/** What the save holds: levels completed and cells kept, as get_player_progress counts them for the suits. */
function saved(progress: readonly number[]): { levelsDone: number; cellsSaved: number } {
    return {
        levelsDone: progress.filter(b => b & PROGRESS_COMPLETED).length,
        cellsSaved: CELL_LEVELS.reduce((n, level) => {
            const byte = progress[level - 1];
            if (byte === undefined) throw new Error(`no progress byte for level ${level}`);
            return n + (byte >> CELL_NIBBLE_SHIFT);
        }, 0),
    };
}

/* Evo's energy, wherever his animal is placed (not in Evo's Escape: the slot isn't his animal there) */
function energy(raw: SsvRaw): { energy?: number } {
    const evo = raw.animals?.[raw.current];
    return evo && raw.level !== EVOS_ESCAPE ? { energy: evo.health } : {};
}

/* the cells this visit, on a level that has them */
function visitCounters(raw: SsvRaw): { powerCells?: number } {
    if (!raw.visit || !CELL_LEVELS.includes(raw.level)) return {};
    return { powerCells: raw.visit.powerCells };
}

/* each slot's window from unk16C through waypointStartZPos: what tells a placed cell, and where it started */
const SLOT_WINDOW_START = O['Entity.unk16C'];
const SLOT_WINDOW_BYTES = O['Entity.waypointStartZPos'] + 2 - SLOT_WINDOW_START;

/**
 * gObjects (D_801E9EB8) → one byte per placement: the start position's fingerprint while its slot
 * holds a power cell not yet taken (its ObjectData is entry OBJECT_POWERCELL_2 of the table at
 * unk0, and unk26C, which run_commands sets as it counts the cell, is clear), else 0; undefined
 * when a read fails. Each slot's window, and unk26C only for a cell: the pool is 104 KiB.
 */
export function readCells(memory: GameMemory): number[] | undefined {
    const table = memory.read(BigInt(S.D_801E9EB8 + O['Objects.unk0']), 4)?.readUInt32BE(0);
    if (table === undefined) return undefined;
    if (!inRdram(table)) throw new Error(`gObjects' object table points outside RAM (0x${table.toString(16)})`);
    const cellData = table + C.OBJECT_POWERCELL_2 * SIZES.ObjectData;
    const cells: number[] = [];
    for (let index = 0; index < CELL_SLOTS; index++) {
        const entity = S.D_801E9EB8 + O['Objects.objects'] + placementSlot(index) * SIZES.Entity;
        const w = memory.read(BigInt(entity + SLOT_WINDOW_START), SLOT_WINDOW_BYTES);
        if (!w) return undefined;
        if (w.readUInt32BE(O['Entity.unk16C'] - SLOT_WINDOW_START) !== cellData) {
            cells.push(0);
            continue;
        }
        const taken = memory.read(BigInt(entity + O['Entity.unk26C']), 1);
        if (!taken) return undefined;
        const x = w.readInt16BE(O['Entity.waypointStartXPos'] - SLOT_WINDOW_START);
        const z = w.readInt16BE(O['Entity.waypointStartZPos'] - SLOT_WINDOW_START);
        cells.push(taken.readUInt8(0) === 0 ? cellFingerprint(x, z) : 0);
    }
    return cells;
}

const inRdram = (pointer: number) => pointer >= RDRAM_START && pointer < RDRAM_END;

/** One slot: null when the game left it empty, undefined when a read failed. */
function readAnimal(memory: GameMemory, info: number, animal: number): SsvAnimal | null | undefined {
    if (info === 0 || animal === 0) return null;
    if (!inRdram(info) || !inRdram(animal))
        throw new Error(`an animal slot points outside RAM (0x${info.toString(16)}, 0x${animal.toString(16)})`);
    const type = memory.read(BigInt(info + O['struct035.animalType']), 2);
    const head = memory.read(BigInt(animal), ANIMAL_HEAD_BYTES);
    const mode = memory.read(BigInt(animal + O['Animal.movementMode']), 1);
    const health = memory.read(BigInt(animal + O['Animal.Info.health']), 2);
    if (!type || !head || !mode || !health) return undefined;
    const pos = O['Animal.position'];
    return {
        type: type.readUInt16BE(0),
        x: head.readInt32BE(pos + O['Position.xPos']) / FIXED_ONE,
        z: head.readInt32BE(pos + O['Position.zPos']) / FIXED_ONE,
        y: head.readInt32BE(pos + O['Position.yPos']) / FIXED_ONE,
        yRotation: head.readInt16BE(O['Animal.yRotation']),
        movementMode: mode.readUInt8(0),
        health: health.readInt16BE(0),
    };
}

/** The level's animal slots, or undefined when a read fails. */
function readAnimals(memory: GameMemory): Array<SsvAnimal | null> | undefined {
    const count = memory.read(BigInt(S.gNumAnimalsInLevel), 2)?.readInt16BE(0);
    if (count === undefined) return undefined;
    if (count < 1 || count > ANIMAL_SLOTS) throw new Error(`${count} animals in a running level`);
    const slots = memory.read(BigInt(S.gAnimalState + O['struct050.animals']), count * SIZES.Animal2);
    if (!slots) return undefined;
    const animals: Array<SsvAnimal | null> = [];
    for (let i = 0; i < count; i++) {
        const at = i * SIZES.Animal2;
        const a = readAnimal(memory, slots.readUInt32BE(at + O['Animal2.unk0']), slots.readUInt32BE(at + O['Animal2.animal']));
        if (a === undefined) return undefined;
        animals.push(a);
    }
    return animals;
}

/*
 * Widths as the decomp declares them (d2690ef): s16 D_80204280, gCurrentAnimalIndex and
 * gNumAnimalsInLevel (variables.us.h), u16 LevelConfig.ready and struct035.animalType (structs.h).
 */
function readRaw(memory: GameMemory): SsvRaw | null {
    const level = memory.read(BigInt(A.level), 1);
    const score = memory.read(BigInt(A.score), 4);
    const open = memory.read(BigInt(A.levelsOpen), LEVELS_OPEN_BYTES);
    const loaded = memory.read(BigInt(S.D_80204280), 2);
    const ready = memory.read(BigInt(S.D_803F2D50 + O['LevelConfig.ready']), 2);
    const current = memory.read(BigInt(S.gCurrentAnimalIndex), 2);
    const progress = memory.read(BigInt(S.gPlayerEeprom + O['PlayerEeprom.level']), LEVELS.size * SIZES.Progress);
    const suit = memory.read(BigInt(S.gPlayerEeprom + O['PlayerEeprom.evoPartsCollected']), 1);
    if (!level || !score || !open || !loaded || !ready || !current || !progress || !suit) return null;
    const raw: SsvRaw = {
        level: level.readUInt8(0),
        score: score.readUInt32BE(0),
        levelsOpen: Array.from({ length: LEVELS_OPEN_BYTES }, (_, i) => open.readUInt8(i)),
        loadedLevel: loaded.readInt16BE(0),
        ready: ready.readUInt16BE(0),
        current: current.readInt16BE(0),
        animals: null,
        cells: null,
        progress: Array.from({ length: LEVELS.size }, (_, i) => progress.readUInt8(i)),
        suit: suit.readUInt8(0),
        visit: null,
    };
    if (!levelRunning(raw)) return raw;
    const animals = readAnimals(memory);
    const placed = readCells(memory);
    const tasks = memory.read(BigInt(S.gTasksCompleted), 4);
    const cells = memory.read(BigInt(S.gGameState + O['GameState.powercells']), 2);
    if (!animals || !placed || !tasks || !cells) return null;
    return { ...raw, animals, cells: placed, visit: { tasks: tasks.readUInt32BE(0), powerCells: cells.readInt16BE(0) } };
}

export const ssvSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'stats', 'chat_chips', 'map_2d'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NSVE.0', { region: 'sssv-us (decomp mkst/sssv d2690ef, TAS-checked, 4012M)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? ssvState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};

import type { EnemyActor, GamePhase, GameState, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { ADDRESSES as A, DATA_RAM_END, DATA_RAM_START, GEMS_MAX, MAP_COUNT, MAP_KIND, MAP_RECORD, OBJECT, OBJECT_TYPE, SAVE_SLOT, SAVE_SLOTS_WRITTEN, SCORE_TENTHS_MAX, TREASURE_MODE_MAX, type MapRecord } from './addresses.js';
import { countBits, GOLD_BOMBS_SET, TREASURES_PLACED, TREASURES_SET } from './collectibles.js';
import { mapLocationId, TITLE_LOCATION } from './places.js';
import { CLEARED, STAGE_NIBBLE, STAGE_TABLE_BYTES, STAGES, STAGES_CLEARED, stageIndex, stageResult } from './stages.js';

/*
 * Bomberman Hero, US (ROM header NBDE, version 0). Addresses from a TAS replay and the game's own
 * debug display, each with its evidence (addresses.ts): the map the game is on and its record
 * (planet, area, stage, kind), the screen's fade, the player's position and facing, the HUD
 * (health, bombs, fire, gems, score), the stage table (which stages are cleared, and their clear
 * points), the save slot's gold bombs and treasures (collectibles.ts), and in play the live objects
 * of the enemy types (OBJECT_TYPE.enemies) as `enemies`. Before a game is set up (the boot and licence screens) it reports the title phase and
 * nothing else; the title menu itself wasn't seen (README).
 */

export const GAME_ID = 'bomberman-hero';

/* the HUD's bombs and fire count from 1; the game stores one less (addresses.ts) */
const HUD_BASE = 1;
/* the score is kept in tens */
const SCORE_UNIT = 10;
/* the HUD draws bombs and fire as one digit beside their icons */
const LEVEL_MAX = 9;
/* the bar starts at 4 segments and grows by one to 8 (addresses.ts, healthMax) */
const BAR_START = 4;
const BAR_LONGEST = 8;
/* the bar's length before any game sets it: RAM as the boot clears it */
const NO_BAR = 0;
/* the maps' vertices are s16: a position past them is off every map */
const WORLD_LIMIT = 0x8000;
const FULL_TURN_DEG = 360;
/* the player's object: x, y, z at 0, 4, 8; the facing is playerYaw */
const PLAYER_BYTES = A.playerYaw - A.playerPosition + 4;
/* the kinds the replay played on; map 0x6E's kind 5 it never showed, so it throws (addresses.ts) */
const PLAY_KINDS: readonly number[] = [MAP_KIND.stage, MAP_KIND.bonus, MAP_KIND.boss];
const ENEMY_TYPES: ReadonlySet<number> = new Set(OBJECT_TYPE.enemies);
/* the placed slots, read in one block */
const PLACED_SLOTS = OBJECT.slots - OBJECT.firstPlaced;

/** The HUD's values: all a poll reads before a game is set up. */
export interface BhHud {
    health: number;
    healthMax: number;
    bombs: number;
    fire: number;
    gems: number;
    scoreTenths: number;
}

/** A live object in the placed slots (OBJECT.firstPlaced on): its slot, type and position. */
export interface BhObject {
    slot: number;
    type: number;
    x: number;
    y: number;
    z: number;
}

/** What one poll reads in a game. */
export interface BhRaw extends BhHud {
    /** mapIndex, and its record's bytes */
    map: MapRecord;
    fade: number;
    player: { x: number; y: number; z: number; yaw: number };
    /** the stage table's low nibbles (stages.ts), STAGE_TABLE_BYTES of them */
    stages: readonly number[];
    /** saveSlot, and that slot's gold bomb and treasure bytes (SAVE_SLOT.setBytes each) */
    slot: number;
    goldBombs: readonly number[];
    treasures: readonly number[];
    /** treasureMode: treasures are placed only while it isn't 0 */
    treasureMode: number;
    /** the live objects in the placed slots */
    objects: readonly BhObject[];
}

/* the save slot's sets, as the game keeps them, their counts, and whether treasures are placed */
function saveProgress(raw: BhRaw): { flagSets: Record<string, number[]>; counters: Record<string, number>; flags: Record<string, boolean> } {
    if (!SAVE_SLOTS_WRITTEN.includes(raw.slot)) throw new Error(`the save slot reads ${raw.slot}; the code only stores ${SAVE_SLOTS_WRITTEN.join(' or ')}`);
    if (raw.treasureMode < 0 || raw.treasureMode > TREASURE_MODE_MAX) throw new Error(`the treasure byte reads ${raw.treasureMode}; the code stores 0 to ${TREASURE_MODE_MAX}`);
    const placed = raw.treasureMode !== 0;
    /* no treasure is placed while the byte is 0, so their checklist and count read not tracked, as their pins do */
    const treasures: { sets: Record<string, number[]>; counters: Record<string, number> } = placed
        ? { sets: { [TREASURES_SET]: [...raw.treasures] }, counters: { treasures: countBits(raw.treasures) } }
        : { sets: {}, counters: {} };
    return {
        flagSets: { [GOLD_BOMBS_SET]: [...raw.goldBombs], ...treasures.sets },
        counters: { goldBombs: countBits(raw.goldBombs), ...treasures.counters },
        flags: { [TREASURES_PLACED]: placed },
    };
}

/* the stages cleared (a flag set the missions read), how many, and their clear points */
function stageProgress(nibbles: readonly number[]): { cleared: number[]; counters: Record<string, number> } {
    if (nibbles.length !== STAGE_TABLE_BYTES) throw new Error(`the stage table is ${nibbles.length} bytes, not ${STAGE_TABLE_BYTES}`);
    /* every slot is checked, listed stage or not: a value the game never writes is a wrong address */
    nibbles.forEach(stageResult);
    const cleared = nibbles.map(() => 0);
    let points = 0;
    for (const s of STAGES) {
        const i = stageIndex(s);
        const nibble = nibbles[i];
        if (nibble === undefined) throw new Error(`the stage table has no byte ${i}`);
        if (stageResult(nibble) !== 'cleared') continue;
        cleared[i] = CLEARED;
        points += nibble;
    }
    return { cleared, counters: { stagesCleared: cleared.filter(c => c === CLEARED).length, clearPoints: points } };
}

function hudCounters(raw: BhRaw): Record<string, number> {
    if (raw.healthMax < BAR_START || raw.healthMax > BAR_LONGEST || raw.health > raw.healthMax) throw new Error(`health ${raw.health} of ${raw.healthMax} isn't a health bar`);
    if (raw.bombs + HUD_BASE > LEVEL_MAX || raw.fire + HUD_BASE > LEVEL_MAX) throw new Error(`bombs ${raw.bombs} and fire ${raw.fire} are past the HUD's ${LEVEL_MAX}`);
    if (raw.gems > GEMS_MAX) throw new Error(`gems ${raw.gems} are past ${GEMS_MAX}: the game takes 200 off at 200`);
    return {
        health: raw.health,
        healthMax: raw.healthMax,
        bombs: raw.bombs + HUD_BASE,
        fire: raw.fire + HUD_BASE,
        gems: raw.gems,
        ...scoreCounter(raw),
    };
}

/* the score on a stage map; on the other kinds the HUD's number is a timer (addresses.ts), left out */
function scoreCounter(raw: BhRaw): Record<string, number> {
    if (raw.map.kind !== MAP_KIND.stage) return {};
    if (raw.scoreTenths < 0 || raw.scoreTenths > SCORE_TENTHS_MAX) throw new Error(`score ${raw.scoreTenths * SCORE_UNIT} is outside the game's 0 to ${SCORE_TENTHS_MAX * SCORE_UNIT}`);
    return { score: raw.scoreTenths * SCORE_UNIT };
}

/* a fade is up over loading, the results and the planet screens; an event map runs a scene */
function phaseOf(raw: BhRaw): GamePhase {
    if (raw.map.planet === 0) throw new Error(`map ${raw.map.index} has no record (planet 0)`);
    if (raw.map.kind !== MAP_KIND.event && !PLAY_KINDS.includes(raw.map.kind)) throw new Error(`map ${raw.map.index} has kind ${raw.map.kind}, not one the replay showed`);
    if (raw.fade !== 0) return 'loading';
    return raw.map.kind === MAP_KIND.event ? 'cutscene' : 'in_stage';
}

function positionOf({ x, y, z, yaw }: BhRaw['player']): Position3D {
    if (![x, y, z].every(v => Number.isFinite(v) && Math.abs(v) <= WORLD_LIMIT)) throw new Error(`the player at ${x}, ${y}, ${z} is off every map`);
    if (!(yaw >= 0 && yaw <= FULL_TURN_DEG)) throw new Error(`the player's facing ${yaw} isn't 0 to 360 degrees`);
    return { x, y, z, headingDeg: yaw % FULL_TURN_DEG };
}

/* the live objects of the enemy types (addresses.ts, OBJECT_TYPE.enemies), in the map's frame as the player is */
function enemiesOf(objects: readonly BhObject[]): EnemyActor[] {
    return objects
        .filter(o => ENEMY_TYPES.has(o.type))
        .map(({ slot, x, y, z }) => {
            if (![x, y, z].every(v => Number.isFinite(v) && Math.abs(v) <= WORLD_LIMIT)) throw new Error(`the enemy in slot ${slot} at ${x}, ${y}, ${z} is off every map`);
            return { id: `object-${slot}`, label: 'Enemy', x, y, z };
        });
}

/*
 * Before a game is set up no code has written the bar's length (only a new game, a load and the
 * one increment write it: addresses.ts), so it reads as the boot cleared it: the replay's licence and white
 * screens (frames 200 to 600). The map and the stage table aren't the player's yet (the map index
 * and its record pointer may not be set), so they aren't read, and only the phase is reported. The
 * HUD's values read 0 at all three frames: any other is a wrong address, not a start-up screen.
 */
function startUpState(hud: BhHud, asOf: number): GameState {
    const set = (['health', 'bombs', 'fire', 'gems', 'scoreTenths'] as const).filter(k => hud[k] !== 0);
    if (set.length > 0) throw new Error(`${set.map(k => `${k} ${hud[k]}`).join(', ')} with no health bar`);
    return { phase: 'title', provenance: { source: 'ram', asOf }, locationId: TITLE_LOCATION, position: null, objectives: {}, flags: {} };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function bhState(raw: BhRaw, asOf: number): GameState {
    if (raw.healthMax === NO_BAR) return startUpState(raw, asOf);
    const phase = phaseOf(raw);
    const progress = stageProgress(raw.stages);
    const saved = saveProgress(raw);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: mapLocationId(raw.map.index),
        position: phase === 'in_stage' ? positionOf(raw.player) : null,
        /*
         * only in play: under a fade or in a scene the slots aren't the stage's to show; on a boss
         * map the boss isn't an enemy type, so a list there would say "none" in a fight
         */
        ...(phase === 'in_stage' && raw.map.kind !== MAP_KIND.boss ? { enemies: enemiesOf(raw.objects) } : {}),
        objectives: {},
        flags: saved.flags,
        flagSets: { [STAGES_CLEARED]: progress.cleared, ...saved.flagSets },
        counters: { ...hudCounters(raw), planet: raw.map.planet, area: raw.map.area, stage: raw.map.stage, ...progress.counters, ...saved.counters },
    };
}

function readMap(memory: GameMemory): MapRecord | null {
    const indexBytes = memory.read(BigInt(A.mapIndex), 4);
    if (!indexBytes) return null;
    const index = indexBytes.readUInt32BE(0);
    if (index >= MAP_COUNT) throw new Error(`Bomberman Hero's map index is ${index}, past its ${MAP_COUNT} maps`);
    const pointerBytes = memory.read(BigInt(A.mapRecords + 4 * index), 4);
    if (!pointerBytes) return null;
    const pointer = pointerBytes.readUInt32BE(0);
    /* static data loaded with the code: a pointer outside it is a wrong address, not a missing value */
    if (pointer < DATA_RAM_START || pointer >= DATA_RAM_END) throw new Error(`map ${index}'s record pointer is 0x${pointer.toString(16)}, outside the game's data`);
    const record = memory.read(BigInt(pointer), MAP_RECORD.size);
    if (!record) return null;
    return {
        index,
        planet: record.readUInt8(MAP_RECORD.planet),
        area: record.readUInt8(MAP_RECORD.area),
        stage: record.readUInt8(MAP_RECORD.stage),
        kind: record.readUInt8(MAP_RECORD.kind),
    };
}

function readHud(memory: GameMemory): BhHud | null {
    const block = memory.read(BigInt(A.bombs), A.healthMax - A.bombs + 1);
    const score = memory.read(BigInt(A.scoreTenths), 2);
    if (!block || !score) return null;
    const byte = (address: number) => block.readUInt8(address - A.bombs);
    return {
        health: byte(A.health),
        healthMax: byte(A.healthMax),
        bombs: byte(A.bombs),
        fire: byte(A.fire),
        gems: byte(A.gems),
        scoreTenths: score.readInt16BE(0),
    };
}

/* the save slot's gold bomb and treasure bytes, adjacent in the slot */
function readSaveSets(memory: GameMemory): Pick<BhRaw, 'slot' | 'goldBombs' | 'treasures'> | null {
    const slotByte = memory.read(BigInt(A.saveSlot), 1);
    if (!slotByte) return null;
    const slot = slotByte.readInt8(0);
    /* refused before it indexes the save area */
    if (!SAVE_SLOTS_WRITTEN.includes(slot)) throw new Error(`the save slot reads ${slot}; the code only stores ${SAVE_SLOTS_WRITTEN.join(' or ')}`);
    const sets = memory.read(BigInt(A.saveArea + slot * SAVE_SLOT.stride + SAVE_SLOT.goldBombs), SAVE_SLOT.treasures + SAVE_SLOT.setBytes - SAVE_SLOT.goldBombs);
    if (!sets) return null;
    const bytes = (from: number) => Array.from({ length: SAVE_SLOT.setBytes }, (_, i) => sets.readUInt8(from - SAVE_SLOT.goldBombs + i));
    return { slot, goldBombs: bytes(SAVE_SLOT.goldBombs), treasures: bytes(SAVE_SLOT.treasures) };
}

/* the placed slots' live objects: a slot is live while its s16 at OBJECT.live isn't 0 */
function readObjects(memory: GameMemory): BhObject[] | null {
    const first = A.playerPosition + OBJECT.firstPlaced * OBJECT.stride;
    const block = memory.read(BigInt(first), PLACED_SLOTS * OBJECT.stride);
    if (!block) return null;
    const objects: BhObject[] = [];
    for (let i = 0; i < PLACED_SLOTS; i++) {
        const at = i * OBJECT.stride;
        if (block.readInt16BE(at + OBJECT.live) === 0) continue;
        objects.push({ slot: OBJECT.firstPlaced + i, type: block.readInt16BE(at + OBJECT.type), x: block.readFloatBE(at), y: block.readFloatBE(at + 4), z: block.readFloatBE(at + 8) });
    }
    return objects;
}

function readRaw(memory: GameMemory, hud: BhHud): BhRaw | null {
    const fade = memory.read(BigInt(A.fade), 1);
    const mode = memory.read(BigInt(A.treasureMode), 1);
    const saved = readSaveSets(memory);
    const player = memory.read(BigInt(A.playerPosition), PLAYER_BYTES);
    const stages = memory.read(BigInt(A.stageTable), STAGE_TABLE_BYTES);
    const map = readMap(memory);
    const objects = readObjects(memory);
    if (!fade || !player || !stages || !map || !mode || !saved || !objects) return null;
    const float = (address: number) => player.readFloatBE(address - A.playerPosition);
    return {
        ...hud,
        map,
        fade: fade.readUInt8(0),
        player: { x: float(A.playerPosition), y: float(A.playerPosition + 4), z: float(A.playerPosition + 8), yaw: float(A.playerYaw) },
        /* the game masks the byte to its low nibble wherever it reads one (0x8005FF54) */
        stages: Array.from({ length: STAGE_TABLE_BYTES }, (_, i) => stages.readUInt8(i) & STAGE_NIBBLE),
        ...saved,
        treasureMode: mode.readInt8(0),
        objects,
    };
}

export const bhSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'objectives', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NBDE.0', { region: 'bomberman-hero-us (TAS-found addresses, 8700S)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const hud = readHud(memory);
            if (!hud) return null;
            /* before a game is set up the map's index and record pointer aren't the game's yet: don't read them */
            if (hud.healthMax === NO_BAR) return startUpState(hud, Date.now());
            const raw = readRaw(memory, hud);
            return raw ? bhState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};

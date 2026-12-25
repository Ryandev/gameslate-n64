import type { Bytes, EnemyActor, GamePhase, GameState, NpcActor, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS, SIZES, SYMBOLS } from './addresses.js';
import { ALIEN_TYPE_COUNT, healthOf, readFullHitPoints } from './alien-health.js';
import { CARRIED_SLOTS, carriedItemIn, readCarried } from './carried.js';
import { MISSION_SETS, wordToFlagSet } from './mission-sets.js';
import type { PlaceId } from './places.js';
import { rawKeyName } from '../table-key.js';

/*
 * Body Harvest, US (ROM header NBHE, version 0). A first cut from the bodyharvest-decomp
 * (addresses.ts): the level (currentLevel), what the game is doing (gameplayMode, which the
 * gameplay loop switches on) and the hit points of what Adam is driving or Adam himself
 * (D_80052B34, the active VehicleInstance; typeIndex 0 is Adam on foot), where it is and where it
 * heads, the aliens and humans in alienInstances (humans are its ALIEN_TYPE_HUMAN entries), and
 * the level's mission words (D_8004D150 active, missionCompleteSet, missionFailSet: mission-sets.ts),
 * the vehicle's fuel, and what Adam carries (weaponSlots: carried.ts).
 */

export const GAME_ID = 'body-harvest';

export const LEVELS: ReadonlyMap<number, PlaceId> = new Map([
    [C.LEVEL_GREECE, 'greece'],
    [C.LEVEL_JAVA, 'java'],
    [C.LEVEL_AMERICA, 'america'],
    [C.LEVEL_SIBERIA, 'siberia'],
    [C.LEVEL_COMET, 'comet'],
]);

/* each mode the decomp describes, as a phase; its comments in structs.h say what each is */
export const MODES: ReadonlyMap<number, GamePhase> = new Map([
    /* the gameplay loop sets it for the pause menu's map page (101840.c), as INVENTORY for items */
    [C.GAMEPLAY_MODE_LEVEL_MAP, 'paused'],
    [C.GAMEPLAY_MODE_NORMAL, 'in_stage'],
    [C.GAMEPLAY_MODE_PAUSE_MENU, 'paused'],
    [C.GAMEPLAY_MODE_LEVEL_START_CUTSCENE, 'cutscene'],
    /* the save beacon's screen: play is held while it's up */
    [C.GAMEPLAY_MODE_SAVE_BEACON, 'paused'],
    [C.GAMEPLAY_MODE_INSIDE, 'in_stage'],
    [C.GAMEPLAY_MODE_LOADING_LEVEL, 'loading'],
    [C.GAMEPLAY_MODE_DIALOGUE, 'in_stage'],
    /* the bonus and score screen after each beacon section, not only a level's end (WMJ replay frame 15700) */
    [C.GAMEPLAY_MODE_END_OF_LEVEL, 'cutscene'],
    /* the letterboxed beacon launch that follows it (frame 16400) */
    [C.GAMEPLAY_MODE_UNKB, 'cutscene'],
    [C.GAMEPLAY_MODE_LEVEL_ENDING, 'cutscene'],
    [C.GAMEPLAY_MODE_FRONTEND, 'menu'],
    [C.GAMEPLAY_MODE_LEVEL_ENDED, 'loading'],
    [C.GAMEPLAY_MODE_INVENTORY, 'paused'],
]);

/* named by the decomp with no use known (UNK5, UNKE; UNK8 may be unreachable): reading one is
 * news, so it throws naming the mode rather than guessing a phase */
export const UNDESCRIBED: readonly number[] = [C.GAMEPLAY_MODE_UNK5, C.GAMEPLAY_MODE_UNK8, C.GAMEPLAY_MODE_UNKE];

/* hit points only while play is live or paused: the pointer outlives a level (the frontend keeps
 * it), so loading, cutscenes and the score screen don't vouch for it, and it isn't followed there */
function vouchesForVehicle(mode: number): boolean {
    const phase = MODES.get(mode);
    return phase === 'in_stage' || phase === 'paused';
}

/* alienInstances[0xFF] (core/linker_symbols.h); the game's own map walks all 255 */
export const ALIEN_SLOTS = 0xff;
/* the HUD's fuel gauge is full at 20224 for every vehicle: it draws fuel / 20224 of its 48 pixels
 * (AAA70.c), and the replay's vehicles fill it exactly */
export const FUEL_GAUGE_FULL = 20224;
/* the gauge flashes below 0x13C1: at a quarter of it or less */
export const LOW_FUEL = 0x13c0;
/* the one vehicle type the HUD draws no fuel gauge for (AAA70.c) */
const VEHICLE_TYPE_WITHOUT_FUEL = 0x13;
/* a 16-bit binary angle: 0x10000 is a full turn */
const ANGLE_STEPS = 0x10000;

/** The active vehicle: Adam on foot, or what he drives. */
export interface BodyHarvestVehicle {
    typeIndex: number;
    hitPoints: number;
    /** unk0, unk2, unk4: the world position, y up */
    x: number;
    y: number;
    z: number;
    /** unkE: the direction it moves along, (cos θ, sin θ) in x/z, as a 16-bit angle */
    direction: number;
    /** fuel: a vehicle's, on the HUD gauge's scale (FUEL_GAUGE_FULL); Adam's own slot holds a constant */
    fuel: number;
}

/** One used alienInstances slot. */
export interface BodyHarvestAlien {
    slot: number;
    typeIndex: number;
    hitPoints: number;
    flags: number;
    x: number;
    y: number;
    z: number;
}

/** The level's three mission words, a bit per mission. */
export interface BodyHarvestMissionWords {
    active: number;
    completed: number;
    failed: number;
}

/** What one poll reads. */
export interface BodyHarvestRaw {
    mode: number;
    level: number;
    /** the active vehicle, or null when D_80052B34 is 0 */
    vehicle: BodyHarvestVehicle | null;
    /** the used alien slots, read only where the vehicle is (in play and its pauses) */
    aliens: BodyHarvestAlien[];
    /** what each alien type starts with (alienTypes), by type; read with the aliens */
    fullHitPoints: readonly number[];
    /** the mission words: read in play and its pauses, else held from there (withHeldMissions), else null */
    missions: BodyHarvestMissionWords | null;
    /** the item ids in weaponSlots, read in a level (every known mode but the frontend), else null */
    carried: number[] | null;
}

/* the types the decomp names, as the labels on their dots */
const ALIEN_LABELS: ReadonlyMap<number, string> = new Map([
    [C.ALIEN_TYPE_HCU, 'Human Capture Unit'],
    [C.ALIEN_TYPE_BLACK_ADAM, 'Black Adam'],
    [C.ALIEN_TYPE_HARVESTER, 'Harvester'],
    [C.ALIEN_TYPE_PROCESSOR, 'Processor'],
    [C.ALIEN_TYPE_BOSS, 'Boss'],
]);

/* a slot in play: the game's map draws aliens with hit points left; a killed one keeps its hit
 * points and gets ALIEN_FLAG_DEAD instead (the decomp's measurement), so that is left out too */
const isAlive = (a: BodyHarvestAlien) => a.hitPoints > 0 && (a.flags & C.ALIEN_FLAG_DEAD) === 0;

/* an alienTypes entry the decomp doesn't name is an alien; a type past alienTypes (a hacked
 * game's) is no entry at all, so it is named by its number (HACKED-02) */
function alienLabel(typeIndex: number): string {
    const named = ALIEN_LABELS.get(typeIndex);
    if (named) return named;
    return typeIndex < ALIEN_TYPE_COUNT ? 'Alien' : rawKeyName('alien type', typeIndex);
}

function actorsOf({ aliens, fullHitPoints, level }: BodyHarvestRaw): { enemies: EnemyActor[]; npcs: NpcActor[] } {
    const live = aliens.filter(isAlive);
    const dot = (a: BodyHarvestAlien, label: string) => ({ id: `alien-${a.slot}`, label, x: a.x, y: a.y, z: a.z });
    return {
        enemies: live.filter(a => a.typeIndex !== C.ALIEN_TYPE_HUMAN).map(a => ({ ...dot(a, alienLabel(a.typeIndex)), ...healthOf(a, fullHitPoints, level) })),
        npcs: live.filter(a => a.typeIndex === C.ALIEN_TYPE_HUMAN).map(a => dot(a, 'Human')),
    };
}

/** The game's 16-bit direction as degrees in [0, 360). */
export const directionToDegrees = (direction: number) => ((direction & (ANGLE_STEPS - 1)) * 360) / ANGLE_STEPS;

function positionOf(vehicle: BodyHarvestVehicle): Position3D {
    return { x: vehicle.x, y: vehicle.y, z: vehicle.z, headingDeg: directionToDegrees(vehicle.direction) };
}

function placeOf(raw: BodyHarvestRaw): PlaceId {
    if (raw.mode === C.GAMEPLAY_MODE_FRONTEND) return 'frontend';
    const level = LEVELS.get(raw.level);
    if (!level) throw new Error(`Body Harvest's currentLevel is ${raw.level}, not a level the decomp names`);
    return level;
}

/* a vehicle's fuel, where the HUD draws its gauge: not on foot, nor in the one type without one */
function fuelOf(vehicle: BodyHarvestVehicle): { fuel: number } | Record<string, never> {
    if (vehicle.typeIndex === C.VEHICLE_TYPE_ON_FOOT || vehicle.typeIndex === VEHICLE_TYPE_WITHOUT_FUEL) return {};
    /* the game stops it at 0 and fills it to the gauge's mark; a hacked save's past either is the game's own, shown as read (decided 2026-12-17) */
    return { fuel: vehicle.fuel };
}

function countersOf(vehicle: BodyHarvestVehicle | null): Record<string, number> {
    if (!vehicle) return {};
    return { hitPoints: vehicle.hitPoints, onFoot: vehicle.typeIndex === C.VEHICLE_TYPE_ON_FOOT ? 1 : 0, ...fuelOf(vehicle) };
}

function missionFlagSets(words: BodyHarvestMissionWords): Record<string, number[]> {
    return {
        [MISSION_SETS.active]: wordToFlagSet(words.active),
        [MISSION_SETS.completed]: wordToFlagSet(words.completed),
        [MISSION_SETS.failed]: wordToFlagSet(words.failed),
    };
}

/** A poll's reads in, a GameState out (pure: the tests drive it). */
export function bodyHarvestState(raw: BodyHarvestRaw, asOf: number): GameState {
    const phase = MODES.get(raw.mode);
    if (!phase) {
        const why = UNDESCRIBED.includes(raw.mode) ? 'a mode the decomp names but no one has described' : 'not a mode the decomp names';
        throw new Error(`Body Harvest's gameplayMode is ${raw.mode}: ${why}`);
    }
    const place = placeOf(raw);
    const live = vouchesForVehicle(raw.mode);
    const vehicle = live ? raw.vehicle : null;
    return {
        provenance: { source: 'ram', asOf },
        position: vehicle ? positionOf(vehicle) : null,
        ...(live ? actorsOf(raw) : {}),
        ...(raw.missions ? { flagSets: missionFlagSets(raw.missions) } : {}),
        /* left out where it isn't read (the frontend): not "carries nothing" */
        ...(raw.carried ? { inventory: raw.carried.map(id => carriedItemIn(id, place)) } : {}),
        objectives: {},
        flags: {},
        phase,
        locationId: place,
        counters: countersOf(vehicle),
    };
}

/** The last mission words read in play, and the level they're from. */
export interface MissionHold {
    level: number;
    words: BodyHarvestMissionWords;
}

/*
 * Loading, cutscenes and the score screen don't vouch for the words, but nothing changes them there
 * that play won't show next: a new level clears them first (and changes currentLevel), and the
 * frontend may load a save. So the last words read in play stand in until the level changes or the
 * frontend shows, and are dropped then.
 */
export function withHeldMissions(raw: BodyHarvestRaw, hold: MissionHold | null): { raw: BodyHarvestRaw; hold: MissionHold | null } {
    if (raw.missions) return { raw, hold: { level: raw.level, words: raw.missions } };
    if (!hold || hold.level !== raw.level || raw.mode === C.GAMEPLAY_MODE_FRONTEND) return { raw, hold: null };
    return { raw: { ...raw, missions: hold.words }, hold };
}

/* before the boot code clears and sets them, both words read 0: no mode is 0 with no level */
const BEFORE_BOOT = { mode: C.GAMEPLAY_MODE_LEVEL_MAP, level: 0 };

function readRaw(memory: GameMemory): BodyHarvestRaw | null {
    const mode = memory.read(BigInt(SYMBOLS.gameplayMode), 4);
    const level = memory.read(BigInt(SYMBOLS.currentLevel), 4);
    const pointer = memory.read(BigInt(SYMBOLS.D_80052B34), 4);
    if (!mode || !level || !pointer) return null;
    const at = pointer.readUInt32BE(0);
    if (!vouchesForVehicle(mode.readInt32BE(0))) return { mode: mode.readInt32BE(0), level: level.readInt32BE(0), vehicle: null, aliens: [], fullHitPoints: [], missions: null, carried: null };
    let vehicle: BodyHarvestRaw['vehicle'] = null;
    if (at !== 0) {
        const fields = memory.read(BigInt(at), SIZES.VehicleInstance);
        /* the fixed words read, so a pointer that doesn't is a wrong pointer, not a missing value */
        if (!fields) throw new Error(`Body Harvest's D_80052B34 is 0x${at.toString(16)}, not a readable VehicleInstance`);
        vehicle = {
            typeIndex: fields.readUInt8(OFFSETS['VehicleInstance.typeIndex']),
            hitPoints: fields.readInt16BE(OFFSETS['VehicleInstance.hitPoints']),
            x: fields.readInt16BE(OFFSETS['VehicleInstance.unk0']),
            y: fields.readInt16BE(OFFSETS['VehicleInstance.unk2']),
            z: fields.readInt16BE(OFFSETS['VehicleInstance.unk4']),
            direction: fields.readInt16BE(OFFSETS['VehicleInstance.unkE']),
            fuel: fields.readInt16BE(OFFSETS['VehicleInstance.fuel']),
        };
    }
    const aliens = memory.read(BigInt(SYMBOLS.alienInstances), ALIEN_SLOTS * SIZES.AlienInstance);
    /* a fixed array in the core's BSS: one that doesn't read is a wrong address */
    if (!aliens) throw new Error(`Body Harvest's alienInstances at 0x${SYMBOLS.alienInstances.toString(16)} doesn't read`);
    return { mode: mode.readInt32BE(0), level: level.readInt32BE(0), vehicle, aliens: readAliens(aliens), fullHitPoints: readFullHitPoints(memory), missions: readMissionWords(memory), carried: null };
}

/*
 * In every known mode of a level: the replay's loading, cutscenes, score screens and beacon launches
 * all hold the list play shows next. The frontend keeps the last level's. Called only once the
 * pre-boot case has returned, and not for a mode no one has described (the state refuses it, naming
 * the mode), so junk there throws about the mode, not the slots.
 */
function readCarriedSlots(mode: number, memory: GameMemory): number[] | null {
    if (!MODES.has(mode) || mode === C.GAMEPLAY_MODE_FRONTEND) return null;
    const bytes = memory.read(BigInt(SYMBOLS.weaponSlots), CARRIED_SLOTS);
    /* a fixed array in the core's BSS: one that doesn't read is a wrong address */
    if (!bytes) throw new Error(`Body Harvest's weaponSlots at 0x${SYMBOLS.weaponSlots.toString(16)} doesn't read`);
    return readCarried(bytes);
}

/*
 * Read in play and its pauses only, like the vehicle: each new level clears all three before it
 * loads and its mission parse runs, and the frontend keeps the last level's words.
 */
function readMissionWords(memory: GameMemory): BodyHarvestMissionWords {
    const word = (name: 'D_8004D150' | 'missionCompleteSet' | 'missionFailSet') => {
        const bytes = memory.read(BigInt(SYMBOLS[name]), 4);
        /* a fixed word in the core's BSS: one that doesn't read is a wrong address */
        if (!bytes) throw new Error(`Body Harvest's ${name} at 0x${SYMBOLS[name].toString(16)} doesn't read`);
        return bytes.readUInt32BE(0);
    };
    return { active: word('D_8004D150'), completed: word('missionCompleteSet'), failed: word('missionFailSet') };
}

function readAliens(bytes: Bytes): BodyHarvestAlien[] {
    const aliens: BodyHarvestAlien[] = [];
    for (let slot = 0; slot < ALIEN_SLOTS; slot++) {
        const at = slot * SIZES.AlienInstance;
        const typeIndex = bytes.readUInt8(at + OFFSETS['AlienInstance.typeIndex']);
        if (typeIndex === C.ALIEN_TYPE_NOTHING) continue;
        /* a type past alienTypes names no kind: the dot is kept, labelled as an unnamed type is (actorsOf), the rest of the state with it */
        aliens.push({
            slot,
            typeIndex,
            hitPoints: bytes.readInt16BE(at + OFFSETS['AlienInstance.hitPoints']),
            flags: bytes.readUInt32BE(at + OFFSETS['AlienInstance.flags']),
            x: bytes.readInt16BE(at + OFFSETS['AlienInstance.unk0']),
            y: bytes.readInt16BE(at + OFFSETS['AlienInstance.unk2']),
            z: bytes.readInt16BE(at + OFFSETS['AlienInstance.unk4']),
        });
    }
    return aliens;
}

export const bodyHarvestSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'chat_chips', 'inventory'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NBHE.0', { region: 'body-harvest-us (bodyharvest-decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => {
        let hold: MissionHold | null = null;
        return {
            poll: () => {
                const read = readRaw(memory);
                if (read === null) return null;
                if (read.mode === BEFORE_BOOT.mode && read.level === BEFORE_BOOT.level) return null;
                const held = withHeldMissions({ ...read, carried: readCarriedSlots(read.mode, memory) }, hold);
                hold = held.hold;
                return bodyHarvestState(held.raw, Date.now());
            },
            close: () => undefined,
        };
    },
};

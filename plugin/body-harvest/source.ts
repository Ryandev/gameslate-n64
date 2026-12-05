import type { GamePhase, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS, SYMBOLS } from './addresses.js';

/*
 * Body Harvest, US (ROM header NBHE, version 0). A first cut from the bodyharvest-decomp
 * (addresses.ts): the level (currentLevel), what the game is doing (gameplayMode, which the
 * gameplay loop switches on) and the hit points of what Adam is driving or Adam himself
 * (D_80052B34, the active VehicleInstance; typeIndex 0 is Adam on foot).
 */

export const GAME_ID = 'body-harvest';

/** The pack's places: the frontend, then each level the Level enum names. */
export const PLACE_IDS = ['frontend', 'greece', 'java', 'america', 'siberia', 'comet'] as const;
export type PlaceId = (typeof PLACE_IDS)[number];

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

/** What one poll reads. */
export interface BodyHarvestRaw {
    mode: number;
    level: number;
    /** the active vehicle, or null when D_80052B34 is 0 */
    vehicle: { typeIndex: number; hitPoints: number } | null;
}

function placeOf(raw: BodyHarvestRaw): PlaceId {
    if (raw.mode === C.GAMEPLAY_MODE_FRONTEND) return 'frontend';
    const level = LEVELS.get(raw.level);
    if (!level) throw new Error(`Body Harvest's currentLevel is ${raw.level}, not a level the decomp names`);
    return level;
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
    return {
        provenance: { source: 'ram', asOf },
        position: null,
        inventory: [],
        objectives: {},
        flags: {},
        phase,
        locationId: place,
        counters: live && raw.vehicle
            ? { hitPoints: raw.vehicle.hitPoints, onFoot: raw.vehicle.typeIndex === C.VEHICLE_TYPE_ON_FOOT ? 1 : 0 }
            : {},
    };
}

/* before the boot code clears and sets them, both words read 0: no mode is 0 with no level */
const BEFORE_BOOT = { mode: C.GAMEPLAY_MODE_LEVEL_MAP, level: 0 };

function readRaw(memory: GameMemory): BodyHarvestRaw | null {
    const mode = memory.read(BigInt(SYMBOLS.gameplayMode), 4);
    const level = memory.read(BigInt(SYMBOLS.currentLevel), 4);
    const pointer = memory.read(BigInt(SYMBOLS.D_80052B34), 4);
    if (!mode || !level || !pointer) return null;
    const at = pointer.readUInt32BE(0);
    let vehicle: BodyHarvestRaw['vehicle'] = null;
    if (at !== 0 && vouchesForVehicle(mode.readInt32BE(0))) {
        const fields = memory.read(BigInt(at), OFFSETS['VehicleInstance.hitPoints'] + 2);
        /* the fixed words read, so a pointer that doesn't is a wrong pointer, not a missing value */
        if (!fields) throw new Error(`Body Harvest's D_80052B34 is 0x${at.toString(16)}, not a readable VehicleInstance`);
        vehicle = {
            typeIndex: fields.readUInt8(OFFSETS['VehicleInstance.typeIndex']),
            hitPoints: fields.readInt16BE(OFFSETS['VehicleInstance.hitPoints']),
        };
    }
    return { mode: mode.readInt32BE(0), level: level.readInt32BE(0), vehicle };
}

export const bodyHarvestSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NBHE.0', { region: 'body-harvest-us (bodyharvest-decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            if (raw === null) return null;
            if (raw.mode === BEFORE_BOOT.mode && raw.level === BEFORE_BOOT.level) return null;
            return bodyHarvestState(raw, Date.now());
        },
        close: () => undefined,
    }),
};

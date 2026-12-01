import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './wr64-addresses.js';
import { COURSES, DIFFICULTIES, RIDERS, type ModeId } from './wr64-data.js';
import { isComplete } from './leads.js';

/*
 * Wave Race 64, US rev1 (ROM header NWRE, version 1). The triage-Wave-Race-64 decompilation
 * builds this ROM byte-identical (sha1 508dfc2d…); addresses, offsets and constants come from
 * tools/wr64-addresses.json through `gameslate-plugin addresses` (C89 probe; RiderStruct's size
 * checked at 0x378, which compiled code also indexes by: `li 888` in func_80078264).
 *
 * Player 1 is rider slot 0: the game indexes the human's slot by D_800D48DC, which is
 * initialised to 0 and never written in this build (no store to it anywhere in the ELF).
 * The decomp names no race time, stunt score or save layout yet, so none is read.
 */

export const GAME_ID = 'wave-race-64';

/** What one poll reads. */
export interface Wr64Raw {
    /** s32 gGameState (GameState) */
    gameState: number;
    /** s32 gGameModes (GameMode), copied from the menu's choice as a race starts */
    gameMode: number;
    /** s32 gDifficulty (Difficulty) */
    difficulty: number;
    /** s32 gCourseID (Course) */
    course: number;
    /** s16 gCurrentPauseMenuOption: -1 while not paused (game.h GAME_NOT_PAUSED) */
    pauseOption: number;
    /** s32 D_801CE608.lapCount: the race's lap count */
    totalLaps: number;
    /** rider slot 0, player 1 */
    rider: {
        /** RiderStruct.lapCount */
        lap: number;
        /** RiderStruct.racePosition: 0 is first (func_80094ACC scores place i from it) */
        position: number;
        /** D_801C3C60[0].currentRider (RiderId), set per slot by func_800890B4 */
        riderId: number;
    };
}

/* game.h's GAME_NOT_PAUSED: gCurrentPauseMenuOption == -1 */
const NOT_PAUSED = -1;

/* func_8009345C enters GAME_STATE_TIME_TRIAL for every mode's race, so it is the race state. The
 * finish line, a retire and a quit move on to GAME_STATE_29-2D (func_i1_802C6DCC and siblings),
 * which func_800922E4 runs as the race until the results screen: the rider is still on course. */
const RACE_STATES: ReadonlySet<number> = new Set([
    C.GAME_STATE_RACE,
    C.GAME_STATE_29,
    C.GAME_STATE_2A,
    C.GAME_STATE_2B,
    C.GAME_STATE_2C,
    C.GAME_STATE_2D,
]);
const RESULTS_STATES: ReadonlySet<number> = new Set([
    C.GAME_STATE_TIME_TRIALS_RESULTS,
    C.GAME_STATE_RACE_RESULTS,
    C.GAME_STATE_STUNT_MODE_RESULTS,
]);
/* the attract demo (GAME_STATE_DEMO) and its exit fade (GAME_STATE_8, func_i1_802C9380) */
const TITLE_STATES: ReadonlySet<number> = new Set([
    C.GAME_STATE_TITLE_SCREEN,
    C.GAME_STATE_DEMO,
    C.GAME_STATE_8,
]);
const CEREMONY_STATES: ReadonlySet<number> = new Set([C.GAME_STATE_CEREMONY, C.GAME_STATE_67]);

const MODE_VARIANTS: Readonly<Record<number, ModeId>> = {
    [C.GMODE_CHAMPIONSHIP]: 'championship',
    [C.GMODE_TIME_TRIALS]: 'time_trial',
    [C.GMODE_STUNT]: 'stunt',
    [C.GMODE_2P_VS]: 'vs',
};

/** The mode as a variant: Dolphin Park outside Stunt Mode is the free-running warm-up
 * (func_8009345C starts it with no countdown). */
export function modeOf(gameMode: number, course: number): ModeId | undefined {
    if (course === C.DOLPHIN_PARK && gameMode !== C.GMODE_STUNT) return 'warm_up';
    return MODE_VARIANTS[gameMode];
}

function phaseOf(raw: Wr64Raw): GameState['phase'] {
    if (raw.gameState === C.GAME_STATE_BOOT_UP) return 'loading';
    if (TITLE_STATES.has(raw.gameState)) return 'title';
    if (CEREMONY_STATES.has(raw.gameState)) return 'cutscene';
    if (RACE_STATES.has(raw.gameState)) return raw.pauseOption === NOT_PAUSED ? 'in_stage' : 'paused';
    /* the results screens: GameState has no results phase, so they read as a menu over the course */
    return 'menu';
}

const onCourse = (raw: Wr64Raw) => RACE_STATES.has(raw.gameState) || RESULTS_STATES.has(raw.gameState);

/* Place against other riders (Championship, 2P VS) and laps (not Stunt Mode, which runs one) */
function raceCounters(raw: Wr64Raw, mode: ModeId): Record<string, number> {
    const counters: Record<string, number> = {};
    if (mode === 'championship' || mode === 'vs') counters.place = raw.rider.position + 1;
    if (mode !== 'warm_up' && mode !== 'stunt') {
        /* lapCount is 0 until the start line is first crossed */
        counters.lap = Math.max(1, Math.min(raw.totalLaps, raw.rider.lap));
        counters.laps = raw.totalLaps;
    }
    return counters;
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function wr64State(raw: Wr64Raw, asOf: number): GameState {
    const course = COURSES[raw.course];
    const mode = onCourse(raw) && course ? modeOf(raw.gameMode, raw.course) : undefined;
    const rider = RIDERS[raw.rider.riderId];
    return {
        phase: phaseOf(raw),
        provenance: { source: 'ram', asOf },
        locationId: mode && course ? course.id : 'menus',
        ...(mode ? { variant: mode } : {}),
        /* the difficulty only means something in the Championship */
        ...(mode === 'championship' ? { difficulty: DIFFICULTIES[raw.difficulty]?.id } : {}),
        position: null,
        inventory: mode && rider ? [`rider_${rider.id}`] : [],
        objectives: {},
        flags: mode ? { results: RESULTS_STATES.has(raw.gameState) } : {},
        counters: mode ? raceCounters(raw, mode) : {},
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): Wr64Raw | null {
    const word = (address: number) => memory.read(at(address), 4)?.readInt32BE(0) ?? null;
    const values = {
        gameState: word(S.gGameState),
        gameMode: word(S.gGameModes),
        difficulty: word(S.gDifficulty),
        course: word(S.gCourseID),
        pauseOption: memory.read(at(S.gCurrentPauseMenuOption), 2)?.readInt16BE(0) ?? null,
        totalLaps: word(S.D_801CE608 + O['Game_801CE608.lapCount']),
    };
    const p1 = memory.read(at(S.D_801C2938), SIZES.RiderStruct);
    const riderId = word(S.D_801C3C60 + O['struct UnkStruct_801C3C60.unk0.currentRider']);
    /* a half-read state is no state */
    if (!p1 || riderId === null || !isComplete(values)) return null;
    return {
        ...values,
        rider: {
            lap: p1.readInt32BE(O['RiderStruct.lapCount']),
            position: p1.readInt32BE(O['RiderStruct.racePosition']),
            riderId,
        },
    };
}

export const wr64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NWRE.1', { region: 'wr64-us-rev1 (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? wr64State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};

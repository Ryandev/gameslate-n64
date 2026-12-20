import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { COURSES, DIFFICULTIES, RIDERS, type ModeId } from './data.js';
import { isComplete } from '../leads.js';
import { keyedItemId, rawKeyName } from '../table-key.js';

/*
 * Wave Race 64, US rev1 (ROM header NWRE, version 1). The triage-Wave-Race-64 decompilation
 * builds this ROM byte-identical (sha1 508dfc2d…); addresses, offsets and constants come from
 * tools/wr64-addresses.json through `gameslate-plugin addresses` (C89 probe; RiderStruct's size
 * checked at 0x378, which compiled code also indexes by: `li 888` in func_80078264).
 *
 * Player 1 is rider slot 0: the game indexes the human's slot by D_800D48DC, which is
 * initialised to 0 and never written in this build (no store to it anywhere in the ELF). Player 2
 * is slot 1 the same way (D_800D48E0, initialised to 1, never stored).
 *
 * The race clock is RiderStruct.unk19C, whole milliseconds: the HUD (func_801F4120) hands it to
 * func_801F25E0, which clamps it to 0..599999 and splits it by 1000 and 60; func_8007687C adds 50
 * a tick and caps it, and func_800762D0 retires a rider whose clock reaches 599999. While the race
 * runs (func_801F25E0's args 5 and 6 both 1) the HUD draws minutes, seconds and tenths from it, a
 * tick behind, and the last two digits from RiderStruct.unk16C, a tick counter: hundredths
 * (unk16C + 5) % 10, thousandths unk16C % 10. Only a finished time shows unk19C's own
 * thousandths. The stunt score isn't read.
 *
 * Championship wins are D_801CB280 (s8, the save's byte 0xC: func_8007B31C copies it out,
 * func_8007B630 back in at boot). Two writers OR in bit 0, 1 or 2 by gDifficulty: the race results
 * (func_i5_802C5A98), when the cup's last race qualifies and the ceremony (0x66) follows, and
 * func_i1_802C7608, run in GAME_STATE_2D (code_4C750.c, func_800922E4), still a race state.
 * Bit 3 (set beside Expert's under a further check) and 0x20-0x80 (the options menu, func_i11)
 * aren't wins, so they're masked off. Named from the code only: no snapshot shows a won
 * cup (README).
 *
 * Positions: the decomp doesn't name them. Each slot's jet ski is D_80192690[slot]
 * (UnkStruct_80192690, 0x1718 bytes: func_80085EEC points D_801C3C50 at it, a ×0x1718 in the
 * compiled code). Its unk44 Vec3f is the world position: func_80080864 looks up the water height
 * at (unk44.x, unk44.z) and compares unk44.y with the water level. unk6C/unk74 is the facing on
 * the water: the same function looks 512 units ahead along (unk6C, unk74).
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
        /** RiderStruct.unk19C: the race clock, whole milliseconds */
        raceTimeMs: number;
    };
    /** D_801CB280 (s8 in the decomp, read as a byte): the save's flags, bits 0-2 the cups won (Normal, Hard, Expert) */
    saveFlags: number;
    /** every slot on the water (gRiders of them), slot 0 first; read only on the course */
    riders?: Wr64Rider[];
}

/** One slot's jet ski. */
export interface Wr64Rider {
    slot: number;
    /** D_801C3C60[slot].currentRider (RiderId) */
    riderId: number;
    /** D_80192690[slot].unk44: x, y (up), z */
    pos: [number, number, number];
    /** D_80192690[slot].unk6C and .unk74: the facing's x and z */
    facing: [number, number];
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

const onCourse = (raw: Pick<Wr64Raw, 'gameState'>) => RACE_STATES.has(raw.gameState) || RESULTS_STATES.has(raw.gameState);

/* Place against other riders (Championship, 2P VS), laps and the clock (not Stunt Mode, which
 * runs one and whose clock isn't checked, nor the warm-up) */
function raceCounters(raw: Wr64Raw, mode: ModeId): Record<string, number> {
    const counters: Record<string, number> = {};
    if (mode === 'championship' || mode === 'vs') counters.place = raw.rider.position + 1;
    if (mode !== 'warm_up' && mode !== 'stunt') {
        /* lapCount is 0 until the start line is first crossed, and the HUD draws lap 1 then. The game
         * never takes it past the total (func_8007687C adds a lap only while lapCount < the total), so
         * any other value, a hacked one too, is shown as the game holds it (decided 2026-12-17). */
        counters.lap = raw.rider.lap === 0 ? 1 : raw.rider.lap;
        counters.laps = raw.totalLaps;
        /* shown as the game holds it, past the 9'59"999 play clamps it to too (a hacked save; decided 2026-12-17) */
        counters.raceTime = raw.rider.raceTimeMs;
    }
    return counters;
}

/* the cups won, by difficulty: D_801CB280's bits 0-2, in gDifficulty's order */
const WON_BITS = DIFFICULTIES.map((d, i) => ({ flag: `won_${d.id}`, mask: 1 << i }));

/* The save is loaded by func_80091F50 (func_8007BE00) before the main loop runs any state, but
 * gGameState is still 0 then and the byte still zero, so until a state has run (0) and during
 * boot the wins are left out (not tracked), not read as unwon. */
const SAVE_NOT_LOADED: ReadonlySet<number> = new Set([C.GAME_STATE_0, C.GAME_STATE_BOOT_UP]);

function wonFlags(raw: Wr64Raw): Record<string, boolean> {
    if (SAVE_NOT_LOADED.has(raw.gameState)) return {};
    return Object.fromEntries(WON_BITS.map(w => [w.flag, (raw.saveFlags & w.mask) !== 0]));
}

/* the slot the game gives player 2 (D_800D48E0) */
const P2_SLOT = 1;
const DEG_PER_RAD = 180 / Math.PI;

/* World x/y/z, and the heading as the game's own angles run: θ faces along (sin θ, cos θ) in x/z,
 * as func_80071E70 turns a buoy's angle into its unk70/unk74. */
function placeOf(rider: Wr64Rider) {
    const [x, y, z] = rider.pos;
    return { x, y, z, headingDeg: Math.atan2(rider.facing[0], rider.facing[1]) * DEG_PER_RAD };
}

/* Another jet ski as a map actor: its rider's name, and "(P2)" for the other human in 2P VS. */
function riderActor(rider: Wr64Rider, mode: ModeId) {
    const name = RIDERS[rider.riderId]?.name ?? rawKeyName('rider', rider.riderId);
    return {
        id: `rider-${rider.slot}`,
        label: mode === 'vs' && rider.slot === P2_SLOT ? `${name} (P2)` : name,
        ...placeOf(rider),
    };
}

/* the player's rider on a course: an id past the four (a hacked save) is streamed raw
 * (table-key.ts) and the rest of the state shows (decided 2026-12-17) */
const riderItems = (riderId: number): string[] => [keyedItemId('rider', RIDERS[riderId]?.id, riderId)];

/** Raw values in, a GameState out (pure: the tests drive it). */
export function wr64State(raw: Wr64Raw, asOf: number): GameState {
    /* racing or not is the game state's to say; a course past the table (a hacked game's) is held
     * raw, `course-<n>`, and the race kept (HACKED-02) */
    const mode = onCourse(raw) ? modeOf(raw.gameMode, raw.course) : undefined;
    const riders = mode ? (raw.riders ?? []) : [];
    /* a slot that couldn't be read is missing, so player 1 is found by slot, not by order */
    const p1 = riders.find(r => r.slot === 0);
    const others = riders.filter(r => r.slot !== 0);
    return {
        phase: phaseOf(raw),
        provenance: { source: 'ram', asOf },
        locationId: mode ? (COURSES[raw.course]?.id ?? keyedItemId('course', undefined, raw.course)) : 'menus',
        ...(mode ? { variant: mode } : {}),
        /* the difficulty only means something in the Championship */
        /* one past the table (a hacked game's) is held raw, `difficulty-<n>` (HACKED-02) */
        ...(mode === 'championship' ? { difficulty: DIFFICULTIES[raw.difficulty]?.id ?? keyedItemId('difficulty', undefined, raw.difficulty) } : {}),
        position: p1 ? placeOf(p1) : null,
        ...(mode && raw.riders ? { enemies: others.map(r => riderActor(r, mode)) } : {}),
        /* the rider, on a course only: left out at the menus (not tracked) */
        ...(mode ? { inventory: riderItems(raw.rider.riderId) } : {}),
        objectives: {},
        flags: { ...wonFlags(raw), ...(mode ? { results: RESULTS_STATES.has(raw.gameState) } : {}) },
        counters: mode ? raceCounters(raw, mode) : {},
    };
}

const at = (address: number) => BigInt(address);
/* D_80192690 and D_801C3C60 have a slot for each of the four riders a race can hold */
const MAX_RIDERS = 4;
const JET_SKI = SIZES.UnkStruct_80192690;
const POS = O['UnkStruct_80192690.unk44'];
const FACING_X = O['UnkStruct_80192690.unk6C'];
const FACING_Z = O['UnkStruct_80192690.unk74'];
const RIDER_INFO = SIZES['struct UnkStruct_801C3C60'];
const RIDER_ID = O['struct UnkStruct_801C3C60.unk0.currentRider'];

/* Every slot on the water. A count outside 1-4 isn't a race the game sets up (func_8009345C copies
 * it from the menu's choice), so it reads as no riders, not as a guess at four. */
function readRiders(memory: GameMemory): Wr64Rider[] | undefined {
    const count = memory.read(at(S.gRiders), 4)?.readInt32BE(0);
    if (count === undefined || count < 1 || count > MAX_RIDERS) return undefined;
    const riders: Wr64Rider[] = [];
    for (let slot = 0; slot < count; slot++) {
        const ski = memory.read(at(S.D_80192690 + slot * JET_SKI), FACING_Z + 4);
        const info = memory.read(at(S.D_801C3C60 + slot * RIDER_INFO + RIDER_ID), 4);
        /* a slot that can't be read is left off, not guessed */
        if (!ski || !info) continue;
        riders.push({
            slot,
            riderId: info.readInt32BE(0),
            pos: [ski.readFloatBE(POS), ski.readFloatBE(POS + 4), ski.readFloatBE(POS + 8)],
            facing: [ski.readFloatBE(FACING_X), ski.readFloatBE(FACING_Z)],
        });
    }
    return riders;
}

function readRaw(memory: GameMemory): Wr64Raw | null {
    const word = (address: number) => memory.read(at(address), 4)?.readInt32BE(0) ?? null;
    const values = {
        gameState: word(S.gGameState),
        gameMode: word(S.gGameModes),
        difficulty: word(S.gDifficulty),
        course: word(S.gCourseID),
        pauseOption: memory.read(at(S.gCurrentPauseMenuOption), 2)?.readInt16BE(0) ?? null,
        totalLaps: word(S.D_801CE608 + O['Game_801CE608.lapCount']),
        saveFlags: memory.read(at(S.D_801CB280), 1)?.readUInt8(0) ?? null,
    };
    const p1 = memory.read(at(S.D_801C2938), SIZES.RiderStruct);
    const riderId = word(S.D_801C3C60 + O['struct UnkStruct_801C3C60.unk0.currentRider']);
    /* a half-read state is no state */
    if (!p1 || riderId === null || !isComplete(values)) return null;
    const riders = onCourse(values) ? readRiders(memory) : undefined;
    return {
        ...values,
        ...(riders ? { riders } : {}),
        rider: {
            lap: p1.readInt32BE(O['RiderStruct.lapCount']),
            position: p1.readInt32BE(O['RiderStruct.racePosition']),
            riderId,
            raceTimeMs: p1.readInt32BE(O['RiderStruct.unk19C']),
        },
    };
}

export const wr64Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'stats', 'chat_chips'],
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

import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './fzx-addresses.js';
import { CLASSES, COURSES, CUPS, MODES, PILOTS, SUPER_MACHINES } from './fzx-data.js';
import { isComplete } from './leads.js';

/*
 * F-Zero X, US (ROM header CFZE, version 0). The fzerox decompilation builds this ROM
 * byte-identical (md5 753437d0…); addresses, offsets and constants come from
 * tools/fzx-addresses.json through `gameslate-plugin addresses` (C89 probe, Racer's size checked
 * against the decomp's 0x3A8). gRacers is a linker-script symbol (symbol_addrs.txt), so the
 * generator reads it from there; Racer_UpdateRacePositions loads it as lui 0x802C / addiu 0x4920.
 * Player 1 is gRacers[0] (the HUD draws gRacers[playerIndex]).
 */

export const GAME_ID = 'f-zero-x';

/** What one poll reads. */
export interface FzxRaw {
    /** s32 gGameMode: GameMode in the low 5 bits, the microcode in the high ones; -1 at boot */
    gameMode: number;
    /** s16 gGameModeChangeState: GAMEMODE_UPDATE once a mode is running */
    changeState: number;
    /** s8 gTitleDemoState: the title's attract races */
    titleDemo: number;
    /** s8 gGamePaused */
    paused: number;
    /** s32 gDifficulty (Difficulty) */
    difficulty: number;
    /** s32 gTotalLapCount */
    totalLaps: number;
    /** s32 gCourseIndex (Courses) */
    course: number;
    /** s8 gCupNumDifficultiesCleared[Jack..Joker]: the hardest class won + 1, 0 for none */
    cupsCleared: number[];
    /** gRacers[0], player 1 */
    racer: {
        stateFlags: number;
        energy: number;
        maxEnergy: number;
        /** milliseconds (racer.c: frames × 50 / 3) */
        raceTimeMs: number;
        /** 0 until the start line is first crossed */
        lap: number;
        /** 1 is first */
        position: number;
        /** Character */
        character: number;
        /** CustomMachineType */
        customType: number;
    };
}

const MODE_VARIANTS: Readonly<Record<number, (typeof MODES)[number]['id']>> = {
    [C.GAMEMODE_GP_RACE]: 'grand_prix',
    [C.GAMEMODE_PRACTICE]: 'practice',
    [C.GAMEMODE_TIME_ATTACK]: 'time_attack',
    [C.GAMEMODE_DEATH_RACE]: 'death_race',
    [C.GAMEMODE_VS_2P]: 'vs',
    [C.GAMEMODE_VS_3P]: 'vs',
    [C.GAMEMODE_VS_4P]: 'vs',
};

const CUTSCENE_MODES: ReadonlySet<number> = new Set([
    C.GAMEMODE_GP_END_CS,
    C.GAMEMODE_SKIPPABLE_CREDITS,
    C.GAMEMODE_UNSKIPPABLE_CREDITS,
]);

const modeOf = (raw: FzxRaw) => raw.gameMode & C.GAMEMODE_MODE_MASK;

/** The course's id: the 24 cup courses by name, the generated and edit courses by number. */
export function courseId(course: number): string {
    const named = COURSES[course];
    if (named) return named.id;
    if (course >= C.COURSE_X_1 && course <= C.COURSE_X_6) return `x-cup-${course - C.COURSE_X_1 + 1}`;
    if (course >= C.COURSE_EDIT_1 && course <= C.COURSE_EDIT_6) return `edit-course-${course - C.COURSE_EDIT_1 + 1}`;
    if (course === C.COURSE_DEATH_RACE) return 'death-race';
    return `course-${course}`;
}

/* Player 1 is through the line (results) or out of the race (retired, crashed). */
const raceOver = (flags: number) =>
    (flags & (C.RACER_STATE_FINISHED | C.RACER_STATE_RETIRED | C.RACER_STATE_CRASHED)) !== 0;

function phaseOf(raw: FzxRaw): GameState['phase'] {
    if (raw.gameMode < 0 || raw.changeState !== C.GAMEMODE_UPDATE) return 'loading';
    /* the attract races run in the race modes with this set (game.c) */
    if (raw.titleDemo !== C.TITLE_DEMO_INACTIVE) return 'title';
    const mode = modeOf(raw);
    if (mode === C.GAMEMODE_TITLE) return 'title';
    if (CUTSCENE_MODES.has(mode)) return 'cutscene';
    if (MODE_VARIANTS[mode] === undefined) return 'menu';
    if (raw.paused) return 'paused';
    /* the results screen: GameState has no results phase, so it reads as a menu over the course */
    return raceOver(raw.racer.stateFlags) ? 'menu' : 'in_stage';
}

/** The machine player 1 drives: a super machine replaces the pilot's own. */
export function machineId(character: number, customType: number): string | undefined {
    const superMachine = SUPER_MACHINES[customType - C.CUSTOM_MACHINE_SUPER_FALCON];
    if (customType >= C.CUSTOM_MACHINE_SUPER_FALCON && superMachine) return superMachine.id;
    return PILOTS[character]?.id;
}

/* Place, lap, energy and time while a race runs (or shows its results). */
function raceCounters(raw: FzxRaw, variant: string): Record<string, number> {
    const r = raw.racer;
    /* Death Race has no laps: its HUD draws none and the lap count wraps (racer.c) */
    const laps: Record<string, number> =
        variant === 'death_race' ? {} : { lap: Math.max(1, Math.min(raw.totalLaps, r.lap)), laps: raw.totalLaps };
    return {
        place: r.position,
        ...laps,
        energy: Math.round(r.energy),
        maxEnergy: Math.round(r.maxEnergy),
        raceTime: r.raceTimeMs / 1000,
    };
}

const cupCounters = (cupsCleared: readonly number[]) =>
    Object.fromEntries(CUPS.map((cup, i) => [`cleared_${cup.id}`, cupsCleared[i] ?? 0]));

/** Raw values in, a GameState out (pure: the tests drive it). */
export function fzxState(raw: FzxRaw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const variant = phase === 'title' || phase === 'loading' ? undefined : MODE_VARIANTS[modeOf(raw)];
    const pilot = PILOTS[raw.racer.character]?.id;
    const machine = machineId(raw.racer.character, raw.racer.customType);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: variant ? courseId(raw.course) : 'menus',
        ...(variant ? { variant } : {}),
        /* the class only means something in the Grand Prix */
        ...(variant === 'grand_prix' ? { difficulty: CLASSES[raw.difficulty]?.id } : {}),
        position: null,
        inventory: variant
            ? [...(pilot ? [`pilot_${pilot}`] : []), ...(machine ? [`machine_${machine}`] : [])]
            : [],
        objectives: {},
        flags: variant
            ? {
                  finished: (raw.racer.stateFlags & C.RACER_STATE_FINISHED) !== 0,
                  retired: (raw.racer.stateFlags & (C.RACER_STATE_RETIRED | C.RACER_STATE_CRASHED)) !== 0,
              }
            : {},
        counters: {
            ...(variant ? raceCounters(raw, variant) : {}),
            ...cupCounters(raw.cupsCleared),
        },
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): FzxRaw | null {
    const word = (address: number) => memory.read(at(address), 4)?.readInt32BE(0) ?? null;
    const values = {
        gameMode: word(S.gGameMode),
        changeState: memory.read(at(S.gGameModeChangeState), 2)?.readInt16BE(0) ?? null,
        titleDemo: memory.read(at(S.gTitleDemoState), 1)?.readInt8(0) ?? null,
        paused: memory.read(at(S.gGamePaused), 1)?.readInt8(0) ?? null,
        difficulty: word(S.gDifficulty),
        totalLaps: word(S.gTotalLapCount),
        course: word(S.gCourseIndex),
    };
    const cleared = memory.read(at(S.gCupNumDifficultiesCleared), CUPS.length);
    const racer = memory.read(at(S.gRacers), SIZES.Racer);
    /* a half-read state is no state */
    if (!cleared || !racer || !isComplete(values)) return null;
    return {
        ...values,
        cupsCleared: CUPS.map((_, i) => cleared.readInt8(i)),
        racer: {
            stateFlags: racer.readInt32BE(O['Racer.stateFlags']),
            energy: racer.readFloatBE(O['Racer.energy']),
            maxEnergy: racer.readFloatBE(O['Racer.maxEnergy']),
            raceTimeMs: racer.readInt32BE(O['Racer.raceTime']),
            lap: racer.readInt16BE(O['Racer.lap']),
            position: racer.readInt32BE(O['Racer.position']),
            character: racer.readInt8(O['Racer.character']),
            customType: racer.readInt8(O['Racer.customType']),
        },
    };
}

export const fzxSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'objectives', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['CFZE.0', { region: 'fzx-us (decomp, matching md5)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? fzxState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};

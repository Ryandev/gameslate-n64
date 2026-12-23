import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { CLASSES, COURSES, CUPS, PILOTS, SUPER_MACHINES } from './data.js';
import type { MODES } from './data.js';
import type { Vec3 } from '../topdown.js';
import { isComplete } from '../leads.js';
import { keyedItemId, rawKeyName } from '../table-key.js';
import { loadedRecords, recordCounters, recordFlags, type FzxRecord } from './records.js';

/*
 * F-Zero X, US (ROM header CFZE, version 0). The fzerox decompilation builds this ROM
 * byte-identical (md5 753437d0…); addresses, offsets and constants come from
 * tools/fzx-addresses.json through `gameslate-plugin addresses` (C89 probe, Racer's size checked
 * against the decomp's 0x3A8). gRacers is a linker-script symbol (symbol_addrs.txt), so the
 * generator reads it from there; Racer_UpdateRacePositions loads it as lui 0x802C / addiu 0x4920.
 * Player 1 is gRacers[0] (the HUD draws gRacers[playerIndex]). A machine's world position is
 * segmentPositionInfo.pos (what the audio places it by against the camera's eye, audio external.c)
 * and its heading trueBasis.x, the forward vector (fzx_math.h Mtx3F); the racers in the race are
 * gRacers[0 .. gTotalRacers), the first gNumPlayers of them people (racer.c).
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
        /** segmentPositionInfo.pos: world x, y, z */
        pos: Vec3;
        /** trueBasis.x: the unit vector the machine faces */
        forward: Vec3;
    };
    /** gNumPlayers */
    players: number;
    /** gRacers[1 .. gTotalRacers) */
    rivals: FzxRival[];
    /** gCourseInfos[0..23]'s Time Attack records, once the save has loaded */
    records?: readonly FzxRecord[];
}

/** Another machine in the race. */
export interface FzxRival {
    /** its gRacers index */
    slot: number;
    /** Character */
    character: number;
    stateFlags: number;
    pos: Vec3;
    forward: Vec3;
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

/* The lap the HUD draws. In play the game holds 0 before the line is first crossed and
 * gTotalLapCount + 1 once the last lap is done (racer.c's lap++ up to gTotalLapCount + 1), and the
 * HUD draws those as lap 1 and the last lap. Any other value, a hacked one past the total too, is
 * shown as the game holds it (decided 2026-12-17). */
function shownLap(lap: number, totalLaps: number): number {
    if (lap === 0) return 1;
    return lap === totalLaps + 1 ? totalLaps : lap;
}

/* Place, lap, energy and time while a race runs (or shows its results). */
function raceCounters(raw: FzxRaw, variant: string): Record<string, number> {
    const r = raw.racer;
    /* Death Race has no laps: its HUD draws none and the lap count wraps (racer.c) */
    const laps: Record<string, number> = variant === 'death_race' ? {} : { lap: shownLap(r.lap, raw.totalLaps), laps: raw.totalLaps };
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

/*
 * Clockwise from up the course map, which draws world x right and z down: facing -z is 0°, +x 90°.
 */
export const headingOf = ([x, , z]: Vec3) => (Math.atan2(x, -z) * 180) / Math.PI;

const positionOf = (pos: Vec3, forward: Vec3) => ({ x: pos[0], y: pos[1], z: pos[2], headingDeg: headingOf(forward) });

/* A destroyed or retired machine has left the race: where it was is no longer anywhere. */
const outOfRace = (flags: number) => (flags & (C.RACER_STATE_RETIRED | C.RACER_STATE_CRASHED)) !== 0;

/* Another machine as a map actor: the pilot's name, and "(P2)" for another person in VS. */
function rivalActor(rival: FzxRival, players: number) {
    const name = PILOTS[rival.character]?.name ?? rawKeyName('pilot', rival.character);
    return {
        id: `racer-${rival.slot}`,
        label: rival.slot < players ? `${name} (P${rival.slot + 1})` : name,
        ...positionOf(rival.pos, rival.forward),
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function fzxState(raw: FzxRaw, asOf: number): GameState {
    const phase = phaseOf(raw);
    const variant = phase === 'title' || phase === 'loading' ? undefined : MODE_VARIANTS[modeOf(raw)];
    /* a character past the pilots (a hacked save) is streamed raw (table-key.ts); its own machine,
     * keyed by the same value, has no name to add (decided 2026-12-17) */
    const pilot = keyedItemId('pilot', PILOTS[raw.racer.character]?.id, raw.racer.character);
    const machine = machineId(raw.racer.character, raw.racer.customType);
    return {
        phase,
        provenance: { source: 'ram', asOf },
        locationId: variant ? courseId(raw.course) : 'menus',
        ...(variant ? { variant } : {}),
        /* the class only means something in the Grand Prix */
        /* a class past the four (a hacked game's) is held raw, `class-<n>` (HACKED-02) */
        ...(variant === 'grand_prix' ? { difficulty: CLASSES[raw.difficulty]?.id ?? keyedItemId('class', undefined, raw.difficulty) } : {}),
        position: variant ? positionOf(raw.racer.pos, raw.racer.forward) : null,
        ...(variant
            ? { enemies: raw.rivals.filter(r => !outOfRace(r.stateFlags)).map(r => rivalActor(r, raw.players)) }
            : {}),
        /* the racer's pilot and machine, read in a race only: left out at the menus (not tracked) */
        ...(variant ? { inventory: [pilot, ...(machine ? [`machine_${machine}`] : [])] } : {}),
        objectives: {},
        flags: {
            ...recordFlags(raw.records),
            ...(variant
                ? {
                      finished: (raw.racer.stateFlags & C.RACER_STATE_FINISHED) !== 0,
                      retired: (raw.racer.stateFlags & (C.RACER_STATE_RETIRED | C.RACER_STATE_CRASHED)) !== 0,
                  }
                : {}),
        },
        counters: {
            ...(variant ? raceCounters(raw, variant) : {}),
            ...cupCounters(raw.cupsCleared),
            ...recordCounters(raw.records),
        },
    };
}

const at = (address: number) => BigInt(address);

interface RacerBytes {
    readFloatBE(offset: number): number;
}

const vec3 = (b: RacerBytes, offset: number): Vec3 => [b.readFloatBE(offset), b.readFloatBE(offset + 4), b.readFloatBE(offset + 8)];

/* gRacers[1 .. gTotalRacers) while a race runs; a machine that can't be read is left off */
function readRivals(memory: GameMemory, totalRacers: number): FzxRival[] {
    const rivals: FzxRival[] = [];
    for (let slot = 1; slot < Math.min(totalRacers, C.TOTAL_RACER_COUNT); slot++) {
        const r = memory.read(at(S.gRacers + slot * SIZES.Racer), SIZES.Racer);
        if (!r) continue;
        rivals.push({
            slot,
            character: r.readInt8(O['Racer.character']),
            stateFlags: r.readInt32BE(O['Racer.stateFlags']),
            pos: vec3(r, O['Racer.segmentPositionInfo.pos']),
            forward: vec3(r, O['Racer.trueBasis.x']),
        });
    }
    return rivals;
}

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
        players: word(S.gNumPlayers),
        totalRacers: word(S.gTotalRacers),
    };
    const cleared = memory.read(at(S.gCupNumDifficultiesCleared), CUPS.length);
    const racer = memory.read(at(S.gRacers), SIZES.Racer);
    const courses = memory.read(at(S.gCourseInfos), SIZES.CourseInfo * COURSES.length);
    /* a half-read state is no state */
    if (!cleared || !racer || !courses || !isComplete(values)) return null;
    const records = loadedRecords(
        COURSES.map((_, i) => ({
            raceMs: courses.readInt32BE(i * SIZES.CourseInfo + O['CourseInfo.timeRecord']),
            lapMs: courses.readInt32BE(i * SIZES.CourseInfo + O['CourseInfo.bestTime']),
        })),
    );
    const { totalRacers, ...rest } = values;
    const racing = MODE_VARIANTS[values.gameMode & C.GAMEMODE_MODE_MASK] !== undefined;
    return {
        ...rest,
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
            pos: vec3(racer, O['Racer.segmentPositionInfo.pos']),
            forward: vec3(racer, O['Racer.trueBasis.x']),
        },
        rivals: racing ? readRivals(memory, totalRacers) : [],
        ...(records ? { records } : {}),
    };
}

export const fzxSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'map_2d', 'inventory', 'objectives', 'stats', 'chat_chips'],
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

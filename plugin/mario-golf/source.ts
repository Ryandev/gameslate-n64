import type { Bytes, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { COURSES, courseRecordIndex, GAME_ID, GOLFERS, MODES } from './data.js';

/*
 * Mario Golf, US (ROM header NMFE, version 0). The monde-lointain/mariogolf64 decomp builds this ROM
 * (sha1 e2c4e7a9… once padded to 32 MB with 0xFF, as the cart dumps are 24 MB); addresses, offsets and
 * constants come from tools/mg64-addresses.json through `gameslate-plugin addresses`, and all four
 * globals sit in the main segment, so they are fixed. g_GameState is the round: its mode, course, hole
 * and whose turn it is; g_Players[currentPlayerIndex] is the golfer on the tee; the hole's par is the
 * course record's (g_CourseRecords), which the game keeps in RAM, so no table is copied here.
 */

export { GAME_ID } from './data.js';

/** One golfer of the round. */
export interface MgPlayer {
    character: number;
    isComputer: boolean;
    /** on the current hole */
    strokes: number;
}

/** The round in play, read only once the scene says one is. */
export interface MgRound {
    courseIndex: number;
    /** the hole being played, from 0, as its course record numbers it (Ring Shot's stage mapped
     * through f_RingShotHoles, as GetHoleRecordIndex does); null on the driving range, which has none */
    hole: number | null;
    /** that hole's par, from its course record; null on the driving range */
    par: number | null;
    playerCount: number;
    currentPlayer: number;
    /** g_Players[0 .. playerCount) */
    players: MgPlayer[];
}

/** What one poll reads. */
export interface MgRaw {
    /** g_Scene (enum Scene) */
    scene: number;
    /** GameState.gameMode (enum GameMode) */
    gameMode: number;
    round?: MgRound;
}

const ROUND_SCENES: ReadonlySet<number> = new Set([C.SCENE_PLAY_HOLE, C.SCENE_PLAY_ROUND, C.SCENE_PLAY_BEST_SHOT_REPLAY]);
const TITLE_SCENES: ReadonlySet<number> = new Set([C.SCENE_BOOT_LOGOS, C.SCENE_OPENING, C.SCENE_CONFIRM_WAIT, C.SCENE_TITLE_SCREEN]);
const MENU_SCENES: ReadonlySet<number> = new Set([C.SCENE_MENU, C.SCENE_TRANSMIT]);

const MODE_VARIANT = new Map<number, string>(MODES.map(m => [m.mode, m.id]));

function phaseOf(scene: number, gameMode: number): GameState['phase'] {
    if (scene === C.SCENE_SWAPPING_MODULES) return 'loading';
    if (TITLE_SCENES.has(scene)) return 'title';
    if (MENU_SCENES.has(scene)) return 'menu';
    if (scene === C.SCENE_STAFF_ROLL) return 'cutscene';
    /* the debug menu's editor scenes: a retail game never enters them */
    if (!ROUND_SCENES.has(scene)) throw new Error(`Mario Golf is in scene ${scene}, which isn't a scene the game plays`);
    /* the title's own hole plays behind the title (SetUpTitleHole) */
    if (gameMode === C.GAME_MODE_TITLE_HOLE) return 'title';
    if (gameMode === C.GAME_MODE_RECORD_REPLAY || scene === C.SCENE_PLAY_BEST_SHOT_REPLAY) return 'cutscene';
    return 'in_stage';
}

export function courseId(courseIndex: number): string {
    const course = COURSES[courseIndex];
    if (!course) throw new Error(`Mario Golf has no course ${courseIndex}`);
    return course.id;
}

export function golferId(character: number): string {
    const golfer = GOLFERS[character];
    if (!golfer) throw new Error(`Mario Golf has no golfer ${character}`);
    return golfer.id;
}

const base = (asOf: number): Omit<GameState, 'phase' | 'locationId'> => ({
    provenance: { source: 'ram', asOf },
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    counters: {},
});

/* the round in play: its course, hole, par and the golfer whose turn it is */
function roundState(gameMode: number, round: MgRound, asOf: number): GameState {
    const variant = MODE_VARIANT.get(gameMode);
    if (variant === undefined) throw new Error(`Mario Golf is playing mode ${gameMode}, which isn't a mode`);
    const golfer = round.players[round.currentPlayer];
    if (!golfer) throw new Error(`Mario Golf's turn is player ${round.currentPlayer} of ${round.players.length}`);
    return {
        ...base(asOf),
        phase: 'in_stage',
        locationId: courseId(round.courseIndex),
        variant,
        inventory: [`golfer_${golferId(golfer.character)}`],
        flags: { cpuTurn: golfer.isComputer },
        counters: {
            ...(round.hole !== null && round.par !== null ? { hole: round.hole + 1, par: round.par } : {}),
            strokes: golfer.strokes,
            players: round.playerCount,
        },
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function mgState(raw: MgRaw, asOf: number): GameState {
    const phase = phaseOf(raw.scene, raw.gameMode);
    if (phase !== 'in_stage') return { ...base(asOf), phase, locationId: 'menus' };
    if (!raw.round) throw new Error(`Mario Golf is in round scene ${raw.scene} but its round wasn't read`);
    return roundState(raw.gameMode, raw.round, asOf);
}

function readPlayers(memory: GameMemory, count: number): MgPlayer[] | null {
    if (count < 1 || count > C.PLAYER_COUNT_MAX) throw new Error(`Mario Golf has ${count} players, outside the 1 to ${C.PLAYER_COUNT_MAX} a round holds`);
    const bytes = memory.read(BigInt(S.g_Players), SIZES.Player * C.PLAYER_COUNT_MAX);
    if (!bytes) return null;
    return Array.from({ length: count }, (_, i) => {
        const at = i * SIZES.Player;
        return {
            character: bytes.readInt8(at + O['Player.characterIndex']),
            isComputer: bytes.readInt8(at + O['Player.isComputer']) !== 0,
            strokes: bytes.readInt8(at + O['Player.strokeCount']),
        };
    });
}

interface HolePlace {
    record: number;
    hole: number;
}

/* Ring Shot's stage → the course record and hole it plays, from the game's own table in RAM */
function readRingShotHole(memory: GameMemory, courseIndex: number, stage: number): HolePlace | null {
    if (courseIndex < 0 || courseIndex >= C.RING_SHOT_COURSE_COUNT || stage < 0 || stage >= C.RING_SHOT_HOLE_COUNT)
        throw new Error(`Mario Golf is on Ring Shot course ${courseIndex}, stage ${stage + 1}, outside its ${C.RING_SHOT_COURSE_COUNT} × ${C.RING_SHOT_HOLE_COUNT}`);
    const at = S.f_RingShotHoles + (courseIndex * C.RING_SHOT_HOLE_COUNT + stage) * SIZES.RingShotHole;
    const bytes = memory.read(BigInt(at), SIZES.RingShotHole);
    if (!bytes) return null;
    return { record: bytes.readUInt8(O['RingShotHole.courseRecordIndex']), hole: bytes.readUInt8(O['RingShotHole.holeIndex']) };
}

/* where the hole's record is, as GetCourseRecordIndex and GetHoleRecordIndex find it */
function readHolePlace(memory: GameMemory, gameMode: number, courseIndex: number, holeIndex: number): HolePlace | null {
    if (gameMode === C.GAME_MODE_RING_SHOT) return readRingShotHole(memory, courseIndex, holeIndex);
    return { record: courseRecordIndex(courseIndex), hole: holeIndex };
}

/* the par of a course record's hole */
function readPar(memory: GameMemory, place: HolePlace): number | null {
    if (place.record < 0 || place.record >= C.COURSE_RECORD_COUNT) throw new Error(`Mario Golf has no course record ${place.record}`);
    if (place.hole < 0 || place.hole >= C.COURSE_HOLE_COUNT) throw new Error(`Mario Golf is on hole ${place.hole + 1} of ${C.COURSE_HOLE_COUNT}`);
    const at = S.g_CourseRecords + place.record * SIZES.CourseRecord + O['CourseRecord.holes'] + place.hole * SIZES.HoleRecord + O['HoleRecord.par'];
    return memory.read(BigInt(at), 1)?.readInt8(0) ?? null;
}

function readRound(memory: GameMemory, g: Bytes, gameMode: number): MgRound | null {
    const word = (name: 'courseIndex' | 'holeIndex' | 'playerCount' | 'currentPlayerIndex') => g.readInt32BE(O[`GameState.${name}`]);
    const courseIndex = word('courseIndex');
    const playerCount = word('playerCount');
    const players = readPlayers(memory, playerCount);
    if (!players) return null;
    const round = { courseIndex, playerCount, currentPlayer: word('currentPlayerIndex'), players };
    if (courseIndex >= C.DRIVING_RANGE_COURSE_INDEX) return { ...round, hole: null, par: null };
    const place = readHolePlace(memory, gameMode, courseIndex, word('holeIndex'));
    const par = place && readPar(memory, place);
    if (!place || par === null) return null;
    return { ...round, hole: place.hole, par };
}

/* the scene and mode first: the round's fields are only read, and checked, once a round is in play,
 * as the menus step GameState.holeIndex past the ends before wrapping it (course_select.c) */
function readRaw(memory: GameMemory): MgRaw | null {
    const scene = memory.read(BigInt(S.g_Scene), 4)?.readInt32BE(0);
    const g = memory.read(BigInt(S.g_GameState), SIZES.GameState);
    if (scene === undefined || !g) return null;
    const gameMode = g.readInt32BE(O['GameState.gameMode']);
    if (phaseOf(scene, gameMode) !== 'in_stage') return { scene, gameMode };
    const round = readRound(memory, g, gameMode);
    return round ? { scene, gameMode, round } : null;
}

export const mgSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'inventory', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NMFE.0', { region: 'mg64-us (decomp, matching sha1 once padded)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? mgState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};

import type { GameState } from '@gameslate/sdk';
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

/** What one poll reads. */
export interface MgRaw {
    /** g_Scene (enum Scene) */
    scene: number;
    /** GameState.gameMode (enum GameMode) */
    gameMode: number;
    courseIndex: number;
    /** from 0 */
    holeIndex: number;
    playerCount: number;
    currentPlayer: number;
    /** g_Players[0 .. playerCount) */
    players: MgPlayer[];
    /** the current hole's par, from its course record */
    par: number;
}

const ROUND_SCENES: ReadonlySet<number> = new Set([C.SCENE_PLAY_HOLE, C.SCENE_PLAY_ROUND, C.SCENE_PLAY_BEST_SHOT_REPLAY]);
const TITLE_SCENES: ReadonlySet<number> = new Set([C.SCENE_BOOT_LOGOS, C.SCENE_OPENING, C.SCENE_CONFIRM_WAIT, C.SCENE_TITLE_SCREEN]);
const MENU_SCENES: ReadonlySet<number> = new Set([C.SCENE_MENU, C.SCENE_TRANSMIT]);

const MODE_VARIANT = new Map<number, string>(MODES.map(m => [m.mode, m.id]));

function phaseOf(raw: MgRaw): GameState['phase'] {
    if (raw.scene === C.SCENE_SWAPPING_MODULES) return 'loading';
    if (TITLE_SCENES.has(raw.scene)) return 'title';
    if (MENU_SCENES.has(raw.scene)) return 'menu';
    if (raw.scene === C.SCENE_STAFF_ROLL) return 'cutscene';
    /* the debug menu's editor scenes: a retail game never enters them */
    if (!ROUND_SCENES.has(raw.scene)) throw new Error(`Mario Golf is in scene ${raw.scene}, which isn't a scene the game plays`);
    /* the title's own hole plays behind the title (SetUpTitleHole) */
    if (raw.gameMode === C.GAME_MODE_TITLE_HOLE) return 'title';
    if (raw.gameMode === C.GAME_MODE_RECORD_REPLAY || raw.scene === C.SCENE_PLAY_BEST_SHOT_REPLAY) return 'cutscene';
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
function roundState(raw: MgRaw, asOf: number): GameState {
    const variant = MODE_VARIANT.get(raw.gameMode);
    if (variant === undefined) throw new Error(`Mario Golf is playing mode ${raw.gameMode}, which isn't a mode`);
    const golfer = raw.players[raw.currentPlayer];
    if (!golfer) throw new Error(`Mario Golf's turn is player ${raw.currentPlayer} of ${raw.players.length}`);
    return {
        ...base(asOf),
        phase: 'in_stage',
        locationId: courseId(raw.courseIndex),
        variant,
        inventory: [`golfer_${golferId(golfer.character)}`],
        flags: { cpuTurn: golfer.isComputer },
        counters: {
            hole: raw.holeIndex + 1,
            par: raw.par,
            strokes: golfer.strokes,
            players: raw.playerCount,
        },
    };
}

/** Raw values in, a GameState out (pure: the tests drive it). */
export function mgState(raw: MgRaw, asOf: number): GameState {
    const phase = phaseOf(raw);
    if (phase === 'in_stage') return roundState(raw, asOf);
    return { ...base(asOf), phase, locationId: 'menus' };
}

function readPlayers(memory: GameMemory, count: number): MgPlayer[] | null {
    if (count < 0 || count > C.PLAYER_COUNT_MAX) throw new Error(`Mario Golf has ${count} players, past the ${C.PLAYER_COUNT_MAX} there can be`);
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

/* the par of a course's hole, from its course record */
function readPar(memory: GameMemory, courseIndex: number, holeIndex: number): number | null {
    if (holeIndex < 0 || holeIndex >= C.COURSE_HOLE_COUNT) throw new Error(`Mario Golf is on hole ${holeIndex + 1} of ${C.COURSE_HOLE_COUNT}`);
    const record = S.g_CourseRecords + courseRecordIndex(courseIndex) * SIZES.CourseRecord;
    return memory.read(BigInt(record + O['CourseRecord.holes'] + holeIndex * SIZES.HoleRecord + O['HoleRecord.par']), 1)?.readInt8(0) ?? null;
}

function readRaw(memory: GameMemory): MgRaw | null {
    const scene = memory.read(BigInt(S.g_Scene), 4)?.readInt32BE(0);
    const g = memory.read(BigInt(S.g_GameState), SIZES.GameState);
    if (scene === undefined || !g) return null;
    const word = (name: 'gameMode' | 'courseIndex' | 'holeIndex' | 'playerCount' | 'currentPlayerIndex') => g.readInt32BE(O[`GameState.${name}`]);
    const courseIndex = word('courseIndex');
    const holeIndex = word('holeIndex');
    const playerCount = word('playerCount');
    const players = readPlayers(memory, playerCount);
    const par = readPar(memory, courseIndex, holeIndex);
    if (!players || par === null) return null;
    return {
        scene,
        gameMode: word('gameMode'),
        courseIndex,
        holeIndex,
        playerCount,
        currentPlayer: word('currentPlayerIndex'),
        players,
        par,
    };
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

/*! Derived from monde-lointain/mariogolf64 (MIT, Copyright (c) 2023 monde-lointain); see THIRD_PARTY_NOTICES.md */
import type { Bytes, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { COURSES, courseRecordIndex, GAME_ID, GOLFERS, holeStrokesId, MODES, RAW_CLUB_INDEX, RAW_CLUB_SLOT, RAW_COURSE_INDEX, RAW_HOLE_INDEX } from './data.js';
import type { Vec3 } from './hole.js';
import { worldOf } from './map.js';
import { keyedItemId, rawKeyName } from '../table-key.js';

/*
 * Mario Golf, US (ROM header NMFE, version 0). The monde-lointain/mariogolf64 decomp builds this ROM
 * (sha1 e2c4e7a9… once padded to 32 MB with 0xFF, as the cart dumps are 24 MB); addresses, offsets and
 * constants come from tools/mg64-addresses.json through `gameslate-plugin addresses`, and all four
 * globals sit in the main segment, so they are fixed. g_GameState is the round: its mode, course, hole
 * and whose turn it is; g_Players[currentPlayerIndex] is the golfer on the tee; the hole's par is the
 * course record's (g_CourseRecords), which the game keeps in RAM, so no table is copied here.
 * On the map (assets.ts draws each hole), each golfer's ball is Player.ballPosition, in course units;
 * the golfer whose turn it is takes the heading of the shot they are setting up (g_CurrentShot). The
 * cup the round plays is one of the hole's cup positions, which the map pins: the counter cupPosition
 * names it (from g_HoleSetup.nextCupIndex), and the pack hides the other pins.
 * The score card is Player.holes, the strokes the golfer finished each hole in, over the holes the round
 * has played (as DrawScoresPage shows them); the shot's club, lie and the hole's wind are the HUD's.
 */

export { GAME_ID } from './data.js';

/*
 * The wind a round holds: the loader's is (rand() & RANDOM_WIND_STEP_MASK) × 10000 (hole_loader.c), at most
 * 630000, and Training's pause menu clamps it to 0..0x99CF0 (pause_menu.c). Strokes stop at 99 (turn.c) and
 * a hole ends at par × 3. None of these bound what is shown: a hacked round's strokes, card or wind is shown
 * as the game holds it (fail-loud.md, "The game's own value", decided 2026-12-17).
 */
/* round_hud.c: the HUD shows (windSpeed × 3600) / 104857600 metres */
const WIND_SPEED_TO_METERS_SCALE = 3600;
const WIND_SPEED_TO_METERS_DIVISOR = 104857600;
/* the modes whose Player.holes are strokes: match play adds handicaps, and skins and club slots keep skins there */
const SCORE_CARD_MODES: ReadonlySet<number> = new Set([
    C.GAME_MODE_STROKE,
    C.GAME_MODE_UNLISTED_STROKE,
    C.GAME_MODE_UNRECORDED_STROKE,
    C.GAME_MODE_TOURNAMENT,
    C.GAME_MODE_SPEED_GOLF,
]);

/** enum HoleStatus (round/player.h) */
export type HoleStatus = typeof C.HOLE_STATUS_PLAYING | typeof C.HOLE_STATUS_HOLED_OUT | typeof C.HOLE_STATUS_NEWLY_OUT | typeof C.HOLE_STATUS_OUT;
const HOLE_STATUSES: readonly HoleStatus[] = [C.HOLE_STATUS_PLAYING, C.HOLE_STATUS_HOLED_OUT, C.HOLE_STATUS_NEWLY_OUT, C.HOLE_STATUS_OUT];
/* holed out, or put out (newly or already): the ball has left the hole */
const DONE_WITH_HOLE: ReadonlySet<HoleStatus> = new Set([C.HOLE_STATUS_HOLED_OUT, C.HOLE_STATUS_NEWLY_OUT, C.HOLE_STATUS_OUT]);

function holeStatusOf(value: number): HoleStatus {
    const status = HOLE_STATUSES.find(s => s === value);
    if (status === undefined) throw new Error(`Mario Golf's golfer has hole status ${value}, which isn't a HoleStatus`);
    return status;
}

/** One golfer of the round. */
export interface MgPlayer {
    character: number;
    isComputer: boolean;
    /** on the current hole */
    strokes: number;
    /** Player.holes[].strokeCount, by the course's hole (index 0 is the 1st) */
    holes: number[];
    /** Player.ballSurface (enum Surface) */
    lie: number;
    /** Player.ballPosition: where the ball lies, in course units (y grows downward) */
    ball: Vec3;
    holeStatus: HoleStatus;
}

/** g_CurrentShot: the shot the golfer whose turn it is sets up. */
export interface MgShot {
    player: number;
    /** a binary angle: the shot heads along (cos, sin) of it in course x/z */
    heading: number;
    /** the bag slot of the club it is set up with (Player.clubs) */
    clubSlot: number;
}

/** A hole of a course record being played. */
export interface MgCourseHole {
    kind: 'hole';
    /** from 0, as its course record numbers it (Ring Shot's stage mapped through f_RingShotHoles, as
     * GetHoleRecordIndex does) */
    index: number;
    /** that hole's par, from its course record */
    par: number;
    /** every hole's par on the course record, for the score card */
    pars: number[];
    /** the slot of the hole's cup positions the round plays (HolePoints.cupPositions, from 0); null
     * when nextCupIndex is past the slots */
    cupSlot: number | null;
    /** past its last hole: HOLE_END steps holeIndex on past it before the round's scene ends, and
     * `index` stays the last one played */
    finished: boolean;
}

/**
 * Where the round is: a course record's hole; the driving range, which has none; or the key past the
 * game's tables, a hacked save's, held raw: a hole (holeIndex, a Ring Shot stage, or the hole its
 * table maps the stage to) or a course (a Ring Shot course, or the course record its table maps to).
 * The fields the hole decides (its par, the card, the cup, the map's room) are then left out (HACKED-02).
 */
export type MgHoleOffTable = { kind: 'off-table'; key: 'hole' | 'course'; value: number };
export type MgHole = MgCourseHole | { kind: 'driving-range' } | MgHoleOffTable;
/** a bag slot (CurrentShot.clubSlot) or club index (Player.clubs) past the game's tables, as held */
export type MgClubOffTable = { key: 'slot' | 'index'; value: number };

/** The round in play, read only once the scene says one is. */
export interface MgRound {
    courseIndex: number;
    hole: MgHole;
    /** the round's first hole, from 0: the 10th when it plays the back nine (GetFirstHoleIndex) */
    firstHole: number;
    /** g_HoleSetup.conditions.windSpeed, fixed point */
    windSpeed: number;
    /** the ClubType of the club the shot is set up with, as held (past the types the decomp names
     * too), or the bag slot or club index that is past the game's tables, raw; null until the shot is the golfer's */
    club: number | MgClubOffTable | null;
    playerCount: number;
    currentPlayer: number;
    /** g_Players[0 .. playerCount) */
    players: MgPlayer[];
    shot: MgShot;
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

/* a character past the golfers (a hacked game's) is held raw, named by its number (HACKED-02) */
const golferItemId = (character: number): string => keyedItemId('golfer', GOLFERS[character]?.id, character);
const golferName = (character: number): string => GOLFERS[character]?.name ?? rawKeyName('golfer', character);

const base = (asOf: number): Omit<GameState, 'phase' | 'locationId'> => ({
    provenance: { source: 'ram', asOf },
    position: null,
    objectives: {},
    flags: {},
    counters: {},
});

/* GetHoleRecordIndex: the driving range plays its record's one hole, 0 */
const DRIVING_RANGE_HOLE = 0;
const DEGREES_PER_BINARY_ANGLE = 360 / C.BINARY_ANGLE_TURN;

const placeOf = (p: Vec3, roomId: number) => {
    const [x, y, z] = worldOf(p);
    return { x, y, z, roomId };
};

/*
 * The golfer whose turn it is, with their shot's heading once StartPlayerShot has set it up for them
 * (until then the shot is the last golfer's, and they show as a ball like the rest: a position needs a
 * heading, and the game holds none for them yet), and every other golfer still playing the hole as a
 * ball (one done with the hole has holed out or been put out).
 */
function roundActors(round: MgRound, golfer: MgPlayer): Pick<GameState, 'position' | 'enemies'> {
    if (round.hole.kind === 'off-table') return { position: null };
    const roomId = round.hole.kind === 'hole' ? round.hole.index : DRIVING_RANGE_HOLE;
    const aiming = round.shot.player === round.currentPlayer;
    const balls = round.players.flatMap((p, i) =>
        (i === round.currentPlayer && aiming) || (i !== round.currentPlayer && DONE_WITH_HOLE.has(p.holeStatus))
            ? []
            : [{ id: `ball-${i + 1}`, label: `${golferName(p.character)}'s ball`, ...placeOf(p.ball, roomId) }],
    );
    return {
        position: aiming ? { ...placeOf(golfer.ball, roomId), headingDeg: round.shot.heading * DEGREES_PER_BINARY_ANGLE } : null,
        enemies: balls,
    };
}

/* the HUD's wind, in whole metres, as round_hud.c works it: windSpeed as a u32, times the scale in
 * u32 (wrapping), divided unsigned. A hacked speed past 2^32 / 3600 wraps, and a negative one reads
 * huge, as on the HUD (HACKED-01) */
export function windMeters(windSpeed: number): number {
    const scaled = Math.imul(windSpeed >>> 0, WIND_SPEED_TO_METERS_SCALE) >>> 0;
    return Math.floor(scaled / WIND_SPEED_TO_METERS_DIVISOR);
}

/*
 * The golfer's score card, as DrawScoresPage fills it: each hole from the round's first to the one
 * before this, and this one once the golfer is done with it; with the total and the score to par.
 */
function scoreCard(round: MgRound, golfer: MgPlayer): Record<string, number> {
    const hole = round.hole;
    if (hole.kind !== 'hole') return {};
    if (hole.index < round.firstHole) throw new Error(`Mario Golf is on hole ${hole.index + 1}, before the round's first, ${round.firstHole + 1}`);
    /* HOLE_END puts every golfer back to playing before it steps holeIndex past the last hole */
    const end = hole.index + (hole.finished || golfer.holeStatus !== C.HOLE_STATUS_PLAYING ? 1 : 0);
    const card: Record<string, number> = {};
    let strokes = 0;
    let par = 0;
    for (let h = round.firstHole; h < end; h++) {
        const holeStrokes = golfer.holes[h];
        const holePar = hole.pars[h];
        if (holeStrokes === undefined || holePar === undefined) throw new Error(`Mario Golf's card has no hole ${h + 1}`);
        card[holeStrokesId(h + 1)] = holeStrokes;
        strokes += holeStrokes;
        par += holePar;
    }
    return { ...card, roundStrokes: strokes, roundToPar: strokes - par };
}

/* the hole's number, par and cup on a course; a holeIndex past the tables raw, for the AI (HACKED-02) */
function holeCounters(hole: MgHole): Record<string, number> {
    switch (hole.kind) {
        case 'hole':
            return { hole: hole.index + 1, par: hole.par, ...(hole.cupSlot !== null ? { cupPosition: hole.cupSlot + 1 } : {}) };
        case 'off-table':
            return { [hole.key === 'hole' ? RAW_HOLE_INDEX : RAW_COURSE_INDEX]: hole.value };
        case 'driving-range':
            return {};
    }
}

/* the shot's club type, or the bag slot or club index past the tables, raw (HACKED-02) */
function clubCounters(club: MgRound['club']): Record<string, number> {
    if (club === null) return {};
    if (typeof club === 'number') return { club };
    return { [club.key === 'slot' ? RAW_CLUB_SLOT : RAW_CLUB_INDEX]: club.value };
}

/* the round in play: its course, hole, par and the golfer whose turn it is */
function roundState(gameMode: number, round: MgRound, asOf: number): GameState {
    const variant = MODE_VARIANT.get(gameMode);
    if (variant === undefined) throw new Error(`Mario Golf is playing mode ${gameMode}, which isn't a mode`);
    const golfer = round.players[round.currentPlayer];
    if (!golfer) throw new Error(`Mario Golf's turn is player ${round.currentPlayer} of ${round.players.length}`);
    return {
        ...base(asOf),
        ...roundActors(round, golfer),
        phase: 'in_stage',
        locationId: courseId(round.courseIndex),
        variant,
        inventory: [golferItemId(golfer.character)],
        flags: { cpuTurn: golfer.isComputer },
        counters: {
            ...holeCounters(round.hole),
            strokes: golfer.strokes,
            players: round.playerCount,
            wind: windMeters(round.windSpeed),
            /* a Surface past the enum (a hacked game's) is held raw too: describeShot names it by number (HACKED-02) */
            lie: golfer.lie,
            ...clubCounters(round.club),
            ...(SCORE_CARD_MODES.has(gameMode) ? scoreCard(round, golfer) : {}),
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
        const ball = at + O['Player.ballPosition'];
        const holes = at + O['Player.holes'] + O['PlayerHole.strokeCount'];
        return {
            character: bytes.readInt8(at + O['Player.characterIndex']),
            isComputer: bytes.readInt8(at + O['Player.isComputer']) !== 0,
            strokes: bytes.readInt8(at + O['Player.strokeCount']),
            ball: [bytes.readInt32BE(ball), bytes.readInt32BE(ball + 4), bytes.readInt32BE(ball + 8)],
            holeStatus: holeStatusOf(bytes.readInt8(at + O['Player.holeStatus'])),
            holes: Array.from({ length: C.COURSE_HOLE_COUNT }, (_, h) => bytes.readInt8(holes + h * SIZES.PlayerHole)),
            lie: bytes.readInt8(at + O['Player.ballSurface']),
        };
    });
}

interface HolePlace {
    record: number;
    hole: number;
}

const offTableAt = (key: MgHoleOffTable['key'], value: number): MgHoleOffTable => ({ kind: 'off-table', key, value });

/* Ring Shot's stage → the course record and hole it plays, from the game's own table in RAM */
function readRingShotHole(memory: GameMemory, courseIndex: number, stage: number): HolePlace | MgHoleOffTable | null {
    if (courseIndex < 0 || courseIndex >= C.RING_SHOT_COURSE_COUNT) return offTableAt('course', courseIndex);
    if (stage < 0 || stage >= C.RING_SHOT_HOLE_COUNT) return offTableAt('hole', stage);
    const at = S.f_RingShotHoles + (courseIndex * C.RING_SHOT_HOLE_COUNT + stage) * SIZES.RingShotHole;
    const bytes = memory.read(BigInt(at), SIZES.RingShotHole);
    if (!bytes) return null;
    return { record: bytes.readUInt8(O['RingShotHole.courseRecordIndex']), hole: bytes.readUInt8(O['RingShotHole.holeIndex']) };
}

/* where the hole's record is, as GetCourseRecordIndex and GetHoleRecordIndex find it */
function readHolePlace(memory: GameMemory, gameMode: number, courseIndex: number, holeIndex: number): HolePlace | MgHoleOffTable | null {
    const place = gameMode === C.GAME_MODE_RING_SHOT ? readRingShotHole(memory, courseIndex, holeIndex) : { record: courseRecordIndex(courseIndex), hole: holeIndex };
    if (place === null || 'kind' in place) return place;
    if (place.record < 0 || place.record >= C.COURSE_RECORD_COUNT) return offTableAt('course', place.record);
    if (place.hole < 0 || place.hole >= C.COURSE_HOLE_COUNT) return offTableAt('hole', place.hole);
    return place;
}

/* the par of each hole of a course record */
function readPars(memory: GameMemory, place: HolePlace): number[] | null {
    const at = S.g_CourseRecords + place.record * SIZES.CourseRecord + O['CourseRecord.holes'];
    const bytes = memory.read(BigInt(at), C.COURSE_HOLE_COUNT * SIZES.HoleRecord);
    if (!bytes) return null;
    return Array.from({ length: C.COURSE_HOLE_COUNT }, (_, h) => bytes.readInt8(h * SIZES.HoleRecord + O['HoleRecord.par']));
}

function readShot(memory: GameMemory): MgShot | null {
    const bytes = memory.read(BigInt(S.g_CurrentShot), SIZES.CurrentShot);
    if (!bytes) return null;
    return {
        player: bytes.readInt32BE(O['CurrentShot.playerIndex']),
        heading: bytes.readInt16BE(O['CurrentShot.heading']),
        clubSlot: bytes.readInt32BE(O['CurrentShot.clubSlot']),
    };
}

/* a table key past its table: that one field is left out and the rest of the state kept (fail-loud.md, "The game's own value") */
type OffTable = 'off-table';
/* include/shot/club.h's NO_CLUB: an empty bag slot, which the club selection steps over */
const NO_CLUB = -1;

/*
 * The cup's slot. ChooseHoleConditions copies the chosen slot to cupPosition, steps past it (wrapping
 * at CUP_POSITION_COUNT) until AreCupAndTeeSet, and leaves nextCupIndex on the slot after the one it took.
 */
function readCupSlot(memory: GameMemory): number | OffTable | null {
    const next = memory.read(BigInt(S.g_HoleSetup + O['HoleSetup.nextCupIndex']), 1)?.readInt8(0);
    if (next === undefined) return null;
    if (next < 0 || next >= C.CUP_POSITION_COUNT) return 'off-table';
    return (next + C.CUP_POSITION_COUNT - 1) % C.CUP_POSITION_COUNT;
}

/* the type of the club in the golfer's bag slot, as GetSelectedClub finds it: Player.clubs into g_Clubs.
 * A slot or club index past those tables (a hacked game's) is held raw in place of the type (HACKED-02) */
function readClubType(memory: GameMemory, player: number, slot: number): number | MgClubOffTable | 'no-club' | null {
    if (slot < 0 || slot >= C.CLUB_SLOT_COUNT) return { key: 'slot', value: slot };
    const club = memory.read(BigInt(S.g_Players + player * SIZES.Player + O['Player.clubs'] + slot * SIZES.ClubIndex16), SIZES.ClubIndex16)?.readInt16BE(0);
    if (club === undefined) return null;
    if (club === NO_CLUB) return 'no-club';
    if (club < 0 || club >= C.CLUB_COUNT) return { key: 'index', value: club };
    const type = memory.read(BigInt(S.g_Clubs + club * SIZES.Club + O['Club.type']), 2)?.readInt16BE(0);
    if (type === undefined) return null;
    /* a ClubType past those the decomp names (a hacked bag's) is held raw (HACKED-02) */
    return type;
}

/* GetFirstHoleIndex and GetLastHoleIndex: a nine's round plays 9 holes, the back nine's from the 10th */
function roundHolesOf(holeSelection: number): { first: number; last: number } {
    if (holeSelection === C.HOLE_SELECTION_BACK_NINE) return { first: C.HOLES_PER_NINE, last: C.COURSE_HOLE_COUNT - 1 };
    if (holeSelection === C.HOLE_SELECTION_FRONT_NINE) return { first: 0, last: C.HOLES_PER_NINE - 1 };
    if (holeSelection === C.HOLE_SELECTION_ALL) return { first: 0, last: C.COURSE_HOLE_COUNT - 1 };
    throw new Error(`Mario Golf's round plays hole selection ${holeSelection}, which isn't a HoleSelection`);
}

/* the modes whose holeIndex wraps instead of running past the round's last hole (play.c, HOLE_END) */
const WRAPPING_MODES: ReadonlySet<number> = new Set([C.GAME_MODE_TRAINING, C.GAME_MODE_RING_SHOT]);

/* a holeIndex the round can't hold (before its first hole, or more than one past its last): a hacked
 * save's, shown without the hole's fields rather than blanking the round (fail-loud.md, "The game's own value") */
function holeOffRound(gameMode: number, holeIndex: number, holes: { first: number; last: number }): boolean {
    return !WRAPPING_MODES.has(gameMode) && (holeIndex < holes.first || holeIndex > holes.last + 1);
}

function readRound(memory: GameMemory, g: Bytes, gameMode: number): MgRound | null {
    const word = (name: 'courseIndex' | 'holeIndex' | 'playerCount' | 'currentPlayerIndex' | 'holeSelection') => g.readInt32BE(O[`GameState.${name}`]);
    const courseIndex = word('courseIndex');
    const playerCount = word('playerCount');
    const players = readPlayers(memory, playerCount);
    const shot = readShot(memory);
    const windSpeed = memory.read(BigInt(S.g_HoleSetup + O['HoleSetup.conditions.windSpeed']), 4)?.readInt32BE(0);
    if (!players || !shot || windSpeed === undefined) return null;
    const currentPlayer = word('currentPlayerIndex');
    if (currentPlayer < 0 || currentPlayer >= playerCount) throw new Error(`Mario Golf's turn is player ${currentPlayer} of ${playerCount}`);
    /* the club is the golfer's once their shot is set up, as the heading is */
    const aiming = shot.player === currentPlayer;
    const clubRead = aiming ? readClubType(memory, currentPlayer, shot.clubSlot) : null;
    if (aiming && clubRead === null) return null;
    const club = clubRead === 'no-club' ? null : clubRead;
    const holes = roundHolesOf(word('holeSelection'));
    const round = { courseIndex, playerCount, currentPlayer, players, shot, windSpeed, club, firstHole: holes.first };
    if (courseIndex >= C.DRIVING_RANGE_COURSE_INDEX) return { ...round, hole: { kind: 'driving-range' } };
    const holeIndex = word('holeIndex');
    if (holeOffRound(gameMode, holeIndex, holes)) return { ...round, hole: offTableAt('hole', holeIndex) };
    /* the round's end: HOLE_END has stepped holeIndex past the last hole, and the scene hasn't left yet */
    const finished = !WRAPPING_MODES.has(gameMode) && holeIndex === holes.last + 1;
    const place = readHolePlace(memory, gameMode, courseIndex, finished ? holes.last : holeIndex);
    if (place !== null && 'kind' in place) return { ...round, hole: place };
    const pars = place && readPars(memory, place);
    const cupSlot = readCupSlot(memory);
    if (!place || !pars || cupSlot === null) return null;
    const par = pars[place.hole];
    if (par === undefined) throw new Error(`Mario Golf's course record has no hole ${place.hole + 1}`);
    return { ...round, hole: { kind: 'hole', index: place.hole, par, pars, cupSlot: cupSlot === 'off-table' ? null : cupSlot, finished } };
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
    capabilities: ['location', 'inventory', 'stats', 'chat_chips', 'map_2d'],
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

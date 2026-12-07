/*! Derived from monde-lointain/mariogolf64 (MIT, Copyright (c) 2023 monde-lointain); see THIRD_PARTY_NOTICES.md */
import type { Bytes, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { CLUBS, COURSES, courseRecordIndex, GAME_ID, GOLFERS, holeStrokesId, LIES, MODES } from './data.js';
import type { Vec3 } from './hole.js';
import { worldOf } from './map.js';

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
 * turn.c's own limits (file-local #defines, so not in the probe): strokes stop at STROKE_COUNT_MAX, and
 * outside training a hole ends at par × STROKE_LIMIT_PER_PAR, which is also what GiveUpHole records
 * (GIVE_UP_PAR_MULTIPLE), so no hole on a card holds more.
 */
const STROKE_COUNT_MAX = 99;
const STROKE_LIMIT_PER_PAR = 3;
/*
 * The most wind a round holds. The loader's is (rand() & RANDOM_WIND_STEP_MASK) × 10000 (hole_loader.c), at
 * most 630000; Training's pause menu raises or lowers it in uneven steps (0xAAAA, then 0x71C7) and clamps
 * it to 0 at or below PAUSE_WIND_SPEED_CALM and to PAUSE_WIND_SPEED_MAX (0x99CF0, also 630000) above
 * (pause_menu.c), so any value from 0 to 630000 can be there.
 */
const WIND_SPEED_MAX = 0x99cf0;
/* round_hud.c: the HUD shows (windSpeed × 3600) / 104857600 metres (no u32 overflow up to WIND_SPEED_MAX) */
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

/** The round in play, read only once the scene says one is. */
export interface MgRound {
    courseIndex: number;
    /** the hole being played, from 0, as its course record numbers it (Ring Shot's stage mapped
     * through f_RingShotHoles, as GetHoleRecordIndex does); null on the driving range, which has none */
    hole: number | null;
    /** that hole's par, from its course record; null on the driving range */
    par: number | null;
    /** every hole's par on the course record, for the score card; null on the driving range */
    pars: number[] | null;
    /** the round's first hole, from 0: the 10th when it plays the back nine (GetFirstHoleIndex) */
    firstHole: number;
    /** past its last hole: HOLE_END steps holeIndex on past it before the round's scene ends, and `hole`
     * stays the last one played */
    finished: boolean;
    /** g_HoleSetup.conditions.windSpeed, fixed point */
    windSpeed: number;
    /** the ClubType of the club the shot is set up with; null until the shot is the golfer's */
    club: number | null;
    playerCount: number;
    currentPlayer: number;
    /** g_Players[0 .. playerCount) */
    players: MgPlayer[];
    shot: MgShot;
    /** the slot of the hole's cup positions the round plays (HolePoints.cupPositions, from 0); null on
     * the driving range, which has no hole */
    cupSlot: number | null;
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

function golferOf(character: number): (typeof GOLFERS)[number] {
    const golfer = GOLFERS[character];
    if (!golfer) throw new Error(`Mario Golf has no golfer ${character}`);
    return golfer;
}

export const golferId = (character: number): string => golferOf(character).id;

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
    const roomId = round.hole ?? DRIVING_RANGE_HOLE;
    const aiming = round.shot.player === round.currentPlayer;
    const balls = round.players.flatMap((p, i) =>
        (i === round.currentPlayer && aiming) || (i !== round.currentPlayer && DONE_WITH_HOLE.has(p.holeStatus))
            ? []
            : [{ id: `ball-${i + 1}`, label: `${golferOf(p.character).name}'s ball`, ...placeOf(p.ball, roomId) }],
    );
    return {
        position: aiming ? { ...placeOf(golfer.ball, roomId), headingDeg: round.shot.heading * DEGREES_PER_BINARY_ANGLE } : null,
        enemies: balls,
    };
}

function lieOf(surface: number): number {
    if (!LIES.has(surface)) throw new Error(`Mario Golf's ball lies on surface ${surface}, which isn't a Surface`);
    return surface;
}

/* the HUD's wind, in whole metres */
function windMeters(windSpeed: number): number {
    if (windSpeed < 0 || windSpeed > WIND_SPEED_MAX) throw new Error(`Mario Golf's wind speed is ${windSpeed}, outside 0 to ${WIND_SPEED_MAX}`);
    return Math.floor((windSpeed * WIND_SPEED_TO_METERS_SCALE) / WIND_SPEED_TO_METERS_DIVISOR);
}

/*
 * The golfer's score card, as DrawScoresPage fills it: each hole from the round's first to the one
 * before this, and this one once the golfer is done with it; with the total and the score to par.
 */
function scoreCard(round: MgRound, golfer: MgPlayer): Record<string, number> {
    if (round.hole === null || round.pars === null) return {};
    if (round.hole < round.firstHole) throw new Error(`Mario Golf is on hole ${round.hole + 1}, before the round's first, ${round.firstHole + 1}`);
    /* HOLE_END puts every golfer back to playing before it steps holeIndex past the last hole */
    const end = round.hole + (round.finished || golfer.holeStatus !== C.HOLE_STATUS_PLAYING ? 1 : 0);
    const card: Record<string, number> = {};
    let strokes = 0;
    let par = 0;
    for (let hole = round.firstHole; hole < end; hole++) {
        const holeStrokes = golfer.holes[hole];
        const holePar = round.pars[hole];
        if (holeStrokes === undefined || holePar === undefined) throw new Error(`Mario Golf's card has no hole ${hole + 1}`);
        if (holePar < C.PAR_THREE || holePar > C.PAR_FIVE) throw new Error(`Mario Golf's hole ${hole + 1} has par ${holePar}`);
        if (holeStrokes < 1 || holeStrokes > holePar * STROKE_LIMIT_PER_PAR)
            throw new Error(`Mario Golf's card has ${holeStrokes} strokes on hole ${hole + 1}, par ${holePar}`);
        card[holeStrokesId(hole + 1)] = holeStrokes;
        strokes += holeStrokes;
        par += holePar;
    }
    return { ...card, roundStrokes: strokes, roundToPar: strokes - par };
}

/* the round in play: its course, hole, par and the golfer whose turn it is */
function roundState(gameMode: number, round: MgRound, asOf: number): GameState {
    const variant = MODE_VARIANT.get(gameMode);
    if (variant === undefined) throw new Error(`Mario Golf is playing mode ${gameMode}, which isn't a mode`);
    const golfer = round.players[round.currentPlayer];
    if (!golfer) throw new Error(`Mario Golf's turn is player ${round.currentPlayer} of ${round.players.length}`);
    if (golfer.strokes < 0 || golfer.strokes > STROKE_COUNT_MAX) throw new Error(`Mario Golf's golfer has taken ${golfer.strokes} strokes`);
    return {
        ...base(asOf),
        ...roundActors(round, golfer),
        phase: 'in_stage',
        locationId: courseId(round.courseIndex),
        variant,
        inventory: [`golfer_${golferId(golfer.character)}`],
        flags: { cpuTurn: golfer.isComputer },
        counters: {
            ...(round.hole !== null && round.par !== null ? { hole: round.hole + 1, par: round.par } : {}),
            ...(round.cupSlot !== null ? { cupPosition: round.cupSlot + 1 } : {}),
            strokes: golfer.strokes,
            players: round.playerCount,
            wind: windMeters(round.windSpeed),
            lie: lieOf(golfer.lie),
            ...(round.club !== null ? { club: round.club } : {}),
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

/* the par of each hole of a course record */
function readPars(memory: GameMemory, place: HolePlace): number[] | null {
    if (place.record < 0 || place.record >= C.COURSE_RECORD_COUNT) throw new Error(`Mario Golf has no course record ${place.record}`);
    if (place.hole < 0 || place.hole >= C.COURSE_HOLE_COUNT) throw new Error(`Mario Golf is on hole ${place.hole + 1} of ${C.COURSE_HOLE_COUNT}`);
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

/*
 * The cup's slot. ChooseHoleConditions copies the chosen slot to cupPosition, steps past it (wrapping
 * at CUP_POSITION_COUNT) until AreCupAndTeeSet, and leaves nextCupIndex on the slot after the one it took.
 */
function readCupSlot(memory: GameMemory): number | null {
    const next = memory.read(BigInt(S.g_HoleSetup + O['HoleSetup.nextCupIndex']), 1)?.readInt8(0);
    if (next === undefined) return null;
    if (next < 0 || next >= C.CUP_POSITION_COUNT) throw new Error(`Mario Golf's next cup is slot ${next}, outside its ${C.CUP_POSITION_COUNT}`);
    return (next + C.CUP_POSITION_COUNT - 1) % C.CUP_POSITION_COUNT;
}

/* the type of the club in the golfer's bag slot, as GetSelectedClub finds it: Player.clubs into g_Clubs */
function readClubType(memory: GameMemory, player: number, slot: number): number | null {
    if (slot < 0 || slot >= C.CLUB_SLOT_COUNT) throw new Error(`Mario Golf's shot is set up with bag slot ${slot}, outside its ${C.CLUB_SLOT_COUNT}`);
    const club = memory.read(BigInt(S.g_Players + player * SIZES.Player + O['Player.clubs'] + slot * SIZES.ClubIndex16), SIZES.ClubIndex16)?.readInt16BE(0);
    if (club === undefined) return null;
    if (club < 0 || club >= C.CLUB_COUNT) throw new Error(`Mario Golf's bag slot ${slot} holds club ${club}, outside its ${C.CLUB_COUNT}`);
    const type = memory.read(BigInt(S.g_Clubs + club * SIZES.Club + O['Club.type']), 2)?.readInt16BE(0);
    if (type === undefined) return null;
    if (!CLUBS.has(type)) throw new Error(`Mario Golf's club ${club} is of type ${type}, which isn't a ClubType`);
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
    const club = aiming ? readClubType(memory, currentPlayer, shot.clubSlot) : null;
    if (aiming && club === null) return null;
    const holes = roundHolesOf(word('holeSelection'));
    const round = { courseIndex, playerCount, currentPlayer, players, shot, windSpeed, club, firstHole: holes.first };
    if (courseIndex >= C.DRIVING_RANGE_COURSE_INDEX) return { ...round, hole: null, par: null, pars: null, cupSlot: null, finished: false };
    const holeIndex = word('holeIndex');
    /* the round's end: HOLE_END has stepped holeIndex past the last hole, and the scene hasn't left yet */
    const finished = !WRAPPING_MODES.has(gameMode) && holeIndex === holes.last + 1;
    if (!WRAPPING_MODES.has(gameMode) && holeIndex > holes.last + 1)
        throw new Error(`Mario Golf is on hole ${holeIndex + 1}, past the round's last, ${holes.last + 1}`);
    const place = readHolePlace(memory, gameMode, courseIndex, finished ? holes.last : holeIndex);
    const pars = place && readPars(memory, place);
    const cupSlot = readCupSlot(memory);
    if (!place || !pars || cupSlot === null) return null;
    const par = pars[place.hole];
    if (par === undefined) throw new Error(`Mario Golf's course record has no hole ${place.hole + 1}`);
    return { ...round, hole: place.hole, par, pars, cupSlot, finished };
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

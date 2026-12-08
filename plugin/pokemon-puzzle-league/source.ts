import type { Bytes, GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import type { PplSlug } from './places.js';

/*
 * Pokémon Puzzle League, US (ROM header NPNE, version 0), the ROM the puzzleleague64 decomp
 * builds. Every address, offset and constant comes from tools/ppl-addresses.json through
 * `gameslate-plugin addresses`. The phase comes from `gMain`, the state pon_main's loop switches
 * on (src/main/boot_main.c); the mode from `gSelection` (places.ts); the numbers from the wells,
 * `gTheGame.tetrisWell[0]` and `[1]`, and the game clock, as the HUD draws them (src/main/text.c).
 */

export const GAME_ID = 'pokemon-puzzle-league';

/* end.c sets gMain to 0x396, one past the enum's last value, for the last end-of-round screen */
const GMAIN_LAST_END = C.GMAIN_395 + 1;
const MINUTES_MAX = 59;
/* UpdateNextLevel caps the speed level at 0x63 (src/main/update.c) */
const SPEED_LEVEL_MAX = 99;
/* the launcher, the rules and the practice pages set totalPlayer to 1 or 2 (Game holds GAME_BUFFER_LEN wells) */
const PLAYERS_MAX = C.GAME_BUFFER_LEN;

/** One player's well, `gTheGame.tetrisWell[i]`. */
export interface PplWell {
    score: number;
    /** state.currLevel */
    speedLevel: number;
    /** the well's own menu (tetWell.menu), which the round and the HUD read: its game, stage and speed mean something per mode */
    game: number;
    stage: number;
    speed: number;
    /** extra.win: the rounds this player has won in the match */
    roundsWon: number;
}

/** What one poll reads. */
export interface PplRaw {
    main: number;
    status: number;
    selection: number;
    totalPlayer: number;
    dimension: number;
    hour: number;
    minute: number;
    second: number;
    /** player 1's well, then player 2's (or the computer's) */
    wells: readonly [PplWell, PplWell];
}

type Screen = 'boot' | 'title' | 'menu' | 'cutscene' | 'play' | 'paused' | 'round-over';

const MENU_LOOPS: readonly number[] = [C.GMAIN_258, C.GMAIN_28A, C.GMAIN_2BC, C.GMAIN_EDITOR];
const CUTSCENES: readonly number[] = [C.GMAIN_STORY, C.GMAIN_STAGE_CLEAR_INTRO, C.GMAIN_TUTORIAL];
/* GMAIN_384 is the countdown before a round, GMAIN_387 the round itself */
const PLAY: readonly number[] = [C.GMAIN_384, C.GMAIN_387, C.GMAIN_MIMIC, C.GMAIN_BONUS];
/* the attract demos: the rules (GMAIN_TUTORIAL), a mimic and an endless round (title.c) */
const DEMOS: readonly number[] = [C.GMAIN_TUTORIAL, C.GMAIN_MIMIC, C.GMAIN_384, C.GMAIN_387];
/* the HUD leaves Line Clear's stage off when the well's menu.game is 5 (text.c, SELECTION_AA) */
const LINE_CLEAR_STAGELESS_GAME = 5;

const isRoundOver = (main: number) => main >= C.GMAIN_38E && main <= GMAIN_LAST_END;

function screenOf(main: number, status: number): Screen {
    /* gMain is BSS until pon_main sets the title */
    if (main === 0) return 'boot';
    /* GAME_STATUS_FLAG_80 marks the attract demo (it also stays set on the title after one). A
     * demo's own round never ends (update.c skips the game over under the flag), but the rules
     * and mimic screens set round-over values for a moment while they draw (mimic.c Draw2DMT,
     * end.c AllDeadBlocks) */
    if (status & C.GAME_STATUS_FLAG_80 && (DEMOS.includes(main) || isRoundOver(main))) return 'title';
    if (main === C.GMAIN_TITLE) return 'title';
    if (MENU_LOOPS.includes(main)) return 'menu';
    if (CUTSCENES.includes(main)) return 'cutscene';
    if (PLAY.includes(main)) return 'play';
    if (main === C.GMAIN_388) return 'paused';
    /* GMAIN_38E is the round's end (DoGameOver), then end.c's results screens up to 0x396 */
    if (isRoundOver(main)) return 'round-over';
    throw new Error(`Puzzle League gMain 0x${main.toString(16)} is not a value the game sets: the read is wrong`);
}

/* every gSelection the launcher sets but Endless's (places.ts) */
const SELECTION_MODES: ReadonlyMap<number, PplSlug> = new Map<number, PplSlug>([
    [C.SELECTION_BE, 'time-attack'],
    [C.SELECTION_96, 'vs'],
    [C.SELECTION_AA, 'line-clear'],
    [C.SELECTION_82, 'puzzle'],
    [C.SELECTION_78, 'puzzle'],
    [C.SELECTION_A0, '2p-vs'],
    [C.SELECTION_C8, '2p-time-attack'],
    [C.SELECTION_B4, '2p-line-clear'],
    [C.SELECTION_64, 'how-to-play'],
    [C.SELECTION_6E, 'practice'],
]);
/* the launcher starts Practice's endless page at 0x8C with menu.game 0, which InitGameStateVar
 * marks as practice; Endless always has a difficulty (1-3) */
const PRACTICE_GAME = 0;

/** The mode being played, from gSelection and player 1's menu.game. */
export function getMode(selection: number, game: number): PplSlug {
    if (selection === C.SELECTION_8C) return game === PRACTICE_GAME ? 'practice' : 'endless';
    const mode = SELECTION_MODES.get(selection);
    if (!mode) throw new Error(`Puzzle League gSelection ${selection} names no mode, in play`);
    return mode;
}

/*
 * The difficulty, as the well's menu.game: in Endless and Time Attack 1-3, from the level
 * screen's three difficulty cursors (the launcher), which InitGameStateVar indexes the round's
 * start values by; in 1P VS 1-5, one per kPLAYER1V_k* progress byte the launcher reads the next
 * opponent from (player_t.h: kEASY, kNORMAL, kHARD, kSHARD, kULTRA).
 */
export const DIFFICULTIES: Readonly<Record<number, string>> = { 1: 'Easy', 2: 'Normal', 3: 'Hard', 4: 'Super Hard', 5: 'Ultra' };
const DIFFICULTY_COUNTS: Partial<Record<PplSlug, number>> = { endless: 3, 'time-attack': 3, vs: 5 };
/* story.c lets the stage pick reach 16 opponents at most (on the two hardest) */
const OPPONENTS_MAX = 16;
/* end.c caps the 2-player match tally at 99 */
const MATCHES_MAX = 99;
/* the modes with an opponent's well: the launcher sets totalPlayer 2 for each */
const TWO_WELL_MODES: readonly PplSlug[] = ['vs', '2p-vs', '2p-time-attack', '2p-line-clear'];

/** A place that is a match against an opponent: it has a match line and no speed level. */
export const isMatchPlace = (locationId: string | undefined): boolean => TWO_WELL_MODES.some(mode => mode === locationId);
/* the 2-player HUD draws each player's level from menu.speed, not the well's currLevel (text.c,
 * SELECTION_A0, B4 and C8; seen in the VS demo: LEVEL 5-5 while currLevel read 18) */
const LEVEL_MODES: readonly PplSlug[] = ['2p-vs', '2p-time-attack', '2p-line-clear'];
/* the HUD draws each player's match wins in 2-player VS and Line Clear (text.c, SELECTION_A0 and B4) */
const MATCH_TALLY_MODES: readonly PplSlug[] = ['2p-vs', '2p-line-clear'];

function checkRound(raw: PplRaw, mode: PplSlug): void {
    const [p1] = raw.wells;
    if (raw.totalPlayer < 1 || raw.totalPlayer > PLAYERS_MAX) throw new Error(`Puzzle League totalPlayer ${raw.totalPlayer} is out of range`);
    if (raw.dimension !== C.DIMENSION_2D && raw.dimension !== C.DIMENSION_3D) throw new Error(`Puzzle League dimension ${raw.dimension} is neither 2D nor 3D`);
    if (raw.hour < 0) throw new Error(`Puzzle League clock hour ${raw.hour} is negative`);
    if (p1.score < 0) throw new Error(`Puzzle League score ${p1.score} is negative`);
    if (raw.minute < 0 || raw.minute > MINUTES_MAX || raw.second < 0 || raw.second > MINUTES_MAX)
        throw new Error(`Puzzle League clock ${raw.minute}:${raw.second} is not a time`);
    if (!TWO_WELL_MODES.includes(mode) && (p1.speedLevel < 1 || p1.speedLevel > SPEED_LEVEL_MAX)) throw new Error(`Puzzle League speed level ${p1.speedLevel} is out of range`);
}

/* gGameStatus's win record (GAME_STATUS_GET_WIN_RECORD): the rounds that win a match (end.c) */
const roundsToWinOf = (status: number) => Math.floor((status & (C.WIN_RECORD_MAX * C.WIN_RECORD_ONE)) / C.WIN_RECORD_ONE);

/*
 * At GMAIN_392 DoGameOver3D adds one to the match winner's menu.game with no gSelection guard
 * (end.c), so after player 1 wins a 3D 1P VS match (the launcher starts 1P VS in 3D) the
 * difficulty reads one too high, up to 6. The 2D path (0x394) skips 1P VS. From GMAIN_392 to the
 * end of the results the difficulty is left out rather than shown wrong.
 */
function vsMatchWon(raw: PplRaw, mode: PplSlug): boolean {
    return (
        mode === 'vs' &&
        raw.dimension === C.DIMENSION_3D &&
        raw.main >= C.GMAIN_392 &&
        raw.main <= GMAIN_LAST_END &&
        raw.wells[0].roundsWon === roundsToWinOf(raw.status)
    );
}

function difficultyOf(raw: PplRaw, mode: PplSlug): Record<string, number> {
    const count = DIFFICULTY_COUNTS[mode];
    const game = raw.wells[0].game;
    if (vsMatchWon(raw, mode)) return {};
    if (count === undefined) return {};
    if (game < 1 || game > count) throw new Error(`Puzzle League ${mode} difficulty (menu.game) ${game} is not 1-${count}`);
    return { difficulty: game };
}

function matchCounters(raw: PplRaw, mode: PplSlug): Record<string, number> {
    if (!TWO_WELL_MODES.includes(mode)) return {};
    const [p1, p2] = raw.wells;
    if (raw.totalPlayer !== 2) throw new Error(`Puzzle League ${mode} has ${raw.totalPlayer} players, not 2`);
    const roundsToWin = roundsToWinOf(raw.status);
    if (roundsToWin < 1) throw new Error(`Puzzle League ${mode} needs ${roundsToWin} rounds to win`);
    for (const won of [p1.roundsWon, p2.roundsWon])
        if (won < 0 || won > roundsToWin) throw new Error(`Puzzle League rounds won ${won} is not 0-${roundsToWin}`);
    const tally: Record<string, number> = MATCH_TALLY_MODES.includes(mode) ? { matchesWon: p1.game, p2MatchesWon: p2.game } : {};
    for (const won of Object.values(tally)) if (won < 0 || won > MATCHES_MAX) throw new Error(`Puzzle League matches won ${won} is not 0-${MATCHES_MAX}`);
    if (mode === 'vs' && (p1.stage < 1 || p1.stage > OPPONENTS_MAX)) throw new Error(`Puzzle League 1P VS opponent ${p1.stage} is not 1-${OPPONENTS_MAX}`);
    if (p2.score < 0) throw new Error(`Puzzle League player 2's score ${p2.score} is negative`);
    const levels: Record<string, number> = LEVEL_MODES.includes(mode) ? { level: p1.speed, p2Level: p2.speed } : {};
    for (const level of Object.values(levels))
        if (level < 1 || level > SPEED_LEVEL_MAX) throw new Error(`Puzzle League ${mode} level ${level} is out of range`);
    return {
        ...levels,
        roundsWon: p1.roundsWon,
        p2RoundsWon: p2.roundsWon,
        roundsToWin,
        ...tally,
        /* 1P VS fights the trainers in order: the well's menu.stage is the one being fought (end.c moves gTheGame's copy on after a win) */
        ...(mode === 'vs' ? { opponent: p1.stage } : {}),
        /* the HUD draws both scores only in 2-player Time Attack (text.c, SELECTION_C8) */
        ...(mode === '2p-time-attack' ? { p2Score: p2.score } : {}),
    };
}

function roundCounters(raw: PplRaw, mode: PplSlug): Record<string, number> {
    const [p1] = raw.wells;
    return {
        score: p1.score,
        /* against an opponent the HUD draws no speed level: the 2-player modes show each level instead */
        ...(TWO_WELL_MODES.includes(mode) ? {} : { speedLevel: p1.speedLevel }),
        timeSec: raw.hour * 3600 + raw.minute * 60 + raw.second,
        players: raw.totalPlayer,
        ...(mode === 'line-clear' && p1.game !== LINE_CLEAR_STAGELESS_GAME ? { stage: p1.stage, stageStep: p1.speed } : {}),
        ...difficultyOf(raw, mode),
        ...matchCounters(raw, mode),
    };
}

const PHASES: Record<Exclude<Screen, 'boot'>, GameState['phase']> = {
    title: 'title',
    menu: 'menu',
    cutscene: 'cutscene',
    play: 'in_stage',
    paused: 'paused',
    'round-over': 'in_stage',
};

/** Raw values in, a GameState out (pure: the tests drive it). */
export function pplState(raw: PplRaw, asOf: number): GameState | null {
    const screen = screenOf(raw.main, raw.status);
    if (screen === 'boot') return null;
    const base = { phase: PHASES[screen], provenance: { source: 'ram' as const, asOf }, position: null, objectives: {} };
    if (screen === 'title' || screen === 'menu' || screen === 'cutscene') return { ...base, locationId: 'menus', flags: {}, counters: {} };
    const mode = getMode(raw.selection, raw.wells[0].game);
    /* How to Play is Professor Oak's lesson: GMAIN_TUTORIAL, and round or results values as its screens draw */
    if (mode === 'how-to-play') return { ...base, phase: 'cutscene', locationId: mode, flags: {}, counters: {} };
    checkRound(raw, mode);
    return {
        ...base,
        locationId: mode,
        variant: raw.dimension === C.DIMENSION_3D ? '3d' : '2d',
        flags: { roundOver: screen === 'round-over' },
        counters: roundCounters(raw, mode),
    };
}

const at = (address: number) => BigInt(address);

function readWell(game: Bytes, index: number): PplWell {
    const well = O['Game.tetrisWell'] + index * SIZES.tetWell;
    const menu = well + O['tetWell.menu'];
    return {
        score: game.readInt32BE(well + O['tetWell.score']),
        speedLevel: game.readInt32BE(well + O['tetWell.state'] + O['state_t.currLevel']),
        game: game.readInt32BE(menu + O['menu_t.game']),
        stage: game.readInt32BE(menu + O['menu_t.stage']),
        speed: game.readInt32BE(menu + O['menu_t.speed']),
        roundsWon: game.readInt32BE(well + O['tetWell.extra'] + O['extra_t.win']),
    };
}

function readRaw(memory: GameMemory): PplRaw | null {
    const main = memory.read(at(S.gMain), 4);
    const status = memory.read(at(S.gGameStatus), 4);
    const selection = memory.read(at(S.gSelection), 4);
    const game = memory.read(at(S.gTheGame), SIZES.Game);
    if (!main || !status || !selection || !game) return null;
    return {
        main: main.readInt32BE(0),
        status: status.readUInt32BE(0),
        selection: selection.readInt32BE(0),
        totalPlayer: game.readInt32BE(O['Game.totalPlayer']),
        dimension: game.readInt32BE(O['Game.dimension']),
        hour: game.readInt32BE(O['Game.hour']),
        minute: game.readInt32BE(O['Game.minute']),
        second: game.readInt32BE(O['Game.second']),
        wells: [readWell(game, 0), readWell(game, 1)],
    };
}

export const pplSource: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NPNE.0', { region: 'ppl-us (decomp, matching)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? pplState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};

import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { MODES, type PplMode } from './places.js';

/*
 * Pokémon Puzzle League, US (ROM header NPNE, version 0), the ROM the puzzleleague64 decomp
 * builds. Every address, offset and constant comes from tools/ppl-addresses.json through
 * `gameslate-plugin addresses`. The phase comes from `gMain`, the state pon_main's loop switches
 * on (src/main/boot_main.c); the mode from `geTypeMenu` (places.ts); the numbers from player 1's
 * well, `gTheGame.tetrisWell[0]`, and the game clock, as the HUD draws them (src/main/text.c).
 */

export const GAME_ID = 'pokemon-puzzle-league';

/* end.c sets gMain to 0x396, one past the enum's last value, for the last end-of-round screen */
const GMAIN_LAST_END = C.GMAIN_395 + 1;
const MINUTES_MAX = 59;
/* UpdateNextLevel caps the speed level at 0x63 (src/main/update.c) */
const SPEED_LEVEL_MAX = 99;
/* the 4-player menus (MT_4P) are the most players a game holds */
const PLAYERS_MAX = 4;

/** What one poll reads. */
export interface PplRaw {
    main: number;
    status: number;
    typeMenu: number;
    totalPlayer: number;
    dimension: number;
    hour: number;
    minute: number;
    second: number;
    /** player 1's well's own menu (tetWell.menu), which the HUD draws Line Clear's "stage-step" from */
    wellGame: number;
    stage: number;
    stageStep: number;
    /** gTheGame.tetrisWell[0] */
    score: number;
    speedLevel: number;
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
/* How to Play is Professor Oak's lesson: GMAIN_TUTORIAL, and GMAIN_38E or a results value as it draws */
const HOW_TO_PLAY_FIRST = 40;
const HOW_TO_PLAY_LAST = 41;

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

export function getMode(typeMenu: number): PplMode {
    const mode = MODES.find(m => typeMenu >= m.first && typeMenu <= m.last);
    if (!mode) throw new Error(`Puzzle League geTypeMenu ${typeMenu} names no mode, in play`);
    return mode;
}

function checkRound(raw: PplRaw): void {
    if (raw.totalPlayer < 1 || raw.totalPlayer > PLAYERS_MAX) throw new Error(`Puzzle League totalPlayer ${raw.totalPlayer} is out of range`);
    if (raw.dimension !== C.DIMENSION_2D && raw.dimension !== C.DIMENSION_3D) throw new Error(`Puzzle League dimension ${raw.dimension} is neither 2D nor 3D`);
    if (raw.hour < 0) throw new Error(`Puzzle League clock hour ${raw.hour} is negative`);
    if (raw.score < 0) throw new Error(`Puzzle League score ${raw.score} is negative`);
    if (raw.minute < 0 || raw.minute > MINUTES_MAX || raw.second < 0 || raw.second > MINUTES_MAX)
        throw new Error(`Puzzle League clock ${raw.minute}:${raw.second} is not a time`);
    if (raw.speedLevel < 1 || raw.speedLevel > SPEED_LEVEL_MAX) throw new Error(`Puzzle League speed level ${raw.speedLevel} is out of range`);
}

function roundCounters(raw: PplRaw, mode: PplMode): Record<string, number> {
    return {
        score: raw.score,
        speedLevel: raw.speedLevel,
        timeSec: raw.hour * 3600 + raw.minute * 60 + raw.second,
        players: raw.totalPlayer,
        ...(mode.slug === 'line-clear' && raw.wellGame !== LINE_CLEAR_STAGELESS_GAME ? { stage: raw.stage, stageStep: raw.stageStep } : {}),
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
    const base = { phase: PHASES[screen], provenance: { source: 'ram' as const, asOf }, position: null, inventory: [], objectives: {} };
    if (screen === 'title' || screen === 'menu' || screen === 'cutscene') return { ...base, locationId: 'menus', flags: {}, counters: {} };
    if (raw.typeMenu >= HOW_TO_PLAY_FIRST && raw.typeMenu <= HOW_TO_PLAY_LAST)
        return { ...base, phase: 'cutscene', locationId: 'how-to-play', flags: {}, counters: {} };
    checkRound(raw);
    const mode = getMode(raw.typeMenu);
    return {
        ...base,
        locationId: mode.slug,
        variant: raw.dimension === C.DIMENSION_3D ? '3d' : '2d',
        flags: { roundOver: screen === 'round-over' },
        counters: roundCounters(raw, mode),
    };
}

const at = (address: number) => BigInt(address);

function readRaw(memory: GameMemory): PplRaw | null {
    const main = memory.read(at(S.gMain), 4);
    const status = memory.read(at(S.gGameStatus), 4);
    const type = memory.read(at(S.geTypeMenu), 4);
    const game = memory.read(at(S.gTheGame), SIZES.Game);
    if (!main || !status || !type || !game) return null;
    const well = O['Game.tetrisWell'];
    const menu = well + O['tetWell.menu'];
    return {
        main: main.readInt32BE(0),
        status: status.readUInt32BE(0),
        typeMenu: type.readInt32BE(0),
        totalPlayer: game.readInt32BE(O['Game.totalPlayer']),
        dimension: game.readInt32BE(O['Game.dimension']),
        hour: game.readInt32BE(O['Game.hour']),
        minute: game.readInt32BE(O['Game.minute']),
        second: game.readInt32BE(O['Game.second']),
        wellGame: game.readInt32BE(menu + O['menu_t.game']),
        stage: game.readInt32BE(menu + O['menu_t.stage']),
        stageStep: game.readInt32BE(menu + O['menu_t.speed']),
        score: game.readInt32BE(well + O['tetWell.score']),
        speedLevel: game.readInt32BE(well + O['tetWell.state'] + O['state_t.currLevel']),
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

import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './mp3-addresses.js';
import { BOARDS, MINIGAME_NAMES, OVERLAYS } from './mp3-data.js';

/*
 * Mario Party 3, US (ROM header NMVE, version 0). The mariopartyrd/marioparty3 decompilation
 * builds this ROM (sha1 6beb80ff…); addresses, offsets and GW_PLAYER's size (0x38) come from
 * tools/mp3-addresses.json through `gameslate-plugin addresses`, names from
 * tools/gen-mp3-data.mjs. What's happening comes from the overlay running (omovl, an index into
 * include/ovl_table.h); the party from GwSystem and GwPlayer. Checked live 2026-12-01 (README).
 */

export const GAME_ID = 'mario-party-3';
export const PLAYERS = [1, 2, 3, 4] as const;
const ITEM_SLOTS = 3;

/** what an overlay is: the party boards and duel maps are play; their calls and results are
 * board events; the rest are menus, the title and the game's own debug screens */
export type OverlayKind =
    | 'minigame'
    | 'board'
    | 'duel'
    | 'board-event'
    | 'duel-event'
    | 'story'
    | 'menu'
    | 'title'
    | 'credits'
    | 'other';

const BOARD_OVERLAYS = new Set(['ChillyWaters', 'w02', 'w03', 'w04', 'w05', 'w06', 'w10']);
const BOARD_EVENTS = new Set([
    'boardcall',
    'boardresult',
    'boardresult2',
    'koopa',
    'last5',
    'majinlamp',
    'opboard',
    'opboardtutorial',
    'chancetime',
    'mgenter',
    'inst',
    'mgresultboard',
    'mgresultdealer',
    'mgresultduel',
    'mgresultbattle',
]);
const DUEL_EVENTS = new Set(['duelcall', 'duelresult', 'duelresult2', 'opduel', 'opdueltutorial']);
/* in a duel, current_board_index picks one of the duel maps in this order (the overlay table
 * in src/overlays/ovl_81_name/E3CD0.c: duel01-06, duel10) */
const DUEL_MAPS = [1, 2, 3, 4, 5, 6, 10] as const;
/* a duel has two players (MBD_MAX_PLAYERS, include/common_structs.h); GwPlayer[2..3] keep the
 * last party's values */
const DUEL_PLAYERS = 2;
/* board index 6, overlay w10, isn't in board.h's enum: it's the tutorial board (live 2026-12-01:
 * it follows opboardtutorial, with Toad explaining the spaces; shared_board F2910.c:225 skips
 * minigame explanations on it) */
const TUTORIAL_BOARD = 6;
const MENUS = new Set(['selmenu', 'selmenu2', 'modesel', 'msetup', 'filesel', 'option', 'mchar', 'mchar2', 'mgmode', 'name_7E']);

export function overlayKind(name: string | undefined): OverlayKind {
    if (name === undefined) return 'other';
    if (MINIGAME_NAMES.has(name)) return 'minigame';
    if (BOARD_OVERLAYS.has(name)) return 'board';
    if (/^duel\d\d$/.test(name)) return 'duel';
    if (BOARD_EVENTS.has(name)) return 'board-event';
    if (DUEL_EVENTS.has(name)) return 'duel-event';
    if (name === 'storycall' || name === 'storyresult' || /^mstory\d$/.test(name)) return 'story';
    if (MENUS.has(name)) return 'menu';
    if (name === 'opening') return 'title';
    if (name === 'staff') return 'credits';
    return 'other';
}

const PHASES: Readonly<Record<OverlayKind, GameState['phase']>> = {
    minigame: 'in_stage',
    board: 'in_stage',
    duel: 'in_stage',
    'board-event': 'cutscene',
    'duel-event': 'cutscene',
    story: 'cutscene',
    menu: 'menu',
    title: 'title',
    credits: 'cutscene',
    other: 'loading',
};

export interface Mp3Player {
    chr: number;
    stat: number;
    coins: number;
    stars: number;
    items: number[];
    /** gamePrize: coins won in minigames, for the Minigame Star */
    minigameCoins: number;
    /** coinPrize: the most coins held, for the Coin Star */
    mostCoins: number;
    /** stats.prize.hatenaPrize: Happening spaces landed on, for the Happening Star (party only:
     * in a duel the union holds partners) */
    happening: number;
}

/** What one poll reads. */
export interface Mp3Raw {
    overlay: number;
    board: number;
    totalTurns: number;
    turn: number;
    currentPlayer: number;
    /** GwSystem.bank_coins: the Koopa Bank's coins */
    bankCoins: number;
    players: Mp3Player[];
}

function locationOf(kind: OverlayKind, name: string, raw: Mp3Raw): string {
    if (kind === 'minigame') return name.replace(/_/g, '-');
    if (kind === 'duel') return `duel-map-${Number(name.slice('duel'.length))}`;
    if (kind === 'duel-event') return `duel-map-${DUEL_MAPS[raw.board] ?? raw.board + 1}`;
    if (kind === 'board' || kind === 'board-event') {
        if (raw.board === TUTORIAL_BOARD) return 'tutorial-board';
        return BOARDS[raw.board]?.id ?? `board-${raw.board}`;
    }
    return 'menus';
}

function partyCounters(raw: Mp3Raw, duel: boolean): Record<string, number> {
    const counters: Record<string, number> = {
        turn: raw.turn,
        totalTurns: raw.totalTurns,
        currentPlayer: raw.currentPlayer + 1,
        ...(duel ? {} : { bankCoins: raw.bankCoins }),
    };
    playersIn(raw, duel).forEach((p, i) => {
        const n = i + 1;
        counters[`p${n}Character`] = p.chr;
        counters[`p${n}Coins`] = p.coins;
        /* a duel's star field may hold another stat (DFD60.c treats it as damage), so it isn't shown */
        if (!duel) {
            counters[`p${n}Stars`] = p.stars;
            counters[`p${n}MinigameCoins`] = p.minigameCoins;
            counters[`p${n}MostCoins`] = p.mostCoins;
            counters[`p${n}Happening`] = p.happening;
        }
        p.items.forEach((item, slot) => {
            if (item !== C.ITEM_NONE) counters[`p${n}Item${slot + 1}`] = item;
        });
    });
    return counters;
}

const playersIn = (raw: Mp3Raw, duel: boolean) => (duel ? raw.players.slice(0, DUEL_PLAYERS) : raw.players);

/** Raw values in, a GameState out (pure: the tests drive it). */
export function mp3State(raw: Mp3Raw, asOf: number): GameState {
    const name = OVERLAYS[raw.overlay];
    const kind = overlayKind(name);
    const duel = kind === 'duel' || kind === 'duel-event';
    const party = duel || kind === 'board' || kind === 'board-event';
    return {
        phase: PHASES[kind],
        provenance: { source: 'ram', asOf },
        locationId: name === undefined ? 'menus' : locationOf(kind, name, raw),
        ...(kind === 'minigame' || kind === 'board' || kind === 'duel' ? { variant: kind } : {}),
        position: null,
        inventory: [],
        objectives: {},
        flags: party
            ? Object.fromEntries(playersIn(raw, duel).map((p, i) => [`p${i + 1}Cpu`, (p.stat & C.PLAYER_IS_CPU) !== 0]))
            : {},
        counters: party ? partyCounters(raw, duel) : {},
    };
}

const at = (address: number) => BigInt(address);
const SYS = 'GW_SYSTEM';
const PL = 'GW_PLAYER';
/* GW_SYSTEM's fields this plugin reads all sit within its first 0x60 bytes */
const SYSTEM_BYTES = O[`${SYS}.bank_coins`] + 2;

function readRaw(memory: GameMemory): Mp3Raw | null {
    const overlay = memory.read(at(S.omovl), 4);
    const sys = memory.read(at(S.GwSystem), SYSTEM_BYTES);
    const players = memory.read(at(S.GwPlayer), SIZES.GW_PLAYER * PLAYERS.length);
    /* a half-read state is no state */
    if (!overlay || !sys || !players) return null;
    return {
        overlay: overlay.readInt32BE(0),
        board: sys.readInt8(O[`${SYS}.current_board_index`]),
        totalTurns: sys.readInt8(O[`${SYS}.total_turns`]),
        turn: sys.readInt8(O[`${SYS}.current_turn`]),
        currentPlayer: sys.readInt8(O[`${SYS}.current_player_index`]),
        bankCoins: sys.readInt16BE(O[`${SYS}.bank_coins`]),
        players: PLAYERS.map((_, i) => {
            const base = i * SIZES.GW_PLAYER;
            return {
                chr: players.readUInt8(base + O[`${PL}.chr`]),
                stat: players.readUInt8(base + O[`${PL}.stat`]),
                coins: players.readInt16BE(base + O[`${PL}.coin`]),
                stars: players.readInt8(base + O[`${PL}.star`]),
                items: Array.from({ length: ITEM_SLOTS }, (_, s) => players.readInt8(base + O[`${PL}.itemNo`] + s)),
                minigameCoins: players.readInt16BE(base + O[`${PL}.gamePrize`]),
                mostCoins: players.readInt16BE(base + O[`${PL}.coinPrize`]),
                happening: players.readInt8(base + O[`${PL}.stats.prize.hatenaPrize`]),
            };
        }),
    };
}

export const mp3Source: GamePlugin = {
    gameId: GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'chat_chips'],
    /* found by its ROM on an emulator's command line */
    supportedBuildIds: new Map([['NMVE.0', { region: 'marioparty3-us (decomp, matching sha1)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readRaw(memory);
            return raw ? mp3State(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};

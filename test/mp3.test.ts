import { describe, expect, it } from 'vitest';
import { mp3Source, mp3State, overlayKind, type Mp3Raw } from '../plugin/mario-party-3/source.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from '../plugin/mario-party-3/addresses.js';
import { mp3Pack } from '../plugin/mario-party-3/pack.js';
import { OVERLAYS } from '../plugin/mario-party-3/data.js';
import { console64 } from './console.js';

const ovl = (name: string) => {
    const i = OVERLAYS.indexOf(name);
    if (i < 0) throw new Error(`no overlay ${name}`);
    return i;
};

/* live, 2026-12-01: a new Battle Royal on Chilly Waters, turn 1 of 20, everyone on 10 coins */
const RAW: Mp3Raw = {
    overlay: ovl('ChillyWaters'),
    board: 0,
    totalTurns: 20,
    turn: 1,
    currentPlayer: 0,
    bankCoins: 5,
    players: [
        { chr: 2, stat: 0, coins: 10, stars: 0, items: [C.ITEM_NONE, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 0, mostCoins: 10, happening: 0 },
        { chr: 0, stat: C.PLAYER_IS_CPU, coins: 10, stars: 0, items: [0, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 20, mostCoins: 31, happening: 2 },
        { chr: 1, stat: C.PLAYER_IS_CPU, coins: 10, stars: 1, items: [C.ITEM_NONE, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 0, mostCoins: 10, happening: 0 },
        { chr: 3, stat: C.PLAYER_IS_CPU, coins: 10, stars: 0, items: [C.ITEM_NONE, C.ITEM_NONE, C.ITEM_NONE], minigameCoins: 0, mostCoins: 10, happening: 0 },
    ],
};

describe('Mario Party 3', () => {
    it('places the overlays it knows (ovl_48_ChillyWaters is index 0x48; boot read opening)', () => {
        expect(ovl('ChillyWaters')).toBe(0x48);
        expect(ovl('hand_line_sinker')).toBe(1);
        expect(OVERLAYS[122]).toBe('opening');
    });

    it.each([
        ['ChillyWaters', 'board'],
        ['w06', 'board'],
        ['duel03', 'duel'],
        ['ice_rink_risk', 'minigame'],
        ['dizzy_dinghies', 'minigame'],
        ['boardcall', 'board-event'],
        ['mgresultboard', 'board-event'],
        ['mstory2', 'story'],
        ['modesel', 'menu'],
        ['opening', 'title'],
        ['staff', 'credits'],
        ['sldebug', 'other'],
        [undefined, 'other'],
    ])('calls the overlay %s a %s', (name, kind) => {
        expect(overlayKind(name)).toBe(kind);
    });

    it.each([
        ['a board', RAW, { phase: 'in_stage', locationId: 'chilly-waters', variant: 'board' }],
        ['another board', { ...RAW, overlay: ovl('w06'), board: 5 }, { locationId: 'waluigis-island' }],
        ['a duel map', { ...RAW, overlay: ovl('duel02') }, { phase: 'in_stage', locationId: 'duel-map-2', variant: 'duel' }],
        [
            'a minigame',
            { ...RAW, overlay: ovl('ice_rink_risk') },
            { phase: 'in_stage', locationId: 'ice-rink-risk', variant: 'minigame', counters: {} },
        ],
        ['the board intro', { ...RAW, overlay: ovl('opboard') }, { phase: 'cutscene', locationId: 'chilly-waters' }],
        ['the mode select', { ...RAW, overlay: ovl('modesel') }, { phase: 'menu', locationId: 'menus', counters: {} }],
        ['the opening', { ...RAW, overlay: ovl('opening') }, { phase: 'title', locationId: 'menus' }],
        ['an overlay past the table', { ...RAW, overlay: 500 }, { phase: 'loading', locationId: 'menus' }],
        /* review 2026-12-01: in a duel current_board_index is the duel map's (opduel's 6-entry table) */
        ['the duel intro', { ...RAW, overlay: ovl('opduel'), board: 2 }, { phase: 'cutscene', locationId: 'duel-map-3' }],
        ['the last duel map', { ...RAW, overlay: ovl('duelresult'), board: 6 }, { locationId: 'duel-map-10' }],
        /* review: w10 is board index 6, which board.h's enum doesn't name; live it's the tutorial */
        ['the tutorial board', { ...RAW, overlay: ovl('w10'), board: 6 }, { phase: 'in_stage', locationId: 'tutorial-board' }],
        ['a board index past the enum', { ...RAW, board: 7 }, { locationId: 'board-7' }],
    ])('reads %s', (_, raw, expected) => {
        expect(mp3State(raw, 0)).toMatchObject(expected);
    });

    it("counts each player's character, coins, stars and items, and who's a CPU", () => {
        const state = mp3State(RAW, 0);
        expect(state.counters).toMatchObject({
            turn: 1,
            totalTurns: 20,
            currentPlayer: 1,
            p1Character: 2,
            p1Coins: 10,
            p2Item1: 0,
            p3Stars: 1,
        });
        expect(state.counters).not.toHaveProperty('p1Item1');
        expect(state.flags).toMatchObject({ p1Cpu: false, p2Cpu: true });
    });

    /* the end-of-game bonus stars: minigame coins won (mgresultboard 4E6DC0.c:88), the most coins
     * held (shared_board 105D50.c:150), Happening spaces landed on (10C230.c:2659) */
    it('tracks the bonus-star races and the bank on a board', () => {
        expect(mp3State(RAW, 0).counters).toMatchObject({
            bankCoins: 5,
            p2MinigameCoins: 20,
            p2MostCoins: 31,
            p2Happening: 2,
            p1MostCoins: 10,
        });
    });

    it('has no bonus-star races or bank in a duel (that union holds partners there)', () => {
        const counters = mp3State({ ...RAW, overlay: ovl('duel02') }, 0).counters;
        expect(counters).not.toHaveProperty('bankCoins');
        expect(counters).not.toHaveProperty('p1MostCoins');
        expect(counters).not.toHaveProperty('p1Happening');
    });

    /* review 2026-12-01: a duel has two players (MBD_MAX_PLAYERS); GwPlayer[2..3] keep the last
     * party's values, and a duel's star field may be another stat, so it isn't shown */
    it('shows only the two duellists, without stars', () => {
        const state = mp3State({ ...RAW, overlay: ovl('duel02') }, 0);
        expect(state.counters).toMatchObject({ p1Coins: 10, p2Coins: 10 });
        expect(state.counters).not.toHaveProperty('p3Character');
        expect(state.counters).not.toHaveProperty('p1Stars');
        expect(state.flags).not.toHaveProperty('p3Cpu');
        expect(mp3Pack.describeState?.(state)).toEqual([
            'Duel map 2, turn 1 of 20, player 1 to go',
            'P1 Peach: 10 coins',
            'P2 Mario (CPU): 10 coins',
        ]);
    });

    it('describes the board and the players', () => {
        expect(mp3Pack.describeState?.(mp3State(RAW, 0))).toEqual([
            'Chilly Waters, turn 1 of 20, player 1 to go',
            'P1 Peach: 0 stars, 10 coins',
            'P2 Mario (CPU): 0 stars, 10 coins',
            'P3 Luigi (CPU): 1 stars, 10 coins',
            'P4 Yoshi (CPU): 0 stars, 10 coins',
        ]);
        expect(mp3Pack.describeState?.(mp3State({ ...RAW, overlay: ovl('ice_rink_risk') }, 0))).toEqual([
            'playing the minigame Ice Rink Risk',
        ]);
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NMVE.0');
        c.write(S.omovl, 4, ovl('w03'));
        c.write(S.GwSystem + O['GW_SYSTEM.current_board_index'], 1, 2);
        c.write(S.GwSystem + O['GW_SYSTEM.total_turns'], 1, 35);
        c.write(S.GwSystem + O['GW_SYSTEM.current_turn'], 1, 12);
        c.write(S.GwSystem + O['GW_SYSTEM.current_player_index'], 1, 3);
        const p2 = S.GwPlayer + SIZES.GW_PLAYER;
        c.write(p2 + O['GW_PLAYER.chr'], 1, 6);
        c.write(p2 + O['GW_PLAYER.coin'], 2, 47);
        c.write(p2 + O['GW_PLAYER.star'], 1, 3);
        c.write(p2 + O['GW_PLAYER.itemNo'] + 1, 1, 13);
        c.write(p2 + O['GW_PLAYER.coinPrize'], 2, 52);
        c.write(p2 + O['GW_PLAYER.stats.prize.hatenaPrize'], 1, 4);
        c.write(S.GwSystem + O['GW_SYSTEM.bank_coins'], 2, 15);
        expect(mp3Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'spiny-desert',
            counters: {
                turn: 12,
                totalTurns: 35,
                currentPlayer: 4,
                p2Character: 6,
                p2Coins: 47,
                p2Stars: 3,
                p2Item2: 13,
                p2MostCoins: 52,
                p2Happening: 4,
                bankCoins: 15,
            },
        });
    });
});

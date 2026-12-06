import { describe, expect, it } from 'vitest';
import { BOARD_OVERLAY_TABLE, CURRENT_OVERLAY, mp1Source, mp1State, overlayKind, type Mp1Player, type Mp1Raw } from './source.js';
import { OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { ALL_MINIGAMES, BOARDS, getBoard, minigameSlug } from './data.js';
import { mp1Pack, placeName } from './pack.js';
import { console64 } from '../fake-console.js';

const YOSHI_BOARD = 0x38;
const BUMPER_BALLS = 0x1e;

const player = (over: Partial<Mp1Player> = {}): Mp1Player => ({
    character: 0,
    flags: 0,
    coins: 10,
    stars: 0,
    minigameCoins: 0,
    mostCoins: 10,
    happening: 0,
    place: null,
    ...over,
});

/* a new game on Yoshi's Tropical Island, turn 3 of 20, P3 to go */
const RAW: Mp1Raw = {
    overlay: YOSHI_BOARD,
    board: 2,
    maxTurns: 20,
    turn: 3,
    currentPlayer: 2,
    players: [
        player({ character: 3, coins: 14, place: { x: 100, y: 0, z: -50, facing: [1, 0] } }),
        player({ character: 0, flags: 1, coins: 7, stars: 1, minigameCoins: 20, mostCoins: 31, happening: 2, place: { x: 10, y: 5, z: 20, facing: [0, 1] } }),
        player({ character: 5, flags: 1, place: { x: -40, y: 0, z: 0, facing: [0, -1] } }),
        player({ character: 4, flags: 1, place: null }),
    ],
};

/* a console past boot's copy of the main segment: D_800C56D0 holds its first board */
const booted = () => {
    const c = console64('CLBE.0');
    c.write(BOARD_OVERLAY_TABLE, 4, 0x36);
    return c;
};

describe('Mario Party', () => {
    it.each([
        [0x00, 'minigame'],
        [BUMPER_BALLS, 'minigame'],
        [0x06, 'minigame'],
        [0x2a, 'minigame'],
        [0x01, 'board-event'],
        [0x36, 'board'],
        [0x3d, 'board'],
        [0x35, 'board-event'],
        [0x7f, 'board'],
        [0x3f, 'board-event'],
        [0x60, 'board-event'],
        [0x62, 'board-event'],
        [0x61, 'cutscene'],
        [0x63, 'cutscene'],
        [0x66, 'title'],
        [0x81, 'title'],
        [0x69, 'menu'],
        [0x83, 'menu'],
        [0x6f, 'menu'],
        [0x7b, 'board-event'],
        [0x80, 'board-event'],
    ])('calls overlay %i a %s', (overlay, kind) => {
        expect(overlayKind(overlay)).toBe(kind);
    });

    it('refuses an overlay the ROM does not have', () => {
        expect(() => overlayKind(0x84)).toThrow(/past ovl_83/);
        expect(() => overlayKind(-1)).toThrow(/past ovl_83/);
        expect(() => overlayKind(0x58)).toThrow(/no overlay 0x58/);
    });

    it('maps each board index to its overlay (D_800C56D0)', () => {
        expect(BOARDS.map(b => b.overlay)).toEqual([0x36, 0x37, 0x38, 0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x7f]);
        expect(() => getBoard(10)).toThrow(/board index 10/);
    });

    it.each([
        ['a board', RAW, { phase: 'in_stage', locationId: 'yoshis-tropical-island', variant: 'board' }],
        ['a board event', { ...RAW, overlay: 0x4d }, { phase: 'cutscene', locationId: 'yoshis-tropical-island', position: null }],
        ['a mini-game', { ...RAW, overlay: BUMPER_BALLS }, { phase: 'in_stage', locationId: 'bumper-balls', variant: 'minigame', counters: {}, flags: {} }],
        ['the unnamed mini-game', { ...RAW, overlay: 0x2a }, { locationId: 'minigame-2a' }],
        ['Mushroom Village', { ...RAW, overlay: 0x69 }, { phase: 'menu', locationId: 'menus', counters: {} }],
        ['the logos', { ...RAW, overlay: 0x66 }, { phase: 'title', locationId: 'menus' }],
        ['the opening', { ...RAW, overlay: 0x61 }, { phase: 'cutscene', locationId: 'menus' }],
    ])('reads %s', (_, raw, expected) => {
        expect(mp1State(raw, 0)).toMatchObject(expected);
        /* the pack reads no item list anywhere: inventory is left out (not tracked), not "holds nothing" */
        expect(mp1State(raw, 0)).not.toHaveProperty('inventory');
    });

    it("counts each player's character, coins, stars and bonus-star tallies, and who's a CPU", () => {
        const state = mp1State(RAW, 0);
        expect(state.counters).toMatchObject({
            turn: 3,
            maxTurns: 20,
            currentPlayer: 3,
            p1Character: 3,
            p1Coins: 14,
            p2Stars: 1,
            p2MinigameCoins: 20,
            p2MostCoins: 31,
            p2Happening: 2,
        });
        expect(state.flags).toEqual({ p1Cpu: false, p2Cpu: true, p3Cpu: true, p4Cpu: true });
    });

    it('refuses a player index past P4, as the read is wrong', () => {
        expect(() => mp1State({ ...RAW, currentPlayer: 4 }, 0)).toThrow(/player index 4 is past P4/);
    });

    it('refuses to describe a board whose state lacks a party counter', () => {
        const state = mp1State(RAW, 0);
        const { p2Coins: _, ...counters } = state.counters ?? {};
        expect(() => mp1Pack.describeState?.({ ...state, counters })).toThrow(/no counter p2Coins/);
    });

    it('refuses a character past DK, as the read is wrong', () => {
        const raw = { ...RAW, players: [player({ character: 6 }), ...RAW.players.slice(1)] };
        expect(() => mp1State(raw, 0)).toThrow(/character 6 is past M_DK/);
    });

    it('places P1 facing the way they walk, and the rivals that are placed', () => {
        const state = mp1State(RAW, 0);
        expect(state.position).toEqual({ x: 100, y: 0, z: -50, headingDeg: 90 });
        expect(state.npcs).toEqual([
            { id: 'p2', label: 'P2 Mario', x: 10, y: 5, z: 20 },
            { id: 'p3', label: 'P3 DK (turn)', x: -40, y: 0, z: 0 },
        ]);
        /* the game's default facing (0, 0, 1) is toward the camera */
        expect(mp1State({ ...RAW, players: [player({ place: { x: 0, y: 0, z: 0, facing: [0, 1] } })] }, 0).position?.headingDeg).toBe(180);
    });

    it('places no one before the board has made the players', () => {
        const raw = { ...RAW, players: RAW.players.map(p => ({ ...p, place: null })) };
        expect(mp1State(raw, 0)).toMatchObject({ position: null });
        expect(mp1State(raw, 0)).not.toHaveProperty('npcs');
    });

    it('names every place the source can emit', () => {
        for (const b of BOARDS) expect(placeName(mp1State({ ...RAW, overlay: b.overlay, board: b.index }, 0).locationId)).toBeTruthy();
        for (const m of ALL_MINIGAMES) expect(placeName(mp1State({ ...RAW, overlay: m.overlay }, 0).locationId)).toBe(m.name);
        expect(placeName('menus')).toBe('the menus');
        expect(() => placeName('nowhere')).toThrow(/not a place/);
        expect(() => minigameSlug(0x36)).toThrow(/not a mini-game/);
        expect(new Set(ALL_MINIGAMES.map(m => m.slug)).size).toBe(ALL_MINIGAMES.length);
    });

    it('describes a board for the AI', () => {
        expect(mp1Pack.describeState?.(mp1State(RAW, 0))).toEqual([
            "Yoshi's Tropical Island, turn 3 of 20, player 3 to go",
            'P1 Yoshi: 0 stars, 14 coins',
            'P2 Mario (CPU): 1 stars, 7 coins',
            'P3 DK (CPU): 0 stars, 10 coins',
            'P4 Wario (CPU): 0 stars, 10 coins',
        ]);
        expect(mp1Pack.describeState?.(mp1State({ ...RAW, overlay: BUMPER_BALLS }, 0))).toEqual(['playing the mini-game Bumper Balls']);
    });

    /* review: before boot copies the main segment, RAM reads 0 everywhere, omovlhisidx included */
    it('reads no state before boot copies the main segment into RAM', () => {
        expect(mp1Source.createSession(console64('CLBE.0').memory)?.poll()).toBeNull();
    });

    it('reads no state before boot starts the first overlay (BSS reads overlay 0)', () => {
        const c = booted();
        c.write(S.omovlhisidx, 2, -1);
        expect(mp1Source.createSession(c.memory)?.poll()).toBeNull();
        c.write(S.omovlhisidx, 2, 0);
        c.write(CURRENT_OVERLAY, 4, 0x66);
        expect(mp1Source.createSession(c.memory)?.poll()).toMatchObject({ phase: 'title' });
    });

    it("reads the console at the decomp's addresses", () => {
        const c = booted();
        c.write(S.omovlhisidx, 2, 1);
        c.write(CURRENT_OVERLAY, 4, YOSHI_BOARD);
        c.write(S.GwSystem + O['GW_SYSTEM.curBoardIndex'], 2, 2);
        c.write(S.GwSystem + O['GW_SYSTEM.maxTurns'], 2, 35);
        c.write(S.GwSystem + O['GW_SYSTEM.currentTurn'], 2, 12);
        c.write(S.GwSystem + O['GW_SYSTEM.curPlayerIndex'], 2, 1);
        const p2 = S.GwPlayer + SIZES.GW_PLAYER;
        c.write(p2 + O['GW_PLAYER.character'], 1, 2);
        c.write(p2 + O['GW_PLAYER.flags'], 2, 1);
        c.write(p2 + O['GW_PLAYER.coins'], 2, 47);
        c.write(p2 + O['GW_PLAYER.stars'], 2, 3);
        c.write(p2 + O['GW_PLAYER.coins_total'], 2, 25);
        c.write(p2 + O['GW_PLAYER.coins_max'], 2, 52);
        c.write(p2 + O['GW_PLAYER.happening_count'], 1, 4);
        const obj = 0x80200000;
        c.write(S.GwPlayer + O['GW_PLAYER.player_obj'], 4, obj);
        c.writeFloat(obj + O['Object.coords'], 120);
        c.writeFloat(obj + O['Object.coords'] + 4, 8);
        c.writeFloat(obj + O['Object.coords'] + 8, -64);
        c.writeFloat(obj + O['Object.unk_18'], -1);
        expect(mp1Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'yoshis-tropical-island',
            position: { x: 120, y: 8, z: -64, headingDeg: 270 },
            flags: { p1Cpu: false, p2Cpu: true },
            counters: {
                turn: 12,
                maxTurns: 35,
                currentPlayer: 2,
                p2Character: 2,
                p2Coins: 47,
                p2Stars: 3,
                p2MinigameCoins: 25,
                p2MostCoins: 52,
                p2Happening: 4,
            },
        });
    });

    /* review: ovl_35 runs between a mini-game and the board it returns to, with the old player_obj
     * slots still pointing into a heap the mini-game reused */
    it.each([0x35, 0x4d])('reads no position in overlay %i, even with a stale player_obj', overlay => {
        const c = booted();
        c.write(S.omovlhisidx, 2, 1);
        c.write(CURRENT_OVERLAY, 4, overlay);
        c.write(S.GwPlayer + O['GW_PLAYER.player_obj'], 4, 0x80200000);
        c.writeFloat(0x80200000 + O['Object.coords'], 55);
        expect(mp1Source.createSession(c.memory)?.poll()).toMatchObject({ phase: 'cutscene', position: null });
    });

    it('reads no position off a board, even with a stale player_obj', () => {
        const c = booted();
        c.write(S.omovlhisidx, 2, 1);
        c.write(CURRENT_OVERLAY, 4, 0x4d);
        c.write(S.GwPlayer + O['GW_PLAYER.player_obj'], 4, 0x80200000);
        expect(mp1Source.createSession(c.memory)?.poll()).toMatchObject({ phase: 'cutscene', position: null });
    });
});

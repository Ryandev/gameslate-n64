import fs from 'node:fs';
import path from 'node:path';
import { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { BOARD_OVERLAY_TABLE, BOARD_SPACES_LOADED, BOARD_SPACES_PTR, CURRENT_OVERLAY, mp1Source, mp1State, overlayKind, type Mp1Player, type Mp1Raw } from './source.js';
import { OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { ALL_MINIGAMES, BOARD_EVENT_NAMES, BOARDS, getBoard, minigameSlug } from './data.js';
import { mp1Pack, placeName } from './pack.js';
import { LIVE_SPACE_TYPES, SPACE_TYPE } from './spaces.js';
import { console64 } from '../fake-console.js';
import { rdramMemory } from '../rdram-memory.js';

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
    spaceTypes: null,
    island: null,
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

    /* HACKED-02: a table key past its table is shown raw, the rest kept (fail-loud.md, "The game's own value", decided 2026-12-17) */
    it('HACKED-02: shows a player index past P4 as held', () => {
        const state = mp1State({ ...RAW, currentPlayer: 4 }, 0);
        expect(state.phase).toBe('in_stage');
        expect(state.counters).toMatchObject({ currentPlayer: 5, p1Coins: 14, p2Stars: 1 });
        expect(mp1Pack.describeState?.(state)?.[0]).toMatch(/, player 5 to go$/);
    });

    it('refuses to describe a board whose state lacks a party counter', () => {
        const state = mp1State(RAW, 0);
        const { p2Coins: _, ...counters } = state.counters ?? {};
        expect(() => mp1Pack.describeState?.({ ...state, counters })).toThrow(/no counter p2Coins/);
    });

    it("HACKED-02: names a character past DK by its number, for that player alone", () => {
        const [, p2, ...rest] = RAW.players;
        if (!p2) throw new Error('RAW has a second player');
        const raw = { ...RAW, players: [player({ character: 6 }), { ...p2, character: 9 }, ...rest] };
        const state = mp1State(raw, 0);
        expect(state.phase).toBe('in_stage');
        expect(state.counters).toMatchObject({ p1Character: 6, p1Coins: 10, p2Character: 9, p3Character: RAW.players[2]?.character });
        expect(mp1Pack.describeState?.(state)).toEqual(expect.arrayContaining(['P1 character #6: 0 stars, 10 coins', 'P2 character #9 (CPU): 1 stars, 7 coins']));
        expect(state.npcs?.[0]?.label).toBe('P2 character #9');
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
        /* the board's init has loaded its spaces (one record) and made the players */
        c.write(BOARD_SPACES_PTR, 4, 0x80300000);
        c.write(S.spaceCnt, 2, 1);
        c.write(BOARD_SPACES_LOADED, 2, 1);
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

    /* a board's spaces as LoadBoardSpaces leaves them: `count` records at 0x80300000, loaded */
    const withSpaces = (overlay: number, types: number[], loaded = 1) => {
        const c = booted();
        c.write(S.omovlhisidx, 2, 1);
        c.write(CURRENT_OVERLAY, 4, overlay);
        c.write(S.GwSystem + O['GW_SYSTEM.curBoardIndex'], 2, getBoard(7).index);
        const records = 0x80300000;
        c.write(BOARD_SPACES_PTR, 4, records);
        c.write(S.spaceCnt, 2, types.length);
        c.write(BOARD_SPACES_LOADED, 2, loaded);
        types.forEach((t, i) => c.write(records + i * SIZES.BoardSpace + O['BoardSpace.spaceType'], 1, t));
        return c;
    };
    const ETERNAL_STAR = 0x3d;
    const DK_BOARD = 0x36;

    /* 2026-12-08 run, frame 32449: DK's Jungle Adventure back from a call, its init not yet run,
     * every player_obj still pointing into the last instance's freed heap (x -0, z 1.9e26): the
     * same state, on DK's own overlay */
    /* a float32 near the run's 1.9e26 that survives the write exactly */
    const STALE_Z = 2 ** 87;
    const staleBoard = () => {
        const c = withSpaces(DK_BOARD, [SPACE_TYPE.star], 0);
        c.write(S.GwSystem + O['GW_SYSTEM.curBoardIndex'], 2, getBoard(0).index);
        return c;
    };
    it("places no one on a board before its init loads the spaces, where player_obj is the last board's", () => {
        const c = staleBoard();
        for (let i = 0; i < 4; i++) {
            const obj = 0x80200000 + i * 0x100;
            c.write(S.GwPlayer + i * SIZES.GW_PLAYER + O['GW_PLAYER.player_obj'], 4, obj);
            c.writeFloat(obj + O['Object.coords'], -0);
            c.writeFloat(obj + O['Object.coords'] + 8, STALE_Z);
            c.writeFloat(obj + O['Object.unk_18'], 1);
        }
        const state = mp1Source.createSession(c.memory)?.poll();
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'dks-jungle-adventure', position: null });
        expect(state).not.toHaveProperty('npcs');
        /* once loaded, the same slots are the board's own players */
        c.write(BOARD_SPACES_LOADED, 2, 1);
        const loaded = mp1Source.createSession(c.memory)?.poll();
        expect(loaded?.position).toEqual({ x: -0, y: 0, z: STALE_Z, headingDeg: 90 });
        expect(loaded?.npcs).toHaveLength(3);
    });

    it('drops the places when the board frees its spaces while they are read', () => {
        const c = staleBoard();
        c.write(BOARD_SPACES_LOADED, 2, 1);
        c.write(S.GwPlayer + O['GW_PLAYER.player_obj'], 4, 0x80200000);
        c.writeFloat(0x80200000 + O['Object.coords'], 120);
        /* loaded for the read before the places, freed by the one after them */
        const freed = hooked(c, BOARD_SPACES_LOADED, (reads, real) => (reads === 1 ? real : new Bytes(new Uint8Array(2))));
        const state = mp1Source.createSession(freed)?.poll();
        expect(state).toMatchObject({ phase: 'in_stage', position: null });
        expect(state).not.toHaveProperty('npcs');
        expect(mp1Source.createSession(c.memory)?.poll()?.position).toMatchObject({ x: 120 });
    });

    it("streams each space's type now on a board, its flag bits masked off", () => {
        const types = [SPACE_TYPE.start, SPACE_TYPE.star, SPACE_TYPE.chance, 0x10 | SPACE_TYPE.star, SPACE_TYPE.blue];
        expect(mp1Source.createSession(withSpaces(ETERNAL_STAR, types).memory)?.poll()?.flagSets).toEqual({
            [LIVE_SPACE_TYPES]: [SPACE_TYPE.start, SPACE_TYPE.star, SPACE_TYPE.chance, SPACE_TYPE.star, SPACE_TYPE.blue],
        });
    });

    it('streams no space types before the spaces load, nor in a board call, where the board has freed them', () => {
        expect(mp1Source.createSession(withSpaces(ETERNAL_STAR, [SPACE_TYPE.star], 0).memory)?.poll()).not.toHaveProperty('flagSets');
        expect(mp1Source.createSession(withSpaces(0x5f, [SPACE_TYPE.star]).memory)?.poll()).not.toHaveProperty('flagSets');
    });

    it('sends no space types from a raw read off a board', () => {
        expect(mp1State({ ...RAW, overlay: 0x5f, spaceTypes: [SPACE_TYPE.star] }, 0)).not.toHaveProperty('flagSets');
        expect(mp1State({ ...RAW, spaceTypes: [SPACE_TYPE.star] }, 0).flagSets).toEqual({ [LIVE_SPACE_TYPES]: [SPACE_TYPE.star] });
    });

    it('names only calls: every named overlay is a board event', () => {
        for (const overlay of BOARD_EVENT_NAMES.keys()) expect(overlayKind(overlay), `overlay ${overlay}`).toBe('board-event');
    });

    /* a console whose reads at `address` go through `hook`, given how many times it was read */
    const hooked = (c: ReturnType<typeof withSpaces>, address: number, hook: (reads: number, real: Bytes | null) => Bytes | null): GameMemory => {
        let reads = 0;
        return {
            ...c.memory,
            read: (a, n) => {
                const real = c.memory.read(a, n);
                return Number(a) === address ? hook(++reads, real) : real;
            },
        };
    };

    it('drops the types when FreeBoardSpaces clears the flag while the records are read', () => {
        const c = withSpaces(ETERNAL_STAR, [SPACE_TYPE.star]);
        const freed = hooked(c, BOARD_SPACES_LOADED, (reads, real) => (reads === 1 ? real : new Bytes(new Uint8Array(2))));
        const state = mp1Source.createSession(freed)?.poll();
        expect(state).toMatchObject({ phase: 'in_stage' });
        expect(state).not.toHaveProperty('flagSets');
    });

    it('refuses loaded spaces whose records or static words do not read', () => {
        const c = withSpaces(ETERNAL_STAR, [SPACE_TYPE.star]);
        expect(() => mp1Source.createSession(hooked(c, 0x80300000, () => null))?.poll()).toThrow(/1 records at 0x80300000 are unreadable/);
        expect(() => mp1Source.createSession(hooked(c, BOARD_SPACES_PTR, () => null))?.poll()).toThrow(/RAM at 0x800d8108 is unreadable/);
        expect(() => mp1Source.createSession(hooked(c, BOARD_SPACES_LOADED, () => null))?.poll()).toThrow(/RAM at 0x800f3290 is unreadable/);
    });

    it('refuses loaded spaces with no records, as the read is wrong', () => {
        const c = withSpaces(ETERNAL_STAR, [SPACE_TYPE.star]);
        c.write(S.spaceCnt, 2, 0);
        expect(() => mp1Source.createSession(c.memory)?.poll()).toThrow(/loaded but read 0 at 0x80300000/);
        c.write(S.spaceCnt, 2, 1);
        c.write(BOARD_SPACES_PTR, 4, 0);
        expect(() => mp1Source.createSession(c.memory)?.poll()).toThrow(/loaded but read 1 at 0x0/);
    });

    it.each([
        [0x5f, "Koopa's visit"],
        [0x65, "Boo's steal"],
        [0x01, 'Chance Time'],
    ])('names the board call %i (%s) the decomp names', (overlay, name) => {
        const state = mp1State({ ...RAW, overlay }, 0);
        expect(state.counters?.['boardEvent']).toBe(overlay);
        expect(mp1Pack.catalogue.counters.find(c => c.id === 'boardEvent')?.display?.[String(overlay)]).toBe(name);
        expect(mp1Pack.describeState?.(state)[1]).toBe(`now: ${name}`);
    });

    it('names no call the decomp leaves unnamed, nor the board itself', () => {
        for (const overlay of [0x35, 0x42, 0x47, 0x60, YOSHI_BOARD]) expect(mp1State({ ...RAW, overlay }, 0).counters).not.toHaveProperty('boardEvent');
        expect(() => mp1Pack.describeState?.({ ...mp1State(RAW, 0), counters: { ...mp1State(RAW, 0).counters, boardEvent: 0x60 } })).toThrow(/board event 96 has no name/);
    });

    it("reads Mini-Game Island's lives and coins (GwQuest) on the island's screens only", () => {
        const c = booted();
        c.write(S.omovlhisidx, 2, 1);
        c.write(S.GwQuest + O['GWQUEST.lifeNum'], 1, 26);
        c.write(S.GwQuest + O['GWQUEST.coinNum'], 1, 60);
        c.write(CURRENT_OVERLAY, 4, 0x71);
        const island = mp1Source.createSession(c.memory)?.poll();
        expect(island).toMatchObject({ phase: 'menu', locationId: 'menus', counters: { islandLives: 26, islandCoins: 60 } });
        expect(island && mp1Pack.describeState?.(island)).toEqual(['on Mini-Game Island with 26 lives and 60 coins']);
        c.write(CURRENT_OVERLAY, 4, 0x69);
        const village = mp1Source.createSession(c.memory)?.poll();
        expect(village?.counters).toEqual({});
        expect(village && mp1Pack.describeState?.(village)).toEqual([]);
    });
});

/*
 * Against the TAS's snapshots, when given (nothing from them is committed): MP1_SNAPSHOTS=<the
 * `gameslate drive tas` folder of TASVideos 6114S, as kept on 2026-12-07: frames 23, 4600, 10500,
 * 63348 and 63648>.
 */
const SNAPSHOTS = process.env['MP1_SNAPSHOTS'];

describe.runIf(SNAPSHOTS)('TAS 6114S, against its snapshots', () => {
    const poll = (frame: string) =>
        mp1Source.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin'))), 'CLBE.0'))?.poll();

    it("reads the island's lives and coins as World 1-1's CLEAR screen shows them (x03, x00)", () => {
        expect(poll('004600')).toMatchObject({ phase: 'menu', locationId: 'menus', counters: { islandLives: 3, islandCoins: 0 } });
    });

    it('reads every kept frame without throwing, and no island counters in a mini-game', () => {
        expect(poll('000023')).toBeNull();
        expect(poll('010500')).toMatchObject({ locationId: 'paddle-battle' });
        expect(poll('010500')?.counters).toEqual({});
        expect(poll('063348')).toMatchObject({ locationId: 'minigame-2a' });
        expect(poll('063348')?.counters).toEqual({});
    });
});

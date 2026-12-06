import { layoutCounterIds } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { dm64Pack } from './pack.js';
import { dm64Source, dm64State, outcomeOf, type Dm64Raw, type Dm64Rival } from './source.js';
import { console64 } from '../fake-console.js';

const P = 'struct_game_state_data';
const RAW: Dm64Raw = {
    mainNo: C.MAIN_GAME,
    gamesel: C.GSL_1PLAY,
    gamemode: C.GMD_NORMAL,
    score: 1200,
    mode: 3,
    viruses: 24,
    level: 5,
    speed: 1,
    gameOver: 0,
    storyFlg: 0,
    cnd: 0,
    playCount: 1,
    rivals: [],
};
const COM: Dm64Rival = { viruses: 18, level: 12, playerType: C.PLAYERTYPE_1, cnd: 0 };
const VS_COM: Dm64Raw = { ...RAW, gamesel: 3, playCount: 2, rivals: [COM] };

describe('Dr. Mario 64', () => {
    it.each([
        ['a 1-player game', RAW, { phase: 'in_stage', locationId: '1-player', variant: 'classic' }],
        ['the pause menu', { ...RAW, mode: C.dm_mode_pause }, { phase: 'paused' }],
        ['the menus', { ...RAW, mainNo: C.MAIN_MENU }, { phase: 'menu', locationId: 'menus', counters: {} }],
        ['the title', { ...RAW, mainNo: C.MAIN_TITLE }, { phase: 'title' }],
        ['the story', { ...RAW, mainNo: C.MAIN_STORY }, { phase: 'cutscene' }],
        /* live, 2026-11-30: the attract demo runs as MAIN_GAME with evs_gamesel GSL_1DEMO */
        ['the attract demo', { ...RAW, gamesel: C.GSL_1DEMO }, { phase: 'title', locationId: 'menus', counters: {}, flags: {} }],
        ['flash rules', { ...RAW, gamemode: C.GMD_FLASH }, { variant: 'flash' }],
        /* story plays as VS COM, and its last stage as 4-player (main_menu.c, main1x.c) */
        ['story mode', { ...VS_COM, storyFlg: 1 }, { locationId: 'story' }],
        ["story's last stage", { ...RAW, gamesel: 2, storyFlg: 1, playCount: 4, rivals: [COM, COM, COM] }, { locationId: 'story' }],
        ["the story ending's message", { ...RAW, mainNo: C.MAIN_TECHMES }, { phase: 'cutscene' }],
    ])('reads %s', (_, raw, expected) => {
        expect(dm64State(raw, 0)).toMatchObject(expected);
        /* the pack reads no item list anywhere: inventory is left out (not tracked), not "holds nothing" */
        expect(dm64State(raw, 0)).not.toHaveProperty('inventory');
    });

    it('shows only the other bottles in play: none alone, one against the computer, three in 4P', () => {
        const rivals = dm64Pack.catalogue.inventoryLayouts.find(l => l.id === 'rivals');
        if (rivals?.kind !== 'counters') throw new Error('no rivals counters layout');
        expect(layoutCounterIds(rivals, dm64State(RAW, 0))).toEqual([]);
        expect(layoutCounterIds(rivals, dm64State(VS_COM, 0))).toEqual(['p2Viruses']);
        const fourPlayers = { ...RAW, gamesel: 2, storyFlg: 1, playCount: 4, rivals: [COM, COM, COM] };
        expect(layoutCounterIds(rivals, dm64State(fourPlayers, 0))).toEqual(['p2Viruses', 'p3Viruses', 'p4Viruses']);
    });

    it('counts the bottle and flags a clear or a game over', () => {
        expect(dm64State(RAW, 0).counters).toEqual({ score: 1200, viruses: 24, level: 5, speed: 1 });
        /* cnd_static is set when a bottle is decided, in 1P and the VS modes alike */
        expect(dm64State({ ...RAW, cnd: C.dm_cnd_win }, 0).flags).toEqual({ stageClear: true, gameOver: false, draw: false });
        expect(dm64State({ ...RAW, cnd: C.dm_cnd_lose }, 0).flags).toEqual({ stageClear: false, gameOver: true, draw: false });
    });

    /* 2026-12-04 review: Score Attack ends a bottle on clear_wait / gover_wait / retire_wait, which read as still playing */
    it.each([
        ['a Score Attack clear', C.dm_cnd_clear_wait, { stageClear: true, gameOver: false }],
        ['a Score Attack time-up', C.dm_cnd_gover_wait, { stageClear: false, gameOver: true }],
        ['a Score Attack top-out', C.dm_cnd_retire_wait, { stageClear: false, gameOver: true }],
        ['a 2P draw', C.dm_cnd_draw, { stageClear: false, gameOver: false, draw: true }],
    ])("flags player 1's %s", (_, cnd, flags) => {
        expect(dm64State({ ...RAW, gamemode: C.GMD_TIME_ATTACK, cnd }, 0).flags).toMatchObject(flags);
    });

    it.each([
        [C.dm_cnd_null, 'playing'],
        [C.dm_cnd_wait, 'playing'],
        [C.dm_cnd_pause, 'playing'],
        [C.dm_cnd_win, 'cleared'],
        [C.dm_cnd_clear_wait, 'cleared'],
        [C.dm_cnd_clear_result, 'cleared'],
        [C.dm_cnd_lose, 'out'],
        [C.dm_cnd_game_over, 'out'],
        [C.dm_cnd_gover_wait, 'out'],
        [C.dm_cnd_gover_result, 'out'],
        [C.dm_cnd_retire_wait, 'out'],
        [C.dm_cnd_retire_result, 'out'],
        [C.dm_cnd_draw, 'draw'],
    ])('reads cnd_static %s as %s', (cnd, outcome) => {
        expect(outcomeOf(cnd, 1)).toBe(outcome);
    });

    it('refuses a cnd_static the game never sets on a bottle', () => {
        /* dm_cnd_training (0x12) is only ever cnd_now */
        expect(() => dm64State({ ...RAW, cnd: 0x12 }, 0)).toThrow(/player 1's cnd_static 18/);
        expect(() => dm64State({ ...VS_COM, rivals: [{ ...COM, cnd: 0x12 }] }, 0)).toThrow(/player 2's cnd_static 18/);
    });

    it("counts a VS COM opponent's bottle and whether it won", () => {
        expect(dm64State(VS_COM, 0)).toMatchObject({
            counters: { viruses: 24, p2Viruses: 18, p2Level: 12 },
            flags: { p2Com: true, p2Cleared: false, p2Out: false },
        });
        const won = dm64State({ ...VS_COM, cnd: C.dm_cnd_lose, rivals: [{ ...COM, cnd: C.dm_cnd_win }] }, 0);
        expect(won.flags).toMatchObject({ gameOver: true, p2Cleared: true, p2Out: false });
    });

    it('counts all four bottles in a 4-player game, people and computers', () => {
        const person: Dm64Rival = { viruses: 3, level: 20, playerType: C.PLAYERTYPE_0, cnd: C.dm_cnd_lose };
        const state = dm64State({ ...RAW, gamesel: 2, playCount: 4, rivals: [person, COM, COM] }, 0);
        expect(state.counters).toMatchObject({ p2Viruses: 3, p3Viruses: 18, p4Viruses: 18, p4Level: 12 });
        expect(state.flags).toMatchObject({ p2Com: false, p2Out: true, p3Com: true, p4Com: true });
    });

    it('has no other bottles in a 1-player game or outside play', () => {
        expect(Object.keys(dm64State(RAW, 0).counters ?? {})).toEqual(['score', 'viruses', 'level', 'speed']);
        expect(dm64State({ ...VS_COM, mainNo: C.MAIN_MENU }, 0).counters).toEqual({});
    });

    /* evs_playcnt is only checked in play: before the first game it can be anything */
    it.each([
        ['the menus', { mainNo: C.MAIN_MENU, playCount: 0 }, 'menu'],
        ['the attract demo', { gamesel: C.GSL_1DEMO, playCount: 3 }, 'title'],
    ])('ignores the bottles in %s', (_, change, phase) => {
        expect(dm64State({ ...RAW, ...change }, 0).phase).toBe(phase);
    });

    it.each([
        ['no bottles in play', { playCount: 0 }, /evs_playcnt 0/],
        ['three bottles (no mode has three)', { playCount: 3, rivals: [COM, COM] }, /evs_playcnt 3/],
        ['fewer rivals than bottles', { playCount: 4, rivals: [COM] }, /1 rivals read for 4 bottles/],
        ['a player_type the game never sets', { rivals: [{ ...COM, playerType: 2 }] }, /player 2's player_type 2/],
    ])('refuses %s while playing', (_, change, message) => {
        expect(() => dm64State({ ...VS_COM, ...change }, 0)).toThrow(message);
    });

    it.each([
        ['a computer that cleared', { ...COM, cnd: C.dm_cnd_win }, 'P2 (COM): 18 viruses left at virus level 12, cleared'],
        ['a computer still playing', COM, 'P2 (COM): 18 viruses left at virus level 12'],
        [
            'a person who is out',
            { viruses: 3, level: 20, playerType: C.PLAYERTYPE_0, cnd: C.dm_cnd_lose },
            'P2: 3 viruses left at virus level 20, out',
        ],
    ])('describes %s for the AI', (_, rival, line) => {
        expect(dm64Pack.describeState?.(dm64State({ ...VS_COM, rivals: [rival] }, 0))?.at(-1)).toBe(line);
    });

    it('describes no other bottles in a 1-player game', () => {
        expect(dm64Pack.describeState?.(dm64State(RAW, 0))).toHaveLength(2);
    });

    it("reads player 1 at the decomp's addresses", () => {
        const c = console64('NN6E.0');
        c.write(S.main_no, 4, C.MAIN_GAME);
        c.write(S.evs_gamesel, 4, C.GSL_1PLAY);
        c.write(S.evs_playcnt, 1, 1);
        c.write(S.game_state_data + O[`${P}.game_score`], 4, 4500);
        c.write(S.game_state_data + O[`${P}.virus_number`], 1, 12);
        c.write(S.game_state_data + O[`${P}.virus_level`], 1, 10);
        expect(dm64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            counters: { score: 4500, viruses: 12, level: 10 },
        });
    });

    it("reads player 2's bottle one struct after player 1's", () => {
        const c = console64('NN6E.0');
        const p2 = S.game_state_data + SIZES.struct_game_state_data;
        c.write(S.main_no, 4, C.MAIN_GAME);
        c.write(S.evs_gamesel, 4, 3);
        c.write(S.evs_playcnt, 1, 2);
        c.write(p2 + O[`${P}.virus_number`], 1, 7);
        c.write(p2 + O[`${P}.virus_level`], 1, 15);
        c.write(p2 + O[`${P}.player_type`], 1, C.PLAYERTYPE_1);
        c.write(p2 + O[`${P}.cnd_static`], 4, C.dm_cnd_win);
        expect(dm64Source.createSession(c.memory)?.poll()).toMatchObject({
            counters: { p2Viruses: 7, p2Level: 15 },
            flags: { stageClear: false, p2Com: true, p2Cleared: true, p2Out: false },
        });
    });

    it('reads the menus without reading the other bottles', () => {
        const c = console64('NN6E.0');
        c.write(S.main_no, 4, C.MAIN_MENU);
        c.write(S.evs_playcnt, 1, 4);
        const p2 = BigInt(S.game_state_data + SIZES.struct_game_state_data);
        const gaps = { ...c.memory, read: (a: bigint, n: number) => (a === p2 ? null : c.memory.read(a, n)) };
        expect(dm64Source.createSession(gaps)?.poll()).toMatchObject({ phase: 'menu' });
    });

    it('polls nothing while a bottle in play cannot be read', () => {
        const c = console64('NN6E.0');
        c.write(S.main_no, 4, C.MAIN_GAME);
        c.write(S.evs_playcnt, 1, 4);
        const p4 = BigInt(S.game_state_data + 3 * SIZES.struct_game_state_data);
        const gaps = { ...c.memory, read: (a: bigint, n: number) => (a === p4 ? null : c.memory.read(a, n)) };
        expect(dm64Source.createSession(gaps)?.poll()).toBeNull();
    });
});

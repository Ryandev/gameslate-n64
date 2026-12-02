import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from '../plugin/dr-mario-64/addresses.js';
import { dm64Source, dm64State, type Dm64Raw } from '../plugin/dr-mario-64/source.js';
import { console64 } from './console.js';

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
};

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
        ['story mode', { ...RAW, gamesel: 3, storyFlg: 1 }, { locationId: 'story' }],
        ["story's last stage", { ...RAW, gamesel: 2, storyFlg: 1 }, { locationId: 'story' }],
        ["the story ending's message", { ...RAW, mainNo: C.MAIN_TECHMES }, { phase: 'cutscene' }],
    ])('reads %s', (_, raw, expected) => {
        expect(dm64State(raw, 0)).toMatchObject(expected);
    });

    it('counts the bottle and flags a clear or a game over', () => {
        expect(dm64State(RAW, 0).counters).toEqual({ score: 1200, viruses: 24, level: 5, speed: 1 });
        /* cnd_static is set when a bottle is decided, in 1P and the VS modes alike */
        expect(dm64State({ ...RAW, cnd: C.dm_cnd_win }, 0).flags).toEqual({ stageClear: true, gameOver: false });
        expect(dm64State({ ...RAW, gamesel: 3, cnd: C.dm_cnd_lose }, 0).flags).toEqual({ stageClear: false, gameOver: true });
    });

    it("reads player 1 at the decomp's addresses", () => {
        const c = console64('NN6E.0');
        c.write(S.main_no, 4, C.MAIN_GAME);
        c.write(S.evs_gamesel, 4, C.GSL_1PLAY);
        c.write(S.game_state_data + O[`${P}.game_score`], 4, 4500);
        c.write(S.game_state_data + O[`${P}.virus_number`], 1, 12);
        c.write(S.game_state_data + O[`${P}.virus_level`], 1, 10);
        expect(dm64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            counters: { score: 4500, viruses: 12, level: 10 },
        });
    });
});

import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SYMBOLS as S } from '../plugin/pokemon-puzzle-league/addresses.js';
import { MODES, PLACES } from '../plugin/pokemon-puzzle-league/places.js';
import { getMode, pplSource, pplState, type PplRaw } from '../plugin/pokemon-puzzle-league/source.js';
import { placeName, pplPack } from '../plugin/pokemon-puzzle-league/pack.js';
import { console64 } from './console.js';

const MT_1P_ENDLESS_NAME = 5;
const MT_1P_CLEAR_NAME = 13;
const MT_MAIN = 3;

/* live, 2026-12-03: a 2D Endless round on Easy in play at 2:11, score 610, speed level 2 (it ended there) */
const RAW: PplRaw = {
    main: C.GMAIN_387,
    status: 0x300,
    typeMenu: MT_1P_ENDLESS_NAME,
    totalPlayer: 1,
    dimension: C.DIMENSION_2D,
    hour: 0,
    minute: 2,
    second: 11,
    wellGame: 1,
    stage: 1,
    stageStep: 1,
    score: 610,
    speedLevel: 2,
};

describe('Pokémon Puzzle League', () => {
    it('reads a round: the mode, 2D or 3D, and the HUD numbers', () => {
        expect(pplState(RAW, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'endless',
            variant: '2d',
            position: null,
            inventory: [],
            objectives: {},
            flags: { roundOver: false },
            counters: { score: 610, speedLevel: 2, timeSec: 131, players: 1 },
        });
    });

    it.each([
        ['boot, before pon_main sets gMain', { main: 0 }, null],
        /* live: the title cycles through rules demos (GMAIN_TUTORIAL) with GAME_STATUS_FLAG_80 */
        ['the rules demo', { main: C.GMAIN_TUTORIAL, status: 0x03800080 }, { phase: 'title', locationId: 'menus', counters: {} }],
        ['an endless demo', { main: C.GMAIN_387, status: 0x80, typeMenu: 0 }, { phase: 'title', locationId: 'menus' }],
        /* title.c starts every Endless and VS demo at the countdown */
        ["a demo's countdown", { main: C.GMAIN_384, status: 0x80, typeMenu: 0 }, { phase: 'title', locationId: 'menus' }],
        /* review: the rules and mimic screens set GMAIN_38E for a moment while they draw (mimic.c) */
        ["the rules demo's AllDeadBlocks", { main: 0x390, status: 0x80, typeMenu: 0, speedLevel: 0 }, { phase: 'title', locationId: 'menus' }],
        ["a demo's draw", { main: C.GMAIN_38E, status: 0x80, typeMenu: 0, speedLevel: 0 }, { phase: 'title', locationId: 'menus' }],
        ['How to Play as it draws', { main: C.GMAIN_38E, typeMenu: 40, speedLevel: 0 }, { phase: 'cutscene', locationId: 'how-to-play', counters: {}, flags: {} }],
        ['How to Play at a results value', { main: 0x390, typeMenu: 41 }, { phase: 'cutscene', locationId: 'how-to-play' }],
        ['a mimic demo', { main: C.GMAIN_MIMIC, status: 0x80, typeMenu: 0 }, { phase: 'title', locationId: 'menus' }],
        /* live: the flag stays set on the title after a demo (pinned observation: the title reads title either way) */
        ['the title after a demo', { main: C.GMAIN_TITLE, status: 0x380 }, { phase: 'title' }],
        ['the title', { main: C.GMAIN_TITLE }, { phase: 'title' }],
        ['the village menu', { main: C.GMAIN_258, typeMenu: MT_MAIN }, { phase: 'menu', locationId: 'menus', counters: {} }],
        /* live: the game settings screen after a round */
        ['the menus after a round', { main: C.GMAIN_2BC }, { phase: 'menu' }],
        ['the puzzle editor', { main: C.GMAIN_EDITOR }, { phase: 'menu' }],
        ['a story scene', { main: C.GMAIN_STORY }, { phase: 'cutscene', locationId: 'menus' }],
        ["a stage clear's intro", { main: C.GMAIN_STAGE_CLEAR_INTRO }, { phase: 'cutscene' }],
        ['How to Play, played', { main: C.GMAIN_TUTORIAL }, { phase: 'cutscene' }],
        /* live: "READY" before the round */
        ['the countdown', { main: C.GMAIN_384, score: 0, minute: 0, second: 0 }, { phase: 'in_stage', counters: { score: 0 } }],
        /* live: Start stops the clock with gMain at 0x388 */
        ['the pause', { main: C.GMAIN_388 }, { phase: 'paused', locationId: 'endless', counters: { score: 610 } }],
        ['the round ending', { main: C.GMAIN_38E }, { phase: 'in_stage', flags: { roundOver: true } }],
        /* live: the results went 0x391, then 0x396, one past the enum */
        ['the results', { main: 0x391 }, { flags: { roundOver: true } }],
        ['the last results screen', { main: 0x396 }, { flags: { roundOver: true }, counters: { score: 610 } }],
        ['a bonus stage', { main: C.GMAIN_BONUS }, { phase: 'in_stage' }],
        ['a mimic round', { main: C.GMAIN_MIMIC, typeMenu: 44 }, { phase: 'in_stage', locationId: 'practice' }],
        /* live: 3D Endless, gTheGame.dimension 2 */
        ['3D', { dimension: C.DIMENSION_3D }, { variant: '3d' }],
        /* live: Line Clear on its Stage 1-1, speed level 3 */
        ['Line Clear', { typeMenu: MT_1P_CLEAR_NAME, speedLevel: 3 }, { locationId: 'line-clear', counters: { stage: 1, stageStep: 1, speedLevel: 3 } }],
        /* review: the HUD leaves the stage off when the well's menu.game is 5 */
        ['Line Clear without a stage', { typeMenu: MT_1P_CLEAR_NAME, wellGame: 5 }, { locationId: 'line-clear', counters: { score: 610, speedLevel: 2, timeSec: 131, players: 1 } }],
        ['4 players', { typeMenu: 37, totalPlayer: 4 }, { locationId: '4p', counters: { players: 4 } }],
        ['an hour in', { hour: 1 }, { counters: { timeSec: 3731 } }],
        ['the top speed level', { speedLevel: 99 }, { counters: { speedLevel: 99 } }],
        ['the first speed level', { speedLevel: 1 }, { counters: { speedLevel: 1 } }],
        ['the last second of a minute', { minute: 59, second: 59 }, { counters: { timeSec: 3599 } }],
    ] as const)('reads %s', (_, change, expected) => {
        const state = pplState({ ...RAW, ...change }, 0);
        if (expected === null) expect(state).toBeNull();
        else expect(state).toMatchObject(expected);
    });

    it("shows Line Clear's stage only in Line Clear", () => {
        expect(pplState(RAW, 0)?.counters).not.toHaveProperty('stage');
    });

    it('refuses values the game never holds, as the read is wrong', () => {
        expect(() => pplState({ ...RAW, main: C.GMAIN_14D }, 0)).toThrow(/gMain 0x14d/);
        expect(() => pplState({ ...RAW, main: 0x397 }, 0)).toThrow(/gMain 0x397/);
        expect(() => pplState({ ...RAW, main: 0x385 }, 0)).toThrow(/gMain 0x385/);
        expect(() => pplState({ ...RAW, typeMenu: MT_MAIN }, 0)).toThrow(/geTypeMenu 3/);
        expect(() => pplState({ ...RAW, typeMenu: 46 }, 0)).toThrow(/geTypeMenu 46/);
        expect(() => pplState({ ...RAW, totalPlayer: 0 }, 0)).toThrow(/totalPlayer 0/);
        expect(() => pplState({ ...RAW, totalPlayer: 5 }, 0)).toThrow(/totalPlayer 5/);
        expect(() => pplState({ ...RAW, dimension: 0 }, 0)).toThrow(/dimension 0/);
        expect(() => pplState({ ...RAW, second: 60 }, 0)).toThrow(/clock 2:60/);
        expect(() => pplState({ ...RAW, minute: -1 }, 0)).toThrow(/clock -1:11/);
        expect(() => pplState({ ...RAW, hour: -1 }, 0)).toThrow(/hour -1/);
        expect(() => pplState({ ...RAW, score: -5 }, 0)).toThrow(/score -5/);
        expect(() => pplState({ ...RAW, speedLevel: 0 }, 0)).toThrow(/speed level 0/);
        expect(() => pplState({ ...RAW, speedLevel: 100 }, 0)).toThrow(/speed level 100/);
        /* a menu's values are not checked: they hold the last round's */
        expect(pplState({ ...RAW, main: C.GMAIN_258, speedLevel: 0, dimension: 0 }, 0)?.phase).toBe('menu');
    });

    it('covers enum_TypeMenu 5 to 45 with modes that do not overlap', () => {
        for (let t = 5; t <= 45; t++) expect(MODES.filter(m => t >= m.first && t <= m.last)).toHaveLength(1);
        expect(getMode(45).slug).toBe('practice');
        expect(() => getMode(4)).toThrow(/geTypeMenu 4/);
    });

    it('names every place the source can send, and describes a round for the AI', () => {
        const sent = new Set<string>(['menus']);
        for (let typeMenu = 5; typeMenu <= 45; typeMenu++) sent.add(pplState({ ...RAW, typeMenu }, 0)?.locationId ?? '');
        expect([...sent].sort()).toEqual(Object.keys(PLACES).sort());
        expect(() => placeName('nowhere')).toThrow(/not a Puzzle League place/);
        const describe = (raw: PplRaw) => {
            const state = pplState(raw, 0);
            if (!state) throw new Error('no state');
            return pplPack.describeState?.(state);
        };
        expect(describe(RAW)).toEqual(['Endless (Marathon), 2D', 'score 610, speed level 2, 2:11 played']);
        expect(describe({ ...RAW, typeMenu: MT_1P_CLEAR_NAME, dimension: C.DIMENSION_3D, main: 0x391, second: 5 })).toEqual([
            'Line Clear (Spa Service), 3D',
            'stage 1-1, score 610, speed level 2, 2:05 played, round over',
        ]);
        expect(describe({ ...RAW, main: C.GMAIN_TITLE })).toEqual(['Menus']);
        const state = pplState(RAW, 0);
        if (!state) throw new Error('no state');
        expect(() => pplPack.describeState?.({ ...state, variant: undefined })).toThrow(/2D or 3D/);
        expect(() => pplPack.describeState?.({ ...state, counters: {} })).toThrow(/score, speed level and clock/);
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NPNE.0');
        const well = S.gTheGame + O['Game.tetrisWell'];
        c.write(S.gMain, 4, C.GMAIN_387);
        c.write(S.gGameStatus, 4, 0x300);
        c.write(S.geTypeMenu, 4, MT_1P_CLEAR_NAME);
        c.write(S.gTheGame + O['Game.totalPlayer'], 4, 1);
        c.write(S.gTheGame + O['Game.dimension'], 4, C.DIMENSION_3D);
        c.write(S.gTheGame + O['Game.hour'], 4, 1);
        c.write(S.gTheGame + O['Game.minute'], 4, 1);
        c.write(S.gTheGame + O['Game.second'], 4, 8);
        /* review: the HUD draws the stage from the well's own menu, not gTheGame.menu */
        c.write(S.gTheGame + O['Game.menu'] + O['menu_t.stage'], 4, 9);
        c.write(well + O['tetWell.menu'] + O['menu_t.stage'], 4, 2);
        c.write(well + O['tetWell.menu'] + O['menu_t.speed'], 4, 3);
        c.write(well + O['tetWell.score'], 4, 150);
        c.write(well + O['tetWell.state'] + O['state_t.currLevel'], 4, 2);
        expect(pplSource.createSession(c.memory)?.poll()).toEqual(
            expect.objectContaining({
                phase: 'in_stage',
                locationId: 'line-clear',
                variant: '3d',
                counters: { score: 150, speedLevel: 2, timeSec: 3668, players: 1, stage: 2, stageStep: 3 },
            }),
        );
    });

    it('reads the attract flag from gGameStatus in RAM', () => {
        const c = console64('NPNE.0');
        c.write(S.gMain, 4, C.GMAIN_384);
        c.write(S.gGameStatus, 4, C.GAME_STATUS_FLAG_80);
        expect(pplSource.createSession(c.memory)?.poll()).toMatchObject({ phase: 'title', locationId: 'menus' });
    });

    it('reads no state from a console still at its zeros', () => {
        expect(pplSource.createSession(console64('NPNE.0').memory)?.poll()).toBeNull();
    });
});

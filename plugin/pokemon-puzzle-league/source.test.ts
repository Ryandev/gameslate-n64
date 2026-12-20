import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { PLACES } from './places.js';
import { getMode, pplSource, pplState, type PplRaw, type PplWell } from './source.js';
import { placeName, pplPack } from './pack.js';
import { console64 } from '../fake-console.js';

/* gGameStatus as read live: the win record (bits 8-11) at 3, as title.c sets it at boot */
const STATUS = 0x300;
const P1: PplWell = { score: 610, speedLevel: 2, game: 1, stage: 1, speed: 1, roundsWon: 0 };
/* InitGameStateVar copies gTheGame.menu into each well; a 1-player round leaves well 2 at zeros */
const IDLE: PplWell = { score: 0, speedLevel: 0, game: 0, stage: 0, speed: 0, roundsWon: 0 };

/* live, 2026-12-03: a 2D Endless round on Easy in play at 2:11, score 610, speed level 2 (it ended
 * there); geTypeMenu read 5, the Endless level screen the launcher sets gSelection 0x8C from */
const RAW: PplRaw = {
    main: C.GMAIN_387,
    status: STATUS,
    selection: C.SELECTION_8C,
    totalPlayer: 1,
    dimension: C.DIMENSION_2D,
    hour: 0,
    minute: 2,
    second: 11,
    wells: [P1, IDLE],
};
const withP1 = (change: Partial<PplWell>, raw: Partial<PplRaw> = {}): Partial<PplRaw> => ({ ...raw, wells: [{ ...P1, ...change }, IDLE] });
/* a 1P VS round against the computer: player 1 has won a round, on Hard, at the fifth trainer */
const VS: Partial<PplRaw> = {
    selection: C.SELECTION_96,
    totalPlayer: 2,
    wells: [
        { ...P1, game: 3, stage: 5, roundsWon: 1 },
        { score: 220, speedLevel: 4, game: 3, stage: 5, speed: 1, roundsWon: 0 },
    ],
};
/* a 2-player VS round: one match each so far, the second round under way */
const VS_2P: Partial<PplRaw> = {
    selection: C.SELECTION_A0,
    totalPlayer: 2,
    wells: [
        { ...P1, game: 1, speed: 5, roundsWon: 1 },
        { score: 300, speedLevel: 5, game: 1, stage: 1, speed: 3, roundsWon: 0 },
    ],
};

describe('Pokémon Puzzle League', () => {
    it('reads a round: the mode, 2D or 3D, and the HUD numbers', () => {
        expect(pplState(RAW, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'endless',
            variant: '2d',
            position: null,
            objectives: {},
            flags: { roundOver: false },
            counters: { score: 610, speedLevel: 2, timeSec: 131, players: 1, difficulty: 1 },
        });
    });

    it.each([
        ['boot, before pon_main sets gMain', { main: 0 }, null],
        /* live: the title cycles through rules demos (GMAIN_TUTORIAL) with GAME_STATUS_FLAG_80 */
        ['the rules demo', { main: C.GMAIN_TUTORIAL, status: 0x03800080 }, { phase: 'title', locationId: 'menus', counters: {} }],
        ['an endless demo', { main: C.GMAIN_387, status: 0x80, selection: 0 }, { phase: 'title', locationId: 'menus' }],
        /* title.c starts every Endless and VS demo at the countdown */
        ["a demo's countdown", { main: C.GMAIN_384, status: 0x80, selection: 0 }, { phase: 'title', locationId: 'menus' }],
        /* review: the rules and mimic screens set GMAIN_38E for a moment while they draw (mimic.c) */
        ["the rules demo's AllDeadBlocks", { main: 0x390, status: 0x80, ...withP1({ speedLevel: 0 }, { selection: 0 }) }, { phase: 'title', locationId: 'menus' }],
        ["a demo's draw", { main: C.GMAIN_38E, status: 0x80, ...withP1({ speedLevel: 0 }, { selection: 0 }) }, { phase: 'title', locationId: 'menus' }],
        ['How to Play as it draws', { main: C.GMAIN_38E, ...withP1({ speedLevel: 0 }, { selection: C.SELECTION_64 }) }, { phase: 'cutscene', locationId: 'how-to-play', counters: {}, flags: {} }],
        ['How to Play at a results value', { main: 0x390, selection: C.SELECTION_64 }, { phase: 'cutscene', locationId: 'how-to-play' }],
        ['a mimic demo', { main: C.GMAIN_MIMIC, status: 0x80, selection: 0 }, { phase: 'title', locationId: 'menus' }],
        /* live: the flag stays set on the title after a demo (pinned observation: the title reads title either way) */
        ['the title after a demo', { main: C.GMAIN_TITLE, status: 0x380 }, { phase: 'title' }],
        ['the title', { main: C.GMAIN_TITLE }, { phase: 'title' }],
        ['the village menu', { main: C.GMAIN_258, selection: 0 }, { phase: 'menu', locationId: 'menus', counters: {} }],
        /* live: the game settings screen after a round */
        ['the menus after a round', { main: C.GMAIN_2BC }, { phase: 'menu' }],
        ['the puzzle editor', { main: C.GMAIN_EDITOR }, { phase: 'menu' }],
        ['a story scene', { main: C.GMAIN_STORY }, { phase: 'cutscene', locationId: 'menus' }],
        ["a stage clear's intro", { main: C.GMAIN_STAGE_CLEAR_INTRO }, { phase: 'cutscene' }],
        ['How to Play, played', { main: C.GMAIN_TUTORIAL }, { phase: 'cutscene' }],
        /* live: "READY" before the round */
        ['the countdown', { main: C.GMAIN_384, ...withP1({ score: 0 }), minute: 0, second: 0 }, { phase: 'in_stage', counters: { score: 0 } }],
        /* live: Start stops the clock with gMain at 0x388 */
        ['the pause', { main: C.GMAIN_388 }, { phase: 'paused', locationId: 'endless', counters: { score: 610 } }],
        ['the round ending', { main: C.GMAIN_38E }, { phase: 'in_stage', flags: { roundOver: true } }],
        /* live: the results went 0x391, then 0x396, one past the enum */
        ['the results', { main: 0x391 }, { flags: { roundOver: true } }],
        ['the last results screen', { main: 0x396 }, { flags: { roundOver: true }, counters: { score: 610 } }],
        ['a bonus stage', { main: C.GMAIN_BONUS }, { phase: 'in_stage' }],
        /* the practice pages' demo and mimic screens (the launcher sets 0x6E) */
        ['a mimic round', { main: C.GMAIN_MIMIC, selection: C.SELECTION_6E }, { phase: 'in_stage', locationId: 'practice' }],
        /* Practice's endless page: 0x8C with no difficulty, menu.game 0 */
        ['Practice', withP1({ game: 0 }), { locationId: 'practice', counters: { score: 610, speedLevel: 2, timeSec: 131, players: 1 } }],
        /* live: 3D Endless, gTheGame.dimension 2 */
        ['3D', { dimension: C.DIMENSION_3D }, { variant: '3d' }],
        /* live: Line Clear on its Stage 1-1, speed level 3 */
        ['Line Clear', withP1({ game: 2, speedLevel: 3 }, { selection: C.SELECTION_AA }), { locationId: 'line-clear', counters: { stage: 1, stageStep: 1, speedLevel: 3 } }],
        /* review: the HUD leaves the stage off when the well's menu.game is 5 */
        ['Line Clear without a stage', withP1({ game: 5 }, { selection: C.SELECTION_AA }), { locationId: 'line-clear', counters: { score: 610, speedLevel: 2, timeSec: 131, players: 1 } }],
        /* the launcher: menu.game 1-3 from the level screen's three difficulty cursors */
        ['Endless on Normal', withP1({ game: 2 }), { locationId: 'endless', counters: { difficulty: 2 } }],
        /* live, 2026-12-03: Hard read 3 */
        ['Endless on Hard', withP1({ game: 3 }), { locationId: 'endless', counters: { difficulty: 3 } }],
        ['Time Attack', withP1({ game: 2 }, { selection: C.SELECTION_BE }), { locationId: 'time-attack', counters: { difficulty: 2, score: 610 } }],
        ['Puzzle', { selection: C.SELECTION_82 }, { locationId: 'puzzle', counters: { score: 610, speedLevel: 2, timeSec: 131, players: 1 } }],
        /* the launcher sets 0x78 as it opens the puzzle editor (GMAIN_EDITOR); a custom puzzle is played at 0x82 */
        ["the puzzle editor's selection", { selection: C.SELECTION_78 }, { locationId: 'puzzle' }],
        [
            '1P VS',
            VS,
            {
                locationId: 'vs',
                counters: { score: 610, timeSec: 131, players: 2, difficulty: 3, opponent: 5, roundsWon: 1, p2RoundsWon: 0, roundsToWin: 3 },
            },
        ],
        /* player_t.h: kPLAYER1V_kULTRA, the fifth */
        ['1P VS on the hardest', { ...VS, wells: [{ ...P1, game: 5, stage: 16 }, IDLE] }, { counters: { difficulty: 5, opponent: 16 } }],
        /* against an opponent the well's currLevel isn't what the HUD draws, so it isn't checked */
        ['1P VS at a currLevel past 99', { ...VS, wells: [{ ...P1, game: 1, stage: 1, speedLevel: 120 }, IDLE] }, { locationId: 'vs' }],
        [
            '2-player VS',
            VS_2P,
            {
                locationId: '2p-vs',
                counters: { score: 610, timeSec: 131, players: 2, level: 5, p2Level: 3, roundsWon: 1, p2RoundsWon: 0, roundsToWin: 3, matchesWon: 1, p2MatchesWon: 1 },
            },
        ],
        /* the attract VS 2D demo, 2026-12-08 (RetroArch, frame 45600): the HUD drew POINT 0-0,
         * LEVEL 5-5 and 0'28 while each well's currLevel read 18 */
        [
            'the 2-player VS demo as a round',
            {
                selection: C.SELECTION_A0,
                totalPlayer: 2,
                second: 28,
                minute: 0,
                wells: [
                    { score: 883, speedLevel: 18, game: 0, stage: 201, speed: 5, roundsWon: 0 },
                    { score: 2353, speedLevel: 18, game: 0, stage: 603, speed: 5, roundsWon: 0 },
                ],
            },
            { counters: { score: 883, timeSec: 28, players: 2, level: 5, p2Level: 5, roundsWon: 0, p2RoundsWon: 0, roundsToWin: 3, matchesWon: 0, p2MatchesWon: 0 } },
        ],
        ['2-player Line Clear', { ...VS_2P, selection: C.SELECTION_B4 }, { locationId: '2p-line-clear', counters: { matchesWon: 1, p2MatchesWon: 1, level: 5, p2Level: 3 } }],
        [
            '2-player Time Attack',
            { ...VS_2P, selection: C.SELECTION_C8 },
            { locationId: '2p-time-attack', counters: { score: 610, p2Score: 300, roundsWon: 1, p2RoundsWon: 0, roundsToWin: 3, players: 2 } },
        ],
        /* end.c: a match is won when a side's rounds reach the record */
        ['a match won', { ...VS_2P, main: 0x392, wells: [{ ...P1, game: 2, roundsWon: 3, speed: 5 }, { ...IDLE, speed: 3 }] }, { flags: { roundOver: true }, counters: { roundsWon: 3, matchesWon: 2 } }],
        ['a 1-round match', { ...VS_2P, status: 0x100 }, { counters: { roundsToWin: 1 } }],
        /* only bits 8-11 are the win record: the bits around them don't change it */
        ['the win record among other status bits', { ...VS, status: 0x03800300 }, { counters: { roundsToWin: 3 } }],
        /* the 2D results don't raise 1P VS's menu.game (end.c, 0x394), so the difficulty stays */
        ['a 2D 1P VS match won', { ...VS, main: C.GMAIN_392, wells: [{ ...P1, game: 3, stage: 5, roundsWon: 3 }, IDLE] }, { counters: { difficulty: 3 } }],
        ['an hour in', { hour: 1 }, { counters: { timeSec: 3731 } }],
        ['the top speed level', withP1({ speedLevel: 99 }), { counters: { speedLevel: 99 } }],
        ['the first speed level', withP1({ speedLevel: 1 }), { counters: { speedLevel: 1 } }],
        ['the last second of a minute', { minute: 59, second: 59 }, { counters: { timeSec: 3599 } }],
    ] as const)('reads %s', (_, change, expected) => {
        const state = pplState({ ...RAW, ...change }, 0);
        if (expected === null) expect(state).toBeNull();
        else expect(state).toMatchObject(expected);
    });

    it('leaves out 1P VS difficulty once a 3D match win has raised it', () => {
        /* review: DoGameOver3D's GMAIN_392 adds one to player 1's menu.game on a match win in every
         * mode, so Ultra (5) reads 6 on the results */
        const won = pplState({ ...RAW, ...VS, dimension: C.DIMENSION_3D, main: C.GMAIN_392, wells: [{ ...P1, game: 6, stage: 5, roundsWon: 3 }, IDLE] }, 0);
        expect(won?.counters).toMatchObject({ roundsWon: 3, roundsToWin: 3, opponent: 5 });
        expect(won?.counters).not.toHaveProperty('difficulty');
        /* until the match is won, the difficulty is read as ever */
        expect(pplState({ ...RAW, ...VS, dimension: C.DIMENSION_3D, main: C.GMAIN_392 }, 0)?.counters).toMatchObject({ difficulty: 3 });
    });

    it('gives the 2-player modes their levels and no speed level', () => {
        expect(pplState({ ...RAW, ...VS_2P, selection: C.SELECTION_B4 }, 0)?.counters).toEqual({
            score: 610,
            timeSec: 131,
            players: 2,
            level: 5,
            p2Level: 3,
            roundsWon: 1,
            p2RoundsWon: 0,
            roundsToWin: 3,
            matchesWon: 1,
            p2MatchesWon: 1,
        });
        expect(pplState({ ...RAW, ...VS_2P, selection: C.SELECTION_C8 }, 0)?.counters).not.toHaveProperty('speedLevel');
    });

    it("shows Line Clear's stage only in Line Clear", () => {
        expect(pplState(RAW, 0)?.counters).not.toHaveProperty('stage');
    });

    it('refuses values the game never holds, as the read is wrong', () => {
        expect(() => pplState({ ...RAW, main: C.GMAIN_14D }, 0)).toThrow(/gMain 0x14d/);
        expect(() => pplState({ ...RAW, main: 0x397 }, 0)).toThrow(/gMain 0x397/);
        expect(() => pplState({ ...RAW, main: 0x385 }, 0)).toThrow(/gMain 0x385/);
        /* selection.h names 0x6F, 0x83 and 0xA1, but nothing sets them */
        expect(() => pplState({ ...RAW, selection: 0x6f }, 0)).toThrow(/gSelection 111/);
        expect(() => pplState({ ...RAW, selection: 0 }, 0)).toThrow(/gSelection 0/);
        expect(() => pplState({ ...RAW, totalPlayer: 0 }, 0)).toThrow(/totalPlayer 0/);
        expect(() => pplState({ ...RAW, totalPlayer: 3 }, 0)).toThrow(/totalPlayer 3/);
        expect(() => pplState({ ...RAW, dimension: 0 }, 0)).toThrow(/dimension 0/);
        expect(() => pplState({ ...RAW, ...VS, totalPlayer: 1 }, 0)).toThrow(/vs has 1 players, not 2/);
        /* a menu's values are not checked: they hold the last round's */
        expect(pplState({ ...RAW, main: C.GMAIN_258, selection: 0, dimension: 0, ...withP1({ speedLevel: 0 }) }, 0)?.phase).toBe('menu');
    });

    /* a hacked round is shown as the game holds it (fail-loud.md, "The game's own value", HACKED-01, decided 2026-12-17) */
    const P2 = { ...IDLE, speed: 1 };
    it.each<[string, Partial<PplRaw>, Record<string, number>]>([
        ['a clock past 59 seconds', { second: 60 }, { timeSec: 180 }],
        ['a negative clock', { minute: -1 }, { timeSec: -49 }],
        ['a negative hour', { hour: -1 }, { timeSec: -3469 }],
        ['a negative score', withP1({ score: -5 }), { score: -5 }],
        ['speed level 0', withP1({ speedLevel: 0 }), { speedLevel: 0 }],
        ['speed level 100', withP1({ speedLevel: 100 }), { speedLevel: 100 }],
        ['opponent 0', { ...VS, wells: [{ ...P1, game: 1, stage: 0 }, IDLE] }, { opponent: 0 }],
        ['opponent 17', { ...VS, wells: [{ ...P1, game: 1, stage: 17 }, IDLE] }, { opponent: 17 }],
        ['no rounds to win', { ...VS_2P, status: 0 }, { roundsToWin: 0 }],
        ['4 rounds won of 3', { ...VS_2P, wells: [{ ...P1, roundsWon: 4 }, P2] }, { roundsWon: 4 }],
        ['-1 rounds won', { ...VS_2P, wells: [P1, { ...P2, roundsWon: -1 }] }, { p2RoundsWon: -1 }],
        ['100 matches won', { ...VS_2P, wells: [{ ...P1, game: 100 }, P2] }, { matchesWon: 100 }],
        ['-1 matches won', { ...VS_2P, wells: [{ ...P1, game: -1 }, P2] }, { matchesWon: -1 }],
        ["a negative player 2's score", { selection: C.SELECTION_C8, totalPlayer: 2, wells: [P1, { ...P2, score: -1 }] }, { p2Score: -1 }],
        ['level 0', { ...VS_2P, wells: [P1, IDLE] }, { p2Level: 0 }],
        ['level 100', { ...VS_2P, wells: [{ ...P1, speed: 100 }, P2] }, { level: 100 }],
    ])('shows %s as the game holds it', (_, change, counters) => {
        const state = pplState({ ...RAW, ...change }, 0);
        expect(state).not.toBeNull();
        expect(state?.phase).toBe('in_stage');
        expect(state?.counters).toMatchObject(counters);
    });

    it.each<[string, Partial<PplRaw>, number]>([
        ['Endless difficulty 4', withP1({ game: 4 }), 4],
        ['Time Attack difficulty 0', withP1({ game: 0 }, { selection: C.SELECTION_BE }), 0],
        ['1P VS difficulty 6', { ...VS, wells: [{ ...P1, game: 6, stage: 1 }, IDLE] }, 6],
    ])('HACKED-02: shows a difficulty past its mode\'s names raw: %s', (_, change, raw) => {
        const state = pplState({ ...RAW, ...change }, 0);
        if (!state) throw new Error('no state');
        expect(state.phase).toBe('in_stage');
        expect(state.counters).not.toHaveProperty('difficulty');
        expect(state.counters).toMatchObject({ rawDifficulty: raw, score: 610 });
        expect(pplPack.describeState?.(state)?.[1]).toMatch(new RegExp(`^difficulty #${raw}, `));
        /* and the Round panel shows it where the difficulty would be */
        expect(pplPack.catalogue.inventoryLayouts.find(l => l.id === 'round')).toMatchObject({ kind: 'counters', hideMissing: true, counters: expect.arrayContaining(['rawDifficulty']) });
    });

    it('names a mode for every gSelection the launcher sets, and only those', () => {
        expect(getMode(C.SELECTION_8C, 1)).toBe('endless');
        expect(getMode(C.SELECTION_8C, 0)).toBe('practice');
        expect(() => getMode(C.SELECTION_8C + 1, 1)).toThrow(/gSelection 141/);
    });

    it('names every place the source can send, and describes a round for the AI', () => {
        const sent = new Set<string>(['menus']);
        const selections = [C.SELECTION_64, C.SELECTION_6E, C.SELECTION_78, C.SELECTION_82, C.SELECTION_8C, C.SELECTION_AA, C.SELECTION_BE];
        for (const selection of selections) for (const game of [0, 1]) sent.add(getMode(selection, game));
        for (const selection of [C.SELECTION_96, C.SELECTION_A0, C.SELECTION_B4, C.SELECTION_C8]) sent.add(pplState({ ...RAW, ...VS_2P, selection }, 0)?.locationId ?? '');
        expect([...sent].sort()).toEqual(Object.keys(PLACES).sort());
        expect(() => placeName('nowhere')).toThrow(/not a Puzzle League place/);
        const describe = (raw: PplRaw) => {
            const state = pplState(raw, 0);
            if (!state) throw new Error('no state');
            return pplPack.describeState?.(state);
        };
        expect(describe(RAW)).toEqual(['Endless (Marathon), 2D', 'Easy, score 610, speed level 2, 2:11 played']);
        expect(describe({ ...RAW, ...withP1({ game: 2 }, { selection: C.SELECTION_AA, dimension: C.DIMENSION_3D, main: 0x391, second: 5 }) })).toEqual([
            'Line Clear (Spa Service), 3D',
            'stage 1-1, score 610, speed level 2, 2:05 played, round over',
        ]);
        expect(describe({ ...RAW, ...VS })).toEqual(['1P VS (Stadium), 2D', 'Hard, opponent 5, score 610, 2:11 played', 'rounds won 1-0 (first to 3)']);
        expect(describe({ ...RAW, ...VS_2P })?.[2]).toBe('rounds won 1-0 (first to 3), matches 1-1, levels 5-3');
        expect(describe({ ...RAW, ...VS_2P, selection: C.SELECTION_C8 })?.[2]).toBe("rounds won 1-0 (first to 3), levels 5-3, player 2's score 300");
        expect(describe({ ...RAW, main: C.GMAIN_TITLE })).toEqual(['Menus']);
        const state = pplState(RAW, 0);
        if (!state) throw new Error('no state');
        expect(() => pplPack.describeState?.({ ...state, variant: undefined })).toThrow(/2D or 3D/);
        expect(() => pplPack.describeState?.({ ...state, counters: {} })).toThrow(/a score and a clock/);
        expect(() => pplPack.describeState?.({ ...state, counters: { ...state.counters, difficulty: 9 } })).toThrow(/difficulty 9 has no name/);
        const { speedLevel: _, ...noSpeed } = state.counters ?? {};
        expect(() => pplPack.describeState?.({ ...state, counters: noSpeed })).toThrow(/endless round has a speed level/);
        const match = pplState({ ...RAW, ...VS_2P }, 0);
        if (!match) throw new Error('no state');
        const without = (key: string) => ({ ...match, counters: Object.fromEntries(Object.entries(match.counters ?? {}).filter(([k]) => k !== key)) });
        expect(() => pplPack.describeState?.(without('roundsWon'))).toThrow(/both sides' rounds/);
        expect(() => pplPack.describeState?.(without('p2RoundsWon'))).toThrow(/both sides' rounds/);
        expect(() => pplPack.describeState?.(without('matchesWon'))).toThrow(/both sides' matches or neither/);
        expect(() => pplPack.describeState?.(without('p2Level'))).toThrow(/both sides' levels or neither/);
    });

    it("reads the console at the decomp's addresses", () => {
        const c = console64('NPNE.0');
        const well = (i: number) => S.gTheGame + O['Game.tetrisWell'] + i * SIZES.tetWell;
        c.write(S.gMain, 4, C.GMAIN_387);
        c.write(S.gGameStatus, 4, 0x300);
        c.write(S.gSelection, 4, C.SELECTION_AA);
        c.write(S.gTheGame + O['Game.totalPlayer'], 4, 1);
        c.write(S.gTheGame + O['Game.dimension'], 4, C.DIMENSION_3D);
        c.write(S.gTheGame + O['Game.hour'], 4, 1);
        c.write(S.gTheGame + O['Game.minute'], 4, 1);
        c.write(S.gTheGame + O['Game.second'], 4, 8);
        /* review: the HUD draws the stage from the well's own menu, not gTheGame.menu */
        c.write(S.gTheGame + O['Game.menu'] + O['menu_t.stage'], 4, 9);
        c.write(well(0) + O['tetWell.menu'] + O['menu_t.game'], 4, 2);
        c.write(well(0) + O['tetWell.menu'] + O['menu_t.stage'], 4, 2);
        c.write(well(0) + O['tetWell.menu'] + O['menu_t.speed'], 4, 3);
        c.write(well(0) + O['tetWell.score'], 4, 150);
        c.write(well(0) + O['tetWell.state'] + O['state_t.currLevel'], 4, 2);
        expect(pplSource.createSession(c.memory)?.poll()).toEqual(
            expect.objectContaining({
                phase: 'in_stage',
                locationId: 'line-clear',
                variant: '3d',
                counters: { score: 150, speedLevel: 2, timeSec: 3668, players: 1, stage: 2, stageStep: 3 },
            }),
        );
        /* a 2-player VS round: the second well sits one tetWell on */
        c.write(S.gSelection, 4, C.SELECTION_A0);
        c.write(S.gTheGame + O['Game.totalPlayer'], 4, 2);
        c.write(well(0) + O['tetWell.extra'] + O['extra_t.win'], 4, 2);
        c.write(well(1) + O['tetWell.extra'] + O['extra_t.win'], 4, 1);
        c.write(well(1) + O['tetWell.menu'] + O['menu_t.game'], 4, 4);
        c.write(well(1) + O['tetWell.score'], 4, 90);
        c.write(well(1) + O['tetWell.menu'] + O['menu_t.speed'], 4, 6);
        expect(pplSource.createSession(c.memory)?.poll()?.counters).toMatchObject({ level: 3, p2Level: 6, roundsWon: 2, p2RoundsWon: 1, roundsToWin: 3, matchesWon: 2, p2MatchesWon: 4 });
        c.write(S.gSelection, 4, C.SELECTION_C8);
        expect(pplSource.createSession(c.memory)?.poll()?.counters).toMatchObject({ p2Score: 90 });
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

import fs from 'node:fs';
import path from 'node:path';
import { isPinHidden, type GameState } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { courseRecordIndex } from './data.js';
import { mgPack } from './pack.js';
import { mgSource, mgState, windMeters, type MgCourseHole, type MgHole, type MgPlayer, type MgRaw, type MgRound } from './source.js';
import { console64 } from '../fake-console.js';
import { rdramMemory as sharedRdramMemory } from '../rdram-memory.js';

/* the holes a golfer hasn't finished, as the round's start clears them */
const UNPLAYED: number[] = Array.from({ length: C.COURSE_HOLE_COUNT }, () => 0);
const cardOf = (...strokes: number[]) => [...strokes, ...UNPLAYED.slice(strokes.length)];
const MARIO: MgPlayer = {
    character: 9,
    isComputer: false,
    strokes: 2,
    ball: [2000000, -300000, 5000000],
    holeStatus: C.HOLE_STATUS_PLAYING,
    holes: cardOf(4, 6, 3),
    lie: C.SURFACE_FAIRWAY,
};
const CPU_YOSHI: MgPlayer = {
    character: 10,
    isComputer: true,
    strokes: 3,
    ball: [2100000, -310000, 4000000],
    holeStatus: C.HOLE_STATUS_PLAYING,
    holes: cardOf(5, 5, 2),
    lie: C.SURFACE_ROUGH,
};
/* Koopa Park's pars as a test sets them: par 72 */
const KOOPA_PARS = [4, 4, 3, 3, 5, 4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 3, 5, 5];
const KOOPA_4TH_HOLE: MgCourseHole = { kind: 'hole', index: 3, par: 3, pars: KOOPA_PARS, cupSlot: 1, finished: false };
const KOOPA_4TH: MgRound = {
    courseIndex: 1,
    hole: KOOPA_4TH_HOLE,
    playerCount: 2,
    currentPlayer: 0,
    players: [MARIO, CPU_YOSHI],
    /* a quarter turn: heading +z */
    shot: { player: 0, heading: C.BINARY_ANGLE_TURN / 4, clubSlot: 0 },
    firstHole: 0,
    /* 24 steps of WIND_SPEED_STEP: 8 m on the HUD */
    windSpeed: 240000,
    club: C.CLUB_TYPE_FIVE_IRON,
};
const ROUND: MgRaw = { scene: C.SCENE_PLAY_ROUND, gameMode: C.GAME_MODE_STROKE, round: KOOPA_4TH };
/* a change to the round; hole, par, pars, cupSlot and finished change the course hole it is on, and
 * place puts it on the driving range or off the tables instead */
type RoundChange = Partial<Omit<MgRound, 'hole'>> & Partial<Omit<MgCourseHole, 'kind' | 'index'>> & { hole?: number; place?: MgHole };
const round = ({ hole, par, pars, cupSlot, finished, place, ...r }: RoundChange): MgRaw => ({
    ...ROUND,
    round: {
        ...KOOPA_4TH,
        ...r,
        hole: place ?? {
            ...KOOPA_4TH_HOLE,
            index: hole ?? KOOPA_4TH_HOLE.index,
            par: par ?? KOOPA_4TH_HOLE.par,
            pars: pars ?? KOOPA_4TH_HOLE.pars,
            cupSlot: cupSlot === undefined ? KOOPA_4TH_HOLE.cupSlot : cupSlot,
            finished: finished ?? KOOPA_4TH_HOLE.finished,
        },
    },
});
/* the title's mode as BizHawk booted it on 2026-12-04 (SetUpTitleHole, during the logos) */
const TITLE: Omit<MgRaw, 'scene'> = { gameMode: C.GAME_MODE_TITLE_HOLE };

describe('Mario Golf', () => {
    it.each([
        ['a stroke-play round', ROUND, { phase: 'in_stage', locationId: 'koopa-park', variant: 'stroke' }],
        ['a tournament', { ...ROUND, gameMode: C.GAME_MODE_TOURNAMENT }, { phase: 'in_stage', variant: 'tournament' }],
        ['a mini-golf round', round({ courseIndex: 10 }), { phase: 'in_stage', locationId: 'peachs-castle-2' }],
        ['the boot logos', { ...TITLE, scene: C.SCENE_BOOT_LOGOS }, { phase: 'title', locationId: 'menus' }],
        ['the opening movie', { ...TITLE, scene: C.SCENE_OPENING }, { phase: 'title' }],
        ['the title screen', { ...TITLE, scene: C.SCENE_TITLE_SCREEN }, { phase: 'title' }],
        ['the press-Start wait', { ...TITLE, scene: C.SCENE_CONFIRM_WAIT }, { phase: 'title' }],
        ["the title's own hole, in a round scene", { ...TITLE, scene: C.SCENE_PLAY_HOLE }, { phase: 'title', locationId: 'menus' }],
        ['the menus', { scene: C.SCENE_MENU, gameMode: C.GAME_MODE_STROKE }, { phase: 'menu', locationId: 'menus' }],
        ['the Game Boy transfer', { scene: C.SCENE_TRANSMIT, gameMode: C.GAME_MODE_STROKE }, { phase: 'menu' }],
        ['a module swap', { scene: C.SCENE_SWAPPING_MODULES, gameMode: C.GAME_MODE_STROKE }, { phase: 'loading' }],
        ['the staff roll', { scene: C.SCENE_STAFF_ROLL, gameMode: C.GAME_MODE_STROKE }, { phase: 'cutscene' }],
        ['a best-shot replay', { ...ROUND, scene: C.SCENE_PLAY_BEST_SHOT_REPLAY }, { phase: 'cutscene' }],
        ['a recorded replay', { ...ROUND, gameMode: C.GAME_MODE_RECORD_REPLAY }, { phase: 'cutscene' }],
    ])('reads %s', (_, raw, expected) => {
        expect(mgState(raw, 0)).toMatchObject(expected);
    });

    it('counts the hole, its par and the strokes of the golfer whose turn it is', () => {
        expect(mgState(ROUND, 0)).toMatchObject({
            inventory: ['golfer_mario'],
            flags: { cpuTurn: false },
            counters: { hole: 4, par: 3, strokes: 2, players: 2 },
        });
        expect(mgState(round({ currentPlayer: 1 }), 0)).toMatchObject({
            inventory: ['golfer_yoshi'],
            flags: { cpuTurn: true },
            counters: { strokes: 3 },
        });
    });

    it('has no hole or par on the driving range', () => {
        const state = mgState({ ...round({ courseIndex: 12, place: { kind: 'driving-range' }, windSpeed: 0 }), gameMode: C.GAME_MODE_TRAINING }, 0);
        expect(state).toMatchObject({ locationId: 'driving-range', variant: 'training' });
        expect(state.counters).toEqual({ strokes: 2, players: 2, wind: 0, lie: C.SURFACE_FAIRWAY, club: C.CLUB_TYPE_FIVE_IRON });
        expect(mgPack.describeState?.(state)?.[0]).toBe('playing Driving range (Training)');
    });

    it("puts the golfer whose turn it is at their ball, heading their shot's way, on the hole's layer", () => {
        expect(mgState(ROUND, 0).position).toEqual({ x: 2000000, y: 300000, z: 5000000, roomId: 3, headingDeg: 90 });
        expect(mgState(round({ shot: { player: 0, heading: -C.BINARY_ANGLE_TURN / 8, clubSlot: 0 } }), 0).position?.headingDeg).toBe(-45);
    });

    it("shows the other golfers' balls, and no cup as a character", () => {
        const state = mgState(ROUND, 0);
        expect(state.enemies).toEqual([{ id: 'ball-2', label: "Yoshi's ball", x: 2100000, y: 310000, z: 4000000, roomId: 3 }]);
        expect(state.npcs).toBeUndefined();
    });

    it.each([
        ['holed out', C.HOLE_STATUS_HOLED_OUT, []],
        ['newly put out', C.HOLE_STATUS_NEWLY_OUT, []],
        ['out of the hole', C.HOLE_STATUS_OUT, []],
        ['still playing', C.HOLE_STATUS_PLAYING, ['ball-3']],
    ] as const)('leaves out a ball %s only once it is done with the hole', (_, holeStatus, shown) => {
        const third = { ...CPU_YOSHI, character: 12, holeStatus };
        expect(mgState(round({ playerCount: 3, players: [MARIO, { ...CPU_YOSHI, holeStatus: C.HOLE_STATUS_OUT }, third] }), 0).enemies?.map(e => e.id)).toEqual(shown);
    });

    it.each([
        [0, 1],
        [3, 4],
    ])('counts the cup slot %i the round plays as cup position %i', (cupSlot, cupPosition) => {
        expect(mgState(round({ cupSlot }), 0).counters?.['cupPosition']).toBe(cupPosition);
    });

    it.each([1, 2, 3, 4])("shows only the pin of the cup the round plays (cup position %i)", playing => {
        const state = mgState(round({ cupSlot: playing - 1 }), 0);
        const rules = mgPack.catalogue.pinRules;
        const shown = [1, 2, 3, 4].filter(n => !isPinHidden({ id: `koopa-park.hole-04.cup-${n}`, label: `Cup position ${n}` }, rules, state));
        expect(shown).toEqual([playing]);
        /* a hole with one cup pins it as "Cup", and the tee is never hidden */
        expect(isPinHidden({ id: 'koopa-park.hole-04.cup-1', label: 'Cup' }, rules, state)).toBe(false);
        expect(isPinHidden({ id: 'koopa-park.hole-04.tee', label: 'Tee' }, rules, state)).toBe(false);
    });

    it('shows every cup pin when the round has no cup counter (outside a round, the driving range)', () => {
        const menus = mgState({ scene: C.SCENE_MENU, gameMode: C.GAME_MODE_STROKE }, 0);
        expect([1, 2, 3, 4].some(n => isPinHidden({ id: `c${n}`, label: `Cup position ${n}` }, mgPack.catalogue.pinRules, menus))).toBe(false);
    });

    it("shows the golfer whose turn it is as a ball until their shot is set up", () => {
        const state = mgState(round({ currentPlayer: 1, shot: { player: 0, heading: 0, clubSlot: 0 }, club: null }), 0);
        expect(state.position).toBeNull();
        expect(state.enemies?.map(e => e.label)).toEqual(["Mario's ball", "Yoshi's ball"]);
    });

    it("puts the driving range's balls on its one hole, with no cup", () => {
        const state = mgState({ ...round({ courseIndex: 12, place: { kind: 'driving-range' } }), gameMode: C.GAME_MODE_TRAINING }, 0);
        expect(state.position?.roomId).toBe(0);
        expect(state.counters?.['cupPosition']).toBeUndefined();
    });

    it('has no round counters outside a round', () => {
        const state = mgState({ scene: C.SCENE_MENU, gameMode: C.GAME_MODE_STROKE }, 0);
        expect(state.counters).toEqual({});
        /* no golfer is read: left out (not tracked), not empty */
        expect(state).not.toHaveProperty('inventory');
    });

    it.each([
        ['an editor scene', { ...ROUND, scene: 9 }, /scene 9/],
        ['a mode past the enum', { ...ROUND, gameMode: 13 }, /mode 13/],
        ['a turn past the golfers', round({ currentPlayer: 2 }), /player 2 of 2/],
        ['a course past the enum', round({ courseIndex: 13 }), /no course 13/],
        ['a round scene with no round read', { scene: C.SCENE_PLAY_ROUND, gameMode: C.GAME_MODE_STROKE }, /round wasn't read/],
    ])('refuses %s', (_, raw, message) => {
        expect(() => mgState(raw, 0)).toThrow(message);
    });

    it.each([
        [0, 0],
        [5, 5],
        [6, 6],
        [8, 6],
        [9, 7],
        [11, 7],
        [12, 8],
    ])('takes course %i from course record %i', (course, record) => {
        expect(courseRecordIndex(course)).toBe(record);
    });

    it.each([-1, 13])('has no course record for course %i', course => {
        expect(() => courseRecordIndex(course)).toThrow(`no course ${course}`);
    });

    it('tells the AI the course, hole, par and strokes', () => {
        expect(mgPack.describeState?.(mgState(ROUND, 0))).toEqual([
            'playing Koopa Park (Stroke play), hole 4, par 3',
            'Mario has taken 2 strokes on this hole',
            'the ball lies: fairway, 5 iron in hand; wind 8 m',
            'score card (strokes by hole) 1: 4, 2: 6, 3: 3; 13 strokes, 2 over par',
            '2 golfers in the round',
        ]);
        expect(mgPack.describeState?.(mgState(round({ currentPlayer: 1, players: [MARIO, { ...CPU_YOSHI, strokes: 1 }] }), 0))?.[1]).toBe(
            'Yoshi (computer) has taken 1 stroke on this hole',
        );
        expect(mgPack.describeState?.(mgState(round({ playerCount: 1, players: [MARIO] }), 0))).toHaveLength(4);
        /* a round always reads whose turn it is: one without is a broken state, not "no golfer" */
        const { inventory: _, ...unread } = mgState(ROUND, 0);
        expect(() => mgPack.describeState?.(unread)).toThrow(/golfer on the tee read/);
    });

    it("refuses to tell the AI about a golfer or mode it doesn't know", () => {
        const state = mgState(ROUND, 0);
        expect(() => mgPack.describeState?.({ ...state, inventory: [] })).toThrow(/golfer on the tee/);
        expect(() => mgPack.describeState?.({ ...state, variant: 'croquet' })).toThrow(/croquet is not a Mario Golf mode/);
    });

    const card = (state: GameState) => Object.fromEntries(Object.entries(state.counters ?? {}).filter(([id]) => /^(hole\d+Strokes|roundStrokes|roundToPar)$/.test(id)));

    it.each<[string, RoundChange, Record<string, number>]>([
        ['the holes before this one while it is played', {}, { hole1Strokes: 4, hole2Strokes: 6, hole3Strokes: 3, roundStrokes: 13, roundToPar: 2 }],
        [
            'this hole too once the golfer has holed out',
            { players: [{ ...MARIO, holeStatus: C.HOLE_STATUS_HOLED_OUT, holes: cardOf(4, 6, 3, 2) }, CPU_YOSHI] },
            { hole1Strokes: 4, hole2Strokes: 6, hole3Strokes: 3, hole4Strokes: 2, roundStrokes: 15, roundToPar: 1 },
        ],
        ['nothing but an even total on the first hole', { hole: 0 }, { roundStrokes: 0, roundToPar: 0 }],
        ['from the 10th on the back nine', { firstHole: 9, hole: 11, players: [{ ...MARIO, holes: [...UNPLAYED.slice(0, 9), 3, 4] }] }, { hole10Strokes: 3, hole11Strokes: 4, roundStrokes: 7, roundToPar: -1 }],
    ])('keeps a score card of %s', (_, r, expected) => {
        expect(card(mgState(round({ playerCount: r.players?.length ?? 2, ...r }), 0))).toEqual(expected);
    });

    it.each([
        ['stroke play', C.GAME_MODE_STROKE, true],
        ['an unlisted stroke round', C.GAME_MODE_UNLISTED_STROKE, true],
        ['an unrecorded stroke round', C.GAME_MODE_UNRECORDED_STROKE, true],
        ['a tournament', C.GAME_MODE_TOURNAMENT, true],
        ['speed golf', C.GAME_MODE_SPEED_GOLF, true],
        ['a match game, whose holes carry handicaps', C.GAME_MODE_MATCH_GAME, false],
        ['get character, a match', C.GAME_MODE_GET_CHARACTER, false],
        ['a skins match, whose holes hold skins', C.GAME_MODE_SKINS_MATCH, false],
        ['club slots, skins too', C.GAME_MODE_CLUB_SLOTS, false],
        ['training', C.GAME_MODE_TRAINING, false],
        ['Ring Shot', C.GAME_MODE_RING_SHOT, false],
    ])('keeps a score card in %s: %s', (_, gameMode, kept) => {
        expect(mgState({ ...ROUND, gameMode }, 0).counters?.['roundStrokes'] !== undefined).toBe(kept);
    });

    it('shows the score card, the shot and the wind in the panels', () => {
        const layouts = new Map(mgPack.catalogue.inventoryLayouts.map(l => [l.id, l]));
        expect(layouts.get('hole')).toMatchObject({ kind: 'counters', counters: ['hole', 'par', 'rawHoleIndex', 'rawCourseIndex', 'strokes', 'wind'], hideMissing: true });
        expect(layouts.get('shot')).toMatchObject({ kind: 'counters', title: 'This shot', counters: ['lie', 'club', 'rawClubSlot', 'rawClubIndex'], hideMissing: true });
        expect(layouts.get('card')).toMatchObject({ kind: 'counters', title: 'Score card', hideMissing: true });
        const counters = new Map(mgPack.catalogue.counters.map(c => [c.id, c]));
        expect(counters.get('hole17Strokes')?.label).toBe('Hole 17');
        expect(counters.get('lie')?.display?.[String(C.SURFACE_ROUGH_POOR_LIE)]).toBe('Rough (deep in the grass)');
        expect(counters.get('lie')?.display?.[String(C.SURFACE_TEE_UP)]).toBe('Teed up');
        expect(counters.get('club')?.display?.[String(C.CLUB_TYPE_TWO_IRON)]).toBe('2 iron');
        /* every Surface and ClubType the decomp names has a name */
        expect(Object.keys(counters.get('lie')?.display ?? {})).toHaveLength(C.SURFACE_COUNT);
        expect(Object.keys(counters.get('club')?.display ?? {})).toHaveLength(C.CLUB_TYPE_PUTTER + 1);
    });

    it.each([
        [0, 0],
        [240000, 8],
        [470000, 16],
        [630000, 21],
    ])('reads wind speed %i as %i m, as the HUD rounds it', (windSpeed, wind) => {
        expect(mgState(round({ windSpeed }), 0).counters?.['wind']).toBe(wind);
    });

    /* HACKED-01: round_hud.c's u32 product wraps at 2^32, one step past 1193046 */
    it.each([
        [1193046, 40],
        [1193047, 0],
        [-1, 40],
    ])('works wind speed %i out in u32 as the HUD does: %i m', (windSpeed, wind) => {
        expect(windMeters(windSpeed)).toBe(wind);
    });

    /* regression: the pause menu's wind steps (0xAAAA, then 0x71C7) aren't the loader's steps of 10000 */
    it.each([
        [0xaaaa, 1],
        [0xaaaa + 0x71c7, 2],
        [0x99cf0, 21],
    ])("reads Training's paused-in wind %i as %i m", (windSpeed, wind) => {
        expect(mgState({ ...round({ windSpeed }), gameMode: C.GAME_MODE_TRAINING }, 0).counters?.['wind']).toBe(wind);
    });

    it.each<[string, RoundChange, number, string]>([
        ['no hole finished yet', { hole: 0 }, C.GAME_MODE_STROKE, 'no hole finished yet this round'],
        ['an even round', { pars: [4, 5, ...KOOPA_PARS.slice(2)], players: [{ ...MARIO, holes: cardOf(4, 5, 3) }] }, C.GAME_MODE_STROKE, 'score card (strokes by hole) 1: 4, 2: 5, 3: 3; 12 strokes, even'],
        ['a round under par', { firstHole: 9, hole: 11, players: [{ ...MARIO, holes: [...UNPLAYED.slice(0, 9), 3, 4] }] }, C.GAME_MODE_TOURNAMENT, 'score card (strokes by hole) 10: 3, 11: 4; 7 strokes, 1 under par'],
        ['a round over par', {}, C.GAME_MODE_SPEED_GOLF, 'score card (strokes by hole) 1: 4, 2: 6, 3: 3; 13 strokes, 2 over par'],
        ['a match', {}, C.GAME_MODE_MATCH_GAME, "this mode's score card (holes won) isn't tracked"],
        ['a skins match', {}, C.GAME_MODE_SKINS_MATCH, "this mode's score card (skins) isn't tracked"],
        ['Ring Shot', {}, C.GAME_MODE_RING_SHOT, "this mode's score card (rings and stars) isn't tracked"],
    ])('tells the AI the score card of %s', (_, r, gameMode, line) => {
        const facts = mgPack.describeState?.(mgState({ ...round({ playerCount: r.players?.length ?? 2, ...r }), gameMode }, 0)) ?? [];
        expect(facts.filter(f => /score card|no hole finished/.test(f))).toEqual([line]);
    });

    it('tells the AI nothing of a card in training, which keeps none', () => {
        const facts = mgPack.describeState?.(mgState({ ...ROUND, gameMode: C.GAME_MODE_TRAINING }, 0)) ?? [];
        expect(facts.filter(f => /score card|no hole finished/.test(f))).toEqual([]);
    });

    it.each([
        ['an 18-hole round', { firstHole: 0, hole: 17 }, 18, 72],
        ['the back nine', { firstHole: 9, hole: 17 }, 9, 37],
    ])('counts every hole of %s once it is over, golfers back to playing', (_, r, holes, par) => {
        const played = UNPLAYED.map((__, h) => KOOPA_PARS[h] ?? 0);
        const state = mgState(round({ ...r, finished: true, playerCount: 1, players: [{ ...MARIO, holes: played }] }), 0);
        expect(Object.keys(state.counters ?? {}).filter(id => /^hole\d+Strokes$/.test(id))).toHaveLength(holes);
        expect(state.counters).toMatchObject({ hole: 18, roundStrokes: par, roundToPar: 0 });
    });

    it("shows the golfer's lie, and the club only once the shot is theirs", () => {
        expect(mgState(ROUND, 0).counters).toMatchObject({ lie: C.SURFACE_FAIRWAY, club: C.CLUB_TYPE_FIVE_IRON });
        const yoshis = mgState(round({ currentPlayer: 1, shot: { player: 0, heading: 0, clubSlot: 0 }, club: null }), 0).counters;
        expect(yoshis?.['lie']).toBe(C.SURFACE_ROUGH);
        expect(yoshis).not.toHaveProperty('club');
        expect(mgPack.describeState?.(mgState(round({ currentPlayer: 1, shot: { player: 0, heading: 0, clubSlot: 0 }, club: null }), 0))?.[2]).toBe('the ball lies: rough; wind 8 m');
    });

    /* a hacked round is shown as the game holds it (fail-loud.md, "The game's own value", HACKED-01, decided 2026-12-17) */
    it.each([
        ['a finished hole with no strokes', round({ players: [{ ...MARIO, holes: cardOf(4, 0, 3) }] }), { hole2Strokes: 0 }],
        ['a finished hole past the stroke limit', round({ players: [{ ...MARIO, holes: cardOf(4, 13, 3) }] }), { hole2Strokes: 13 }],
        ['a par past the course pars', round({ pars: [4, 9, ...KOOPA_PARS.slice(2)] }), { roundToPar: -3 }],
        ['strokes past the count', round({ players: [{ ...MARIO, strokes: 100 }] }), { strokes: 100 }],
        ['negative strokes', round({ players: [{ ...MARIO, strokes: -1 }] }), { strokes: -1 }],
        /* HACKED-01: round_hud.c works the wind in u32, so these wrap as the HUD's do (doubles said 86 and -1) */
        ['a wind past the strongest', round({ windSpeed: 0x99cf1 * 4 }), { wind: 4 }],
        ['a negative wind', round({ windSpeed: -10000 }), { wind: 40 }],
    ])('HACKED-01: shows %s as the game holds it', (_, raw, counters) => {
        const state = mgState({ ...raw, round: raw.round && { ...raw.round, playerCount: raw.round.players.length } }, 0);
        expect(state).not.toBeNull();
        expect(state.phase).toBe('in_stage');
        expect(state.counters).toMatchObject(counters);
    });

    /* a key past the game's tables is held raw for that field alone (HACKED-02) */
    it('HACKED-02: holds a golfer past the enum raw, named by number, and keeps the round', () => {
        const state = mgState(round({ players: [{ ...MARIO, character: 18 }, { ...CPU_YOSHI, character: 19 }] }), 0);
        expect(state.inventory).toEqual(['golfer-18']);
        expect(state.counters).toMatchObject({ strokes: 2, lie: C.SURFACE_FAIRWAY });
        expect(state.enemies?.map(e => e.label)).toEqual(["golfer #19's ball"]);
        expect(mgPack.describeState?.(state)?.[1]).toBe('golfer #18 has taken 2 strokes on this hole');
    });

    it('HACKED-02: holds a surface past the enum raw, named by number, and keeps the round', () => {
        const state = mgState(round({ players: [{ ...MARIO, lie: C.SURFACE_COUNT }, CPU_YOSHI] }), 0);
        expect(state.counters).toMatchObject({ lie: C.SURFACE_COUNT, strokes: 2, club: C.CLUB_TYPE_FIVE_IRON });
        expect(mgPack.describeState?.(state)?.[2]).toBe('the ball lies: surface #27, 5 iron in hand; wind 8 m');
    });

    it.each([
        ['a hole before the round starts', round({ firstHole: 9 }), /hole 4, before the round's first, 10/],
    ])('refuses %s', (_, raw, message) => {
        expect(() => mgState({ ...raw, round: raw.round && { ...raw.round, playerCount: raw.round.players.length } }, 0)).toThrow(message);
    });
});

describe("Mario Golf's console", () => {
    const g = S.g_GameState;
    const player = (i: number) => S.g_Players + i * SIZES.Player;
    const parAt = (record: number, hole: number) => S.g_CourseRecords + record * SIZES.CourseRecord + O['CourseRecord.holes'] + hole * SIZES.HoleRecord + O['HoleRecord.par'];
    function inRound(mode: number, course: number, hole: number, players: number) {
        const c = console64('NMFE.0');
        c.write(S.g_Scene, 4, C.SCENE_PLAY_ROUND);
        c.write(g + O['GameState.gameMode'], 4, mode);
        c.write(g + O['GameState.courseIndex'], 4, course);
        c.write(g + O['GameState.holeIndex'], 4, hole);
        c.write(g + O['GameState.playerCount'], 4, players);
        return c;
    }
    const poll = (c: ReturnType<typeof console64>) => mgSource.createSession(c.memory)?.poll();
    const withByte = (c: ReturnType<typeof console64>, at: number, value: number) => {
        c.write(at, 1, value);
        return c;
    };

    it("reads the round at the decomp's addresses", () => {
        const c = inRound(C.GAME_MODE_SKINS_MATCH, 4, 16, 3);
        c.write(g + O['GameState.currentPlayerIndex'], 4, 2);
        c.write(player(2) + O['Player.characterIndex'], 1, 12);
        c.write(player(2) + O['Player.isComputer'], 1, 1);
        c.write(player(2) + O['Player.strokeCount'], 1, 2);
        [3100000, -200000, 4100000].forEach((v, i) => c.write(player(2) + O['Player.ballPosition'] + 4 * i, 4, v));
        [1500000, -210000, 6000000].forEach((v, i) => c.write(player(1) + O['Player.ballPosition'] + 4 * i, 4, v));
        c.write(player(0) + O['Player.holeStatus'], 1, C.HOLE_STATUS_HOLED_OUT);
        c.write(S.g_CurrentShot + O['CurrentShot.playerIndex'], 4, 2);
        c.write(S.g_CurrentShot + O['CurrentShot.heading'], 2, 0xc000);
        /* ChooseHoleConditions took slot 2 (the third cup) and left nextCupIndex on the slot after it */
        c.write(S.g_HoleSetup + O['HoleSetup.nextCupIndex'], 1, 3);
        /* Boo Valley's 17th: g_CourseRecords[4].holes[16].par */
        c.write(parAt(4, 16), 1, 5);
        expect(poll(c)).toMatchObject({
            phase: 'in_stage',
            locationId: 'boo-valley',
            variant: 'skins',
            inventory: ['golfer_bowser'],
            flags: { cpuTurn: true },
            counters: { hole: 17, par: 5, strokes: 2, players: 3, cupPosition: 3 },
            /* 0xC000 is a quarter turn back: -90° */
            position: { x: 3100000, y: 200000, z: 4100000, roomId: 16, headingDeg: -90 },
            enemies: [{ id: 'ball-2', x: 1500000, y: 210000, z: 6000000, roomId: 16 }],
        });
    });

    it('reads a next cup of slot 0 as the last slot, the one the loader wrapped from', () => {
        const c = inRound(C.GAME_MODE_STROKE, 0, 0, 1);
        c.write(S.g_HoleSetup + O['HoleSetup.nextCupIndex'], 1, 0);
        expect(poll(c)?.counters?.['cupPosition']).toBe(4);
    });

    const holeAt = (i: number, hole: number) => player(i) + O['Player.holes'] + hole * SIZES.PlayerHole + O['PlayerHole.strokeCount'];
    const bagSlotAt = (i: number, slot: number) => player(i) + O['Player.clubs'] + slot * SIZES.ClubIndex16;
    const clubTypeAt = (club: number) => S.g_Clubs + club * SIZES.Club + O['Club.type'];
    /* a tournament on Koopa Park's back nine, on the 12th, golfer 1 setting up a shot from bag slot 3 */
    function backNine() {
        const c = inRound(C.GAME_MODE_TOURNAMENT, 1, 11, 1);
        c.write(g + O['GameState.holeSelection'], 4, C.HOLE_SELECTION_BACK_NINE);
        KOOPA_PARS.forEach((par, hole) => c.write(parAt(1, hole), 1, par));
        c.write(holeAt(0, 9), 1, 5);
        c.write(holeAt(0, 10), 1, 3);
        /* a stale 9th from no round of this one: the back nine's card starts at the 10th */
        c.write(holeAt(0, 8), 1, 7);
        c.write(player(0) + O['Player.ballSurface'], 1, C.SURFACE_BUNKER_FAIR_LIE);
        c.write(S.g_HoleSetup + O['HoleSetup.conditions.windSpeed'], 4, 470000);
        c.write(S.g_CurrentShot + O['CurrentShot.clubSlot'], 4, 3);
        /* Luigi's set is the fifth: his 2 iron is club 4 × 14 + 3 */
        c.write(bagSlotAt(0, 3), 2, 4 * 14 + 3);
        c.write(clubTypeAt(4 * 14 + 3), 2, C.CLUB_TYPE_TWO_IRON);
        return c;
    }

    it("reads the score card, the lie, the wind and the club at the decomp's addresses", () => {
        expect(poll(backNine())?.counters).toEqual({
            hole: 12,
            par: 3,
            strokes: 0,
            players: 1,
            cupPosition: 4,
            wind: 16,
            lie: C.SURFACE_BUNKER_FAIR_LIE,
            club: C.CLUB_TYPE_TWO_IRON,
            hole10Strokes: 5,
            hole11Strokes: 3,
            roundStrokes: 8,
            roundToPar: 0,
        });
    });

    /* HACKED-02: a bag slot or club index past its table is held raw, the club named by that key */
    it.each([
        ['a bag slot past the sixteen', (c: ReturnType<typeof console64>) => c.write(S.g_CurrentShot + O['CurrentShot.clubSlot'], 4, 16), { rawClubSlot: 16 }, 'club slot #16'],
        ['a negative bag slot', (c: ReturnType<typeof console64>) => c.write(S.g_CurrentShot + O['CurrentShot.clubSlot'], 4, -2), { rawClubSlot: -2 }, 'club slot #-2'],
        ['a club past the sets', (c: ReturnType<typeof console64>) => c.write(bagSlotAt(0, 3), 2, C.CLUB_COUNT), { rawClubIndex: C.CLUB_COUNT }, `club index #${C.CLUB_COUNT}`],
        ['a club index below NO_CLUB', (c: ReturnType<typeof console64>) => c.write(bagSlotAt(0, 3), 2, -2), { rawClubIndex: -2 }, 'club index #-2'],
    ])('HACKED-02: shows %s raw, in place of the club', (_, spoil, counters, name) => {
        const c = backNine();
        spoil(c);
        const state = poll(c);
        if (!state) throw new Error('no state');
        expect(state.counters).not.toHaveProperty('club');
        expect(state.counters).toMatchObject({ ...counters, hole: 12, par: 3, wind: 16, roundStrokes: 8 });
        expect(mgPack.describeState?.(state)?.[2]).toContain(`, ${name} in hand; `);
        const shot = mgPack.catalogue.inventoryLayouts.find(l => l.id === 'shot');
        expect(shot?.kind === 'counters' ? shot.counters : []).toEqual(expect.arrayContaining(Object.keys(counters)));
    });

    /* an empty bag slot is the game's own "no club"; a next cup past the slots places no cup: that field alone is left out */
    it.each([
        ["an empty bag slot (the decomp's NO_CLUB)", (c: ReturnType<typeof console64>) => c.write(bagSlotAt(0, 3), 2, -1), 'club'],
        ['a next cup past the four slots', (c: ReturnType<typeof console64>) => c.write(S.g_HoleSetup + O['HoleSetup.nextCupIndex'], 1, 4), 'cupPosition'],
    ])('leaves only the field out for %s', (_, spoil, field) => {
        const c = backNine();
        spoil(c);
        const state = poll(c);
        expect(state).not.toBeNull();
        expect(state?.counters).not.toHaveProperty(field);
        expect(state?.counters).toMatchObject({ hole: 12, par: 3, wind: 16, roundStrokes: 8 });
    });

    it('HACKED-02: shows a club type past the enum raw, named by its number', () => {
        const c = backNine();
        c.write(clubTypeAt(4 * 14 + 3), 2, 14);
        const state = poll(c);
        if (!state) throw new Error('no state');
        expect(state.counters).toMatchObject({ club: 14, hole: 12, par: 3, wind: 16, roundStrokes: 8 });
        expect(mgPack.describeState?.(state)?.[2]).toMatch(/, club #14 in hand; /);
    });

    it.each([
        ['a hole selection past the enum', (c: ReturnType<typeof console64>) => c.write(g + O['GameState.holeSelection'], 4, 1), /hole selection 1/],
        ['a turn past the golfers', (c: ReturnType<typeof console64>) => c.write(g + O['GameState.currentPlayerIndex'], 4, 1), /player 1 of 1/],
    ])('refuses %s', (_, spoil, message) => {
        const c = backNine();
        spoil(c);
        expect(() => poll(c)).toThrow(message);
    });

    it("leaves the club out on another golfer's turn, whatever the last shot's bag slot holds", () => {
        const c = backNine();
        c.write(g + O['GameState.playerCount'], 4, 2);
        c.write(g + O['GameState.currentPlayerIndex'], 4, 1);
        c.write(S.g_CurrentShot + O['CurrentShot.playerIndex'], 4, 0);
        c.write(S.g_CurrentShot + O['CurrentShot.clubSlot'], 4, 16);
        [9, 10].forEach(h => c.write(holeAt(1, h), 1, 4));
        const state = poll(c);
        expect(state?.counters).not.toHaveProperty('club');
        expect(state?.counters).toMatchObject({ lie: C.SURFACE_OUT_OF_BOUNDS, wind: 16 });
    });

    it("reads nothing while the shot's club can't be read", () => {
        const c = backNine();
        const unread = BigInt(clubTypeAt(4 * 14 + 3));
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === unread ? null : c.memory.read(address, n)) };
        expect(mgSource.createSession(memory)?.poll()).toBeNull();
    });

    it.each([
        ['the front nine', C.HOLE_SELECTION_FRONT_NINE, 3, { hole: 4, roundStrokes: 0 }],
        ['all 18', C.HOLE_SELECTION_ALL, 3, { hole: 4, roundStrokes: 0 }],
    ])('starts the card at the 1st on %s', (_, selection, hole, counters) => {
        const c = inRound(C.GAME_MODE_STROKE, 1, hole, 1);
        c.write(g + O['GameState.holeSelection'], 4, selection);
        KOOPA_PARS.forEach((par, h) => c.write(parAt(1, h), 1, par));
        [0, 1, 2].forEach(h => c.write(holeAt(0, h), 1, 4));
        expect(poll(c)?.counters).toMatchObject({ ...counters, roundStrokes: 12, hole1Strokes: 4, hole3Strokes: 4 });
    });

    it.each([
        ['18 holes, after the 18th', C.HOLE_SELECTION_ALL, 18, 18, 18],
        ['the front nine, after the 9th', C.HOLE_SELECTION_FRONT_NINE, 9, 9, 9],
    ])("reads a round's end, as HOLE_END steps past the last hole: %s", (_, selection, holeIndex, lastHole, cardHoles) => {
        const c = inRound(C.GAME_MODE_STROKE, 1, holeIndex, 1);
        c.write(g + O['GameState.holeSelection'], 4, selection);
        KOOPA_PARS.forEach((par, h) => {
            c.write(parAt(1, h), 1, par);
            c.write(holeAt(0, h), 1, par);
        });
        const counters = poll(c)?.counters ?? {};
        expect(counters['hole']).toBe(lastHole);
        expect(Object.keys(counters).filter(id => /^hole\d+Strokes$/.test(id))).toHaveLength(cardHoles);
        expect(counters['roundToPar']).toBe(0);
    });

    /* a hacked save's holeIndex is an index past the game's tables: only what the hole decides is left
     * out (fail-loud.md, "The game's own value", HACKED-02, decided 2026-12-17) */
    const ringShotEntry = (course: number, stage: number) => S.f_RingShotHoles + (course * C.RING_SHOT_HOLE_COUNT + stage) * SIZES.RingShotHole;
    it.each([
        ['past the end of 18 holes', C.GAME_MODE_STROKE, 1, 19, C.HOLE_SELECTION_ALL, { rawHoleIndex: 19 }, 'hole index #19'],
        ['past the end of the front nine', C.GAME_MODE_STROKE, 1, 10, C.HOLE_SELECTION_FRONT_NINE, { rawHoleIndex: 10 }, 'hole index #10'],
        ['before the back nine', C.GAME_MODE_STROKE, 1, 3, C.HOLE_SELECTION_BACK_NINE, { rawHoleIndex: 3 }, 'hole index #3'],
        ['before the course', C.GAME_MODE_STROKE, 0, -1, C.HOLE_SELECTION_ALL, { rawHoleIndex: -1 }, 'hole index #-1'],
        /* training wraps holeIndex (play.c), so 18 there is no round's end */
        ['past the course in training', C.GAME_MODE_TRAINING, 0, 18, C.HOLE_SELECTION_ALL, { rawHoleIndex: 18 }, 'hole index #18'],
        ['a Ring Shot stage past the six', C.GAME_MODE_RING_SHOT, 0, 6, C.HOLE_SELECTION_ALL, { rawHoleIndex: 6 }, 'hole index #6'],
        /* the course is the key past Ring Shot's table here, not the stage (0, in range) */
        ['a Ring Shot course past the six', C.GAME_MODE_RING_SHOT, 6, 0, C.HOLE_SELECTION_ALL, { rawCourseIndex: 6 }, 'course index #6'],
    ])('HACKED-02: keeps the round with a hole %s, holding the key past the table raw and leaving out the hole, par, card, cup and room', (_, mode, course, holeIndex, selection, raw, name) => {
        const c = inRound(mode, course, holeIndex, 1);
        c.write(g + O['GameState.holeSelection'], 4, selection);
        c.write(player(0) + O['Player.strokeCount'], 1, 7);
        c.write(S.g_HoleSetup + O['HoleSetup.nextCupIndex'], 1, 2);
        const state = poll(c);
        expect(state).not.toBeNull();
        expect(state?.phase).toBe('in_stage');
        expect(state?.position).toBeNull();
        expect(state).not.toHaveProperty('enemies');
        expect(state?.counters).toMatchObject({ strokes: 7, players: 1, lie: C.SURFACE_OUT_OF_BOUNDS, ...raw });
        for (const id of ['hole', 'par', 'cupPosition', 'roundStrokes', 'roundToPar', ...['rawHoleIndex', 'rawCourseIndex'].filter(id => !(id in raw))])
            expect(state?.counters).not.toHaveProperty(id);
        /* HACKED-02: the AI is told the raw key, and the rest of the round */
        const facts = (state && mgPack.describeState?.(state)) ?? [];
        expect(facts[0]?.endsWith(`, on a hole past the course's tables (${name})`)).toBe(true);
        expect(facts[1]).toMatch(/has taken 7 strokes on this hole$/);
    });

    it.each([
        ['a hole past the course records', 0, 40, { rawHoleIndex: 40 }, 'hole index #40'],
        ['a course record past the records', 20, 1, { rawCourseIndex: 20 }, 'course index #20'],
    ])("HACKED-02: keeps the round when Ring Shot's table maps a stage to %s, holding the mapped key raw", (_, record, hole, raw, name) => {
        const c = inRound(C.GAME_MODE_RING_SHOT, 0, 1, 1);
        c.write(ringShotEntry(0, 1) + O['RingShotHole.courseRecordIndex'], 1, record);
        c.write(ringShotEntry(0, 1) + O['RingShotHole.holeIndex'], 1, hole);
        c.write(player(0) + O['Player.strokeCount'], 1, 3);
        const state = poll(c);
        expect(state).toMatchObject({ phase: 'in_stage', variant: 'ring-shot', position: null, counters: { strokes: 3 } });
        /* the stage (holeIndex 1) is in range: the value told is the one the table maps it to */
        expect(state?.counters).toMatchObject(raw);
        for (const id of ['hole', ...['rawHoleIndex', 'rawCourseIndex'].filter(id => !(id in raw))]) expect(state?.counters).not.toHaveProperty(id);
        expect(state && mgPack.describeState?.(state)?.[0]?.endsWith(`, on a hole past the course's tables (${name})`)).toBe(true);
    });

    it("reads a mini-golf hole's par from its shared record", () => {
        /* Peach's Castle (2) is course 10, kept in record 7 with the other Peach's Castle rounds */
        const c = inRound(C.GAME_MODE_STROKE, 10, 2, 1);
        [0, 1, 2].forEach(hole => c.write(parAt(7, hole), 1, 3));
        c.write(parAt(10, 2), 1, 9);
        /* the card's first two holes, two strokes each, against the same record's pars */
        [0, 1].forEach(hole => c.write(holeAt(0, hole), 1, 2));
        expect(poll(c)).toMatchObject({ locationId: 'peachs-castle-2', counters: { hole: 3, par: 3, roundStrokes: 4, roundToPar: -2 } });
    });

    it("reads Ring Shot's stage as the course hole the game's table maps it to", () => {
        /* f_RingShotHoles[0][1] is Toad Highlands' 17th */
        const c = inRound(C.GAME_MODE_RING_SHOT, 0, 1, 1);
        const entry = S.f_RingShotHoles + (0 * C.RING_SHOT_HOLE_COUNT + 1) * SIZES.RingShotHole;
        c.write(entry + O['RingShotHole.courseRecordIndex'], 1, 0);
        c.write(entry + O['RingShotHole.holeIndex'], 1, 16);
        c.write(parAt(0, 16), 1, 4);
        c.write(parAt(0, 1), 1, 5);
        expect(poll(c)).toMatchObject({ variant: 'ring-shot', counters: { hole: 17, par: 4 } });
    });

    it('reads no hole on the driving range, whatever holeIndex holds', () => {
        const c = inRound(C.GAME_MODE_TRAINING, 12, 40, 1);
        /* zeroed memory: no wind, the ball out of bounds, the first bag slot's club (g_Clubs[0], a driver) */
        expect(poll(c)?.counters).toEqual({ strokes: 0, players: 1, wind: 0, lie: C.SURFACE_OUT_OF_BOUNDS, club: C.CLUB_TYPE_DRIVER });
    });

    it("reads the menus while the course select steps the hole past its ends", () => {
        const c = inRound(C.GAME_MODE_STROKE, 0, -1, 9);
        c.write(S.g_Scene, 4, C.SCENE_MENU);
        expect(poll(c)?.phase).toBe('menu');
    });

    it.each([
        ['more golfers than a round holds', inRound(C.GAME_MODE_STROKE, 0, 0, 5), /5 players/],
        ['no golfers', inRound(C.GAME_MODE_STROKE, 0, 0, 0), /0 players/],
        ['a hole status past the enum', withByte(inRound(C.GAME_MODE_STROKE, 0, 0, 1), player(0) + O['Player.holeStatus'], 4), /hole status 4/],
        ['a negative hole status', withByte(inRound(C.GAME_MODE_STROKE, 0, 0, 1), player(0) + O['Player.holeStatus'], -1), /hole status -1/],
    ])('refuses %s', (_, c, message) => {
        expect(() => poll(c)).toThrow(message);
    });
});


/* A blank-movie boot's snapshots (BizHawk 2.9.1, Start at frame 600), as `gameslate drive tas` files them */
const SNAPSHOTS = process.env.MG64_SNAPSHOTS;

const rdramMemory = (bytes: Uint8Array) => sharedRdramMemory(bytes, 'NMFE.0');

describe.skipIf(!SNAPSHOTS)("Mario Golf's boot, from snapshots", () => {
    const frames = SNAPSHOTS ? fs.readdirSync(SNAPSHOTS).filter(f => fs.existsSync(path.join(SNAPSHOTS, f, 'rdram.bin'))) : [];
    const ram = (frame: string) => new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));

    it('reads every snapshot as the title, from the logos to the opening and back', () => {
        expect(frames.length).toBeGreaterThan(0);
        for (const frame of frames) expect(mgSource.createSession(rdramMemory(ram(frame)))?.poll()?.phase, frame).toBe('title');
    });

    it("reads par 72 on each main course and par 3 on every mini-golf hole, from the game's own records", () => {
        const first = frames[0];
        if (!first) throw new Error('no snapshot');
        const memory = rdramMemory(ram(first));
        const parOf = (record: number, hole: number) =>
            memory.read(BigInt(S.g_CourseRecords + record * SIZES.CourseRecord + O['CourseRecord.holes'] + hole * SIZES.HoleRecord + O['HoleRecord.par']), 1)?.readInt8(0);
        const holes = Array.from({ length: C.COURSE_HOLE_COUNT }, (_, h) => h);
        for (let record = 0; record < C.MINI_GOLF_COURSE_INDEX; record++) expect(holes.reduce((sum, h) => sum + (parOf(record, h) ?? 0), 0)).toBe(72);
        for (let record = C.MINI_GOLF_COURSE_INDEX; record < C.COURSE_RECORD_COUNT; record++) expect(holes.every(h => parOf(record, h) === 3)).toBe(true);
    });
    it("finds Ring Shot's table where the decomp puts it: each course's six stages on its own course's holes", () => {
        const first = frames[0];
        if (!first) throw new Error('no snapshot');
        const memory = rdramMemory(ram(first));
        for (let course = 0; course < C.RING_SHOT_COURSE_COUNT; course++) {
            const stages = Array.from({ length: C.RING_SHOT_HOLE_COUNT }, (_, stage) => {
                const bytes = memory.read(BigInt(S.f_RingShotHoles + (course * C.RING_SHOT_HOLE_COUNT + stage) * SIZES.RingShotHole), SIZES.RingShotHole);
                if (!bytes) throw new Error(`no Ring Shot entry ${course}/${stage}`);
                return { record: bytes.readUInt8(O['RingShotHole.courseRecordIndex']), hole: bytes.readUInt8(O['RingShotHole.holeIndex']) };
            });
            expect(stages.every(s => s.record === course && s.hole < C.COURSE_HOLE_COUNT)).toBe(true);
            expect(new Set(stages.map(s => s.hole)).size).toBe(C.RING_SHOT_HOLE_COUNT);
        }
    });
});

/*
 * A tournament's first two holes on Toad Highlands from an empty save (BizHawk 2.9.1, `gameslate drive attract
 * <rom> 16500 --every 120 --steps-file verify/mario-golf-tournament.steps`): Plum swings blind every 13 s, takes
 * 12 strokes on the 1st (par 4, put out by the stroke limit at frame 12513) and 3 on the 2nd. Each row is what
 * the frame's screen.png shows: the stroke count and the to-par beside her face, the wind, the club (1W 208Y,
 * 2I 165Y) and the lie.
 */
const ROUND_SNAPSHOTS = process.env.MG64_ROUND_SNAPSHOTS;

describe.skipIf(!ROUND_SNAPSHOTS)("Mario Golf's tournament, from snapshots", () => {
    const ram = (frame: string) => new Uint8Array(fs.readFileSync(path.join(ROUND_SNAPSHOTS ?? '', frame, 'rdram.bin')));
    const read = (frame: string) => mgSource.createSession(rdramMemory(ram(frame)))?.poll();
    const club = (memory: GameMemory) => {
        const at = (address: number, n: number) => memory.read(BigInt(address), n);
        const slot = at(S.g_CurrentShot + O['CurrentShot.clubSlot'], 4)?.readInt32BE(0) ?? -1;
        const index = at(S.g_Players + O['Player.clubs'] + slot * SIZES.ClubIndex16, 2)?.readInt16BE(0) ?? -1;
        return at(S.g_Clubs + index * SIZES.Club + O['Club.distance'], 2)?.readInt16BE(0);
    };

    it.each([
        ['002760', { hole: 1, par: 4, strokes: 0, wind: 8, club: C.CLUB_TYPE_DRIVER, lie: C.SURFACE_TEE_UP, roundStrokes: 0, roundToPar: 0 }, 208],
        ['005040', { hole: 1, strokes: 3, wind: 8, club: C.CLUB_TYPE_TWO_IRON, lie: C.SURFACE_ROUGH_POOR_LIE, roundStrokes: 0 }, 165],
        ['010920', { hole: 1, strokes: 10, wind: 8, club: C.CLUB_TYPE_TWO_IRON, lie: C.SURFACE_DEEP_ROUGH, roundStrokes: 0 }, 165],
        /* put out: the card takes the hole at once (the HUD's to-par still reads ±0 until the next hole) */
        ['012513', { hole: 1, strokes: 12, lie: C.SURFACE_DEEP_ROUGH, hole1Strokes: 12, roundStrokes: 12, roundToPar: 8 }, 165],
        ['014400', { hole: 2, par: 3, strokes: 1, wind: 9, club: C.CLUB_TYPE_TWO_IRON, hole1Strokes: 12, roundStrokes: 12, roundToPar: 8 }, 165],
    ])('reads frame %s as its screen shows it', (frame, counters, yards) => {
        const state = read(frame);
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'toad-highlands', variant: 'tournament', inventory: ['golfer_plum'], counters });
        expect(state?.counters).not.toHaveProperty('hole2Strokes');
        expect(club(rdramMemory(ram(frame)))).toBe(yards);
    });

    it("holds only pars of 3 to 5 in every course record, mini golf's included, as the card's bound takes", () => {
        const memory = rdramMemory(ram('014400'));
        for (let record = 0; record < C.COURSE_RECORD_COUNT; record++)
            for (let hole = 0; hole < C.COURSE_HOLE_COUNT; hole++) {
                const par = memory.read(BigInt(S.g_CourseRecords + record * SIZES.CourseRecord + O['CourseRecord.holes'] + hole * SIZES.HoleRecord + O['HoleRecord.par']), 1)?.readInt8(0);
                expect(par, `record ${record}, hole ${hole + 1}`).toBeGreaterThanOrEqual(C.PAR_THREE);
                expect(par, `record ${record}, hole ${hole + 1}`).toBeLessThanOrEqual(C.PAR_FIVE);
            }
    });

    it('reads every snapshot of the round, and the card only ever grows', () => {
        const frames = fs.readdirSync(ROUND_SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(ROUND_SNAPSHOTS ?? '', f, 'rdram.bin'))).sort();
        expect(frames.length).toBeGreaterThan(100);
        let holes = 0;
        for (const frame of frames) {
            const state = read(frame);
            if (!state) throw new Error(`frame ${frame} wasn't read`);
            /* the round's scene is up from frame 1909 */
            if (frame >= '001920') expect(state.phase, frame).toBe('in_stage');
            const counters = state.counters ?? {};
            const card = Object.keys(counters).filter(id => /^hole\d+Strokes$/.test(id)).length;
            expect(card, frame).toBeGreaterThanOrEqual(holes);
            holes = card;
        }
        expect(holes).toBe(1);
    });
});

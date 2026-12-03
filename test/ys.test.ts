import { describe, expect, it } from 'vitest';
import { SCENES, YS } from '../plugin/yoshis-story/addresses.js';
import { levelId, ysSource, ysState, type YsRaw } from '../plugin/yoshis-story/source.js';
import { ysPack } from '../plugin/yoshis-story/pack.js';
import { console64 } from './console.js';

/* 1-1 with ten fruit eaten (apple, then melons), as a BizHawk snapshot at frame 4000 read */
const RAW: YsRaw = {
    scene: SCENES.LEVEL,
    page: 0,
    level: 0,
    clearedLevels: 0,
    fruitCount: 10,
    melons: 9,
    score: 165,
    currentYoshi: 0,
    petals: 8,
};

describe("Yoshi's Story", () => {
    it.each([
        ['a level', RAW, { phase: 'in_stage', locationId: 'p1-1' }],
        ['the level-clear tally', { ...RAW, scene: SCENES.LEVEL_CLEAR, fruitCount: 30 }, { phase: 'cutscene', flags: { allFruit: true } }],
        ['the storybook menus', { ...RAW, scene: SCENES.STORYBOOK }, { phase: 'menu', locationId: 'storybook', flags: {} }],
        ['Yoshi select', { ...RAW, scene: SCENES.YOSHI_SELECT }, { phase: 'menu', locationId: 'storybook' }],
        /* snapshots: 3-2 reads page 2, level 1 (stage id 10) */
        ['page 3, level 2', { ...RAW, page: 2, level: 1 }, { locationId: 'p3-2' }],
    ])('reads %s', (_, raw, expected) => {
        expect(ysState(raw, 0)).toMatchObject(expected);
    });

    it("gives no state for a scene it hasn't seen", () => {
        expect(ysState({ ...RAW, scene: 3 }, 0)).toBeNull();
    });

    it('counts fruit, melons, petals, score, Yoshi colour, Lucky Fruit, Special Hearts and cleared levels', () => {
        /* 0x11: 1-1 and 2-1 cleared (bits page * 4 + level), as after the movie's second reset */
        const state = ysState({ ...RAW, clearedLevels: 0x11, luckyFruit: 2, specialHearts: 3 }, 0);
        expect(state?.counters).toEqual({
            yoshiColour: 0,
            fruit: 10,
            melons: 9,
            petals: 8,
            score: 165,
            levelsCleared: 2,
            luckyFruit: 2,
            specialHearts: 3,
        });
        expect(state?.inventory).toEqual(['yoshi_green']);
        expect(ysPack.describeState?.(state!)).toEqual([
            'level p1-1 (Green Yoshi)',
            '10 of 30 fruit eaten, 9 melons, 8 petals, score 165, 3/3 special hearts, lucky fruit: Watermelon',
        ]);
        expect(ysState({ ...RAW, scene: SCENES.STORYBOOK, clearedLevels: 0x1 }, 0)?.counters).toEqual({ levelsCleared: 1 });
    });

    it('names levels as the storybook does', () => {
        expect(levelId(0, 0)).toBe('p1-1');
        expect(levelId(5, 3)).toBe('p6-4');
    });

    it("reads the current Yoshi's petals and the fruit list at the game's addresses", () => {
        const c = console64('NYSE.0');
        c.write(YS.scene, 1, SCENES.LEVEL);
        c.write(YS.page, 1, 1);
        c.write(YS.level, 1, 0);
        c.write(YS.fruitCount, 4, 3);
        c.write(YS.melons, 4, 2);
        c.write(YS.score, 4, 18);
        c.write(YS.currentYoshi, 4, 2);
        c.write(YS.petals + 2 * 4, 4, 5);
        c.write(YS.luckyFruit, 4, 1); // Banana
        c.write(YS.specialHearts, 4, 2);
        c.write(YS.clearedLevels, 4, 1);
        expect(ysSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'p2-1',
            inventory: ['yoshi_yellow'],
            counters: { yoshiColour: 2, fruit: 3, melons: 2, petals: 5, score: 18, luckyFruit: 1, specialHearts: 2, levelsCleared: 1 },
        });
    });

    it('reads nothing while the game struct is unset (boot noise outside 0-30 fruit)', () => {
        const c = console64('NYSE.0');
        c.write(YS.fruitCount, 4, -559038737);
        expect(ysSource.createSession(c.memory)?.poll()).toBeNull();
    });

    it("declares every counter it emits", () => {
        const ids = new Set(ysPack.catalogue.counters.map(c => c.id));
        for (const id of Object.keys(ysState(RAW, 0)?.counters ?? {})) expect(ids.has(id)).toBe(true);
    });
});

/* review, 2026-12-01: what the reader hasn't seen reads as no state, never as a level */
describe("Yoshi's Story: states it doesn't know", () => {
    it.each([
        /* func_8006E06C runs scenes 8 and 5 through level code, but they weren't seen live */
        ['scene 5', { ...RAW, scene: 5 }],
        ['scene 8', { ...RAW, scene: 8 }],
        ['a scene not seen at all', { ...RAW, scene: 15 }],
        ['a page past the storybook', { ...RAW, page: 6 }],
        ['a level past a page', { ...RAW, level: 4 }],
    ])('gives no state for %s', (_, raw) => {
        expect(ysState(raw, 0)).toBeNull();
    });

    it('counts only the 24 storybook levels as cleared', () => {
        expect(ysState({ ...RAW, clearedLevels: 0x7fffffff }, 0)?.counters).toMatchObject({ levelsCleared: 24 });
    });

    it.each([
        ['a Yoshi past the eight', 8, 10],
        ['a fruit count past thirty', 0, 31],
    ])('gives no state while %s reads (boot)', (_, currentYoshi, fruitCount) => {
        const c = console64('NYSE.0');
        c.write(YS.scene, 1, SCENES.LEVEL);
        c.write(YS.currentYoshi, 4, currentYoshi);
        c.write(YS.fruitCount, 4, fruitCount);
        expect(ysSource.createSession(c.memory)?.poll()).toBeNull();
    });
});

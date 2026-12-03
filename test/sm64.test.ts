import { evaluate, checkCatalogue, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from '../plugin/super-mario-64/addresses.js';
import { sm64Pack } from '../plugin/super-mario-64/pack.js';
import { sm64Source, sm64State, starFlags, type Sm64Raw } from '../plugin/super-mario-64/source.js';
import { CASTLE_STARS, SM64_COURSES, TOTAL_STARS } from '../plugin/super-mario-64/stars.js';
import { console64 } from './console.js';

const COURSE_BOB = 1;
const COURSE_PSS = 19;

const NO_STARS = { flags: 0, courseStars: Array<number>(C.COURSE_COUNT).fill(0), coinScores: Array<number>(C.COURSE_STAGES_COUNT).fill(0) };

const RAW: Sm64Raw = {
    inLevel: true,
    playMode: 0,
    courseNum: COURSE_BOB,
    actNum: 2,
    levelNum: C.LEVEL_BOB,
    mario: { flags: 0, x: 100, y: 200, z: -300, yaw: 0x4000, coins: 12, stars: 3, lives: 4, health: 0x880, },
    save: NO_STARS,
};

const withStars = (course: number, bits: number) => ({
    ...NO_STARS,
    courseStars: NO_STARS.courseStars.map((b, i) => (i === course - 1 ? bits : b)),
});

describe('Super Mario 64 stars (stars.ts)', () => {
    it('lists 120 stars: seven on each main course, the bonus stars and five in the castle', () => {
        expect(TOTAL_STARS).toBe(120);
        expect(SM64_COURSES.filter(c => c.num <= C.COURSE_STAGES_MAX).every(c => c.stars.length === 7)).toBe(true);
        expect(SM64_COURSES.map(c => c.num)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
        expect(CASTLE_STARS).toHaveLength(5);
    });

    it('reads each star from its bit, the 100-coin star as bit 6, and ignores the cannon bit', () => {
        const flags = starFlags(withStars(COURSE_BOB, 0b1100_0001));
        expect([1, 2, 3, 4, 5, 6, 7].map(n => flags[`star_bob_${n}`])).toEqual([true, false, false, false, false, false, true]);
        expect(Object.values(flags).filter(Boolean)).toHaveLength(2);
    });

    it("reads the Princess's Secret Slide's two stars and the castle's secret stars", () => {
        const save = { ...withStars(COURSE_PSS, 0b10), flags: C.SAVE_FLAG_COLLECTED_TOAD_STAR_1 | C.SAVE_FLAG_COLLECTED_MIPS_STAR_1 * 2 };
        const flags = starFlags(save);
        expect([flags.star_pss_1, flags.star_pss_2]).toEqual([false, true]);
        expect([1, 2, 3, 4, 5].map(n => flags[`star_castle_${n}`])).toEqual([true, false, false, false, true]);
    });

    it('refuses a save without a star byte for every course', () => {
        expect(() => starFlags({ ...NO_STARS, courseStars: [0, 0] })).toThrow(/no star byte for course 3/);
    });
});

describe('Super Mario 64 state', () => {
    it.each([
        ['a course', RAW, { phase: 'in_stage', locationId: 'bob' }],
        ['the pause menu', { ...RAW, playMode: 2 }, { phase: 'paused' }],
        ['the title or file select', { ...RAW, inLevel: false }, { phase: 'menu', locationId: 'menus', position: null }],
        ['inside the castle', { ...RAW, courseNum: C.COURSE_NONE, levelNum: C.LEVEL_CASTLE }, { locationId: 'castle-inside' }],
        ['the castle grounds', { ...RAW, courseNum: C.COURSE_NONE, levelNum: C.LEVEL_CASTLE_GROUNDS }, { locationId: 'castle-grounds' }],
        ['the courtyard', { ...RAW, courseNum: C.COURSE_NONE, levelNum: C.LEVEL_CASTLE_COURTYARD }, { locationId: 'castle-courtyard' }],
        ['the ending', { ...RAW, courseNum: C.COURSE_CAKE_END, levelNum: C.LEVEL_ENDING }, { phase: 'cutscene', locationId: 'ending' }],
        ['a bonus course', { ...RAW, courseNum: COURSE_PSS }, { locationId: 'pss' }],
    ])('reads %s', (_, raw, expected) => {
        expect(sm64State(raw, 0)).toMatchObject(expected);
    });

    it("counts Mario's power from the health word's high byte", () => {
        expect(sm64State(RAW, 0).counters).toMatchObject({ wedges: 8, lives: 4, coins: 12, stars: 3, act: 2, coinScore: 0 });
        expect(sm64State({ ...RAW, mario: { ...RAW.mario, health: 0x2ff } }, 0).counters?.wedges).toBe(2);
        /* dead: health drops to 0xFF */
        expect(sm64State({ ...RAW, mario: { ...RAW.mario, health: 0xff } }, 0).counters?.wedges).toBe(0);
    });

    it('has no act or coin score outside the main courses', () => {
        const castle = sm64State({ ...RAW, courseNum: C.COURSE_NONE, levelNum: C.LEVEL_CASTLE }, 0).counters ?? {};
        expect(castle).not.toHaveProperty('act');
        expect(castle).not.toHaveProperty('coinScore');
        expect(sm64State({ ...RAW, courseNum: COURSE_PSS }, 0).counters).not.toHaveProperty('act');
    });

    it('keeps the saved stars on the menus, and drops what Mario holds', () => {
        const state = sm64State({ ...RAW, inLevel: false, save: withStars(COURSE_BOB, 0x7f) }, 0);
        expect(state.counters).toEqual({ savedStars: 7 });
    });

    it('puts the cap switches and keys in the inventory, a used key included', () => {
        const save = { ...NO_STARS, flags: C.SAVE_FLAG_HAVE_WING_CAP | C.SAVE_FLAG_UNLOCKED_BASEMENT_DOOR | C.SAVE_FLAG_HAVE_KEY_2 };
        expect(sm64State({ ...RAW, save }, 0).inventory).toEqual(['wing-cap', 'basement-key', 'upstairs-key']);
    });

    it('flags the cap Mario is wearing', () => {
        expect(sm64State({ ...RAW, mario: { ...RAW.mario, flags: C.MARIO_METAL_CAP } }, 0).flags.metalCapOn).toBe(true);
        expect(sm64State(RAW, 0).flags).not.toHaveProperty('metalCapOn');
    });

    it('turns the s16 yaw into degrees', () => {
        expect(sm64State(RAW, 0).position).toEqual({ x: 100, y: 200, z: -300, headingDeg: 90 });
    });
});

describe('the Super Mario 64 pack', () => {
    it('is a valid catalogue whose conditions name known ids', () => {
        expect(checkCatalogue(sm64Pack.catalogue)).toEqual([]);
    });

    it('has one mission per star, each done by its own flag', () => {
        const missions = sm64Pack.catalogue.missions;
        expect(missions).toHaveLength(TOTAL_STARS);
        const state: GameState = sm64State({ ...RAW, save: withStars(COURSE_BOB, 0b1) }, 0);
        const done = missions.filter(m => evaluate(m.done, state) === 'met').map(m => m.id);
        expect(done).toEqual(['star_bob_1']);
    });

    it('tells the AI where Mario is, his power and the stars still to get here', () => {
        const facts = sm64Pack.describeState?.(sm64State({ ...RAW, save: withStars(COURSE_BOB, 0b0111_1110) }, 0)) ?? [];
        expect(facts).toEqual([
            'Bob-omb Battlefield',
            '6 of 120 stars saved',
            'power 8/8, 4 lives, 12 coins',
            'act 2: Footrace with Koopa the Quick',
            'stars still to get here: Big Bob-omb on the Summit',
        ]);
    });
});

describe('Super Mario 64 memory', () => {
    it("reads Mario and the save being played at the decomp's addresses", () => {
        const c = console64('NSME.0');
        const M = 'struct MarioState';
        const F = 'struct SaveFile';
        c.write(S.gMarioObject, 4, 0x80361000);
        c.write(S.gCurrCourseNum, 2, COURSE_BOB);
        c.write(S.gCurrActNum, 2, 1);
        c.write(S.gCurrLevelNum, 2, C.LEVEL_BOB);
        c.write(S.gCurrSaveFileNum, 2, 2);
        c.write(S.gMarioStates + O[`${M}.health`], 2, 0x580);
        c.write(S.gMarioStates + O[`${M}.numCoins`], 2, 33);
        c.write(S.gMarioStates + O[`${M}.numLives`], 1, 7);
        c.writeFloat(S.gMarioStates + O[`${M}.pos`] + 8, -1234.5);
        /* file B's first copy: two copies of file A come first */
        const fileB = S.gSaveBuffer + 2 * SIZES[F];
        c.write(fileB + O[`${F}.courseStars`], 1, 0b101);
        /* file A's stars must not leak into file B */
        c.write(S.gSaveBuffer + O[`${F}.courseStars`], 1, 0x7f);
        expect(sm64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'bob',
            position: { z: -1234.5 },
            counters: { wedges: 5, coins: 33, lives: 7, act: 1, savedStars: 2 },
            flags: { star_bob_1: true, star_bob_2: false, star_bob_3: true },
        });
    });

    it('has no state at power-on, before the game sets its save file number', () => {
        expect(sm64Source.createSession(console64('NSME.0').memory)?.poll()).toBeNull();
    });

    it('refuses a save file number outside 1..4', () => {
        const c = console64('NSME.0');
        c.write(S.gCurrSaveFileNum, 2, 5);
        expect(() => sm64Source.createSession(c.memory)?.poll()).toThrow(/save file number 5/);
    });
});

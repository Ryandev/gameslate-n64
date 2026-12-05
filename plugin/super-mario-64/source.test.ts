import { evaluate, checkCatalogue, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { SM64_LEVELS } from './levels.js';
import { sm64Pack } from './pack.js';
import { sm64Source, sm64State, starFlags, type Sm64Raw } from './source.js';
import { CASTLE_STARS, SM64_COURSES, TOTAL_STARS } from './stars.js';
import { console64 } from '../fake-console.js';

const COURSE_BOB = 1;
const COURSE_PSS = 19;

const NO_STARS = { flags: 0, courseStars: Array<number>(C.COURSE_COUNT).fill(0), coinScores: Array<number>(C.COURSE_STAGES_COUNT).fill(0) };

const RAW: Sm64Raw = {
    inLevel: true,
    demo: false,
    credits: false,
    playMode: 0,
    courseNum: COURSE_BOB,
    actNum: 2,
    levelNum: C.LEVEL_BOB,
    areaIndex: 1,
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
        /* the cake ending spawns no Mario */
        ['the ending', { ...RAW, inLevel: false, courseNum: C.COURSE_CAKE_END, levelNum: C.LEVEL_ENDING }, { phase: 'cutscene', locationId: 'ending' }],
        ["the title's attract demo", { ...RAW, demo: true }, { phase: 'menu', locationId: 'menus', position: null, counters: {}, inventory: [] }],
        ['the credits flythrough', { ...RAW, credits: true }, { phase: 'cutscene', locationId: 'bob', position: null }],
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

    it('leaves the save out on the menus, where no file has been chosen yet', () => {
        const save = { ...withStars(COURSE_BOB, 0x7f), flags: C.SAVE_FLAG_HAVE_WING_CAP };
        const state = sm64State({ ...RAW, inLevel: false, save }, 0);
        expect(state.counters).toEqual({});
        expect(state.inventory).toEqual([]);
        expect(state.flags).toEqual({});
    });

    it('keeps the save in the ending, once a file has been played', () => {
        const state = sm64State({ ...RAW, inLevel: false, levelNum: C.LEVEL_ENDING, courseNum: C.COURSE_CAKE_END, save: withStars(COURSE_BOB, 0x7f) }, 0);
        expect(state.counters).toEqual({ savedStars: 7 });
    });

    it('refuses a level that is neither a course nor the castle', () => {
        const LEVEL_UNKNOWN_1 = 1;
        expect(() => sm64State({ ...RAW, courseNum: C.COURSE_NONE, levelNum: LEVEL_UNKNOWN_1 }, 0)).toThrow(/level 1 has no course/);
    });

    it('refuses a health word outside the power meter', () => {
        expect(() => sm64State({ ...RAW, mario: { ...RAW.mario, health: 0x900 } }, 0)).toThrow(/health 0x900/);
    });

    it('puts the cap switches and keys in the inventory, a used key included', () => {
        const save = { ...NO_STARS, flags: C.SAVE_FLAG_HAVE_WING_CAP | C.SAVE_FLAG_UNLOCKED_BASEMENT_DOOR | C.SAVE_FLAG_HAVE_KEY_2 };
        expect(sm64State({ ...RAW, save }, 0).inventory).toEqual(['wing-cap', 'basement-key', 'upstairs-key']);
    });

    it('flags the cap Mario is wearing', () => {
        expect(sm64State({ ...RAW, mario: { ...RAW.mario, flags: C.MARIO_METAL_CAP } }, 0).flags.metalCapOn).toBe(true);
        expect(sm64State(RAW, 0).flags).not.toHaveProperty('metalCapOn');
        /* the flag can stay set after Mario leaves the level */
        expect(sm64State({ ...RAW, inLevel: false, mario: { ...RAW.mario, flags: C.MARIO_METAL_CAP } }, 0).flags).not.toHaveProperty('metalCapOn');
    });

    it("refuses a save without a main course's coin score", () => {
        expect(() => sm64State({ ...RAW, save: { ...NO_STARS, coinScores: [] } }, 0)).toThrow(/no coin score for course 1/);
    });

    it('turns the s16 yaw into degrees', () => {
        /* Bob-omb Battlefield (level 9), area 1: room 9 × 8 + 1 */
        expect(sm64State(RAW, 0).position).toEqual({ x: 100, y: 200, z: -300, headingDeg: 90, roomId: 73 });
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

    it('tells the AI only where it is on the menus, and the cap Mario wears', () => {
        expect(sm64Pack.describeState?.(sm64State({ ...RAW, inLevel: false }, 0))).toEqual(['the menus']);
        expect(sm64Pack.describeState?.(sm64State({ ...RAW, mario: { ...RAW.mario, flags: C.MARIO_METAL_CAP } }, 0))).toContain('wearing the metal cap');
    });

    it.each([
        ['star-hint', 'on a course', RAW, 'met'],
        ['star-hint', 'in the castle', { ...RAW, courseNum: C.COURSE_NONE, levelNum: C.LEVEL_CASTLE }, 'unknown'],
        ['low-power', 'at 3 wedges', { ...RAW, mario: { ...RAW.mario, health: 0x3ff } }, 'met'],
        ['low-power', 'at 4 wedges', { ...RAW, mario: { ...RAW.mario, health: 0x400 } }, 'unmet'],
        ['low-power', 'on the menus', { ...RAW, inLevel: false, mario: { ...RAW.mario, health: 0xff } }, 'unknown'],
        /* chips show only when `met`: no act or power counter there reads `unknown`, which hides them */
    ])('offers the %s chip %s: %s', (id, _, raw, expected) => {
        const chip = sm64Pack.catalogue.chips.find(c => c.id === id);
        expect(chip?.when).toBeDefined();
        expect(chip?.when && evaluate(chip.when, sm64State(raw, 0))).toBe(expected);
    });
});

describe('Super Mario 64 map room (levels.ts roomOf)', () => {
    /* the map's places (levels.ts) are the places the reader reports for each level */
    it.each(SM64_LEVELS.map(l => [l.num, l.course, l.location] as const))('reads level %i (course %i) as %s, the place its map is built for', (levelNum, courseNum, location) => {
        expect(sm64State({ ...RAW, levelNum, courseNum }, 0).locationId).toBe(location);
    });

    it.each([
        ['the castle ground floor', C.LEVEL_CASTLE, 1, 49],
        ['its basement', C.LEVEL_CASTLE, 3, 51],
        ["Bob-omb Battlefield", C.LEVEL_BOB, 1, 73],
    ])('reports %s as room %i', (_, levelNum, areaIndex, room) => {
        expect(sm64State({ ...RAW, levelNum, areaIndex, courseNum: levelNum === C.LEVEL_BOB ? COURSE_BOB : C.COURSE_NONE }, 0).position?.roomId).toBe(room);
    });

    it('refuses an area outside the 8 a level holds', () => {
        expect(() => sm64State({ ...RAW, areaIndex: 8 }, 0)).toThrow(/area 8 is not 0..7/);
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
        c.write(S.gCurrAreaIndex, 2, 2);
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
            /* level 9, area 2: the map layer listing room 9 × 8 + 2 */
            position: { z: -1234.5, roomId: 74 },
            counters: { wedges: 5, coins: 33, lives: 7, act: 1, savedStars: 2 },
            flags: { star_bob_1: true, star_bob_2: false, star_bob_3: true },
        });
    });

    it('reads the pause, heading, held stars, worn cap and the save flags and coin scores', () => {
        const c = console64('NSME.0');
        const M = 'struct MarioState';
        const F = 'struct SaveFile';
        c.write(S.gMarioObject, 4, 0x80361000);
        c.write(S.sCurrPlayMode, 2, 2);
        c.write(S.gCurrCourseNum, 2, COURSE_BOB);
        c.write(S.gCurrLevelNum, 2, C.LEVEL_BOB);
        c.write(S.gCurrSaveFileNum, 2, 1);
        /* pitch first, then yaw: a read of the wrong word would give 45 degrees, not 90 */
        c.write(S.gMarioStates + O[`${M}.faceAngle`], 2, 0x2000);
        c.write(S.gMarioStates + O[`${M}.faceAngle`] + 2, 2, 0x4000);
        c.write(S.gMarioStates + O[`${M}.numStars`], 2, 42);
        c.write(S.gMarioStates + O[`${M}.flags`], 4, C.MARIO_WING_CAP);
        c.write(S.gSaveBuffer + O[`${F}.flags`], 4, C.SAVE_FLAG_HAVE_KEY_1 | C.SAVE_FLAG_COLLECTED_TOAD_STAR_1);
        c.write(S.gSaveBuffer + O[`${F}.courseCoinScores`], 1, 104);
        expect(sm64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'paused',
            position: { headingDeg: 90 },
            inventory: ['basement-key'],
            counters: { stars: 42, coinScore: 104 },
            flags: { wingCapOn: true, star_castle_1: true, basementKey: true },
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

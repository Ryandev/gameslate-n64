import { createPackViewContext, evaluate, checkCatalogue, type GameState } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { SM64_LEVELS } from './levels.js';
import { sm64Pack } from './pack.js';
import { cannonFlags, sm64Source, sm64State, starFlags, type Sm64Raw } from './source.js';
import { BEHAVIOUR_SEGMENT, type Sm64Object } from './actors.js';
import { CASTLE_STARS, SM64_COURSES, TOTAL_STARS } from './stars.js';
import { console64 } from '../fake-console.js';

const COURSE_BOB = 1;
const COURSE_PSS = 19;

const NO_STARS = { flags: 0, capLevel: 0, courseStars: Array<number>(C.COURSE_COUNT).fill(0), coinScores: Array<number>(C.COURSE_STAGES_COUNT).fill(0) };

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
    pool: null,
    taken: null,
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

    /* course 24's cannon is bit 7 of courseStars[24], the 25th byte, after its own stars' */
    it('refuses a save without the byte after the last course, which holds its cannon', () => {
        expect(() => cannonFlags({ ...NO_STARS, courseStars: Array<number>(C.COURSE_COUNT - 1).fill(0) })).toThrow(/no cannon byte for course 24/);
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
        ["the title's attract demo", { ...RAW, demo: true }, { phase: 'menu', locationId: 'menus', position: null, counters: {} }],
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
        /* the caps and keys too: left out (not tracked), so `has` reads unknown */
        expect(state).not.toHaveProperty('inventory');
        expect(state.flags).toEqual({});
        expect(sm64State({ ...RAW, demo: true, save }, 0)).not.toHaveProperty('inventory');
    });

    it('keeps the save in the ending, once a file has been played', () => {
        const state = sm64State({ ...RAW, inLevel: false, levelNum: C.LEVEL_ENDING, courseNum: C.COURSE_CAKE_END, save: withStars(COURSE_BOB, 0x7f) }, 0);
        expect(state.counters).toEqual({ savedStars: 7 });
    });

    it('refuses a level that is neither a course nor the castle', () => {
        const LEVEL_UNKNOWN_1 = 1;
        expect(() => sm64State({ ...RAW, courseNum: C.COURSE_NONE, levelNum: LEVEL_UNKNOWN_1 }, 0)).toThrow(/level 1 has no course/);
    });

    it("shows a hacked health word past the power meter as the game holds it (HACKED-01, decided 2026-12-17)", () => {
        const state = sm64State({ ...RAW, mario: { ...RAW.mario, health: 0x7fff } }, 0);
        expect(state).not.toBeNull();
        expect(state.counters?.wedges).toBe(0x7f);
        expect(state.locationId).toBe(sm64State(RAW, 0).locationId);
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

describe("SM64REF-06: Mario's cap (lost-cap.ts)", () => {
    const counter = sm64Pack.catalogue.counters.find(c => c.id === 'cap');
    const lost = (flags: number, capLevel = 0): Sm64Raw => ({ ...RAW, save: { ...NO_STARS, flags, capLevel } });
    const shown = (raw: Sm64Raw) => counter?.display?.[String(sm64State(raw, 0).counters?.cap)];

    /* the levels by level_table.h's number: Tall, Tall Mountain is 36, Bowser's third arena 34 */
    it.each([
        ['on his head', lost(0), 'Mario has it'],
        ['found again, its old place still in the file', lost(C.SAVE_FLAG_HAVE_KEY_1, 36), 'Mario has it'],
        ['blown off', lost(C.SAVE_FLAG_CAP_ON_GROUND, 36), 'On the ground: Tall, Tall Mountain'],
        ['blown off in the castle grounds', lost(C.SAVE_FLAG_CAP_ON_GROUND, C.LEVEL_CASTLE_GROUNDS), 'On the ground: Castle Grounds'],
        ['blown off in an arena', lost(C.SAVE_FLAG_CAP_ON_GROUND, 34), 'On the ground: Bowser in the Sky'],
        /* the game puts a cap down wherever the ground flag is set, whatever else is (save_file_get_cap_pos) */
        ['on the ground with a holder flag beside it', lost(C.SAVE_FLAG_CAP_ON_GROUND | C.SAVE_FLAG_CAP_ON_KLEPTO, 36), 'On the ground: Tall, Tall Mountain'],
        ['taken by Klepto', lost(C.SAVE_FLAG_CAP_ON_KLEPTO, 36), 'Klepto has it: Shifting Sand Land'],
        ['taken by Ukiki', lost(C.SAVE_FLAG_CAP_ON_UKIKI), 'Ukiki has it: Tall, Tall Mountain'],
        ['left in the snow', lost(C.SAVE_FLAG_CAP_ON_MR_BLIZZARD), "A Mr. Blizzard has it: Snowman's Land"],
    ])('says where it is: %s', (_, raw, text) => {
        expect(shown(raw)).toBe(text);
    });

    it('leaves it out before a file is chosen, and shows a level the game lacks as its number', () => {
        expect(sm64State({ ...lost(C.SAVE_FLAG_CAP_ON_KLEPTO), inLevel: false }, 0).counters).not.toHaveProperty('cap');
        const hacked = sm64State(lost(C.SAVE_FLAG_CAP_ON_GROUND, 99), 0);
        expect(hacked.counters?.cap).toBe(99);
        expect(counter?.display).not.toHaveProperty('99');
    });

    it('is on Items, and told to the chat only while lost', () => {
        expect(sm64Pack.catalogue.inventoryLayouts.find(l => l.id === 'mario')).toMatchObject({ counters: expect.arrayContaining(['cap']) });
        const facts = (raw: Sm64Raw) => sm64Pack.describeState?.(sm64State(raw, 0)).filter(f => /cap is lost/.test(f));
        expect(facts(lost(0))).toEqual([]);
        expect(facts(lost(C.SAVE_FLAG_CAP_ON_GROUND, 99))).toEqual([expect.stringMatching(/: level 99$/)]);
        expect(facts(lost(C.SAVE_FLAG_CAP_ON_KLEPTO))).toEqual([expect.stringMatching(/Klepto has it: Shifting Sand Land$/)]);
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
            'act 2, for Star 2',
            'stars still to get here: Star 1',
        ]);
    });

    /* made-up act names: the real ones are the game's text, read from the player's ROM */
    it('names the act and the stars still to get by the labels the core passes, and the rest by number', () => {
        const context = createPackViewContext(sm64Pack.catalogue, { star_bob_1: 'Star 1: Made-up one', star_bob_2: 'Star 2: Made-up two' });
        const facts = sm64Pack.describeState?.(sm64State({ ...RAW, save: withStars(COURSE_BOB, 0b0111_1000) }, 0), context) ?? [];
        expect(facts).toContain('act 2, for Star 2: Made-up two');
        expect(facts).toContain('stars still to get here: Star 1: Made-up one; Star 2: Made-up two; Star 3');
    });

    it('names no star for an act the star select has none for', () => {
        expect(sm64Pack.describeState?.(sm64State({ ...RAW, actNum: 7 }, 0))).toContain('act 7');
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

/* where levels/scripts.c's LOAD_RAW put the behaviour segment: any physical address will do */
const BEHAVIOUR_BASE = 0x00390000;

/* Mario's slot in the pool: the other tests leave it alone */
const MARIO_SLOT = 10;
const MARIO_AT = S.gObjectPool + MARIO_SLOT * SIZES['struct Object'];

/** A console in a level: Mario spawned in the pool, the behaviour segment loaded, file 1. */
function inLevel() {
    const c = console64('NSME.0');
    c.write(S.gMarioObject, 4, MARIO_AT);
    c.write(MARIO_AT + O['struct Object.activeFlags'], 2, C.ACTIVE_FLAG_ACTIVE);
    c.write(MARIO_AT + O['struct Object.behavior'], 4, behaviourAt(S.bhvMario));
    c.write(S.sSegmentTable + BEHAVIOUR_SEGMENT * 4, 4, BEHAVIOUR_BASE);
    c.write(S.gCurrSaveFileNum, 2, 1);
    c.write(S.gCurrCourseNum, 2, COURSE_BOB);
    c.write(S.gCurrLevelNum, 2, C.LEVEL_BOB);
    c.write(S.gCurrAreaIndex, 2, 1);
    return c;
}

describe('Super Mario 64 memory', () => {
    it("reads Mario and the save being played at the decomp's addresses", () => {
        const c = inLevel();
        const M = 'struct MarioState';
        const F = 'struct SaveFile';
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
        const c = inLevel();
        const M = 'struct MarioState';
        const F = 'struct SaveFile';
        c.write(S.sCurrPlayMode, 2, 2);
        c.write(S.gCurrCourseNum, 2, COURSE_BOB);
        c.write(S.gCurrLevelNum, 2, C.LEVEL_BOB);
        c.write(S.gCurrSaveFileNum, 2, 1);
        /* pitch first, then yaw: a read of the wrong word would give 45 degrees, not 90 */
        c.write(S.gMarioStates + O[`${M}.faceAngle`], 2, 0x2000);
        c.write(S.gMarioStates + O[`${M}.faceAngle`] + 2, 2, 0x4000);
        c.write(S.gMarioStates + O[`${M}.numStars`], 2, 42);
        c.write(S.gMarioStates + O[`${M}.flags`], 4, C.MARIO_WING_CAP);
        c.write(S.gSaveBuffer + O[`${F}.flags`], 4, C.SAVE_FLAG_HAVE_KEY_1 | C.SAVE_FLAG_COLLECTED_TOAD_STAR_1 | C.SAVE_FLAG_CAP_ON_GROUND);
        c.write(S.gSaveBuffer + O[`${F}.courseCoinScores`], 1, 104);
        c.write(S.gSaveBuffer + O[`${F}.capLevel`], 1, C.LEVEL_CASTLE_GROUNDS);
        expect(sm64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'paused',
            position: { headingDeg: 90 },
            inventory: ['basement-key'],
            counters: { stars: 42, coinScore: 104, cap: C.LEVEL_CASTLE_GROUNDS },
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

/* an object's behaviour pointer as create_object stores it: virtual, in the loaded segment */
const behaviourAt = (script: number) => (0x80000000 | (BEHAVIOUR_BASE + (script & 0xffffff))) >>> 0;
const OBJ: Sm64Object = { slot: 3, behavior: behaviourAt(S.bhvGoomba), areaIndex: 1, x: 10, y: 20, z: 30, yaw: 0x4000, bhvParam2: 0 };
const withObjects = (...objects: Sm64Object[]): Sm64Raw => ({ ...RAW, pool: { behaviourBase: BEHAVIOUR_BASE, marioBehavior: behaviourAt(S.bhvMario), objects } });

describe('Super Mario 64 actors (actors.ts)', () => {
    it('reports an empty pool as no actors, not as untracked', () => {
        expect(sm64State(withObjects(), 0)).toMatchObject({ enemies: [], npcs: [] });
    });

    it('names an enemy and an NPC by behaviour script, in the room of its own area', () => {
        const toad = { ...OBJ, slot: 7, behavior: behaviourAt(S.bhvToadMessage), areaIndex: 2, x: -5, y: 6, z: -7, yaw: 0 };
        const state = sm64State(withObjects(OBJ, toad), 0);
        /* level 9: area 1 is room 73, area 2 room 74 */
        expect(state.enemies).toEqual([{ id: 'obj-3', label: 'Goomba', x: 10, y: 20, z: 30, headingDeg: 90, roomId: 73 }]);
        expect(state.npcs).toEqual([{ id: 'obj-7', label: 'Toad', x: -5, y: 6, z: -7, headingDeg: 0, roomId: 74 }]);
    });

    it.each([
        ['an unknown script (Mario, a coin)', { behavior: behaviourAt(S.bhvGoomba + 4) }],
        ['a script in another segment base', { behavior: (behaviourAt(S.bhvGoomba) + 0x10000) >>> 0 }],
    ])('leaves out %s', (_, change) => {
        expect(sm64State(withObjects({ ...OBJ, ...change }), 0)).toMatchObject({ enemies: [], npcs: [] });
    });

    it.each([
        ['the Bob-omb Battlefield race', C.KOOPA_BP_KOOPA_THE_QUICK_BOB, 'npcs', 'Koopa the Quick'],
        ["Tiny-Huge Island's race", C.KOOPA_BP_KOOPA_THE_QUICK_THI, 'npcs', 'Koopa the Quick'],
        /* KOOPA_BP_TINY (4) is past the race base but is a plain Koopa (bhv_koopa_init) */
        ['a tiny Koopa', 4, 'enemies', 'Koopa'],
        ['a shelled Koopa', 1, 'enemies', 'Koopa'],
    ])('tells Koopa the Quick from a Koopa by its parameter: %s', (_, bhvParam2, list, label) => {
        const state = sm64State(withObjects({ ...OBJ, behavior: behaviourAt(S.bhvKoopa), bhvParam2 }), 0);
        expect(list === 'npcs' ? state.npcs : state.enemies).toMatchObject([{ label }]);
    });

    it('turns the s32 yaw into degrees from its low 16 bits, as the game draws it', () => {
        /* one and a quarter turns, and a negative quarter turn */
        expect(sm64State(withObjects({ ...OBJ, yaw: 0x14000 }), 0).enemies?.[0]?.headingDeg).toBe(90);
        expect(sm64State(withObjects({ ...OBJ, yaw: -0x4000 }), 0).enemies?.[0]?.headingDeg).toBe(-90);
    });

    it('reports actors only in play', () => {
        expect(sm64State({ ...withObjects(OBJ), inLevel: false }, 0)).not.toHaveProperty('enemies');
        expect(sm64State({ ...withObjects(OBJ), credits: true }, 0)).not.toHaveProperty('npcs');
        expect(sm64State({ ...withObjects(OBJ), playMode: 2 }, 0).enemies).toHaveLength(1);
    });

    it('refuses a named actor at a non-finite position', () => {
        expect(() => sm64State(withObjects({ ...OBJ, y: Number.NaN }), 0)).toThrow(/object 3 \(Goomba\) has a non-finite position/);
    });

    it('refuses an actor in an area outside the level', () => {
        expect(() => sm64State(withObjects({ ...OBJ, areaIndex: -1 }), 0)).toThrow(/area -1 is not 0..7/);
    });

    it("takes the behaviour segment from the scripts' own addresses: 0x13, as levels/scripts.c loads it", () => {
        expect(BEHAVIOUR_SEGMENT).toBe(0x13);
    });

    it('leaves actors untracked, not empty, when the pool was not read', () => {
        const state = sm64State({ ...RAW, pool: null }, 0);
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
        expect(state.position).not.toBeNull();
    });

    it.each([
        ['a base off by a page', BEHAVIOUR_BASE + 0x1000, behaviourAt(S.bhvMario)],
        ['no segment loaded', 0, behaviourAt(S.bhvMario)],
        ["Mario's object holding another script", BEHAVIOUR_BASE, behaviourAt(S.bhvGoomba)],
    ])("refuses a pool whose base doesn't place Mario's script at bhvMario: %s", (_, behaviourBase, marioBehavior) => {
        const raw: Sm64Raw = { ...RAW, pool: { behaviourBase, marioBehavior, objects: [] } };
        expect(() => sm64State(raw, 0)).toThrow(/doesn't place Mario's script/);
    });
});

describe('Super Mario 64 object pool in memory', () => {
    const OB = 'struct Object';
    const slotAt = (slot: number) => S.gObjectPool + slot * SIZES[OB];
    function spawn(c: ReturnType<typeof inLevel>, slot: number, script: number, at: { x: number; y: number; z: number; yaw: number; area: number }, activeFlags: number = C.ACTIVE_FLAG_ACTIVE) {
        const base = slotAt(slot);
        c.write(base + O[`${OB}.activeFlags`], 2, activeFlags);
        c.write(base + O[`${OB}.behavior`], 4, behaviourAt(script));
        c.write(base + O[`${OB}.header.gfx.areaIndex`], 1, at.area);
        c.writeFloat(base + O[`${OB}.oPosX`], at.x);
        c.writeFloat(base + O[`${OB}.oPosY`], at.y);
        c.writeFloat(base + O[`${OB}.oPosZ`], at.z);
        c.write(base + O[`${OB}.oFaceAngleYaw`], 4, at.yaw);
    }

    it('reads an empty pool as no actors', () => {
        expect(sm64Source.createSession(inLevel().memory)?.poll()).toMatchObject({ enemies: [], npcs: [] });
    });

    it("reads the active slots' scripts, areas, positions and yaws, the last slot included, and skips inactive ones", () => {
        const c = inLevel();
        spawn(c, 0, S.bhvGoomba, { x: 1, y: 2, z: 3, yaw: 0x4000, area: 1 });
        /* a freed Toad: deallocate_object clears activeFlags and leaves the rest */
        spawn(c, 1, S.bhvToadMessage, { x: 4, y: 5, z: 6, yaw: 0, area: 1 }, 0);
        /* far away and in another room still counts as in use */
        spawn(c, 2, S.bhvHoot, { x: 7, y: 8, z: 9, yaw: -0x8000, area: 2 }, C.ACTIVE_FLAG_ACTIVE | 0x2 | 0x8);
        spawn(c, C.OBJECT_POOL_CAPACITY - 1, S.bhvBobomb, { x: -10, y: -20, z: -30, yaw: 0x2000, area: 1 });
        /* a slot past the pool: gMacroObjectDefaultParent, never an actor */
        spawn(c, C.OBJECT_POOL_CAPACITY, S.bhvBoo, { x: 0, y: 0, z: 0, yaw: 0, area: 1 });
        expect(sm64Source.createSession(c.memory)?.poll()).toMatchObject({
            enemies: [
                { id: 'obj-0', label: 'Goomba', x: 1, y: 2, z: 3, headingDeg: 90, roomId: 73 },
                { id: `obj-${C.OBJECT_POOL_CAPACITY - 1}`, label: 'Bob-omb', x: -10, y: -20, z: -30, headingDeg: 45, roomId: 73 },
            ],
            npcs: [{ id: 'obj-2', label: 'Hoot', x: 7, y: 8, z: 9, headingDeg: -180, roomId: 74 }],
        });
    });

    it("reads Koopa the Quick from the object's second parameter byte", () => {
        const c = inLevel();
        spawn(c, 4, S.bhvKoopa, { x: 1, y: 2, z: 3, yaw: 0, area: 1 });
        c.write(slotAt(4) + O[`${OB}.oBhvParams2ndByte`], 4, C.KOOPA_BP_KOOPA_THE_QUICK_BOB);
        expect(sm64Source.createSession(c.memory)?.poll()?.npcs).toMatchObject([{ label: 'Koopa the Quick' }]);
    });

    it('reports no actors in the attract demo, which plays a real level', () => {
        const c = inLevel();
        spawn(c, 0, S.bhvGoomba, { x: 1, y: 2, z: 3, yaw: 0, area: 1 });
        c.write(S.gCurrDemoInput, 4, 0x80300000);
        expect(sm64Source.createSession(c.memory)?.poll()).not.toHaveProperty('enemies');
    });

    it.each([
        ['the attract demo', S.gCurrDemoInput],
        ['the credits', S.gCurrCreditsEntry],
        ['the menus', S.gMarioObject],
    ])('reads the pool only in play, not in %s', (_, address) => {
        const c = inLevel();
        c.write(address, 4, address === S.gMarioObject ? 0 : 0x80300000);
        const reads: bigint[] = [];
        sm64Source.createSession({ ...c.memory, read: (at, n) => (reads.push(at), c.memory.read(at, n)) })?.poll();
        expect(reads).not.toContain(BigInt(S.gObjectPool));
        expect(reads.length).toBeGreaterThan(0);
    });

    it('reads the whole pool in one read in play', () => {
        const c = inLevel();
        const sizes: number[] = [];
        sm64Source.createSession({ ...c.memory, read: (at, n) => (at === BigInt(S.gObjectPool) && sizes.push(n), c.memory.read(at, n)) })?.poll();
        expect(sizes).toEqual([C.OBJECT_POOL_CAPACITY * SIZES['struct Object']]);
    });

    /* a session's polls, the first `n - 1` of which must not throw */
    const pollTimes = (memory: GameMemory, n: number) => {
        const session = sm64Source.createSession(memory);
        for (let i = 1; i < n; i++) session?.poll();
        return () => session?.poll();
    };

    it('refuses a level with no behaviour segment loaded, three polls running', () => {
        const c = inLevel();
        c.write(S.sSegmentTable + BEHAVIOUR_SEGMENT * 4, 4, 0);
        expect(pollTimes(c.memory, 3)).toThrow(/segment at 0x0 doesn't place Mario's script/);
    });

    it("reads Mario's script from the slot gMarioObject points at", () => {
        const c = inLevel();
        /* a wrong base the Goomba in another slot would satisfy */
        spawn(c, 0, S.bhvMario, { x: 0, y: 0, z: 0, yaw: 0, area: 1 });
        c.write(MARIO_AT + O[`${OB}.behavior`], 4, behaviourAt(S.bhvGoomba));
        expect(pollTimes(c.memory, 3)).toThrow(/doesn't place Mario's script/);
    });

    it("leaves actors untracked, keeping Mario, while an area change has another object in Mario's freed slot", () => {
        const c = inLevel();
        const session = sm64Source.createSession(c.memory);
        /* warp_area: Mario's slot freed and taken by a coin before load_mario_area moves gMarioObject */
        c.write(MARIO_AT + O[`${OB}.behavior`], 4, behaviourAt(S.bhvGoomba + 4));
        const during = session?.poll();
        expect(during).toMatchObject({ phase: 'in_stage', position: { roomId: 73 } });
        expect(during).not.toHaveProperty('enemies');
        expect(during).not.toHaveProperty('npcs');
        c.write(MARIO_AT + O[`${OB}.behavior`], 4, behaviourAt(S.bhvMario));
        expect(session?.poll()).toMatchObject({ enemies: [], npcs: [] });
    });

    it('throws only on three misses in a row: a good poll starts the count again', () => {
        const c = inLevel();
        const session = sm64Source.createSession(c.memory);
        const mario = (script: number) => c.write(MARIO_AT + O[`${OB}.behavior`], 4, behaviourAt(script));
        mario(S.bhvGoomba);
        session?.poll();
        session?.poll();
        mario(S.bhvMario);
        session?.poll();
        mario(S.bhvGoomba);
        session?.poll();
        expect(() => session?.poll()).not.toThrow();
        expect(() => session?.poll()).toThrow(/doesn't place Mario's script/);
    });

    it.each([
        ['between two slots', MARIO_AT + 4],
        ['before the pool', S.gObjectPool - SIZES[OB]],
        ['past it', S.gObjectPool + C.OBJECT_POOL_CAPACITY * SIZES[OB]],
    ])('refuses a gMarioObject %s', (_, address) => {
        const c = inLevel();
        c.write(S.gMarioObject, 4, address);
        expect(() => sm64Source.createSession(c.memory)?.poll()).toThrow(/is not a slot of the object pool/);
    });

    it('keeps Mario and the save, with actors untracked, when the pool read fails', () => {
        const c = inLevel();
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(S.gObjectPool) ? null : c.memory.read(address, n)) };
        const state = sm64Source.createSession(memory)?.poll();
        expect(state).toMatchObject({ phase: 'in_stage', position: { roomId: 73 } });
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
    });

    it('reads no segment base out of play, so an unloaded one there is no error', () => {
        const c = inLevel();
        c.write(S.sSegmentTable + BEHAVIOUR_SEGMENT * 4, 4, 0);
        c.write(S.gCurrDemoInput, 4, 0x80300000);
        expect(sm64Source.createSession(c.memory)?.poll()).toMatchObject({ phase: 'menu' });
    });
});

describe('Super Mario 64 objects taken this visit (red coins, secrets, 1-ups, and Koopa shell, coin and 1-up boxes)', () => {
    const AREA = 'struct Area';
    const AREA_AT = 0x80300000;
    const LIST_AT = 0x80310000;
    /* a macro list entry: the preset id + 31 in the low 9 bits, x, y, z, params */
    const entry = (preset: number, [x, y, z]: readonly [number, number, number], params: number) => [preset + 31, x, y, z, params];
    const OTHER_PRESET = 0;

    function withList(c: ReturnType<typeof inLevel>, words: number[], area = 1) {
        c.write(S.gCurrentArea, 4, AREA_AT);
        c.write(AREA_AT + O[`${AREA}.index`], 1, area);
        c.write(AREA_AT + O[`${AREA}.macroObjects`], 4, LIST_AT);
        words.forEach((w, i) => c.write(LIST_AT + i * 2, 2, w));
    }

    it("reads each red coin and secret of Mario's area, taken once its entry's high params byte is RESPAWN_INFO_DONT_RESPAWN", () => {
        const c = inLevel();
        withList(c, [
            ...entry(C.macro_red_coin, [100, 200, -300], 0xff00),
            ...entry(C.macro_red_coin, [-5, 0, 7], 0x0000),
            ...entry(OTHER_PRESET, [1, 1, 1], 0xff00),
            /* a partly set high byte is not the game's mark */
            ...entry(C.macro_hidden_star_trigger, [9, 9, 9], 0x7f00),
            -1,
            ...entry(C.macro_red_coin, [8, 8, 8], 0xff00),
        ]);
        const flags = sm64Source.createSession(c.memory)?.poll()?.flags ?? {};
        expect(Object.entries(flags).filter(([id]) => id.startsWith('taken_'))).toEqual([
            ['taken_73_100_200_-300', true],
            ['taken_73_-5_0_7', false],
            ['taken_73_9_9_9', false],
        ]);
    });

    it('reads a list longer than one read, and stops at a preset id below 31', () => {
        const c = inLevel();
        const coins = Array.from({ length: 70 }, (_, i) => entry(C.macro_red_coin, [i, 0, 0], i === 69 ? 0xff00 : 0)).flat();
        withList(c, [...coins, 30, 0, 0, 0, 0, ...entry(C.macro_red_coin, [-1, -1, -1], 0)]);
        const flags = sm64Source.createSession(c.memory)?.poll()?.flags ?? {};
        const taken = Object.keys(flags).filter(id => id.startsWith('taken_'));
        expect(taken).toHaveLength(70);
        expect(flags.taken_73_69_0_0).toBe(true);
    });

    it.each([
        ['between areas (no gCurrentArea)', (c: ReturnType<typeof inLevel>) => c.write(S.gCurrentArea, 4, 0)],
        ['while gCurrentArea is another area than gCurrAreaIndex', (c: ReturnType<typeof inLevel>) => c.write(AREA_AT + O[`${AREA}.index`], 1, 2)],
        ['in the attract demo', (c: ReturnType<typeof inLevel>) => c.write(S.gCurrDemoInput, 4, 0x80300000)],
    ])('leaves them untracked %s', (_, change) => {
        const c = inLevel();
        withList(c, [...entry(C.macro_red_coin, [1, 2, 3], 0xff00), -1]);
        change(c);
        const flags = sm64Source.createSession(c.memory)?.poll()?.flags ?? {};
        expect(Object.keys(flags).filter(id => id.startsWith('taken_'))).toEqual([]);
    });

    it('leaves them all untracked when a later read of the list fails, not only the coins it holds', () => {
        const c = inLevel();
        withList(c, [...Array.from({ length: 70 }, (_, i) => entry(C.macro_red_coin, [i, 0, 0], 0xff00)).flat(), -1]);
        /* the second read of 64 entries, 10 bytes each */
        const second = BigInt(LIST_AT + 64 * 10);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === second ? null : c.memory.read(address, n)) };
        const flags = sm64Source.createSession(memory)?.poll()?.flags ?? {};
        expect(Object.keys(flags).filter(id => id.startsWith('taken_'))).toEqual([]);
    });

    it('refuses a list with no end', () => {
        const c = inLevel();
        withList(c, Array.from({ length: 2048 }, (_, i) => entry(OTHER_PRESET, [i, 0, 0], 0)).flat());
        expect(() => sm64Source.createSession(c.memory)?.poll()).toThrow(/has no end in 2048 entries/);
    });

    it('reports nothing taken in an area with no macro list', () => {
        const c = inLevel();
        withList(c, []);
        c.write(AREA_AT + O[`${AREA}.macroObjects`], 4, 0);
        expect(Object.keys(sm64Source.createSession(c.memory)?.poll()?.flags ?? {}).filter(id => id.startsWith('taken_'))).toEqual([]);
    });

    it("reads the macro list's 1-ups and its Koopa shell, coin and 1-up boxes, the Bowser-key 1-ups included", () => {
        const c = inLevel();
        withList(c, [
            ...entry(C.macro_1up, [1, 0, 0], 0xff00),
            ...entry(C.macro_1up_beat_bitdw_bowser, [2, 0, 0], 0),
            ...entry(C.macro_1up_beat_bitfs_bowser, [3, 0, 0], 0xff00),
            ...entry(C.macro_box_1up, [4, 0, 0], 0),
            ...entry(C.macro_box_1up_running_away, [5, 0, 0], 0xff00),
            ...entry(C.macro_box_koopa_shell, [6, 0, 0], 0xff00),
            ...entry(C.macro_box_one_coin, [7, 0, 0], 0),
            ...entry(C.macro_box_three_coins, [8, 0, 0], 0xff00),
            ...entry(C.macro_box_ten_coins, [9, 0, 0], 0),
            /* left out: a cap box, hidden and back once opened (exclamation_box_act_5), so never marked */
            ...entry(C.macro_box_wing_cap, [10, 0, 0], 0xff00),
            -1,
        ]);
        const flags = sm64Source.createSession(c.memory)?.poll()?.flags ?? {};
        expect(Object.entries(flags).filter(([id]) => id.startsWith('taken_'))).toEqual([
            ['taken_73_1_0_0', true],
            ['taken_73_2_0_0', false],
            ['taken_73_3_0_0', true],
            ['taken_73_4_0_0', false],
            ['taken_73_5_0_0', true],
            ['taken_73_6_0_0', true],
            ['taken_73_7_0_0', false],
            ['taken_73_8_0_0', true],
            ['taken_73_9_0_0', false],
        ]);
    });

    describe("an area's OBJECTs, through its SpawnInfo list", () => {
        const SPAWN = 'struct SpawnInfo';
        const FIRST_AT = 0x80320000;
        interface Node {
            behaviour: number;
            at: readonly [number, number, number];
            arg: number;
        }
        /* level_cmd_place_object's SpawnInfos, linked through `next` in the order given */
        function withSpawnInfos(c: ReturnType<typeof inLevel>, nodes: readonly Node[], loop = false) {
            withList(c, [-1]);
            c.write(AREA_AT + O[`${AREA}.objectSpawnInfos`], 4, nodes.length ? FIRST_AT : 0);
            nodes.forEach((node, i) => {
                const base = FIRST_AT + i * SIZES[SPAWN];
                node.at.forEach((v, axis) => c.write(base + O[`${SPAWN}.startPos`] + axis * 2, 2, v));
                c.write(base + O[`${SPAWN}.behaviorArg`], 4, node.arg);
                c.write(base + O[`${SPAWN}.behaviorScript`], 4, node.behaviour);
                const last = i === nodes.length - 1;
                c.write(base + O[`${SPAWN}.next`], 4, last ? (loop ? FIRST_AT : 0) : base + SIZES[SPAWN]);
            });
        }
        const takenOf = (memory: GameMemory) => Object.entries(sm64Source.createSession(memory)?.poll()?.flags ?? {}).filter(([id]) => id.startsWith('taken_'));
        const box = (contents: number) => contents << 16;

        it('reads each one that records being taken, taken once the third byte of its behaviorArg is RESPAWN_INFO_DONT_RESPAWN', () => {
            const c = inLevel();
            withSpawnInfos(c, [
                { behaviour: S.bhv1Up, at: [-384, 3584, 6], arg: 0x0000ff00 },
                { behaviour: S.bhv1Up, at: [1, 2, 3], arg: 0 },
                /* a partly set byte is not the game's mark */
                { behaviour: S.bhvRedCoin, at: [4, 5, 6], arg: 0x00007f00 },
                { behaviour: S.bhvExclamationBox, at: [7, 8, 9], arg: box(C.EXCLAMATION_BOX_BP_1UP_WALKING) | 0xff00 },
                { behaviour: S.bhvExclamationBox, at: [15, 0, 0], arg: box(C.EXCLAMATION_BOX_BP_KOOPA_SHELL) },
                { behaviour: S.bhvExclamationBox, at: [16, 0, 0], arg: box(C.EXCLAMATION_BOX_BP_TEN_COINS) | 0xff00 },
                { behaviour: S.bhvExclamationBox, at: [19, 0, 0], arg: box(C.EXCLAMATION_BOX_BP_THREE_COINS) | 0xff00 },
                /* left out: a box with a star or a cap, a sliding 1-up, a hidden 1-up, a Goomba */
                { behaviour: S.bhvExclamationBox, at: [10, 0, 0], arg: box(C.EXCLAMATION_BOX_BP_STAR_ACT_1) | 0xff00 },
                { behaviour: S.bhvExclamationBox, at: [11, 0, 0], arg: box(C.EXCLAMATION_BOX_BP_WING_CAP) },
                { behaviour: S.bhvExclamationBox, at: [17, 0, 0], arg: box(C.EXCLAMATION_BOX_BP_METAL_CAP) | 0xff00 },
                { behaviour: S.bhvExclamationBox, at: [18, 0, 0], arg: box(C.EXCLAMATION_BOX_BP_VANISH_CAP) | 0xff00 },
                { behaviour: S.bhv1UpSliding, at: [12, 0, 0], arg: 0xff00 },
                { behaviour: S.bhvHidden1Up, at: [13, 0, 0], arg: 0xff00 },
                { behaviour: S.bhvGoomba, at: [14, 0, 0], arg: 0xff00 },
            ]);
            expect(takenOf(c.memory)).toEqual([
                ['taken_73_-384_3584_6', true],
                ['taken_73_1_2_3', false],
                ['taken_73_4_5_6', false],
                ['taken_73_7_8_9', true],
                ['taken_73_15_0_0', false],
                ['taken_73_16_0_0', true],
                ['taken_73_19_0_0', true],
            ]);
        });

        it('reads both lists of an area', () => {
            const c = inLevel();
            withSpawnInfos(c, [{ behaviour: S.bhv1Up, at: [1, 1, 1], arg: 0xff00 }]);
            withList(c, [...entry(C.macro_1up, [2, 2, 2], 0xff00), -1]);
            expect(takenOf(c.memory)).toEqual([
                ['taken_73_2_2_2', true],
                ['taken_73_1_1_1', true],
            ]);
        });

        it('leaves every one untracked when a SpawnInfo read fails, the macro list too', () => {
            const c = inLevel();
            withSpawnInfos(c, [
                { behaviour: S.bhv1Up, at: [1, 1, 1], arg: 0xff00 },
                { behaviour: S.bhv1Up, at: [2, 2, 2], arg: 0xff00 },
            ]);
            withList(c, [...entry(C.macro_1up, [3, 3, 3], 0xff00), -1]);
            const second = BigInt(FIRST_AT + SIZES[SPAWN]);
            expect(takenOf({ ...c.memory, read: (address, n) => (address === second ? null : c.memory.read(address, n)) })).toEqual([]);
        });

        it('refuses a list with no end', () => {
            const c = inLevel();
            withSpawnInfos(c, [{ behaviour: S.bhv1Up, at: [1, 1, 1], arg: 0 }], true);
            expect(() => sm64Source.createSession(c.memory)?.poll()).toThrow(/SpawnInfo list at 0x80320000 has no end in 512 entries/);
        });
    });

    it('names them by room, and only in play', () => {
        const taken = [{ x: 1, y: 2, z: 3, taken: true }];
        expect(sm64State({ ...RAW, areaIndex: 2, taken }, 0).flags).toHaveProperty('taken_74_1_2_3', true);
        expect(sm64State({ ...RAW, inLevel: false, taken }, 0).flags).not.toHaveProperty('taken_73_1_2_3');
    });
});

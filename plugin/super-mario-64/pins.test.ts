import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import type { Placement } from './level-script.js';
import { roomOf } from './levels.js';
import { areaPins, type AreaPlacements } from './pins.js';
import { sm64State, type Sm64Raw } from './source.js';
import { courseByNum } from './stars.js';

const COURSE_BOB = 1;
/* hand-made act names: the game's own are read from the player's ROM, never committed */
const ACT_NAMES = ['Test act A', 'Test act B', 'Test act C', 'Test act D', 'Test act E', 'Test act F'];
const BOB = { course: courseByNum(COURSE_BOB), room: roomOf(C.LEVEL_BOB, 1), actNames: ACT_NAMES };
const CASTLE = { course: undefined, room: roomOf(C.LEVEL_CASTLE, 1), actNames: [] };
/* Bowser in the Dark World: the first bonus course, level 17 */
const BITDW = { course: courseByNum(C.COURSE_BONUS_STAGES), room: roomOf(17, 1), actNames: [] };

const placed = (behaviour: number, over: Partial<Placement> = {}): Placement => ({
    behaviour,
    model: 0,
    position: [100, 200, 300],
    angles: [0, 0, 0],
    param1: 0,
    param2: 0,
    acts: 0x3f,
    ...over,
});
const only = (source: keyof AreaPlacements, ...p: Placement[]): AreaPlacements => ({ specials: [], macros: [], objects: [], [source]: p });

describe('Super Mario 64 pins (pins.ts)', () => {
    it.each([
        ['a red coin', S.bhvRedCoin, {}, 'red-coins', 'Red coin'],
        ['a secret', S.bhvHiddenStarTrigger, {}, 'secrets', 'Secret'],
        ['a star, by its first parameter', S.bhvStar, { param1: 5 }, 'stars', 'Star 6: Test act F'],
        ['the red-coin star', S.bhvHiddenRedCoinStar, { param1: 3 }, 'stars', 'Star 4: Test act D'],
        ["a Bowser course's red-coin star", S.bhvBowserCourseRedCoinStar, { param1: 0 }, 'stars', 'Star 1: Test act A'],
        ['the secrets star', S.bhvHiddenStar, { param1: 4 }, 'stars', 'Star 5: Test act E'],
        /* the box ORs its contents' star index into its own first parameter: 4 | 0 is star 5 */
        ['a star box', S.bhvExclamationBox, { param1: 4, param2: C.EXCLAMATION_BOX_BP_STAR_ACT_1 }, 'stars', 'Star 5: Test act E'],
        ['a star box for act 3', S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_STAR_ACT_3 }, 'stars', 'Star 3: Test act C'],
        /* interact_star_or_key masks the index to its low 5 bits */
        ['a star with high parameter bits', S.bhvStar, { param1: 0x22 }, 'stars', 'Star 3: Test act C'],
        ['a Wing Cap box', S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_WING_CAP }, 'boxes', 'Wing Cap box'],
        ['a 10-coin box', S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_TEN_COINS }, 'boxes', '10-coin box'],
        ['a 1-up box', S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_1UP_RUNNING_AWAY }, 'one-ups', '1-up box'],
        ['a 1-up', S.bhv1Up, {}, 'one-ups', '1-up mushroom'],
        ['a sliding 1-up', S.bhv1UpSliding, {}, 'one-ups', '1-up mushroom'],
        ['a hidden 1-up', S.bhvHidden1Up, {}, 'one-ups', 'Hidden 1-up'],
        ["a pole's hidden 1-up", S.bhvHidden1UpInPoleSpawner, {}, 'one-ups', 'Hidden 1-up'],
        ['a cannon', S.bhvCannonClosed, {}, 'cannons', 'Cannon'],
        ['a warp pipe', S.bhvWarpPipe, {}, 'pipes', 'Warp pipe'],
    ])('pins %s', (_, behaviour, over, category, label) => {
        expect(areaPins(only('objects', placed(behaviour, over)), BOB)).toMatchObject([{ id: `${category}-1`, category, label, world: [100, 200, 300] }]);
    });

    it('pins star doors by the stars they need, one pin between the halves of a double door', () => {
        const pins = areaPins(
            only(
                'objects',
                placed(S.bhvStarDoor, { param1: 8, position: [-2706, 512, -1409] }),
                placed(S.bhvStarDoor, { param1: 8, position: [-2598, 512, -1517] }),
                placed(S.bhvDoor, { param1: 1, position: [0, 0, 0] }),
                /* the same stars as the first, far from it: a door of its own */
                placed(S.bhvStarDoor, { param1: 8, position: [2000, 512, -1463] }),
                /* a door that needs no stars is no star door */
                placed(S.bhvDoor, { param1: 0 }),
            ),
            CASTLE,
        );
        expect(pins.map(p => [p.id, p.label, p.world])).toEqual([
            ['star-doors-1', 'Star door: 8 stars', [-2652, 512, -1463]],
            ['star-doors-2', 'Star door: 1 star', [0, 0, 0]],
            ['star-doors-3', 'Star door: 8 stars', [2000, 512, -1463]],
        ]);
    });

    it('pins nothing for an object a player does not hunt', () => {
        expect(areaPins(only('objects', placed(S.bhvGoomba), placed(S.bhvMario)), BOB)).toEqual([]);
    });

    it('numbers each category on its own, in load order: special, macro, then placed objects', () => {
        const pins = areaPins(
            { specials: [placed(S.bhvRedCoin, { position: [1, 0, 0] })], macros: [placed(S.bhvRedCoin, { position: [2, 0, 0] }), placed(S.bhv1Up)], objects: [placed(S.bhvRedCoin, { position: [3, 0, 0] })] },
            BOB,
        );
        expect(pins.map(p => [p.id, p.world[0]])).toEqual([
            ['red-coins-1', 1],
            ['red-coins-2', 2],
            ['one-ups-1', 100],
            ['red-coins-3', 3],
        ]);
    });

    it('numbers a star with no act name: a bonus course star, the 100-coin star', () => {
        expect(areaPins(only('objects', placed(S.bhvBowserCourseRedCoinStar)), BITDW).map(p => p.label)).toEqual(['Star 1']);
        expect(areaPins(only('objects', placed(S.bhvStar, { param1: 6 })), BOB).map(p => p.label)).toEqual(['Star 7']);
    });

    it('collects a star by its save bit', () => {
        const [pin] = areaPins(only('objects', placed(S.bhvStar, { param1: 2 })), BOB);
        const raw = (bits: number): Sm64Raw => ({ ...RAW, save: { ...RAW.save, courseStars: RAW.save.courseStars.map((b, i) => (i === COURSE_BOB - 1 ? bits : b)) } });
        expect(pin?.collectedBy).toEqual({ flag: 'star_bob_3' });
        expect(evaluate(pin?.collectedBy ?? { flag: 'none' }, sm64State(raw(0b100), 0))).toBe('met');
        expect(evaluate(pin?.collectedBy ?? { flag: 'none' }, sm64State(raw(0b011), 0))).toBe('unmet');
    });

    /* save_file_is_cannon_unlocked: course c's cannon is bit 7 of courseStars[c], the byte after its own stars' */
    const withBytes = (bytes: Record<number, number>, over: Partial<Sm64Raw> = {}) =>
        sm64State({ ...RAW, save: { ...RAW.save, courseStars: RAW.save.courseStars.map((b, i) => bytes[i] ?? b) }, ...over }, 0);
    const WMOTR = { course: courseByNum(23), room: roomOf(31, 1), actNames: [] };

    it.each([
        ['open: bit 7 of the next course\'s byte', BOB, { [COURSE_BOB]: 0x80 }, {}, 'met'],
        ['open, with the next course\'s stars set too', BOB, { [COURSE_BOB]: 0xff }, {}, 'met'],
        ['closed: the next course\'s stars, bit 7 clear', BOB, { [COURSE_BOB]: 0x7f }, {}, 'unmet'],
        ['closed: bit 7 of its own stars\' byte is the course before\'s cannon', BOB, { [COURSE_BOB - 1]: 0x80 }, {}, 'unmet'],
        ['open in Wing Mario over the Rainbow: bit 7 of byte 23', WMOTR, { 23: 0x80 }, {}, 'met'],
        ['closed in Wing Mario over the Rainbow when only another course\'s cannon is open', WMOTR, { [COURSE_BOB]: 0x80 }, {}, 'unmet'],
        ['unknown on the menus, where no file is chosen', BOB, { [COURSE_BOB]: 0x80 }, { inLevel: false }, 'unknown'],
        ['unknown on the menus, not closed', BOB, {}, { inLevel: false }, 'unknown'],
    ] as const)('shows a cannon %s', (_, place, bytes, over, status) => {
        const [pin] = areaPins(only('macros', placed(S.bhvCannonClosed)), place);
        expect(evaluate(pin?.collectedBy ?? { flag: 'none' }, withBytes(bytes, over))).toBe(status);
    });

    const collectedByOf = (source: keyof AreaPlacements, p: Placement) => areaPins(only(source, p), BOB)[0]?.collectedBy;

    it.each([
        ['a red coin', placed(S.bhvRedCoin)],
        ['a secret', placed(S.bhvHiddenStarTrigger)],
        ['a 1-up', placed(S.bhv1Up)],
        ['a 1-up box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_1UP_WALKING })],
        ['a running-away 1-up box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_1UP_RUNNING_AWAY })],
    ])('collects %s by the flag the reader sets for it, placed by a macro or an OBJECT, not by a special object', (_, p) => {
        expect([collectedByOf('macros', p), collectedByOf('objects', p), collectedByOf('specials', p)]).toEqual([
            { flag: 'taken_73_100_200_300' },
            { flag: 'taken_73_100_200_300' },
            undefined,
        ]);
    });

    /* gone this visit isn't collected for these: they can fly off (obj_flicker_and_disappear) or, a pole's, go once Mario is near */
    it.each([
        ['a sliding 1-up', placed(S.bhv1UpSliding)],
        /* spawned by an opened box, never placed, but named as a 1-up all the same */
        ['a walking 1-up', placed(S.bhv1UpWalking)],
        ['a running-away 1-up', placed(S.bhv1UpRunningAway)],
        ['a 1-up that jumps away', placed(S.bhv1UpJumpOnApproach)],
        ['a hidden 1-up', placed(S.bhvHidden1Up)],
        ["a pole's hidden 1-up", placed(S.bhvHidden1UpInPoleSpawner)],
        ['a coin box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_TEN_COINS })],
        ['a cap box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_WING_CAP })],
    ])('leaves %s untracked, not missing', (_, p) => {
        expect([collectedByOf('macros', p), collectedByOf('objects', p)]).toEqual([undefined, undefined]);
    });

    /* a state in a level with these save flags, and the 1-up at [1, 2, 3] taken or not */
    const keyState = (taken: boolean, saveFlags: number, over: Partial<Sm64Raw> = {}) =>
        sm64State({ ...RAW, save: { ...RAW.save, flags: saveFlags }, taken: [{ x: 1, y: 2, z: 3, taken }], ...over }, 0);
    const IN_BITDW: Partial<Sm64Raw> = { courseNum: C.COURSE_BONUS_STAGES, levelNum: 17 };

    it.each([
        ['Dark World', C.ONE_UP_BP_BEAT_BITDW_BOWSER, C.SAVE_FLAG_HAVE_KEY_1, C.SAVE_FLAG_UNLOCKED_BASEMENT_DOOR],
        ['Fire Sea', C.ONE_UP_BP_BEAT_BITFS_BOWSER, C.SAVE_FLAG_HAVE_KEY_2, C.SAVE_FLAG_UNLOCKED_UPSTAIRS_DOOR],
    ])('hides a Bowser in the %s 1-up until its key is held or its door open, and collects it only then (bhv_1up_init deactivates it before)', (_, param2, key, door) => {
        const [pin] = areaPins(only('macros', placed(S.bhv1Up, { param2, position: [1, 2, 3] })), BITDW);
        const collected = pin?.collectedBy ?? { flag: 'none' };
        const hidden = pin?.hiddenWhen ?? { flag: 'none' };
        const rows = [
            keyState(true, key, IN_BITDW),
            keyState(true, door, IN_BITDW),
            keyState(false, key, IN_BITDW),
            /* no key: bhv_1up_init deactivated it, which marks it taken */
            keyState(true, 0, IN_BITDW),
        ];
        expect(rows.map(st => [evaluate(collected, st), evaluate(hidden, st)])).toEqual([
            ['met', 'unmet'],
            ['met', 'unmet'],
            ['unmet', 'unmet'],
            ['unmet', 'met'],
        ]);
    });

    it('leaves a Bowser-key 1-up unknown on the menus, where no file is chosen: not hidden, not missing', () => {
        const [pin] = areaPins(only('macros', placed(S.bhv1Up, { param2: C.ONE_UP_BP_BEAT_BITDW_BOWSER, position: [1, 2, 3] })), BITDW);
        const menu = keyState(true, C.SAVE_FLAG_HAVE_KEY_1, { ...IN_BITDW, inLevel: false });
        expect([evaluate(pin?.collectedBy ?? { flag: 'none' }, menu), evaluate(pin?.hiddenWhen ?? { flag: 'none' }, menu)]).toEqual(['unknown', 'unknown']);
    });

    it("hides a Bowser-key 1-up placed in some acts in the others, and without its key in its own", () => {
        const [pin] = areaPins(only('objects', placed(S.bhv1Up, { param2: C.ONE_UP_BP_BEAT_BITDW_BOWSER, acts: 0b111110, position: [1, 2, 3] })), BOB);
        const hidden = pin?.hiddenWhen ?? { flag: 'none' };
        expect([
            evaluate(hidden, keyState(false, C.SAVE_FLAG_HAVE_KEY_1, { actNum: 1 })),
            evaluate(hidden, keyState(false, 0, { actNum: 2 })),
            evaluate(hidden, keyState(false, C.SAVE_FLAG_HAVE_KEY_1, { actNum: 2 })),
        ]).toEqual(['met', 'met', 'unmet']);
    });

    it('keeps an act-only 1-up hidden in the other acts', () => {
        const [pin] = areaPins(only('objects', placed(S.bhv1Up, { acts: 0b111110 })), BOB);
        expect(pin?.collectedBy).toEqual({ flag: 'taken_73_100_200_300' });
        expect(evaluate(pin?.hiddenWhen ?? { flag: 'none' }, sm64State({ ...RAW, actNum: 1 }, 0))).toBe('met');
    });

    it('collects a macro red coin or secret by the flag the reader sets for its entry in its room, and no other', () => {
        const coin = placed(S.bhvRedCoin, { position: [-5, 0, 7] });
        const [fromMacro] = areaPins(only('macros', coin), BOB);
        expect(fromMacro?.collectedBy).toEqual({ flag: 'taken_73_-5_0_7' });
        const state = (taken: boolean, areaIndex = 1) => sm64State({ ...RAW, areaIndex, taken: [{ x: -5, y: 0, z: 7, taken }] }, 0);
        const cond = fromMacro?.collectedBy ?? { flag: 'none' };
        expect([evaluate(cond, state(true)), evaluate(cond, state(false))]).toEqual(['met', 'unmet']);
        /* the same point in another area of the level is another coin */
        expect(evaluate(cond, state(true, 2))).toBe('unknown');
        /* off the course the list isn't read: not collected, but not known either */
        expect(evaluate(cond, sm64State({ ...RAW, inLevel: false }, 0))).toBe('unknown');
    });

    it('hides an object placed in some acts in the others, and leaves it shown where the act is unknown', () => {
        const [pin] = areaPins(only('objects', placed(S.bhvStar, { acts: 0b000110 })), BOB);
        const hidden = pin?.hiddenWhen ?? { flag: 'none' };
        expect([1, 2, 3, 4].map(actNum => evaluate(hidden, sm64State({ ...RAW, actNum }, 0)))).toEqual(['met', 'unmet', 'unmet', 'met']);
        expect(evaluate(hidden, sm64State({ ...RAW, courseNum: C.COURSE_NONE, levelNum: C.LEVEL_CASTLE }, 0))).toBe('unknown');
        expect(areaPins(only('objects', placed(S.bhvStar)), BOB)[0]).not.toHaveProperty('hiddenWhen');
    });

    it.each([
        ['a star its course lacks', placed(S.bhvStar, { param1: 7 }), BOB, /star with index 7 in Bob-omb Battlefield/],
        ['a star in the castle', placed(S.bhvStar), CASTLE, /star with index 0 in the castle/],
        ['a ! box with contents the table lacks', placed(S.bhvExclamationBox, { param2: 99 }), BOB, /contents 99/],
        ['a closed cannon in the castle', placed(S.bhvCannonClosed), CASTLE, /closed cannon outside a course/],
    ])('refuses %s', (_, p, place, error) => {
        expect(() => areaPins(only('objects', p), place)).toThrow(error);
    });
});

const RAW: Sm64Raw = {
    inLevel: true,
    demo: false,
    credits: false,
    playMode: 0,
    courseNum: COURSE_BOB,
    actNum: 1,
    levelNum: C.LEVEL_BOB,
    areaIndex: 1,
    mario: { flags: 0, x: 0, y: 0, z: 0, yaw: 0, coins: 0, stars: 0, lives: 4, health: 0x880 },
    save: { flags: 0, courseStars: Array<number>(C.COURSE_COUNT).fill(0), coinScores: Array<number>(C.COURSE_STAGES_COUNT).fill(0) },
    pool: null,
    taken: null,
};

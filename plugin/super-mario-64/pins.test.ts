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

    it('collects a macro red coin or secret by the flag the reader sets for its entry in its room, and no other', () => {
        const coin = placed(S.bhvRedCoin, { position: [-5, 0, 7] });
        const [fromMacro] = areaPins(only('macros', coin), BOB);
        const [fromObject] = areaPins(only('objects', coin), BOB);
        expect(fromMacro?.collectedBy).toEqual({ flag: 'taken_73_-5_0_7' });
        expect(fromObject?.collectedBy).toBeUndefined();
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

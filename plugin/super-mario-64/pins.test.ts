import { evaluate, type Condition } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import type { Placement } from './level-script.js';
import { roomOf } from './levels.js';
import { areaPins, type AreaPlacements } from './pins.js';
import { sm64State, type Sm64Raw } from './source.js';
import { STAR_CALLS, type StarHomes } from './star-givers.js';
import { courseByNum } from './stars.js';

const COURSE_BOB = 1;
/* hand-made act names: the game's own are read from the player's ROM, never committed */
const ACT_NAMES = ['Test act A', 'Test act B', 'Test act C', 'Test act D', 'Test act E', 'Test act F'];
/* made-up homes: the game's are spawn positions, read from the player's ROM and never committed */
const MADE_UP_HOMES = new Map([...STAR_CALLS.keys()].map((behaviour, i): [number, [number, number, number]] => [behaviour, [i * 100 + 1, i * 100 + 2, -(i * 100 + 3)]]));
const MADE_UP_RACES = new Map<number, [number, number, number]>([
    [C.KOOPA_BP_KOOPA_THE_QUICK_BOB, [11, 12, 13]],
    [C.KOOPA_BP_KOOPA_THE_QUICK_THI, [21, 22, 23]],
]);
const home = (behaviour: number) => {
    const at = MADE_UP_HOMES.get(behaviour);
    if (!at) throw new Error(`no made-up home for 0x${behaviour.toString(16)}`);
    return at;
};
const HOMES: StarHomes = { giver: home, koopaRace: param2 => MADE_UP_RACES.get(param2), pssTimed: () => [31, 32, 33] };
const BOB = { course: courseByNum(COURSE_BOB), room: roomOf(C.LEVEL_BOB, 1), actNames: ACT_NAMES, homes: HOMES };
const CASTLE = { course: undefined, room: roomOf(C.LEVEL_CASTLE, 1), actNames: [], homes: HOMES };
/* Bowser in the Dark World: the first bonus course, level 17 */
const BITDW = { course: courseByNum(C.COURSE_BONUS_STAGES), room: roomOf(17, 1), actNames: [], homes: HOMES };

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
const flagOf = (c: Condition | undefined) => (c && 'flag' in c ? c.flag : undefined);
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
                /* made-up positions: a double door's two halves, side by side */
                placed(S.bhvStarDoor, { param1: 8, position: [-60, 50, 40] }),
                placed(S.bhvStarDoor, { param1: 8, position: [60, 50, -40] }),
                placed(S.bhvDoor, { param1: 1, position: [0, 0, 0] }),
                /* the same stars as the first, far from it: a door of its own */
                placed(S.bhvStarDoor, { param1: 8, position: [3000, 50, 0] }),
                /* a door that needs no stars is no star door */
                placed(S.bhvDoor, { param1: 0 }),
            ),
            CASTLE,
        );
        expect(pins.map(p => [p.id, p.label, p.world])).toEqual([
            ['star-doors-1', 'Star door: 8 stars', [0, 50, 0]],
            ['star-doors-2', 'Star door: 1 star', [0, 0, 0]],
            ['star-doors-3', 'Star door: 8 stars', [3000, 50, 0]],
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
    const WMOTR = { course: courseByNum(23), room: roomOf(31, 1), actNames: [], homes: HOMES };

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
        /* deleted once opened, as a 1-up box is (exclamation_box_act_4) */
        ['a Koopa shell box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_KOOPA_SHELL })],
        ['a coin box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_ONE_COIN })],
        ['a 3-coin box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_THREE_COINS })],
        ['a 10-coin box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_TEN_COINS })],
    ])('collects %s by the flag the reader sets for it, placed by a macro or an OBJECT, not by a special object', (_, p) => {
        expect([collectedByOf('macros', p), collectedByOf('objects', p), collectedByOf('specials', p)]).toEqual([
            { flag: 'taken_73_100_200_300' },
            { flag: 'taken_73_100_200_300' },
            undefined,
        ]);
    });

    /* gone this visit isn't collected for these: they can fly off (obj_flicker_and_disappear) or, a pole's, go once Mario is near;
     * a cap box is never gone, only hidden for 300 frames once opened (exclamation_box_act_5) */
    it.each([
        ['a sliding 1-up', placed(S.bhv1UpSliding)],
        /* spawned by an opened box, never placed, but named as a 1-up all the same */
        ['a walking 1-up', placed(S.bhv1UpWalking)],
        ['a running-away 1-up', placed(S.bhv1UpRunningAway)],
        ['a 1-up that jumps away', placed(S.bhv1UpJumpOnApproach)],
        ['a hidden 1-up', placed(S.bhvHidden1Up)],
        ["a pole's hidden 1-up", placed(S.bhvHidden1UpInPoleSpawner)],
        ['a Wing Cap box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_WING_CAP })],
        ['a Metal Cap box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_METAL_CAP })],
        ['a Vanish Cap box', placed(S.bhvExclamationBox, { param2: C.EXCLAMATION_BOX_BP_VANISH_CAP })],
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

    /* each giver's star where its code flies it (star-givers.ts), indexed by the giver's top byte */
    it.each([
        ['King Bob-omb', S.bhvKingBobomb, {}, home(S.bhvKingBobomb), 'King Bob-omb'],
        ["Koopa the Quick's Bob-omb Battlefield race", S.bhvKoopa, { param2: C.KOOPA_BP_KOOPA_THE_QUICK_BOB }, [11, 12, 13], 'Koopa the Quick'],
        ["Koopa the Quick's Tiny-Huge Island race", S.bhvKoopa, { param2: C.KOOPA_BP_KOOPA_THE_QUICK_THI }, [21, 22, 23], 'Koopa the Quick'],
        ['the Whomp King', S.bhvWhompKingBoss, {}, home(S.bhvWhompKingBoss), 'Whomp King'],
        ["the eel that carries it (2nd byte 1)", S.bhvUnagi, { param2: 1 }, home(S.bhvUnagi), "eel's tail"],
        ["Jolly Roger Bay's chests", S.bhvTreasureChestsJRB, {}, home(S.bhvTreasureChestsJRB), 'four chests'],
        ["Dire, Dire Docks' chests", S.bhvTreasureChestsDDD, {}, home(S.bhvTreasureChestsDDD), 'four chests'],
        ["the penguin's mother", S.bhvTuxiesMother, {}, home(S.bhvTuxiesMother), 'lost baby'],
        ['the racing penguin', S.bhvRacingPenguin, {}, home(S.bhvRacingPenguin), 'big penguin'],
        ["the snowman's head", S.bhvSnowmansHead, {}, home(S.bhvSnowmansHead), "snowman's head"],
        ["the cabin slide's exit", S.bhvCCMTouchedStarSpawn, {}, home(S.bhvCCMTouchedStarSpawn), 'slide in the cabin'],
        ['the ghost hunt Big Boo', S.bhvGhostHuntBigBoo, {}, home(S.bhvGhostHuntBigBoo), 'after his small Boos'],
        ["the merry-go-round's Boo manager", S.bhvMerryGoRoundBooManager, {}, home(S.bhvMerryGoRoundBooManager), 'merry-go-round'],
        ['the balcony Big Boo', S.bhvBalconyBigBoo, {}, home(S.bhvBalconyBigBoo), 'balcony'],
        ['the big Mr. I (2nd byte set)', S.bhvMrI, { param2: 1 }, home(S.bhvMrI), 'big Mr. I'],
        ['the Big Bully', S.bhvBigBully, {}, home(S.bhvBigBully), 'Big Bully gives it once Mario pushes him into the lava'],
        ['the Big Bully with minions', S.bhvBigBullyWithMinions, {}, home(S.bhvBigBullyWithMinions), 'small bullies'],
        ['the Chill Bully', S.bhvBigChillBully, {}, home(S.bhvBigChillBully), 'Chill Bully'],
        ['the Klepto holding a star (2nd byte set)', S.bhvKlepto, { param2: 1 }, home(S.bhvKlepto), 'Klepto'],
        ['Eyerok', S.bhvEyerokBoss, {}, home(S.bhvEyerokBoss), 'Eyerok'],
        ['the jet stream rings', S.bhvJetStreamRingSpawner, {}, home(S.bhvJetStreamRingSpawner), 'jet stream'],
        ["the manta ray's rings", S.bhvMantaRay, {}, home(S.bhvMantaRay), 'manta ray'],
        ["the monkey's cage", S.bhvUkikiCage, {}, home(S.bhvUkikiCage), 'cage'],
        ['a giant fire piranha plant (index 0, 2nd byte set)', S.bhvFirePiranhaPlant, { param1: 0, param2: 1 }, home(S.bhvFirePiranhaPlant), 'five giant fire piranha'],
        /* (u16)(oBhvParams >> 16) != 0: the top byte alone gives too */
        ['a giant fire piranha plant (index 3, 2nd byte 0)', S.bhvFirePiranhaPlant, { param1: 3, param2: 0 }, home(S.bhvFirePiranhaPlant), 'five giant fire piranha'],
        ['Wiggler', S.bhvWigglerHead, {}, home(S.bhvWigglerHead), 'Wiggler'],
    ] as const)('pins the star %s gives where it appears, collected by its save bit', (_, behaviour, over, world, how) => {
        const pins = areaPins(only('objects', placed(behaviour, { param1: 2, ...over })), BOB);
        const index = 'param1' in over ? over.param1 : 2;
        expect(pins.map(p => [p.id, p.label, p.world, p.collectedBy, p.context])).toEqual([
            ['stars-1', `Star ${index + 1}: ${ACT_NAMES[index]}`, world, { flag: `star_bob_${index + 1}` }, expect.stringContaining(how)],
        ]);
    });

    /* the same behaviours with the parameters the code reads as "no star" */
    it.each([
        ['a plain Koopa (KOOPA_BP_NORMAL)', S.bhvKoopa, { param1: 1, param2: 1 }],
        ['a tiny Koopa (KOOPA_BP_TINY)', S.bhvKoopa, { param1: 1, param2: 4 }],
        ['an unshelled Koopa (KOOPA_BP_UNSHELLED)', S.bhvKoopa, { param1: 1, param2: 0 }],
        ['an eel without the star (2nd byte 0)', S.bhvUnagi, { param2: 0 }],
        ['an eel without the star (2nd byte 2)', S.bhvUnagi, { param1: 2, param2: 2 }],
        ['a small Mr. I', S.bhvMrI, { param1: 5 }],
        ['a Klepto with no star', S.bhvKlepto, { param1: 0 }],
        ['a fire piranha plant with no parameters', S.bhvFirePiranhaPlant, {}],
        ['a Toad with another dialog', S.bhvToadMessage, { param1: 133 }],
    ] as const)('pins no star for %s', (_, behaviour, over) => {
        expect(areaPins(only('objects', placed(behaviour, over)), behaviour === S.bhvToadMessage ? CASTLE : BOB)).toEqual([]);
    });

    it.each([
        ['the first', C.DIALOG_082, 1],
        ['the second', C.DIALOG_076, 2],
        ['the third', C.DIALOG_083, 3],
    ])("pins %s Toad's castle star on him, by his dialog", (_, dialog, n) => {
        const pins = areaPins(only('objects', placed(S.bhvToadMessage, { param1: dialog })), CASTLE);
        expect(pins.map(p => [p.label, p.world, p.collectedBy])).toEqual([[`Castle secret star ${n}`, [100, 200, 300], { flag: `star_castle_${n}` }]]);
    });

    it("pins MIPS's two castle stars where he starts, each by its own flag", () => {
        const pins = areaPins(only('objects', placed(S.bhvMips, { param2: C.MIPS_BP_15_STARS })), CASTLE);
        expect(pins.map(p => [p.id, p.label, p.world, p.collectedBy])).toEqual([
            ['stars-1', 'Castle secret star 4', [100, 200, 300], { flag: 'star_castle_4' }],
            ['stars-2', 'Castle secret star 5', [100, 200, 300], { flag: 'star_castle_5' }],
        ]);
    });

    it("collects a castle star by the save flags' star bits, as the reader sends them", () => {
        const [pin] = areaPins(only('objects', placed(S.bhvToadMessage, { param1: C.DIALOG_082 })), CASTLE);
        const inCastle = (flags: number) => sm64State({ ...RAW, courseNum: C.COURSE_NONE, levelNum: C.LEVEL_CASTLE, save: { ...RAW.save, flags } }, 0);
        const cond = pin?.collectedBy ?? { flag: 'none' };
        expect([evaluate(cond, inCastle(C.SAVE_FLAG_COLLECTED_TOAD_STAR_1)), evaluate(cond, inCastle(C.SAVE_FLAG_COLLECTED_TOAD_STAR_1 << 1))]).toEqual(['met', 'unmet']);
    });

    it('pins one star for the five fire piranha plants that share it', () => {
        const plants = [1, 2, 3, 4, 5].map(i => placed(S.bhvFirePiranhaPlant, { param2: 1, position: [i * 100, 0, 0] }));
        expect(areaPins(only('objects', ...plants), BOB).map(p => [p.id, p.world])).toEqual([['stars-1', home(S.bhvFirePiranhaPlant)]]);
    });

    it('pins two stars for two givers of different stars at one spot', () => {
        const pins = areaPins(only('objects', placed(S.bhvKingBobomb, { param1: 0 }), placed(S.bhvKingBobomb, { param1: 1 })), BOB);
        expect(pins.map(p => [p.id, p.world, p.collectedBy])).toEqual([
            ['stars-1', home(S.bhvKingBobomb), { flag: 'star_bob_1' }],
            ['stars-2', home(S.bhvKingBobomb), { flag: 'star_bob_2' }],
        ]);
    });

    /* one pin can't be hidden in act 3 and shown in it: the merge is for givers placed alike only */
    it('refuses one star given at one spot by givers placed in different acts', () => {
        expect(() => areaPins(only('objects', placed(S.bhvKingBobomb, { acts: 0b1 }), placed(S.bhvKingBobomb, { acts: 0b100 })), BOB)).toThrow(/star_bob_1 given twice at one spot in different acts/);
    });

    /* given stars are numbered after the placed ones, so the placed stars keep the ids they had before givers were pinned */
    it("numbers given stars after the placed ones, whatever the load order, so the placed stars' ids don't move", () => {
        const pins = areaPins(
            { specials: [], macros: [placed(S.bhvKingBobomb, { param1: 0 }), placed(S.bhvStar, { param1: 2 })], objects: [placed(S.bhvToadMessage, { param1: 0 }), placed(S.bhvHiddenStar, { param1: 4 }), placed(S.bhvKoopa, { param1: 1, param2: C.KOOPA_BP_KOOPA_THE_QUICK_BOB })] },
            BOB,
        );
        expect(pins.map(p => [p.id, flagOf(p.collectedBy)])).toEqual([
            ['stars-1', 'star_bob_3'],
            ['stars-2', 'star_bob_5'],
            ['stars-3', 'star_bob_1'],
            ['stars-4', 'star_bob_2'],
        ]);
    });

    it("hides a giver's star in the acts its giver isn't placed in", () => {
        const [pin] = areaPins(only('objects', placed(S.bhvKingBobomb, { acts: 0b000001 })), BOB);
        expect([1, 2].map(actNum => evaluate(pin?.hiddenWhen ?? { flag: 'none' }, sm64State({ ...RAW, actNum }, 0)))).toEqual(['unmet', 'met']);
    });

    /* pss_end_slide spawns it from Mario: no object places it */
    it("pins the Princess's Secret Slide's timed star at the slide's end, in its one area only", () => {
        const pss = courseByNum(19);
        const none = only('objects');
        expect(areaPins(none, { course: pss, room: roomOf(C.LEVEL_PSS, 1), actNames: [], homes: HOMES }).map(p => [p.label, p.world, p.collectedBy])).toEqual([
            ['Star 2', [31, 32, 33], { flag: 'star_pss_2' }],
        ]);
        expect([areaPins(none, { course: pss, room: roomOf(C.LEVEL_PSS, 2), actNames: [], homes: HOMES }), areaPins(none, BOB)]).toEqual([[], []]);
    });

    it.each([
        ['a star its course lacks', placed(S.bhvStar, { param1: 7 }), BOB, /star with index 7 in Bob-omb Battlefield/],
        ['a star in the castle', placed(S.bhvStar), CASTLE, /star with index 0 in the castle/],
        ['a ! box with contents the table lacks', placed(S.bhvExclamationBox, { param2: 99 }), BOB, /contents 99/],
        ['a closed cannon in the castle', placed(S.bhvCannonClosed), CASTLE, /closed cannon outside a course/],
        ["a Toad's castle star in a course", placed(S.bhvToadMessage, { param1: C.DIALOG_082 }), BOB, /castle star with index 0 in Bob-omb Battlefield/],
        ["a boss's star in the castle", placed(S.bhvKingBobomb), CASTLE, /star with index 0 in the castle/],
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
    save: { flags: 0, capLevel: 0, courseStars: Array<number>(C.COURSE_COUNT).fill(0), coinScores: Array<number>(C.COURSE_STAGES_COUNT).fill(0) },
    pool: null,
    taken: null,
};

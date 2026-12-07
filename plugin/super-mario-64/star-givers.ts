/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import type { Placement } from './level-script.js';
import { roomOf } from './levels.js';

/*
 * The stars a boss, a race, an NPC or a puzzle gives, which no level script places. The giver's
 * code spawns each with spawn_default_star (spawn_star.inc.c), which copies the giver's
 * oBhvParams into the star, so its index is the giver's top byte as the level script places it,
 * and flies it to a home position written into the giver's code: those are the decomp's
 * constants, cited by file and line (US build: where JP differs, the #ifndef VERSION_JP side).
 * A giver that spawns through a child object hands the child its own parameters first
 * (obj_copy_behavior_params: the merry-go-round's Big Boo, the cage's star; the eel's tail copies
 * its parent's).
 *
 * Toad and MIPS give castle stars where they stand (bhv_spawn_star_no_level_exit spawns the star
 * on them; mario_misc.c toad_message_talking, mips.inc.c bhv_mips_act_idle), so they are pinned on
 * the NPC; MIPS runs off, so his stars appear where Mario catches him, and his pins mark where he
 * starts. The 100-coin star is spawned the same way on Mario, wherever he collects the 100th coin
 * (interaction.c interact_coin), so it has no place and no pin.
 */

type Point = readonly [number, number, number];

export interface GivenStar {
    /** its index: a course star's bit in the course's byte, or a castle star's */
    index: number;
    /** a castle secret star (the save's flags, not a course's byte) */
    castle?: true;
    /** where it appears; none: on the giver, where the level script places it */
    at?: Point;
    /** how it is won, in our own words */
    context: string;
}

type Giver = (p: Placement) => readonly GivenStar[];

/* a star at a fixed home position, indexed by the giver's top byte */
const homedAt =
    (at: Point, context: string, gives: (p: Placement) => boolean = () => true): Giver =>
    p =>
        gives(p) ? [{ index: p.param1, at, context }] : [];

/* koopa.inc.c sKoopaTheQuickProperties[].starPos, by race: the 2nd byte picks it (bhv_koopa_init) */
const KOOPA_THE_QUICK_FINISH: ReadonlyMap<number, Point> = new Map([
    [C.KOOPA_BP_KOOPA_THE_QUICK_BOB, [3030, 4500, -4600]],
    [C.KOOPA_BP_KOOPA_THE_QUICK_THI, [7100, -1300, -6000]],
]);

/* mario_misc.c:28-38: TOAD_STAR_N_DIALOG (a Toad's dialog is its top byte) gives castle star N,
 * once the file has TOAD_STAR_N_REQUIREMENT stars (bhv_toad_message_init). Both are #defines in
 * that .c file, which the header probe (tools/sm64-addresses.json) can't reach, so the dialog ids
 * come from the probe (dialog_ids.h) and the star counts are copied here by hand. */
const TOAD_STARS: ReadonlyMap<number, { index: number; stars: number }> = new Map([
    [C.DIALOG_082, { index: C.STAR_INDEX_ACT_1, stars: 12 }],
    [C.DIALOG_076, { index: C.STAR_INDEX_ACT_2, stars: 25 }],
    [C.DIALOG_083, { index: C.STAR_INDEX_ACT_3, stars: 35 }],
]);

const toad: Giver = p => {
    const given = TOAD_STARS.get(p.param1);
    return given ? [{ index: given.index, castle: true, context: `This Toad gives it once Mario has ${given.stars} stars.` }] : [];
};

/* mips.inc.c bhv_mips_init picks his star by the file's count: STAR_INDEX_ACT_4 + MIPS_BP_N_STARS */
const mips: Giver = () => [
    { index: C.STAR_INDEX_ACT_4 + C.MIPS_BP_15_STARS, castle: true, context: 'MIPS the rabbit starts here once Mario has 15 stars; catching him gives it.' },
    { index: C.STAR_INDEX_ACT_4 + C.MIPS_BP_50_STARS, castle: true, context: 'MIPS the rabbit comes back here once Mario has 50 stars; catching him again gives it.' },
];

const GIVERS: ReadonlyMap<number, Giver> = new Map<number, Giver>([
    /* king_bobomb.inc.c:215 */
    [S.bhvKingBobomb, homedAt([2000, 4500, -4500], 'King Bob-omb gives it once Mario beats him on the summit.')],
    /* koopa.inc.c:741, at the race's end */
    [
        S.bhvKoopa,
        p => {
            const at = KOOPA_THE_QUICK_FINISH.get(p.param2);
            return at ? [{ index: p.param1, at, context: 'It appears at the finish once Mario beats Koopa the Quick in a fair race.' }] : [];
        },
    ],
    /* whomp.inc.c:249 */
    [S.bhvWhompKingBoss, homedAt([180, 3880, 340], 'The Whomp King gives it once Mario beats him on the fortress top.')],
    /* unagi.inc.c:189, from its tail, which copies the eel's parameters; only the eel whose 2nd
     * byte is 1 carries the star (bhv_unagi_init sets oAnimState, which the tail checks, for it alone) */
    [S.bhvUnagi, homedAt([6833, -3654, 2230], "It is on the eel's tail: it comes free once Mario touches it.", p => p.param2 === 1)],
    /* treasure_chest.inc.c:169 */
    [S.bhvTreasureChestsJRB, homedAt([-1800, -2500, -1700], 'It appears once Mario opens the four chests in the right order.')],
    /* treasure_chest.inc.c:201 */
    [S.bhvTreasureChestsDDD, homedAt([-1900, -4000, -1400], 'It appears once Mario opens the four chests in the right order.')],
    /* tuxie.inc.c:89 */
    [S.bhvTuxiesMother, homedAt([3167, -4300, 5108], 'The mother penguin gives it once Mario brings her lost baby back.')],
    /* racing_penguin.inc.c:153 */
    [S.bhvRacingPenguin, homedAt([-7339, -5700, -6774], "It appears at the slide's end once Mario beats the big penguin without a shortcut.")],
    /* snowman.inc.c:221 */
    [S.bhvSnowmansHead, homedAt([-4700, -1024, 1890], "It appears once Mario rolls a snowball to the snowman's head.")],
    /* spawn_star_exit.inc.c:8, once Mario has gone down the slide in the cabin (gCCMEnteredSlide) */
    [S.bhvCCMTouchedStarSpawn, homedAt([2500, -4350, 5750], "It appears at the slide's exit once Mario has gone down the slide in the cabin.")],
    /* boo.inc.c:575, :585 (the merry-go-round's Big Boo takes the manager's parameters, :764), :579 */
    [S.bhvGhostHuntBigBoo, homedAt([980, 1100, 250], 'The Big Boo gives it once Mario beats him, after his small Boos.')],
    [S.bhvMerryGoRoundBooManager, homedAt([-1600, -2100, 205], 'The Big Boo on the merry-go-round gives it once Mario beats him, after his small Boos.')],
    [S.bhvBalconyBigBoo, homedAt([700, 3200, 1900], 'The Big Boo on the balcony gives it once Mario beats him.')],
    /* mr_i.inc.c:137: only the big Mr. I (2nd byte set); the others drop a blue coin */
    [S.bhvMrI, homedAt([1370, 2000, -320], 'The big Mr. I gives it once Mario circles him until he bursts.', p => p.param2 !== 0)],
    /* bully.inc.c:214, the Big Bully pushed into the lava (a big bully is not BULLY_STYPE_CHILL) */
    [S.bhvBigBully, homedAt([0, 950, -6800], 'The Big Bully gives it once Mario pushes him into the lava.')],
    /* bully.inc.c:294 */
    [S.bhvBigBullyWithMinions, homedAt([3700, 600, -5500], 'The Big Bully gives it once Mario pushes him and his small bullies into the lava.')],
    /* bully.inc.c:212 (BULLY_STYPE_CHILL) */
    [S.bhvBigChillBully, homedAt([130, 1600, -4335], 'The Chill Bully gives it once Mario pushes him into the icy water.')],
    /* klepto.inc.c:367: only the Klepto holding a star (2nd byte set, bhv_klepto_init) */
    [S.bhvKlepto, homedAt([-5550, 300, -930], 'Klepto the condor drops it once Mario hits him.', p => p.param2 !== 0)],
    /* eyerok.inc.c:122 */
    [S.bhvEyerokBoss, homedAt([0, -900, -3700], 'Eyerok gives it once Mario beats both his hands.')],
    /* water_ring.inc.c:185 */
    [S.bhvJetStreamRingSpawner, homedAt([3400, -3200, -500], 'It appears once Mario swims through five rings the jet stream blows out.')],
    /* manta_ray.inc.c:117 */
    [S.bhvMantaRay, homedAt([-3180, -3600, 120], 'It appears once Mario swims through five rings the manta ray leaves behind.')],
    /* ukiki_cage.inc.c:40, from the cage's star, which copies the cage's parameters */
    [S.bhvUkikiCage, homedAt([2500, -1200, 1300], 'It is in the cage, which the monkey opens once Mario catches him.')],
    /* fire_piranha_plant.inc.c:72, when the fifth with nonzero parameters falls (all five share the star) */
    [S.bhvFirePiranhaPlant, homedAt([-6300, -1850, -6300], 'It appears once Mario beats the five giant fire piranha plants.', p => ((p.param1 << 8) | p.param2) !== 0)],
    /* wiggler.inc.c:358 */
    [S.bhvWigglerHead, homedAt([0, 2048, 0], 'Wiggler gives it once Mario stomps him three times.')],
    [S.bhvToadMessage, toad],
    [S.bhvMips, mips],
]);

/** The stars a placed object gives; undefined for an object that gives none. */
export function givenStars(p: Placement): readonly GivenStar[] | undefined {
    return GIVERS.get(p.behaviour)?.(p);
}

export interface AreaStar extends GivenStar {
    at: Point;
}

/* interaction.c:1852 pss_end_slide: Mario gives it himself (it sets his own oBhvParams first) */
const PSS_TIMED_STAR: AreaStar = {
    index: C.STAR_INDEX_ACT_2,
    at: [-6358, -4300, 4700],
    context: "It appears at the slide's end when Mario slides down in under 21 seconds.",
};

/** The stars an area's own code gives, with no object to give them: the slide's timed star. */
export function areaStars(room: number): readonly AreaStar[] {
    return room === roomOf(C.LEVEL_PSS, 1) ? [PSS_TIMED_STAR] : [];
}

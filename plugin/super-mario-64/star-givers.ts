/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { Rom } from '../rom.js';
import { CONSTANTS as C, OFFSETS as O, SIZES as Z, SYMBOLS as S } from './addresses.js';
import type { Placement } from './level-script.js';
import { roomOf } from './levels.js';
import { mainRomOffset, readStarCall, type Point, type StarCall } from './star-homes.js';

/*
 * The stars a boss, a race, an NPC or a puzzle gives, which no level script places. The giver's
 * code spawns each with spawn_default_star (spawn_star.inc.c), which copies the giver's
 * oBhvParams into the star, so its index is the giver's top byte as the level script places it,
 * and flies it to a home position written into the giver's code. A home is a spawn position,
 * local tier: it is read from the player's ROM at extraction (star-homes.ts), and the repo keeps
 * only where each giver's call is (STAR_CALLS), cited by file and line (US build: where JP
 * differs, the #ifndef VERSION_JP side).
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

/*
 * Where each giver's code spawns its star: the function (from the address table) and the offset
 * of its call to spawn_default_star or, where the US build lifts the giver first,
 * cur_obj_spawn_star_at_y_offset (whose fourth argument lifts the giver, not the star's home, so
 * it isn't read). The offsets are the decomp's build's (objdump -dr of the object, the call's
 * offset less the function's); a function named here is the global the call follows when the
 * giver's own function is static (IDO's map lists globals only). Where one function holds several
 * calls, each says which it is among them (`order`, checked in the ROM) and its source line, which
 * a test ties to that order.
 */
const call = (name: keyof typeof S, at: number, line: number, { callee, order = 0 }: { callee?: number; order?: number } = {}): StarCall => ({
    name,
    fn: S[name],
    at,
    callee: callee ?? S.spawn_default_star,
    order,
    line,
});
const LIFTED = S.cur_obj_spawn_star_at_y_offset;

export const STAR_CALLS: ReadonlyMap<number, StarCall> = new Map([
    /* king_bobomb.inc.c:215 */
    [S.bhvKingBobomb, call('king_bobomb_act_7', 0x8c, 215, { callee: LIFTED })],
    /* whomp.inc.c:249 */
    [S.bhvWhompKingBoss, call('whomp_die', 0xb8, 249)],
    /* unagi.inc.c:189, in the tail's loop */
    [S.bhvUnagi, call('bhv_unagi_subobject_loop', 0x1cc, 189)],
    /* treasure_chest.inc.c:169, :201 */
    [S.bhvTreasureChestsJRB, call('bhv_treasure_chest_jrb_loop', 0xac, 169)],
    [S.bhvTreasureChestsDDD, call('bhv_treasure_chest_ddd_loop', 0xa8, 201)],
    /* tuxie.inc.c:89 */
    [S.bhvTuxiesMother, call('tuxies_mother_act_1', 0x1a0, 89, { callee: LIFTED })],
    /* racing_penguin.inc.c:153, in a static function after bhv_racing_penguin_init */
    [S.bhvRacingPenguin, call('bhv_racing_penguin_init', 0x760, 153, { callee: LIFTED })],
    /* snowman.inc.c:221 */
    [S.bhvSnowmansHead, call('bhv_snowmans_head_loop', 0x15c, 221)],
    /* spawn_star_exit.inc.c:8 */
    [S.bhvCCMTouchedStarSpawn, call('bhv_ccm_touched_star_spawn_loop', 0x74, 8)],
    /* boo.inc.c:575, :585, :579: three static functions after bhv_boo_loop */
    [S.bhvGhostHuntBigBoo, call('bhv_boo_loop', 0x390, 575, { order: 0 })],
    [S.bhvMerryGoRoundBooManager, call('bhv_boo_loop', 0x404, 585, { order: 2 })],
    [S.bhvBalconyBigBoo, call('bhv_boo_loop', 0x3cc, 579, { order: 1 })],
    /* mr_i.inc.c:137 */
    [S.bhvMrI, call('mr_i_act_3', 0x708, 137)],
    /* bully.inc.c:214, :212 (BULLY_STYPE_CHILL), :294 */
    [S.bhvBigBully, call('bully_act_level_death', 0xc4, 214, { order: 1 })],
    [S.bhvBigChillBully, call('bully_act_level_death', 0xa4, 212, { order: 0 })],
    [S.bhvBigBullyWithMinions, call('big_bully_spawn_star', 0x38, 294)],
    /* klepto.inc.c:367 */
    [S.bhvKlepto, call('bhv_klepto_update', 0x1e4, 367)],
    /* eyerok.inc.c:122, in a static function after bhv_horizontal_grindel_update */
    [S.bhvEyerokBoss, call('bhv_horizontal_grindel_update', 0x8c0, 122)],
    /* water_ring.inc.c:185 */
    [S.bhvJetStreamRingSpawner, call('bhv_jet_stream_ring_spawner_loop', 0x6c, 185)],
    /* manta_ray.inc.c:117 */
    [S.bhvMantaRay, call('bhv_manta_ray_loop', 0x74, 117)],
    /* ukiki_cage.inc.c:40 */
    [S.bhvUkikiCage, call('bhv_ukiki_cage_star_loop', 0x124, 40)],
    /* fire_piranha_plant.inc.c:72 */
    [S.bhvFirePiranhaPlant, call('bhv_fire_piranha_plant_init', 0x254, 72)],
    /* wiggler.inc.c:358, in a static function after wiggler_update_segments */
    [S.bhvWigglerHead, call('wiggler_update_segments', 0x904, 358)],
]);

/* interaction.c:1852 pss_end_slide: Mario gives it himself (it sets his own oBhvParams first) */
export const PSS_TIMED_STAR_CALL = call('pss_end_slide', 0x5c, 1852);

/* koopa.inc.c sKoopaTheQuickProperties[].starPos, a Vec3s, by race: the 2nd byte picks it
 * (bhv_koopa_init: oKoopaTheQuickRaceIndex = 2nd byte - KOOPA_BP_KOOPA_THE_QUICK_BASE) */
const KOOPA_RACES: readonly number[] = [C.KOOPA_THE_QUICK_BOB_INDEX, C.KOOPA_THE_QUICK_THI_INDEX];
const S16_BYTES = 2;

/** Where the stars a giver gives appear, read from the player's ROM (star-homes.ts). */
export interface StarHomes {
    /** a giver's, by its behaviour (STAR_CALLS); throws for one that has no call there */
    giver(behaviour: number): Point;
    /** Koopa the Quick's finish, by his 2nd byte; undefined for a Koopa that doesn't race */
    koopaRace(param2: number): Point | undefined;
    /** the Princess's Secret Slide's timed star */
    pssTimed(): Point;
}

/** Each giver's star home, read from its code or Koopa the Quick's table in the player's ROM.
 * The read is lazy: a home is read the first time an area places its giver, so an area with no
 * giver reads none, and a home that can't be read throws, failing that area's build. */
export function readStarHomes(rom: Rom): StarHomes {
    const read = new Map<StarCall, Point>();
    const homeAt = (c: StarCall): Point => {
        const known = read.get(c);
        if (known) return known;
        const at = readStarCall(rom, c);
        read.set(c, at);
        return at;
    };
    const koopaRace = (race: number): Point => {
        const at = mainRomOffset(S.sKoopaTheQuickProperties + race * Z['struct KoopaTheQuickProperties'] + O['struct KoopaTheQuickProperties.starPos']);
        if (at + 3 * S16_BYTES > rom.bytes.length) throw new Error(`Koopa the Quick's race ${race} is past the ROM's end`);
        const s16 = (i: number) => rom.view.getInt16(at + i * S16_BYTES);
        return [s16(0), s16(1), s16(2)];
    };
    return {
        giver: behaviour => {
            const c = STAR_CALLS.get(behaviour);
            if (!c) throw new Error(`no star call for behaviour 0x${behaviour.toString(16)}`);
            return homeAt(c);
        },
        koopaRace: param2 => {
            const race = param2 - C.KOOPA_BP_KOOPA_THE_QUICK_BASE;
            return KOOPA_RACES.includes(race) ? koopaRace(race) : undefined;
        },
        pssTimed: () => homeAt(PSS_TIMED_STAR_CALL),
    };
}

type Giver = (p: Placement, homes: StarHomes) => readonly GivenStar[];

/* a star at the home its giver's code gives, indexed by the giver's top byte */
const homed =
    (context: string, gives: (p: Placement) => boolean = () => true): Giver =>
    (p, homes) =>
        gives(p) ? [{ index: p.param1, at: homes.giver(p.behaviour), context }] : [];

/* mario_misc.c:28-38: TOAD_STAR_N_DIALOG (a Toad's dialog is its top byte) gives castle star N,
 * once the file has enough stars (bhv_toad_message_init). How many is a gameplay value the game
 * doesn't show, so it isn't committed (data-licensing.md: a tier not yet ruled on). */
const TOAD_STARS: ReadonlyMap<number, number> = new Map([
    [C.DIALOG_082, C.STAR_INDEX_ACT_1],
    [C.DIALOG_076, C.STAR_INDEX_ACT_2],
    [C.DIALOG_083, C.STAR_INDEX_ACT_3],
]);

const toad: Giver = p => {
    const index = TOAD_STARS.get(p.param1);
    return index === undefined ? [] : [{ index, castle: true, context: 'This Toad gives it once Mario has collected enough stars.' }];
};

/* mips.inc.c bhv_mips_init picks his star by the file's count: STAR_INDEX_ACT_4 + MIPS_BP_N_STARS */
const mips: Giver = () => [
    { index: C.STAR_INDEX_ACT_4 + C.MIPS_BP_15_STARS, castle: true, context: 'MIPS the rabbit starts here once Mario has collected enough stars; catching him gives it.' },
    { index: C.STAR_INDEX_ACT_4 + C.MIPS_BP_50_STARS, castle: true, context: 'MIPS the rabbit comes back here once Mario has collected more stars; catching him again gives it.' },
];

const GIVERS: ReadonlyMap<number, Giver> = new Map<number, Giver>([
    [S.bhvKingBobomb, homed('King Bob-omb gives it once Mario beats him on the summit.')],
    /* koopa.inc.c:741, at the race's end */
    [
        S.bhvKoopa,
        (p, homes) => {
            const at = homes.koopaRace(p.param2);
            return at ? [{ index: p.param1, at, context: 'It appears at the finish once Mario beats Koopa the Quick in a fair race.' }] : [];
        },
    ],
    [S.bhvWhompKingBoss, homed('The Whomp King gives it once Mario beats him on the fortress top.')],
    /* from its tail, which copies the eel's parameters; only the eel whose 2nd byte is 1 carries
     * the star (bhv_unagi_init sets oAnimState, which the tail checks, for it alone) */
    [S.bhvUnagi, homed("It is on the eel's tail: it comes free once Mario touches it.", p => p.param2 === 1)],
    [S.bhvTreasureChestsJRB, homed('It appears once Mario opens the four chests in the right order.')],
    [S.bhvTreasureChestsDDD, homed('It appears once Mario opens the four chests in the right order.')],
    [S.bhvTuxiesMother, homed('The mother penguin gives it once Mario brings her lost baby back.')],
    [S.bhvRacingPenguin, homed("It appears at the slide's end once Mario beats the big penguin without a shortcut.")],
    [S.bhvSnowmansHead, homed("It appears once Mario rolls a snowball to the snowman's head.")],
    /* once Mario has gone down the slide in the cabin (gCCMEnteredSlide) */
    [S.bhvCCMTouchedStarSpawn, homed("It appears at the slide's exit once Mario has gone down the slide in the cabin.")],
    /* the merry-go-round's Big Boo takes the manager's parameters (boo.inc.c:764) */
    [S.bhvGhostHuntBigBoo, homed('The Big Boo gives it once Mario beats him, after his small Boos.')],
    [S.bhvMerryGoRoundBooManager, homed('The Big Boo on the merry-go-round gives it once Mario beats him, after his small Boos.')],
    [S.bhvBalconyBigBoo, homed('The Big Boo on the balcony gives it once Mario beats him.')],
    /* only the big Mr. I (2nd byte set); the others drop a blue coin */
    [S.bhvMrI, homed('The big Mr. I gives it once Mario circles him until he bursts.', p => p.param2 !== 0)],
    /* the Big Bully pushed into the lava (a big bully is not BULLY_STYPE_CHILL) */
    [S.bhvBigBully, homed('The Big Bully gives it once Mario pushes him into the lava.')],
    [S.bhvBigBullyWithMinions, homed('The Big Bully gives it once Mario pushes him and his small bullies into the lava.')],
    [S.bhvBigChillBully, homed('The Chill Bully gives it once Mario pushes him into the icy water.')],
    /* only the Klepto holding a star (2nd byte set, bhv_klepto_init) */
    [S.bhvKlepto, homed('Klepto the condor drops it once Mario hits him.', p => p.param2 !== 0)],
    [S.bhvEyerokBoss, homed('Eyerok gives it once Mario beats both his hands.')],
    [S.bhvJetStreamRingSpawner, homed('It appears once Mario swims through five rings the jet stream blows out.')],
    [S.bhvMantaRay, homed('It appears once Mario swims through five rings the manta ray leaves behind.')],
    /* from the cage's star, which copies the cage's parameters */
    [S.bhvUkikiCage, homed('It is in the cage, which the monkey opens once Mario catches him.')],
    /* when the fifth with nonzero parameters falls (all five share the star) */
    [S.bhvFirePiranhaPlant, homed('It appears once Mario beats the five giant fire piranha plants.', p => ((p.param1 << 8) | p.param2) !== 0)],
    [S.bhvWigglerHead, homed('Wiggler gives it once Mario stomps him three times.')],
    [S.bhvToadMessage, toad],
    [S.bhvMips, mips],
]);

/** The stars a placed object gives; undefined for an object that gives none. */
export function givenStars(p: Placement, homes: StarHomes): readonly GivenStar[] | undefined {
    return GIVERS.get(p.behaviour)?.(p, homes);
}

export interface AreaStar extends GivenStar {
    at: Point;
}

/* pss_end_slide's time limit is a gameplay value the game doesn't show, so it isn't committed */
const PSS_TIMED_STAR_CONTEXT = "It appears at the slide's end when Mario slides down fast enough.";

/** The stars an area's own code gives, with no object to give them: the slide's timed star. */
export function areaStars(room: number, homes: StarHomes): readonly AreaStar[] {
    return room === roomOf(C.LEVEL_PSS, 1) ? [{ index: C.STAR_INDEX_ACT_2, at: homes.pssTimed(), context: PSS_TIMED_STAR_CONTEXT }] : [];
}

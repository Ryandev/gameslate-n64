/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import type { BkOverlay, BkOverlayData } from './overlays.js';
import type { BkPlacedActor } from './setup.js';

/*
 * The jiggies and empty honeycomb pieces the game hands out when something is done (a boss beaten,
 * a race or a game won), which no setup file places: where each one's spawn call puts it. Every
 * position is read from the player's ROM at extraction and none is committed; what is committed
 * is where to read it.
 *
 * - `code`: the position is written in the giver's code: a static array handed to jiggy_spawn,
 *   or coordinates assigned before the spawn, which the compiler keeps in .rodata. Each axis is
 *   the address of its float in the overlay's data (overlays.ts), from the decomp's symbols and
 *   the statics in tools/bk-addresses.json, or `'zero'` where the code stores the zero register.
 *   `jiggyIdAt` is where the same record names its jiggy, checked against `id`.
 * - `node`: the giver looks up a marker by actor id (nodeProp_findPositionFromActorId, gccube.c:
 *   the first category-6 node of that id in the map's cubes) or spawns the reward from its own
 *   actor. The position is that node's, from the map's setup file; `dy` is where the height the
 *   code adds is read from the ROM (an instruction's immediate, or a .rodata float), or null when
 *   it adds none. Each must be the one node of its id in the map (and the one `pick` passes), inside the
 *   cube grid: `getGivenNode` refuses any other count, and the ROM census finds one.
 *
 * A node giver is pinned only where it stands still until the spawn. Checked for a position write
 * before it: Juju's controller, Chimpy (lmonkey.c walks only outside Mumbo's Mountain or after
 * the spawn), Conga, the pink eggs, the Croctuses, the mud huts and Tanktup (each moves only along
 * a spline, actor_update_func_80326224 -> func_80343DEC, and has none), Boggy (boggy1.c follows
 * his path in state 4, after the spawn), Grabba (spawns it with him at his node on init,
 * func_80333270, then only rises and sinks) and Nabnut (his path is the EXIT state, after the
 * spawn); the rest are fixed marker nodes. The grown Eyrie flies his spline first, so he isn't.
 *
 * Each reward is collected by its own save bit, like a placed one: jiggyscore_isCollected and
 * honeycombscore_get (the jiggy and honeycomb flags). A honeycomb piece spawned this way takes
 * the id the giver hands func_802CA1CC (code_42CB0.c) before spawning it.
 *
 * The rewards with no fixed place are in UNPINNED, each with why.
 */

type BkAxis = number | 'zero';

export interface BkCodeWhere {
    overlay: BkOverlay;
    axes: readonly [BkAxis, BkAxis, BkAxis];
    jiggyIdAt?: number;
}

/*
 * Where a giver's code keeps the height it adds: `addiu` the instruction `addiu rt, rs, imm` (the
 * height is imm, on an integer y), `lui-f32` the instruction `lui rt, imm` that builds an f32
 * (imm is its high half, the low half zero, as `mtc1` then takes it), `f64` a double in .rodata.
 */
export interface BkHeight {
    overlay: BkOverlay;
    at: number;
    as: 'addiu' | 'lui-f32' | 'f64';
}

export interface BkNodeWhere {
    node: number;
    dy: BkHeight | null;
    pick?: (a: BkPlacedActor) => boolean;
}

export type BkGivenWhere = { code: BkCodeWhere } | BkNodeWhere;

export interface BkGiven {
    kind: 'jiggy' | 'honeycomb';
    /** its jiggy_e or honeycomb_e id */
    id: number;
    /** the map the spawn call runs in */
    mapId: number;
    where: BkGivenWhere;
    /** who gives it, for players: our own words */
    how: string;
    /** the decomp function that spawns it */
    source: string;
}

const jiggy = (id: number, mapId: number, where: BkGivenWhere, how: string, source: string): BkGiven => ({ kind: 'jiggy', id, mapId, where, how, source });
const honeycomb = (id: number, mapId: number, where: BkGivenWhere, how: string, source: string): BkGiven => ({ kind: 'honeycomb', id, mapId, where, how, source });
const node = (actorId: number, dy: BkHeight | null = null, pick?: (a: BkPlacedActor) => boolean): BkGivenWhere => (pick ? { node: actorId, dy, pick } : { node: actorId, dy });
const F32_BYTES = 4;
/* an f32[3] in the overlay's data */
const vec3 = (overlay: BkOverlay, address: number, jiggyIdAt?: number): BkGivenWhere => ({
    code: { overlay, axes: [address, address + F32_BYTES, address + 2 * F32_BYTES], ...(jiggyIdAt === undefined ? {} : { jiggyIdAt }) },
});

/* chCroctus: the fifth Croctus (actorTypeSpecificField 5, its node's selector) spawns the jiggy */
const LAST_CROCTUS = 5;
/* chMudHut: a hut's number is (y - 600) / 430, truncated; a hut numbered 5 or more holds the jiggy */
const MUD_HUT_BASE_Y = 600;
const MUD_HUT_STEP_Y = 430;
const JIGGY_MUD_HUT = 5;
export const mudHutNumber = (y: number): number => Math.trunc((y - MUD_HUT_BASE_Y) / MUD_HUT_STEP_Y);
/*
 * The heights the givers' code adds, each at its instruction: the function's symbol and the
 * instruction's distance into it, from the compiled code (the statics' evidence style).
 */
/* __chjuju_spawnJiggy: `addiu $15, $5, <dy>` on the controller's integer y, its 4th instruction */
const JUJU_JIGGY_DY: BkHeight = { overlay: 'MM', at: S.__chjuju_spawnJiggy + 0xc, as: 'addiu' };
/* __chlmonkey_complete: `lui $1, <dy>`, `mtc1 $1, $f10`, `add.s` to Chimpy's y, at +0x50 */
const CHIMPY_JIGGY_DY: BkHeight = { overlay: 'MM', at: S.__chlmonkey_complete + 0x50, as: 'lui-f32' };
/* func_80387100 (conga.c): `lui $1, <dy>`, `mtc1 $1, $f8`, `add.s` to Conga's y, at +0x18 */
const CONGA_JIGGY_DY: BkHeight = { overlay: 'MM', at: S.func_80387100 + 0x18, as: 'lui-f32' };
/* chMudHut_update: `ldc1 $f10` of .rodata+0, `add.d` to the hut's y */
const MUD_HUT_JIGGY_DY: BkHeight = { overlay: 'BGS', at: S.chMudHutJiggyHeight, as: 'f64' };

/*
 * Node ids the code passes as bare numbers, which actor_e (enums.h) doesn't name: each is the
 * literal at the call that looks it up.
 */
/* maSnowButton_update (snowbutton.c): nodeProp_findPositionFromActorId(0x15E, …) */
const NODE_FP_SNOWMAN_BUTTONS_JIGGY = 0x15e;
/* maSnowy_update (snowy.c): nodeProp_findPositionFromActorId(0x128, …) */
const NODE_FP_SIR_SLUSH_JIGGY = 0x128;
/* func_803867F4 (ancientone.c): nodeProp_findPositionFromActorId(0x148, …) */
const NODE_GV_ANCIENT_ONES_JIGGY = 0x148;
/* __baMarker_8028B9A8 (marker.c): cubeList_findNodePropByActorIdAndPosition_s32(0x1F6, NULL) */
const NODE_HONEYCOMB_SWITCH_PIECE = 0x1f6;
/* func_80387F1C (lairspawnqueue.c): nodeProp_findPositionFromActorId(400, …) */
const NODE_LAIR_CC_WITCH_SWITCH_JIGGY = 0x190;
/* func_80332D98's last argument, at its calls in code_ABC00.c */
const NODE_LAIR_MM_WITCH_SWITCH_JIGGY = 0x205;
const NODE_LAIR_MMM_WITCH_SWITCH_JIGGY = 0x207;
const NODE_LAIR_RBB_WITCH_SWITCH_JIGGY = 0x20c;
const NODE_LAIR_CCW_WITCH_SWITCH_JIGGY = 0x238;

export const GIVEN: readonly BkGiven[] = [
    /* Mumbo's Mountain */
    jiggy(C.JIGGY_4_MM_JUJU, C.MAP_2_MM_MUMBOS_MOUNTAIN, node(C.ACTOR_11_JUJU_CTRL, JUJU_JIGGY_DY), 'It appears at the totem once every Juju is knocked off.', '__chjuju_spawnJiggy (juju.c), at the totem controller'),
    jiggy(C.JIGGY_9_MM_CHIMPY, C.MAP_2_MM_MUMBOS_MOUNTAIN, node(C.ACTOR_F_CHIMPY, CHIMPY_JIGGY_DY), 'Chimpy gives it once he has his orange.', '__chlmonkey_complete (lmonkey.c), above Chimpy'),
    jiggy(C.JIGGY_A_MM_CONGA, C.MAP_2_MM_MUMBOS_MOUNTAIN, node(C.ACTOR_8_CONGA, CONGA_JIGGY_DY), 'Conga gives it once he is beaten.', 'func_80387100 (conga.c), above Conga'),
    /* Treasure Trove Cove */
    jiggy(C.JIGGY_14_TTC_BLUBBER, C.MAP_7_TTC_TREASURE_TROVE_COVE, node(C.ACTOR_14B_TTC_BLUBBER_UNKNOWN), 'Blubber gives it once his gold is back.', '__chBlubber_showTextCallback2 (blubber.c)'),
    /* Clanker's Cavern */
    jiggy(C.JIGGY_16_CC_SNIPPETS, C.MAP_B_CC_CLANKERS_CAVERN, { code: { overlay: 'core2', axes: [S.chCrabMutantJiggyX, S.chCrabMutantJiggyY, 'zero'] } }, 'It appears once the mutant Snippet is beaten.', '__chCrab_spawn_mutant_crab_jiggy (crab.c)'),
    jiggy(C.JIGGY_17_CC_CLANKER_RAISED, C.MAP_B_CC_CLANKERS_CAVERN, vec3('CC', S.maClankerJiggyPosition), 'It appears once Clanker is raised.', 'maClankerJiggyPosition (clanker.c)'),
    jiggy(C.JIGGY_1B_CC_TOOTH, C.MAP_22_CC_INSIDE_CLANKER, vec3('CC', S.ccToothJiggyPosition, S.ccToothJiggyId), "It appears by Clanker's gold tooth once the tooth is opened.", 'D_80389B50[1].jiggy_position (tooth.c), lower when Banjo is away from the tooth'),
    jiggy(C.JIGGY_1C_CC_RINGS, C.MAP_22_CC_INSIDE_CLANKER, vec3('CC', S.maClankerRingsJiggyPosition), 'It appears once every ring inside Clanker is swum through.', 'maClankerRingsJiggyPosition (clankerrings.c)'),
    /* Bubblegloop Swamp */
    jiggy(C.JIGGY_20_BGS_ELEVATED_WALKWAY, C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, node(C.ACTOR_14D_BGS_ELEVATED_WALKWAY_JIGGY_LOCATION), 'Its switch makes it appear here for a short time.', 'chLongSwampSwitch_jiggySpawn (swampswitch.c)'),
    jiggy(C.JIGGY_21_BGS_PINKEGG, C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, node(C.ACTOR_5B_PINK_EGG_LARGEST), 'It is in the last of the nested pink eggs.', 'chPinkEgg_collision (pinkegg.c), each egg spawned where the last broke'),
    jiggy(C.JIGGY_22_CROCTUS, C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, node(C.ACTOR_1FA_CROCTUS, null, a => a.selector === LAST_CROCTUS), 'The fifth Croctus gives it once fed.', 'chCroctus_jiggySpawn (croctus.c)'),
    jiggy(C.JIGGY_23_BGS_HUTS, C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, node(C.ACTOR_C_MUD_HUT, MUD_HUT_JIGGY_DY, a => mudHutNumber(a.y) >= JIGGY_MUD_HUT), 'It is in the highest mud hut.', 'chMudHut_update (mudhut.c)'),
    jiggy(C.JIGGY_24_BGS_FLIBBITS, C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, vec3('BGS', S.chFrogMinigameJiggyLocation), 'It appears once the Flibbits are beaten.', 'chFrogMinigameJiggyLocation (frogminigame.c)'),
    jiggy(C.JIGGY_25_BGS_MAZE, C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, node(C.ACTOR_1FC_BGS_MAZE_JIGGY_LOCATION), 'Its switch makes it appear here for a short time.', 'chShortSwampSwitch_jiggySpawn (swampswitch.c)'),
    jiggy(C.JIGGY_26_BGS_TANKTUP, C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, node(C.ACTOR_E8_TANKTUP), 'Tanktup gives it once all his legs are drummed.', 'chTanktup_update (tanktup.c), from his model'),
    jiggy(C.JIGGY_27_BGS_TIPTUP, C.MAP_11_BGS_TIPTUP, vec3('BGS', S.chTiptupJiggyPosition), "It appears once Tiptup's choir is played in order.", 'chTiptupJiggyPosition (tiptup.c)'),
    /* Freezeezy Peak */
    jiggy(C.JIGGY_2A_FP_BOGGY_1, C.MAP_27_FP_FREEZEEZY_PEAK, node(C.ACTOR_160_BOGGY_1), 'Boggy gives it once he is saved.', 'func_803877A8 (boggy1.c), from his model'),
    jiggy(C.JIGGY_2C_FP_BOGGY_3, C.MAP_27_FP_FREEZEEZY_PEAK, vec3('FP', S.D_80391F2C), "Boggy's second race; if the first race's jiggy is still lying here, it appears a little way off.", '__maSlalom_spawnJiggy (slalom.c)'),
    jiggy(C.JIGGY_2D_FP_SNOWMAN_BUTTONS, C.MAP_27_FP_FREEZEEZY_PEAK, node(NODE_FP_SNOWMAN_BUTTONS_JIGGY), "It appears once the snowman's buttons are shot.", 'maSnowButton_update (snowbutton.c)'),
    jiggy(C.JIGGY_2E_FP_PRESENTS, C.MAP_41_FP_BOGGYS_IGLOO, vec3('FP', S.FP_D_80391E74), "It appears once Boggy's children have their presents.", 'FP_D_80391E74 (bearcub.c)'),
    jiggy(C.JIGGY_30_FP_BOGGY_2, C.MAP_27_FP_FREEZEEZY_PEAK, vec3('FP', S.D_80391F2C), "Boggy's first race.", '__maSlalom_spawnJiggy (slalom.c)'),
    jiggy(C.JIGGY_31_FP_SIR_SLUSH, C.MAP_27_FP_FREEZEEZY_PEAK, node(NODE_FP_SIR_SLUSH_JIGGY), 'It appears once the snowmen are beaten.', 'maSnowy_update (snowy.c)'),
    /* the lair: witch switches pressed in the worlds */
    jiggy(C.JIGGY_34_LAIR_MM_WITCH_SWITCH, C.MAP_69_GL_MM_LOBBY, node(NODE_LAIR_MM_WITCH_SWITCH_JIGGY), "Mumbo's Mountain's witch switch puts it here.", 'func_80332D98 (code_ABC00.c)'),
    jiggy(C.JIGGY_35_LAIR_CC_WITCH_SWITCH, C.MAP_6A_GL_TTC_AND_CC_PUZZLE, node(NODE_LAIR_CC_WITCH_SWITCH_JIGGY), "The witch switch's eyes in Clanker's Cavern put it here.", 'func_80387F1C (lairspawnqueue.c)'),
    jiggy(C.JIGGY_39_LAIR_MMM_WITCH_SWITCH, C.MAP_6F_GL_FP_LOBBY, node(NODE_LAIR_MMM_WITCH_SWITCH_JIGGY), "Mad Monster Mansion's witch switch puts it here.", 'func_80332D98 (code_ABC00.c)'),
    jiggy(C.JIGGY_3B_LAIR_RBB_WITCH_SWITCH, C.MAP_76_GL_640_NOTE_DOOR, node(NODE_LAIR_RBB_WITCH_SWITCH_JIGGY), "Rusty Bucket Bay's witch switch puts it here.", 'func_80332D98 (code_ABC00.c)'),
    jiggy(C.JIGGY_3C_LAIR_CCW_WITCH_SWITCH, C.MAP_79_GL_CCW_LOBBY, node(NODE_LAIR_CCW_WITCH_SWITCH_JIGGY), "Click Clock Wood's witch switch puts it here.", 'func_80332D98 (code_ABC00.c)'),
    /* Gobi's Valley */
    jiggy(C.JIGGY_3E_GV_GRABBA, C.MAP_12_GV_GOBIS_VALLEY, node(C.ACTOR_118_GRABBA), 'Grabba holds it until he is beaten.', 'chGrabba_update (grabba.c), at Grabba'),
    jiggy(C.JIGGY_40_GV_MATCHING_GAME, C.MAP_13_GV_MEMORY_GAME, vec3('GV', S.gvMatchingGameJiggyPosition), 'It appears once the matching game is won.', '__matchingGame_spawnJIggy (matchinggame.c)'),
    jiggy(C.JIGGY_44_GV_GOBI_1, C.MAP_12_GV_GOBIS_VALLEY, vec3('GV', S.gvGobiRockJiggyPosition), "It appears once Gobi's rock is broken.", 'chGobiRock_update (gobirock.c)'),
    jiggy(C.JIGGY_45_GV_GOBI_2, C.MAP_12_GV_GOBIS_VALLEY, vec3('GV', S.gvGobi2JiggyPosition), 'Gobi gives it once he has watered Trunker.', '__chGobi2_spawnJIggy (gobi2.c)'),
    jiggy(C.JIGGY_46_GV_ANCIENT_ONES, C.MAP_12_GV_GOBIS_VALLEY, node(NODE_GV_ANCIENT_ONES_JIGGY), 'It appears once every Ancient One is up.', 'func_803867F4 (ancientone.c)'),
    honeycomb(C.HONEYCOMB_B_GV_CACTUS, C.MAP_12_GV_GOBIS_VALLEY, node(NODE_HONEYCOMB_SWITCH_PIECE), 'Its switch makes it appear here.', '__baMarker_8028B9A8 (marker.c)'),
    honeycomb(C.HONEYCOMB_C_GV_GOBI_3, C.MAP_12_GV_GOBIS_VALLEY, vec3('GV', S.gvGobi3HoneycombPosition), 'Gobi spits it out where Banjo meets him the third time.', '__chGobi3_spawnHoneyComb (gobi3.c)'),
    /* Click Clock Wood */
    jiggy(C.JIGGY_4A_CCW_NABNUT, C.MAP_45_CCW_AUTUMN, node(C.ACTOR_2A8_NABNUT), 'Nabnut gives it once he has his acorns.', 'chAutumnOutsideNabnut_setState (outsideautumnnabnut.c), at Nabnut'),
    jiggy(C.JIGGY_4D_CCW_FLOWER, C.MAP_45_CCW_AUTUMN, vec3('CCW', S.chCCWBeanstalkJiggyPosition), 'It appears once the flower has grown in autumn.', 'chCCWBeanstalkJiggyPosition (beanstalk.c)'),
    /* Rusty Bucket Bay */
    jiggy(C.JIGGY_53_RBB_SNORKEL, C.MAP_31_RBB_RUSTY_BUCKET_BAY, vec3('RBB', S.chAnchorCtrlJiggyPosition), 'It appears once the anchor is raised.', 'chAnchorCtrlJiggyPosition (anchorctrl.c)'),
    jiggy(C.JIGGY_54_RBB_WHISTLE, C.MAP_31_RBB_RUSTY_BUCKET_BAY, vec3('RBB', S.chRBBWhistleCtrlJiggyPosition), "It appears once the ship's whistles are blown in order.", 'chRBBWhistleCtrlJiggyPosition (whistlectrl.c)'),
    honeycomb(C.HONEYCOMB_F_RBB_BOAT_HOUSE, C.MAP_36_RBB_BOATHOUSE, node(NODE_HONEYCOMB_SWITCH_PIECE), 'Its switch makes it appear here.', '__baMarker_8028B9A8 (marker.c)'),
    /* Mad Monster Mansion */
    jiggy(C.JIGGY_60_MMM_MOTZHAND, C.MAP_1C_MMM_CHURCH, vec3('MMM', S.D_8038C1E0), "It appears once Motzand's tune is played back.", 'D_8038C1E0 (MMM code_3420.c)'),
];

/**
 * The rewards with no fixed place, and why: they spawn where the player or an actor happens to be.
 * `where` says the same to a player, on the reward's checklist row (checklists.ts).
 */
export const UNPINNED: ReadonlyArray<{ kind: 'jiggy' | 'honeycomb'; id: number; why: string; where: string }> = [
    ...[C.JIGGY_01_MM_JINJO, C.JIGGY_0B_TTC_JINJO, C.JIGGY_15_CC_JINJO, C.JIGGY_1F_BGS_JINGO, C.JIGGY_29_FP_JINJO, C.JIGGY_3D_GV_JINJO, C.JIGGY_47_CCW_JINJO, C.JIGGY_51_RBB_JINJO, C.JIGGY_5B_MMM_JINJO].map(id => ({
        kind: 'jiggy' as const,
        id,
        why: 'over whichever Jinjo is freed last (jinjo.c)',
        where: 'Over the last of the world\'s five Jinjos to be freed, all in one visit.',
    })),
    { kind: 'jiggy', id: C.JIGGY_5_MM_HUTS, why: 'in whichever hut is smashed sixth (hut.c counts smashes, not huts)', where: 'In the sixth hut smashed.' },
    { kind: 'jiggy', id: C.JIGGY_8_MM_ORANGE_PADS, why: 'over whichever orange pad is hit last (orangepad.c)', where: 'Over the last orange pad hit.' },
    { kind: 'jiggy', id: C.JIGGY_11_TTC_RED_X, why: 'where the buried treasure is caught, which runs in circles (treasure.c)', where: 'Where the buried treasure is caught: it runs in circles.' },
    { kind: 'jiggy', id: C.JIGGY_28_BGS_MR_VILE, why: 'beside Mr. Vile, wherever he stands when the game ends (mrvileminigame.c)', where: 'Beside Mr. Vile, once his game is won.' },
    { kind: 'jiggy', id: C.JIGGY_32_FP_WOZZA, why: 'from Wozza, who moves between his cave and its markers (wozza.c, wozzasjig.c)', where: 'From Wozza, who moves about his cave.' },
    { kind: 'jiggy', id: C.JIGGY_49_CCW_EYRIE, why: 'from the grown Eyrie, who flies along his spline before he hands it over (cutsceneadulteyrie.c)', where: 'From Eyrie once he is grown: he flies before he hands it over.' },
    { kind: 'jiggy', id: C.JIGGY_36_LAIR_TTC_WITCH_SWITCH, why: 'it rides a track around its room (jiggy.c, path 0x20A)', where: 'It rides a track around its room.' },
    { kind: 'jiggy', id: C.JIGGY_63_MMM_FLOWER_POTS, why: 'over whichever flower pot is filled last (cemetarypot.c)', where: 'Over the last flower pot filled.' },
    { kind: 'honeycomb', id: C.HONEYCOMB_17_SM_COLLIWOBBLE, why: 'where the Colliwobble is beaten, which walks about (vegetables.c)', where: 'Where the Colliwobble is beaten: it walks about.' },
    { kind: 'honeycomb', id: C.HONEYCOMB_18_SM_QUARRIES, why: 'where whichever quarry is broken last stood (SM code_5B0.c)', where: 'Where the last quarry broken stood.' },
];

/** The one node `where` names in this map's setup file; refused when there is none or more than one. */
export function getGivenNode(given: BkGiven, where: BkNodeWhere, actors: readonly BkPlacedActor[]): BkPlacedActor {
    const found = actors.filter(a => a.actorId === where.node && (!where.pick || where.pick(a)));
    const [only, ...rest] = found;
    if (!only || rest.length > 0) throw new Error(`${given.kind} ${given.id}: ${found.length} nodes of actor 0x${where.node.toString(16)} in map ${given.mapId}, not one`);
    return only;
}

const OPCODE_SHIFT = 26;
const OP_ADDIU = 0x09;
const OP_LUI = 0x0f;
const IMM_MASK = 0xffff;
const IMM_SIGN = 0x8000;
const HALF_BITS = 16;

/** The height a giver's code adds, read from the ROM's overlay; an instruction of another kind is refused. */
export function readHeight(given: BkGiven, height: BkHeight, overlays: BkOverlayData): number {
    if (height.as === 'f64') return overlays.readF64(height.overlay, height.at);
    const word = overlays.readCodeWord(height.overlay, height.at);
    const opcode = word >>> OPCODE_SHIFT;
    const imm = word & IMM_MASK;
    if (height.as === 'addiu') {
        if (opcode !== OP_ADDIU) throw new Error(`${given.kind} ${given.id}: the height's instruction has opcode ${opcode}, not addiu`);
        return imm & IMM_SIGN ? imm - 2 * IMM_SIGN : imm;
    }
    if (opcode !== OP_LUI) throw new Error(`${given.kind} ${given.id}: the height's instruction isn't a lui`);
    const f32 = new DataView(new ArrayBuffer(4));
    f32.setUint32(0, (imm << HALF_BITS) >>> 0);
    return f32.getFloat32(0);
}

/** Where code puts a reward, read from the ROM's overlay; a record that names its jiggy must name this one. */
export function readCodePosition(given: BkGiven, where: BkCodeWhere, overlays: BkOverlayData): [number, number, number] {
    if (where.jiggyIdAt !== undefined) {
        const named = overlays.readU8(where.overlay, where.jiggyIdAt);
        if (named !== given.id) throw new Error(`${given.kind} ${given.id}: its record in the ${where.overlay} overlay names jiggy ${named}`);
    }
    const read = (axis: BkAxis) => (axis === 'zero' ? 0 : overlays.readF32(where.overlay, axis));
    const [x, y, z] = where.axes;
    return [read(x), read(y), read(z)];
}

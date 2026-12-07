/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C } from './addresses.ts';

/*
 * Banjo-Kazooie's jiggies and empty honeycomb pieces: each id is its enums.h value (jiggy_e,
 * honeycomb_e, through `gameslate-plugin addresses`), each level the one the enum's name gives
 * it. Titles are written from the enum names for players.
 */

export const jiggyFlag = (slug: string) => `jiggy_${slug}`;
export const honeycombFlag = (slug: string) => `honeycomb_${slug}`;
/* the save's Mumbo token bits (sMumboTokenScore), streamed as a flag set: the pins read them by id */
export const MUMBO_TOKEN_SET = 'mumbo-tokens';

/**
 * Where a score id's bit sits: byte (id - 1) / 8, bit id & 7, so id 8 is byte 0's bit 0. The
 * game's own indexing, the same for jiggies, honeycomb pieces and Mumbo tokens (jiggyscore.c,
 * honeycombscore.c, mumboscore.c).
 */
export function scoreBitAt(id: number): { index: number; mask: number } {
    return { index: Math.floor((id - 1) / 8), mask: 1 << (id & 7) };
}

export interface BkCollectible {
    id: number;
    slug: string;
    title: string;
    level: number;
}

export const JIGGIES: readonly BkCollectible[] = [
    { id: C.JIGGY_01_MM_JINJO, slug: 'mm-jinjo', title: 'Jinjo', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_02_MM_TICKERS_TOWER, slug: 'mm-tickers-tower', title: "Ticker's Tower", level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_03_MM_MUMBOS_SKULL, slug: 'mm-mumbos-skull', title: "Mumbo's Skull", level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_4_MM_JUJU, slug: 'mm-juju', title: 'Juju', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_5_MM_HUTS, slug: 'mm-huts', title: 'Huts', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_06_MM_RUINS, slug: 'mm-ruins', title: 'Ruins', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_07_MM_HILL, slug: 'mm-hill', title: 'Hill', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_8_MM_ORANGE_PADS, slug: 'mm-orange-pads', title: 'Orange Pads', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_9_MM_CHIMPY, slug: 'mm-chimpy', title: 'Chimpy', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_A_MM_CONGA, slug: 'mm-conga', title: 'Conga', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.JIGGY_0B_TTC_JINJO, slug: 'ttc-jinjo', title: 'Jinjos', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_0C_TTC_LIGHTHOUSE, slug: 'ttc-lighthouse', title: 'Lighthouse', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_0D_TTC_ALCOVE_1, slug: 'ttc-alcove-1', title: 'Alcove 1', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_0E_TTC_ALCOVE_2, slug: 'ttc-alcove-2', title: 'Alcove 2', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_0F_TTC_POOL, slug: 'ttc-pool', title: 'Pool', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_10_TTC_SANDCASTLE, slug: 'ttc-sandcastle', title: 'Sandcastle', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_11_TTC_RED_X, slug: 'ttc-red-x', title: 'Red X', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_12_TTC_NIPPER, slug: 'ttc-nipper', title: 'Nipper', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_13_TTC_LOCKUP, slug: 'ttc-lockup', title: 'Lockup', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_14_TTC_BLUBBER, slug: 'ttc-blubber', title: 'Blubber', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.JIGGY_15_CC_JINJO, slug: 'cc-jinjo', title: 'Jinjo', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_16_CC_SNIPPETS, slug: 'cc-snippets', title: 'Snippets', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_17_CC_CLANKER_RAISED, slug: 'cc-clanker-raised', title: 'Clanker Raised', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_18_CC_BOLT, slug: 'cc-bolt', title: 'Bolt', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_19_CC_TAIL, slug: 'cc-tail', title: 'Tail', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_1A_CC_LONG_PIPE, slug: 'cc-long-pipe', title: 'Long Pipe', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_1B_CC_TOOTH, slug: 'cc-tooth', title: 'Tooth', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_1C_CC_RINGS, slug: 'cc-rings', title: 'Rings', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_1D_CC_SLOW_SAWBLADES, slug: 'cc-slow-sawblades', title: 'Slow Sawblades', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_1E_CC_FAST_SAWBLADES, slug: 'cc-fast-sawblades', title: 'Fast Sawblades', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.JIGGY_1F_BGS_JINGO, slug: 'bgs-jingo', title: 'Jingo', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_20_BGS_ELEVATED_WALKWAY, slug: 'bgs-elevated-walkway', title: 'Elevated Walkway', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_21_BGS_PINKEGG, slug: 'bgs-pinkegg', title: 'Pink egg', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_22_CROCTUS, slug: 'croctus', title: 'Croctus', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_23_BGS_HUTS, slug: 'bgs-huts', title: 'Huts', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_24_BGS_FLIBBITS, slug: 'bgs-flibbits', title: 'Flibbits', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_25_BGS_MAZE, slug: 'bgs-maze', title: 'Maze', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_26_BGS_TANKTUP, slug: 'bgs-tanktup', title: 'Tanktup', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_27_BGS_TIPTUP, slug: 'bgs-tiptup', title: 'Tiptup', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_28_BGS_MR_VILE, slug: 'bgs-mr-vile', title: 'Mr. Vile', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.JIGGY_29_FP_JINJO, slug: 'fp-jinjo', title: 'Jinjo', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_2A_FP_BOGGY_1, slug: 'fp-boggy-1', title: 'Boggy 1', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_2B_FP_PIPE, slug: 'fp-pipe', title: 'Pipe', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_2C_FP_BOGGY_3, slug: 'fp-boggy-3', title: 'Boggy 3', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_2D_FP_SNOWMAN_BUTTONS, slug: 'fp-snowman-buttons', title: 'Snowman Buttons', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_2E_FP_PRESENTS, slug: 'fp-presents', title: 'Presents', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_2F_FP_XMAS_TREE, slug: 'fp-xmas-tree', title: 'Christmas Tree', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_30_FP_BOGGY_2, slug: 'fp-boggy-2', title: 'Boggy 2', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_31_FP_SIR_SLUSH, slug: 'fp-sir-slush', title: 'Sir Slush', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_32_FP_WOZZA, slug: 'fp-wozza', title: 'Wozza', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.JIGGY_33_LAIR_1ST_JIGGY, slug: 'lair-1st-jiggy', title: "The lair's first jiggy", level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_34_LAIR_MM_WITCH_SWITCH, slug: 'lair-mm-witch-switch', title: "Mumbo's Mountain witch switch", level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_35_LAIR_CC_WITCH_SWITCH, slug: 'lair-cc-witch-switch', title: "Clanker's Cavern witch switch", level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_36_LAIR_TTC_WITCH_SWITCH, slug: 'lair-ttc-witch-switch', title: 'Treasure Trove Cove witch switch', level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_37_LAIR_BGS_WITCH_SWITCH, slug: 'lair-bgs-witch-switch', title: 'Bubblegloop Swamp witch switch', level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_38_LAIR_FP_WITCH_SWITCH, slug: 'lair-fp-witch-switch', title: 'Freezeezy Peak witch switch', level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_39_LAIR_MMM_WITCH_SWITCH, slug: 'lair-mmm-witch-switch', title: 'Mad Monster Mansion witch switch', level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_3A_LAIR_GV_WITCH_SWITCH, slug: 'lair-gv-witch-switch', title: "Gobi's Valley witch switch", level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_3B_LAIR_RBB_WITCH_SWITCH, slug: 'lair-rbb-witch-switch', title: 'Rusty Bucket Bay witch switch', level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_3C_LAIR_CCW_WITCH_SWITCH, slug: 'lair-ccw-witch-switch', title: 'Click Clock Wood witch switch', level: C.LEVEL_6_LAIR },
    { id: C.JIGGY_3D_GV_JINJO, slug: 'gv-jinjo', title: 'Jinjo', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_3E_GV_GRABBA, slug: 'gv-grabba', title: 'Grabba', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_3F_GV_SHYINX, slug: 'gv-shyinx', title: 'Shyinx', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_40_GV_MATCHING_GAME, slug: 'gv-matching-game', title: 'Matching Game', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_41_GV_MAZE, slug: 'gv-maze', title: 'Maze', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_42_GV_WATER_PYRAMID, slug: 'gv-water-pyramid', title: 'Water Pyramid', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_43_GV_HISTUP, slug: 'gv-histup', title: 'Histup', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_44_GV_GOBI_1, slug: 'gv-gobi-1', title: 'Gobi 1', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_45_GV_GOBI_2, slug: 'gv-gobi-2', title: 'Gobi 2', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_46_GV_ANCIENT_ONES, slug: 'gv-ancient-ones', title: 'Ancient Ones', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.JIGGY_47_CCW_JINJO, slug: 'ccw-jinjo', title: 'Jinjo', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_48_CCW_HOUSE, slug: 'ccw-house', title: 'House', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_49_CCW_EYRIE, slug: 'ccw-eyrie', title: 'Eyrie', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_4A_CCW_NABNUT, slug: 'ccw-nabnut', title: 'Nabnut', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_4B_CCW_GNAWTY, slug: 'ccw-gnawty', title: 'Gnawty', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_4C_CCW_ZUBBAS, slug: 'ccw-zubbas', title: 'Zubbas', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_4D_CCW_FLOWER, slug: 'ccw-flower', title: 'Flower', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_4E_CCW_SUMMER_LEAF_JUMPS, slug: 'ccw-summer-leaf-jumps', title: 'Summer Leaf Jumps', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_4F_CCW_TREE_TOP, slug: 'ccw-tree-top', title: 'Tree Top', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_50_CCW_TOP_ROOM, slug: 'ccw-top-room', title: 'Top Room', level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.JIGGY_51_RBB_JINJO, slug: 'rbb-jinjo', title: 'Jinjo', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_52_RBB_WAREHOUSE, slug: 'rbb-warehouse', title: 'Warehouse', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_53_RBB_SNORKEL, slug: 'rbb-snorkel', title: 'Snorkel', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_54_RBB_WHISTLE, slug: 'rbb-whistle', title: 'Whistle', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_55_RBB_FUNNEL, slug: 'rbb-funnel', title: 'Funnel', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_56_RBB_BOSS_BOOM_BOX, slug: 'rbb-boss-boom-box', title: 'Boss Boom Box', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_57_RBB_PROPELLOR, slug: 'rbb-propellor', title: 'Propellor', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_58_RBB_CAPTAINS_CABIN, slug: 'rbb-captains-cabin', title: "Captain's Cabin", level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_59_RBB_CRANE_CAGE, slug: 'rbb-crane-cage', title: 'Crane Cage', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_5A_RBB_ENGINE_ROOM, slug: 'rbb-engine-room', title: 'Engine Room', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.JIGGY_5B_MMM_JINJO, slug: 'mmm-jinjo', title: 'Jinjo', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_5C_MMM_WELL, slug: 'mmm-well', title: 'Well', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_5D_MMM_NAPPER, slug: 'mmm-napper', title: 'Napper', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_5E_MMM_CELLAR, slug: 'mmm-cellar', title: 'Cellar', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_5F_MMM_CHURCH_ROOF, slug: 'mmm-church-roof', title: 'Church Roof', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_60_MMM_MOTZHAND, slug: 'mmm-motzhand', title: 'Motzand', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_61_MMM_RAIN_BARREL, slug: 'mmm-rain-barrel', title: 'Rain Barrel', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_62_MMM_TUMBLAR, slug: 'mmm-tumblar', title: 'Tumblar', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_63_MMM_FLOWER_POTS, slug: 'mmm-flower-pots', title: 'Flower Pots', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.JIGGY_64_MMM_LOGGO, slug: 'mmm-loggo', title: 'Loggo', level: C.LEVEL_A_MAD_MONSTER_MANSION },
];

export const HONEYCOMBS: readonly BkCollectible[] = [
    { id: C.HONEYCOMB_1_MM_HILL, slug: 'mm-hill', title: 'Hill', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.HONEYCOMB_2_MM_JUJU, slug: 'mm-juju', title: 'Juju', level: C.LEVEL_1_MUMBOS_MOUNTAIN },
    { id: C.HONEYCOMB_3_TTC_UNDERWATER, slug: 'ttc-underwater', title: 'Underwater', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.HONEYCOMB_4_TTC_FLOATING_BOX, slug: 'ttc-floating-box', title: 'Floating Box', level: C.LEVEL_2_TREASURE_TROVE_COVE },
    { id: C.HONEYCOMB_5_CC_UNDERWATER, slug: 'cc-underwater', title: 'Underwater', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.HONEYCOMB_6_CC_ABOVE_WATER, slug: 'cc-above-water', title: 'Above Water', level: C.LEVEL_3_CLANKERS_CAVERN },
    { id: C.HONEYCOMB_7_BGS_MUMBOS, slug: 'bgs-mumbos', title: "Mumbo's", level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.HONEYCOMB_8_BGS_TANKTUP, slug: 'bgs-tanktup', title: 'Tanktup', level: C.LEVEL_4_BUBBLEGLOOP_SWAMP },
    { id: C.HONEYCOMB_9_FP_WOZZAS_CAVE, slug: 'fp-wozzas-cave', title: "Wozza's Cave", level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.HONEYCOMB_A_FP_SIR_SLUSH, slug: 'fp-sir-slush', title: 'Sir Slush', level: C.LEVEL_5_FREEZEEZY_PEAK },
    { id: C.HONEYCOMB_B_GV_CACTUS, slug: 'gv-cactus', title: 'Cactus', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.HONEYCOMB_C_GV_GOBI_3, slug: 'gv-gobi-3', title: 'Gobi 3', level: C.LEVEL_7_GOBIS_VALLEY },
    { id: C.HONEYCOMB_D_CCW_GNAWTYS, slug: 'ccw-gnawtys', title: "Gnawty's", level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.HONEYCOMB_E_CCW_NABNUTS, slug: 'ccw-nabnuts', title: "Nabnut's", level: C.LEVEL_8_CLICK_CLOCK_WOOD },
    { id: C.HONEYCOMB_F_RBB_BOAT_HOUSE, slug: 'rbb-boat-house', title: 'Boat House', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.HONEYCOMB_10_RBB_ENGINE_ROOM, slug: 'rbb-engine-room', title: 'Engine Room', level: C.LEVEL_9_RUSTY_BUCKET_BAY },
    { id: C.HONEYCOMB_11_MMM_CHURCH_RAFTERS, slug: 'mmm-church-rafters', title: 'Church Rafters', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.HONEYCOMB_12_MMM_FLOORBOARD, slug: 'mmm-floorboard', title: 'Floorboard', level: C.LEVEL_A_MAD_MONSTER_MANSION },
    { id: C.HONEYCOMB_13_SM_STUMP, slug: 'sm-stump', title: 'Stump', level: C.LEVEL_B_SPIRAL_MOUNTAIN },
    { id: C.HONEYCOMB_14_SM_WATERFALL, slug: 'sm-waterfall', title: 'Waterfall', level: C.LEVEL_B_SPIRAL_MOUNTAIN },
    { id: C.HONEYCOMB_15_SM_UNDERWATER, slug: 'sm-underwater', title: 'Underwater', level: C.LEVEL_B_SPIRAL_MOUNTAIN },
    { id: C.HONEYCOMB_16_SM_TREE, slug: 'sm-tree', title: 'Tree', level: C.LEVEL_B_SPIRAL_MOUNTAIN },
    { id: C.HONEYCOMB_17_SM_COLLIWOBBLE, slug: 'sm-colliwobble', title: 'Colliwobble', level: C.LEVEL_B_SPIRAL_MOUNTAIN },
    { id: C.HONEYCOMB_18_SM_QUARRIES, slug: 'sm-quarries', title: 'Quarries', level: C.LEVEL_B_SPIRAL_MOUNTAIN },
];

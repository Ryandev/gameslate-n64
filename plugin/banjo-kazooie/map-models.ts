/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C } from './addresses.js';
import type { Vec3 } from './collision.js';

/*
 * Each mapped place's level models, from sMapModelDescriptions (mapModel.c): the opaque model and
 * the translucent one (water surfaces and other see-through parts; 0 for none), both loaded by
 * mapModel_init and both collided with (mapModel_intersectLine). Every place here has a scale of
 * 1, so the models are in world units; only cutscene maps and file select are scaled. Ids are the
 * decomp's enums (addresses.ts), not read from the ROM.
 *
 * The cube offsets widen or narrow the grid of 1000-unit cubes the game files the setup file's
 * cells into (mapModel_getCubeBounds); a cell outside it goes to a spare cube the flag filing
 * never walks (cubeList_fromFile, func_803062D0 in gccube.c).
 */

export interface MapModels {
    opa: number;
    xlu: number | null;
    cubeMinOffset: Vec3;
    cubeMaxOffset: Vec3;
}

/** The cells of the cube grid, corners included (sCubeList.min and max). */
export interface CubeGrid {
    min: Vec3;
    max: Vec3;
}

/* coords_scale (coords.c): C division truncates, and a negative coordinate steps one further down */
const CUBE_UNITS = 1000;
const toCube = (v: number) => (v >= 0 ? Math.trunc(v / CUBE_UNITS) : Math.trunc(v / CUBE_UNITS) - 1);
const shift = (v: Vec3, by: Vec3): Vec3 => [toCube(v[0]) + by[0], toCube(v[1]) + by[1], toCube(v[2]) + by[2]];

/** The cube grid a map's cells are filed into (mapModel_getCubeBounds), from its opaque model's vertex bounds. */
export function cubeGrid(models: MapModels, opaqueBounds: CubeGrid): CubeGrid {
    return { min: shift(opaqueBounds.min, models.cubeMinOffset), max: shift(opaqueBounds.max, models.cubeMaxOffset) };
}

/** Whether a cell is one of the grid's (__code7AF80_getCubeAtPosition's test). */
export function inCubeGrid({ min, max }: CubeGrid, [x, y, z]: Vec3): boolean {
    return x >= min[0] && y >= min[1] && z >= min[2] && x <= max[0] && y <= max[1] && z <= max[2];
}

export const MAP_MODELS: ReadonlyMap<number, MapModels> = new Map([
    [C.MAP_1_SM_SPIRAL_MOUNTAIN, { opa: C.ASSET_14CF_MODEL_SM_SPIRAL_MOUNTAIN_OPA, xlu: C.ASSET_14D0_MODEL_SM_SPIRAL_MOUNTAIN_XLU, cubeMinOffset: [1, 0, 1], cubeMaxOffset: [-3, -4, -2] }],
    [C.MAP_2_MM_MUMBOS_MOUNTAIN, { opa: C.ASSET_14AA_MODEL_MM_MUMBOS_MOUNTAIN_OPA, xlu: C.ASSET_14AB_MODEL_MM_MUMBOS_MOUNTAIN_XLU, cubeMinOffset: [1, 0, 2], cubeMaxOffset: [-2, 0, -2] }],
    [C.MAP_5_TTC_BLUBBERS_SHIP, { opa: C.ASSET_146F_MODEL_TTC_BLUBBERS_SHIP_OPA, xlu: C.ASSET_1470_MODEL_TTC_BLUBBERS_SHIP_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_6_TTC_NIPPERS_SHELL, { opa: C.ASSET_146D_MODEL_TTC_NIPPERS_SHELL_OPA, xlu: C.ASSET_146E_MODEL_TTC_NIPPERS_SHELL_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_7_TTC_TREASURE_TROVE_COVE, { opa: C.ASSET_146B_MODEL_TTC_TREASURE_TROVE_COVE_OPA, xlu: C.ASSET_146C_MODEL_TTC_TREASURE_TROVE_COVE_XLU, cubeMinOffset: [11, 2, 12], cubeMaxOffset: [-12, -4, -5] }],
    [C.MAP_8F_TTC_SHARKFOOD_ISLAND, { opa: C.ASSET_1473_MODEL_TTC_SHARKFOOD_ISLAND_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_A_TTC_SANDCASTLE, { opa: C.ASSET_1471_MODEL_TTC_SANDCASTLE_OPA, xlu: C.ASSET_1472_MODEL_TTC_SANDCASTLE_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_B_CC_CLANKERS_CAVERN, { opa: C.ASSET_14ED_MODEL_CC_CLANKERS_CAVERN_OPA, xlu: C.ASSET_14EE_MODEL_CC_CLANKERS_CAVERN_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, -2, -1] }],
    [C.MAP_C_MM_TICKERS_TOWER, { opa: C.ASSET_14AC_MODEL_SM_TICKERS_TOWER_OPA, xlu: C.ASSET_14AD_MODEL_SM_TICKERS_TOWER_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, { opa: C.ASSET_14D1_MODEL_BGS_BUBBLEGLOOP_SWAMP_OPA, xlu: C.ASSET_14D2_MODEL_BGS_BUBBLEGLOOP_SWAMP_XLU, cubeMinOffset: [0, 1, 1], cubeMaxOffset: [-1, -1, -1] }],
    [C.MAP_E_MM_MUMBOS_SKULL, { opa: C.ASSET_14AE_MODEL_MUMBOS_SKULL_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_10_BGS_MR_VILE, { opa: C.ASSET_14D3_MODEL_BGS_MR_VILE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_11_BGS_TIPTUP, { opa: C.ASSET_14D4_MODEL_BGS_TIPTUP_OPA, xlu: C.ASSET_14D5_MODEL_BGS_TIPTUP_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_12_GV_GOBIS_VALLEY, { opa: C.ASSET_1474_MODEL_GV_GOBIS_VALLEY_OPA, xlu: C.ASSET_1475_MODEL_GV_GOBIS_VALLEY_XLU, cubeMinOffset: [4, 0, 4], cubeMaxOffset: [-4, -4, -5] }],
    [C.MAP_13_GV_MEMORY_GAME, { opa: C.ASSET_1476_MODEL_GV_MEMORY_GAME_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_14_GV_SANDYBUTTS_MAZE, { opa: C.ASSET_1478_MODEL_GV_SANDYBUTTS_MAZE_OPA, xlu: C.ASSET_1479_MODEL_GV_SANDYBUTTS_MAZE_XLU, cubeMinOffset: [0, 0, 1], cubeMaxOffset: [0, -2, 0] }],
    [C.MAP_15_GV_WATER_PYRAMID, { opa: C.ASSET_147A_MODEL_GV_WATER_PYRAMIDS_OPA, xlu: C.ASSET_147B_MODEL_GV_WATER_PYRAMIDS_XLU, cubeMinOffset: [0, 1, 0], cubeMaxOffset: [0, 0, -1] }],
    [C.MAP_16_GV_RUBEES_CHAMBER, { opa: C.ASSET_147C_MODEL_GV_RUBEES_CHAMBER_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_1A_GV_INSIDE_JINXY, { opa: C.ASSET_147D_MODEL_GV_INSIDE_JINXY_OPA, xlu: null, cubeMinOffset: [0, 1, 1], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_92_GV_SNS_CHAMBER, { opa: C.ASSET_147E_MODEL_GV_SNS_CHAMBER_OPA, xlu: null, cubeMinOffset: [0, 1, 0], cubeMaxOffset: [0, -1, 0] }],
    [C.MAP_1B_MMM_MAD_MONSTER_MANSION, { opa: C.ASSET_147F_MODEL_MMM_MAD_MONSTER_MANSION_OPA, xlu: C.ASSET_1480_MODEL_MMM_MAD_MONSTER_MANSION_XLU, cubeMinOffset: [2, 0, 2], cubeMaxOffset: [-3, 1, -2] }],
    [C.MAP_1C_MMM_CHURCH, { opa: C.ASSET_1486_MODEL_MMM_CHURCH_OPA, xlu: C.ASSET_1487_MODEL_MMM_CHURCH_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, -1, 0] }],
    [C.MAP_1D_MMM_CELLAR, { opa: C.ASSET_1482_MODEL_MMM_CELLAR_OPA, xlu: C.ASSET_149B_MODEL_MMM_CELLAR_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_21_CC_WITCH_SWITCH_ROOM, { opa: C.ASSET_14EF_MODEL_CC_WITCH_SWITCH_ROOM_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_22_CC_INSIDE_CLANKER, { opa: C.ASSET_14F0_MODEL_CC_INSIDE_CLANKER_OPA, xlu: C.ASSET_14F1_MODEL_CC_INSIDE_CLANKER_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_23_CC_GOLDFEATHER_ROOM, { opa: C.ASSET_14F2_MODEL_CC_GOLD_FEATHER_ROOM_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_24_MMM_TUMBLARS_SHED, { opa: C.ASSET_1488_MODEL_MMM_TUMBLARS_SHED_OPA, xlu: null, cubeMinOffset: [0, 1, 0], cubeMaxOffset: [0, -1, 0] }],
    [C.MAP_25_MMM_WELL, { opa: C.ASSET_1495_MODEL_MMM_WELL_OPA, xlu: C.ASSET_1496_MODEL_MMM_WELL_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_26_MMM_NAPPERS_ROOM, { opa: C.ASSET_1485_MODEL_MMM_NAPPERS_ROOM_OPA, xlu: C.ASSET_149A_MODEL_MMM_NAPPERS_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_28_MMM_EGG_ROOM, { opa: C.ASSET_1489_MODEL_MMM_EGG_ROOM_OPA, xlu: C.ASSET_148A_MODEL_MMM_EGG_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_29_MMM_NOTE_ROOM, { opa: C.ASSET_148B_MODEL_MMM_NOTE_ROOM_OPA, xlu: C.ASSET_148C_MODEL_MMM_NOTE_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_2A_MMM_FEATHER_ROOM, { opa: C.ASSET_148D_MODEL_MMM_FEATHER_ROOM_OPA, xlu: C.ASSET_148E_MODEL_MMM_FEATHER_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_2B_MMM_SECRET_CHURCH_ROOM, { opa: C.ASSET_1483_MODEL_MMM_SECRET_CHURCH_ROOM_OPA, xlu: C.ASSET_1484_MODEL_MMM_SECRET_CHURCH_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_2C_MMM_BATHROOM, { opa: C.ASSET_148F_MODEL_MMM_BATHROOM_OPA, xlu: C.ASSET_1490_MODEL_MMM_BATHROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_2D_MMM_BEDROOM, { opa: C.ASSET_1491_MODEL_MMM_BEDROOM_OPA, xlu: C.ASSET_1492_MODEL_MMM_BEDROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_2E_MMM_HONEYCOMB_ROOM, { opa: C.ASSET_1493_MODEL_MMM_HONEYCOMB_ROOM_OPA, xlu: C.ASSET_1494_MODEL_MMM_HONEYCOMB_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_2F_MMM_WATERDRAIN_BARREL, { opa: C.ASSET_1481_MODEL_MMM_RAINBARREL_OPA, xlu: C.ASSET_1497_MODEL_MMM_RAINBARREL_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_30_MMM_MUMBOS_SKULL, { opa: C.ASSET_14AE_MODEL_MUMBOS_SKULL_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_8D_MMM_INSIDE_LOGGO, { opa: C.ASSET_1498_MODEL_MMM_INSIDE_LOGGO_OPA, xlu: C.ASSET_1499_MODEL_MMM_INSIDE_LOGGO_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_31_RBB_RUSTY_BUCKET_BAY, { opa: C.ASSET_14B0_MODEL_RBB_RUSTY_BUCKET_BAY_OPA, xlu: C.ASSET_14B1_MODEL_RBB_RUSTY_BUCKET_BAY_XLU, cubeMinOffset: [8, 0, 3], cubeMaxOffset: [-2, -8, -7] }],
    [C.MAP_8B_RBB_ANCHOR_ROOM, { opa: C.ASSET_14C5_MODEL_RBB_ANCHOR_ROOM_OPA, xlu: C.ASSET_14C6_MODEL_RBB_ANCHOR_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_34_RBB_ENGINE_ROOM, { opa: C.ASSET_14B2_MODEL_RBB_ENGINE_ROOM_OPA, xlu: C.ASSET_14B3_MODEL_RBB_ENGINE_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, -3, 0] }],
    [C.MAP_35_RBB_WAREHOUSE, { opa: C.ASSET_14B4_MODEL_RBB_WAREHOUSE_OPA, xlu: C.ASSET_14B5_MODEL_RBB_WAREHOUSE_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_36_RBB_BOATHOUSE, { opa: C.ASSET_14B6_MODEL_RBB_BOATHOUSE_OPA, xlu: C.ASSET_14B7_MODEL_RBB_BOATHOUSE_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_37_RBB_CONTAINER_1, { opa: C.ASSET_14B8_MODEL_RBB_CONTAINER_1_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_38_RBB_CONTAINER_3, { opa: C.ASSET_14BA_MODEL_RBB_CONTAINER_3_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_39_RBB_CREW_CABIN, { opa: C.ASSET_14BD_MODEL_RBB_CREW_CABIN_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_3A_RBB_BOSS_BOOM_BOX, { opa: C.ASSET_14BE_MODEL_RBB_BOSS_BOOM_BOX_OPA, xlu: C.ASSET_14BF_MODEL_RBB_BOSS_BOOM_BOX_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_3B_RBB_STORAGE_ROOM, { opa: C.ASSET_14C1_MODEL_RBB_STORAGE_ROOM_OPA, xlu: C.ASSET_14C2_MODEL_RBB_STORAGE_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_3C_RBB_KITCHEN, { opa: C.ASSET_14C3_MODEL_RBB_KITCHEN_OPA, xlu: C.ASSET_14C4_MODEL_RBB_KITCHEN_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_3D_RBB_NAVIGATION_ROOM, { opa: C.ASSET_14C0_MODEL_RBB_NAVIGATION_ROOM_OPA, xlu: C.ASSET_14C7_MODEL_RBB_NAVIGATION_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_3E_RBB_CONTAINER_2, { opa: C.ASSET_14B9_MODEL_RBB_CONTAINER_2_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 1, 0] }],
    [C.MAP_3F_RBB_CAPTAINS_CABIN, { opa: C.ASSET_14BB_MODEL_RBB_CAPTIANS_CABIN_OPA, xlu: C.ASSET_14BC_MODEL_RBB_CAPTIANS_CABIN_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_40_CCW_HUB, { opa: C.ASSET_14D8_MODEL_CCW_HUB_OPA, xlu: C.ASSET_14E3_MODEL_CCW_HUB_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, -3, 0] }],
    [C.MAP_43_CCW_SPRING, { opa: C.ASSET_14D9_MODEL_CCW_SPRING_OPA, xlu: C.ASSET_14E4_MODEL_CCW_SPRING_XLU, cubeMinOffset: [1, 0, 1], cubeMaxOffset: [-1, -5, 0] }],
    [C.MAP_44_CCW_SUMMER, { opa: C.ASSET_14DA_MODEL_CCW_SUMMER_OPA, xlu: C.ASSET_14E5_MODEL_CCW_SUMMER_XLU, cubeMinOffset: [1, 0, 1], cubeMaxOffset: [-1, -5, 0] }],
    [C.MAP_45_CCW_AUTUMN, { opa: C.ASSET_14DB_MODEL_CCW_AUTUMN_OPA, xlu: C.ASSET_14E6_MODEL_CCW_AUTUMN_XLU, cubeMinOffset: [1, 0, 1], cubeMaxOffset: [-1, -6, 0] }],
    [C.MAP_46_CCW_WINTER, { opa: C.ASSET_14DC_MODEL_CCW_WINTER_OPA, xlu: C.ASSET_14E7_MODEL_CCW_WINTER_XLU, cubeMinOffset: [1, 0, 1], cubeMaxOffset: [-1, -5, 0] }],
    [C.MAP_47_BGS_MUMBOS_SKULL, { opa: C.ASSET_14AE_MODEL_MUMBOS_SKULL_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_4A_CCW_SPRING_MUMBOS_SKULL, { opa: C.ASSET_14AE_MODEL_MUMBOS_SKULL_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_4B_CCW_SUMMER_MUMBOS_SKULL, { opa: C.ASSET_14AE_MODEL_MUMBOS_SKULL_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_4C_CCW_AUTUMN_MUMBOS_SKULL, { opa: C.ASSET_14AE_MODEL_MUMBOS_SKULL_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_4D_CCW_WINTER_MUMBOS_SKULL, { opa: C.ASSET_14AE_MODEL_MUMBOS_SKULL_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_53_FP_CHRISTMAS_TREE, { opa: C.ASSET_14CB_MODEL_FP_XMAS_TREE_OPA, xlu: null, cubeMinOffset: [2, 1, 2], cubeMaxOffset: [-2, -1, -2] }],
    [C.MAP_41_FP_BOGGYS_IGLOO, { opa: C.ASSET_14CA_MODEL_FP_BOGGYS_IGLOO_OPA, xlu: C.ASSET_14CE_MODEL_FP_BOGGYS_IGLOO_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_27_FP_FREEZEEZY_PEAK, { opa: C.ASSET_14C8_MODEL_FP_FREEZEEZY_PEAK_OPA, xlu: C.ASSET_14C9_MODEL_FP_FREEZEEZY_PEAK_XLU, cubeMinOffset: [2, 0, 2], cubeMaxOffset: [-1, -1, -2] }],
    [C.MAP_48_FP_MUMBOS_SKULL, { opa: C.ASSET_14AE_MODEL_MUMBOS_SKULL_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_5A_CCW_SUMMER_ZUBBA_HIVE, { opa: C.ASSET_14DD_MODEL_CCW_ZUBBA_HIVE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_5B_CCW_SPRING_ZUBBA_HIVE, { opa: C.ASSET_14DD_MODEL_CCW_ZUBBA_HIVE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_5C_CCW_AUTUMN_ZUBBA_HIVE, { opa: C.ASSET_14DD_MODEL_CCW_ZUBBA_HIVE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_5E_CCW_SPRING_NABNUTS_HOUSE, { opa: C.ASSET_14DE_MODEL_CCW_NABNUTS_HOUSE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_5F_CCW_SUMMER_NABNUTS_HOUSE, { opa: C.ASSET_14DE_MODEL_CCW_NABNUTS_HOUSE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_60_CCW_AUTUMN_NABNUTS_HOUSE, { opa: C.ASSET_14DE_MODEL_CCW_NABNUTS_HOUSE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_61_CCW_WINTER_NABNUTS_HOUSE, { opa: C.ASSET_14DE_MODEL_CCW_NABNUTS_HOUSE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_62_CCW_WINTER_HONEYCOMB_ROOM, { opa: C.ASSET_14E0_MODEL_CCW_HONEYCOMB_ROOM_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_63_CCW_AUTUMN_NABNUTS_WATER_SUPPLY, { opa: C.ASSET_14E1_MODEL_CCW_NABBUTS_STASH_OPA, xlu: C.ASSET_14E2_MODEL_CCW_NABBUTS_STASH_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_64_CCW_WINTER_NABNUTS_WATER_SUPPLY, { opa: C.ASSET_14E1_MODEL_CCW_NABBUTS_STASH_OPA, xlu: C.ASSET_14E2_MODEL_CCW_NABBUTS_STASH_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_65_CCW_SPRING_WHIPCRACK_ROOM, { opa: C.ASSET_14DF_MODEL_CCW_WHIPCRACK_ROOM_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_66_CCW_SUMMER_WHIPCRACK_ROOM, { opa: C.ASSET_14DF_MODEL_CCW_WHIPCRACK_ROOM_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_67_CCW_AUTUMN_WHIPCRACK_ROOM, { opa: C.ASSET_14DF_MODEL_CCW_WHIPCRACK_ROOM_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_68_CCW_WINTER_WHIPCRACK_ROOM, { opa: C.ASSET_14DF_MODEL_CCW_WHIPCRACK_ROOM_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_69_GL_MM_LOBBY, { opa: C.ASSET_14F3_MODEL_GL_MM_LOBBY_OPA, xlu: C.ASSET_150B_MODEL_GL_MM_LOBBY_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_6A_GL_TTC_AND_CC_PUZZLE, { opa: C.ASSET_14F4_MODEL_GL_TTC_AND_CC_PUZZLE_OPA, xlu: C.ASSET_150C_MODEL_GL_TTC_AND_CC_PUZZLE_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_6B_GL_180_NOTE_DOOR, { opa: C.ASSET_14F5_MODEL_GL_180_NOTE_DOOR_OPA, xlu: C.ASSET_1510_MODEL_GL_180_NOTE_DOOR_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_6C_GL_RED_CAULDRON_ROOM, { opa: C.ASSET_14F6_MODEL_GL_RED_CAULDRON_ROOM_OPA, xlu: C.ASSET_150D_MODEL_GL_RED_CAULDRON_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_6D_GL_TTC_LOBBY, { opa: C.ASSET_14F7_MODEL_GL_TTC_LOBBY_OPA, xlu: C.ASSET_1512_MODEL_GL_TTC_LOBBY_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_70_GL_CC_LOBBY, { opa: C.ASSET_14FB_MODEL_GL_CC_LOBBY_OPA, xlu: C.ASSET_1507_MODEL_GL_CC_LOBBY_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_71_GL_STATUE_ROOM, { opa: C.ASSET_1500_MODEL_GL_STATUE_ROOM_OPA, xlu: C.ASSET_150E_MODEL_GL_STATUE_ROOM_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_72_GL_BGS_LOBBY, { opa: C.ASSET_1501_MODEL_GL_BGS_LOBBY_OPA, xlu: C.ASSET_1511_MODEL_GL_BGS_LOBBY_XLU, cubeMinOffset: [1, 0, 1], cubeMaxOffset: [0, -2, -1] }],
    [C.MAP_6E_GL_GV_LOBBY, { opa: C.ASSET_14F8_MODEL_GL_GV_LOBBY_OPA, xlu: C.ASSET_14A8_MODEL_GL_GV_LOBBY_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_6F_GL_FP_LOBBY, { opa: C.ASSET_14F9_MODEL_GL_FP_LOBBY_OPA, xlu: C.ASSET_14FA_MODEL_GL_FP_LOBBY_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_74_GL_GV_PUZZLE, { opa: C.ASSET_14FD_MODEL_GL_GV_PUZZLE_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_75_GL_MMM_LOBBY, { opa: C.ASSET_14FE_MODEL_GL_MMM_LOBBY_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_7A_GL_CRYPT, { opa: C.ASSET_14FF_MODEL_GL_CRYPT_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_76_GL_640_NOTE_DOOR, { opa: C.ASSET_1502_MODEL_GL_640_NOTE_DOOR_OPA, xlu: C.ASSET_1508_MODEL_GL_640_NOTE_DOOR_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_77_GL_RBB_LOBBY, { opa: C.ASSET_1503_MODEL_GL_RBB_LOBBY_OPA, xlu: C.ASSET_1509_MODEL_GL_RBB_LOBBY_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_78_GL_RBB_AND_MMM_PUZZLE, { opa: C.ASSET_1504_MODEL_RBB_AND_MMM_PUZZLE_OPA, xlu: C.ASSET_150A_MODEL_RBB_AND_MMM_PUZZLE_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_79_GL_CCW_LOBBY, { opa: C.ASSET_1505_MODEL_GL_CCW_LOBBY_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_80_GL_FF_ENTRANCE, { opa: C.ASSET_1506_MODEL_GL_FF_ENTRANCE_OPA, xlu: C.ASSET_1514_MODEL_GL_FF_ENTRANCE_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_8E_GL_FURNACE_FUN, { opa: C.ASSET_14E8_MODEL_GL_FURNACE_FUN_OPA, xlu: null, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_93_GL_DINGPOT, { opa: C.ASSET_150F_MODEL_CS_KLUNGOS_LAB_OPA, xlu: C.ASSET_1513_MODEL_CS_KLUNGOS_LAB_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
    [C.MAP_90_GL_BATTLEMENTS, { opa: C.ASSET_14FC_MODEL_GL_BATTLEMENTS_OPA, xlu: C.ASSET_1515_MODEL_GL_BATTLEMENTS_XLU, cubeMinOffset: [6, 2, 7], cubeMaxOffset: [-6, -3, -5] }],
    [C.MAP_7F_FP_WOZZAS_CAVE, { opa: C.ASSET_14CC_MODEL_FP_WOZZAS_CAVE_OPA, xlu: C.ASSET_14CD_MODEL_FP_WOZZAS_CAVE_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, -1, 0] }],
    [C.MAP_8C_SM_BANJOS_HOUSE, { opa: C.ASSET_14A2_MODEL_CS_BANJOS_HOUSE_OPA, xlu: C.ASSET_14A4_MODEL_CS_BANJOS_HOUSE_XLU, cubeMinOffset: [0, 0, 0], cubeMaxOffset: [0, 0, 0] }],
]);

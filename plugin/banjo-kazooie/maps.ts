import { CONSTANTS as C } from './addresses.ts';

/*
 * Banjo-Kazooie's places, by map id (gsworld_getMap: sGsWorldData.map). Each map's level is the
 * one the decomp's map table gives it (sGcSectionMapInfoList, gc/section.c: map_getLevel), and every
 * id is its enums.h value through `gameslate-plugin addresses`; nothing here is read from the ROM.
 * The test maps the game never loads (MAP_*_STUB_*) are left out. Names are written for players:
 * the table's own names are the developers'.
 */

export type BkLevel = number;

export interface BkPlace {
    mapId: number;
    slug: string;
    name: string;
    level: BkLevel;
}

const place = (mapId: number, slug: string, name: string, level: BkLevel): BkPlace => ({ mapId, slug, name, level });

export const BK_PLACES: readonly BkPlace[] = [
    place(C.MAP_1_SM_SPIRAL_MOUNTAIN, 'sm-spiral-mountain', 'Spiral Mountain', C.LEVEL_B_SPIRAL_MOUNTAIN),
    place(C.MAP_2_MM_MUMBOS_MOUNTAIN, 'mm-mumbos-mountain', "Mumbo's Mountain", C.LEVEL_1_MUMBOS_MOUNTAIN),
    place(C.MAP_5_TTC_BLUBBERS_SHIP, 'ttc-blubbers-ship', "Blubber's Ship", C.LEVEL_2_TREASURE_TROVE_COVE),
    place(C.MAP_6_TTC_NIPPERS_SHELL, 'ttc-nippers-shell', "Nipper's Shell", C.LEVEL_2_TREASURE_TROVE_COVE),
    place(C.MAP_7_TTC_TREASURE_TROVE_COVE, 'ttc-treasure-trove-cove', 'Treasure Trove Cove', C.LEVEL_2_TREASURE_TROVE_COVE),
    place(C.MAP_8F_TTC_SHARKFOOD_ISLAND, 'ttc-sharkfood-island', 'Sharkfood Island', C.LEVEL_2_TREASURE_TROVE_COVE),
    place(C.MAP_A_TTC_SANDCASTLE, 'ttc-sandcastle', 'Sandcastle', C.LEVEL_2_TREASURE_TROVE_COVE),
    place(C.MAP_B_CC_CLANKERS_CAVERN, 'cc-clankers-cavern', "Clanker's Cavern", C.LEVEL_3_CLANKERS_CAVERN),
    place(C.MAP_C_MM_TICKERS_TOWER, 'mm-tickers-tower', "Ticker's Tower", C.LEVEL_1_MUMBOS_MOUNTAIN),
    place(C.MAP_D_BGS_BUBBLEGLOOP_SWAMP, 'bgs-bubblegloop-swamp', 'Bubblegloop Swamp', C.LEVEL_4_BUBBLEGLOOP_SWAMP),
    place(C.MAP_E_MM_MUMBOS_SKULL, 'mm-mumbos-skull', "Mumbo's Skull", C.LEVEL_1_MUMBOS_MOUNTAIN),
    place(C.MAP_10_BGS_MR_VILE, 'bgs-mr-vile', "Mr. Vile's lair", C.LEVEL_4_BUBBLEGLOOP_SWAMP),
    place(C.MAP_11_BGS_TIPTUP, 'bgs-tiptup', "Tiptup's choir", C.LEVEL_4_BUBBLEGLOOP_SWAMP),
    place(C.MAP_12_GV_GOBIS_VALLEY, 'gv-gobis-valley', "Gobi's Valley", C.LEVEL_7_GOBIS_VALLEY),
    place(C.MAP_13_GV_MEMORY_GAME, 'gv-memory-game', 'Memory Game', C.LEVEL_7_GOBIS_VALLEY),
    place(C.MAP_14_GV_SANDYBUTTS_MAZE, 'gv-sandybutts-maze', "Sandybutt's Maze", C.LEVEL_7_GOBIS_VALLEY),
    place(C.MAP_15_GV_WATER_PYRAMID, 'gv-water-pyramid', 'Water Pyramid', C.LEVEL_7_GOBIS_VALLEY),
    place(C.MAP_16_GV_RUBEES_CHAMBER, 'gv-rubees-chamber', "Rubee's Chamber", C.LEVEL_7_GOBIS_VALLEY),
    place(C.MAP_1A_GV_INSIDE_JINXY, 'gv-inside-jinxy', 'Inside Jinxy', C.LEVEL_7_GOBIS_VALLEY),
    place(C.MAP_92_GV_SNS_CHAMBER, 'gv-sns-chamber', 'Stop n Swop Chamber', C.LEVEL_7_GOBIS_VALLEY),
    place(C.MAP_1B_MMM_MAD_MONSTER_MANSION, 'mmm-mad-monster-mansion', 'Mad Monster Mansion', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_1C_MMM_CHURCH, 'mmm-church', 'Church', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_1D_MMM_CELLAR, 'mmm-cellar', 'Cellar', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_1E_CS_START_NINTENDO, 'cs-start-nintendo', 'Title (Nintendo)', C.LEVEL_D_CUTSCENE),
    place(C.MAP_1F_CS_START_RAREWARE, 'cs-start-rareware', 'Title', C.LEVEL_D_CUTSCENE),
    place(C.MAP_20_CS_END_NOT_100, 'cs-end-not-100', 'Cutscene: End Not 100', C.LEVEL_D_CUTSCENE),
    place(C.MAP_7B_CS_INTRO_GL_DINGPOT_1, 'cs-intro-gl-dingpot-1', 'Cutscene: Intro Dingpot 1', C.LEVEL_D_CUTSCENE),
    place(C.MAP_81_CS_INTRO_GL_DINGPOT_2, 'cs-intro-gl-dingpot-2', 'Cutscene: Intro Dingpot 2', C.LEVEL_D_CUTSCENE),
    place(C.MAP_82_CS_ENTERING_GL_MACHINE_ROOM, 'cs-entering-gl-machine-room', 'Cutscene: Entering Machine Room', C.LEVEL_D_CUTSCENE),
    place(C.MAP_83_CS_GAME_OVER_MACHINE_ROOM, 'cs-game-over-machine-room', 'Cutscene: Game Over Machine Room', C.LEVEL_D_CUTSCENE),
    place(C.MAP_84_CS_UNUSED_MACHINE_ROOM, 'cs-unused-machine-room', 'Cutscene: Unused Machine Room', C.LEVEL_D_CUTSCENE),
    place(C.MAP_7C_CS_INTRO_BANJOS_HOUSE_1, 'cs-intro-banjos-house-1', "Cutscene: Intro Banjo's House 1", C.LEVEL_D_CUTSCENE),
    place(C.MAP_89_CS_INTRO_BANJOS_HOUSE_2, 'cs-intro-banjos-house-2', "Cutscene: Intro Banjo's House 2", C.LEVEL_D_CUTSCENE),
    place(C.MAP_8A_CS_INTRO_BANJOS_HOUSE_3, 'cs-intro-banjos-house-3', "Cutscene: Intro Banjo's House 3", C.LEVEL_D_CUTSCENE),
    place(C.MAP_7D_CS_SPIRAL_MOUNTAIN_1, 'cs-spiral-mountain-1', 'Cutscene: Spiral Mountain 1', C.LEVEL_D_CUTSCENE),
    place(C.MAP_7E_CS_SPIRAL_MOUNTAIN_2, 'cs-spiral-mountain-2', 'Cutscene: Spiral Mountain 2', C.LEVEL_D_CUTSCENE),
    place(C.MAP_85_CS_SPIRAL_MOUNTAIN_3, 'cs-spiral-mountain-3', 'Cutscene: Spiral Mountain 3', C.LEVEL_D_CUTSCENE),
    place(C.MAP_86_CS_SPIRAL_MOUNTAIN_4, 'cs-spiral-mountain-4', 'Cutscene: Spiral Mountain 4', C.LEVEL_D_CUTSCENE),
    place(C.MAP_87_CS_SPIRAL_MOUNTAIN_5, 'cs-spiral-mountain-5', 'Cutscene: Spiral Mountain 5', C.LEVEL_D_CUTSCENE),
    place(C.MAP_88_CS_SPIRAL_MOUNTAIN_6, 'cs-spiral-mountain-6', 'Cutscene: Spiral Mountain 6', C.LEVEL_D_CUTSCENE),
    place(C.MAP_94_CS_INTRO_SPIRAL_7, 'cs-intro-spiral-7', 'Cutscene: Intro Spiral 7', C.LEVEL_D_CUTSCENE),
    place(C.MAP_95_CS_END_ALL_100, 'cs-end-all-100', 'Cutscene: End All 100', C.LEVEL_D_CUTSCENE),
    place(C.MAP_98_CS_END_SPIRAL_MOUNTAIN_1, 'cs-end-spiral-mountain-1', 'Cutscene: End Spiral Mountain 1', C.LEVEL_D_CUTSCENE),
    place(C.MAP_99_CS_END_SPIRAL_MOUNTAIN_2, 'cs-end-spiral-mountain-2', 'Cutscene: End Spiral Mountain 2', C.LEVEL_D_CUTSCENE),
    place(C.MAP_96_CS_END_BEACH_1, 'cs-end-beach-1', 'Cutscene: End Beach 1', C.LEVEL_D_CUTSCENE),
    place(C.MAP_97_CS_END_BEACH_2, 'cs-end-beach-2', 'Cutscene: End Beach 2', C.LEVEL_D_CUTSCENE),
    place(C.MAP_21_CC_WITCH_SWITCH_ROOM, 'cc-witch-switch-room', 'Witch Switch Room', C.LEVEL_3_CLANKERS_CAVERN),
    place(C.MAP_22_CC_INSIDE_CLANKER, 'cc-inside-clanker', 'Inside Clanker', C.LEVEL_3_CLANKERS_CAVERN),
    place(C.MAP_23_CC_GOLDFEATHER_ROOM, 'cc-goldfeather-room', 'Gold Feather Room', C.LEVEL_3_CLANKERS_CAVERN),
    place(C.MAP_24_MMM_TUMBLARS_SHED, 'mmm-tumblars-shed', "Tumblar's Shed", C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_25_MMM_WELL, 'mmm-well', 'Well', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_26_MMM_NAPPERS_ROOM, 'mmm-nappers-room', "Napper's Room", C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_28_MMM_EGG_ROOM, 'mmm-egg-room', 'Egg Room', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_29_MMM_NOTE_ROOM, 'mmm-note-room', 'Note Room', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_2A_MMM_FEATHER_ROOM, 'mmm-feather-room', 'Feather Room', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_2B_MMM_SECRET_CHURCH_ROOM, 'mmm-secret-church-room', 'Secret Church Room', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_2C_MMM_BATHROOM, 'mmm-bathroom', 'Bathroom', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_2D_MMM_BEDROOM, 'mmm-bedroom', 'Bedroom', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_2E_MMM_HONEYCOMB_ROOM, 'mmm-honeycomb-room', 'Honeycomb Room', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_2F_MMM_WATERDRAIN_BARREL, 'mmm-waterdrain-barrel', 'Water Drain Barrel', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_30_MMM_MUMBOS_SKULL, 'mmm-mumbos-skull', "Mumbo's Skull", C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_8D_MMM_INSIDE_LOGGO, 'mmm-inside-loggo', 'Inside Loggo', C.LEVEL_A_MAD_MONSTER_MANSION),
    place(C.MAP_31_RBB_RUSTY_BUCKET_BAY, 'rbb-rusty-bucket-bay', 'Rusty Bucket Bay', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_8B_RBB_ANCHOR_ROOM, 'rbb-anchor-room', 'Anchor Room', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_34_RBB_ENGINE_ROOM, 'rbb-engine-room', 'Engine Room', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_35_RBB_WAREHOUSE, 'rbb-warehouse', 'Warehouse', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_36_RBB_BOATHOUSE, 'rbb-boathouse', 'Boathouse', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_37_RBB_CONTAINER_1, 'rbb-container-1', 'Container 1', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_38_RBB_CONTAINER_3, 'rbb-container-3', 'Container 3', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_39_RBB_CREW_CABIN, 'rbb-crew-cabin', 'Crew Cabin', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_3A_RBB_BOSS_BOOM_BOX, 'rbb-boss-boom-box', 'Boss Boom Box', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_3B_RBB_STORAGE_ROOM, 'rbb-storage-room', 'Storage Room', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_3C_RBB_KITCHEN, 'rbb-kitchen', 'Kitchen', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_3D_RBB_NAVIGATION_ROOM, 'rbb-navigation-room', 'Navigation Room', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_3E_RBB_CONTAINER_2, 'rbb-container-2', 'Container 2', C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_3F_RBB_CAPTAINS_CABIN, 'rbb-captains-cabin', "Captain's Cabin", C.LEVEL_9_RUSTY_BUCKET_BAY),
    place(C.MAP_40_CCW_HUB, 'ccw-hub', 'Click Clock Wood', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_43_CCW_SPRING, 'ccw-spring', 'Click Clock Wood (Spring)', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_44_CCW_SUMMER, 'ccw-summer', 'Click Clock Wood (Summer)', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_45_CCW_AUTUMN, 'ccw-autumn', 'Click Clock Wood (Autumn)', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_46_CCW_WINTER, 'ccw-winter', 'Click Clock Wood (Winter)', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_47_BGS_MUMBOS_SKULL, 'bgs-mumbos-skull', "Mumbo's Skull", C.LEVEL_4_BUBBLEGLOOP_SWAMP),
    place(C.MAP_4A_CCW_SPRING_MUMBOS_SKULL, 'ccw-spring-mumbos-skull', "Spring Mumbo's Skull", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_4B_CCW_SUMMER_MUMBOS_SKULL, 'ccw-summer-mumbos-skull', "Summer Mumbo's Skull", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_4C_CCW_AUTUMN_MUMBOS_SKULL, 'ccw-autumn-mumbos-skull', "Autumn Mumbo's Skull", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_4D_CCW_WINTER_MUMBOS_SKULL, 'ccw-winter-mumbos-skull', "Winter Mumbo's Skull", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_53_FP_CHRISTMAS_TREE, 'fp-christmas-tree', 'Christmas Tree', C.LEVEL_5_FREEZEEZY_PEAK),
    place(C.MAP_41_FP_BOGGYS_IGLOO, 'fp-boggys-igloo', "Boggy's Igloo", C.LEVEL_5_FREEZEEZY_PEAK),
    place(C.MAP_27_FP_FREEZEEZY_PEAK, 'fp-freezeezy-peak', 'Freezeezy Peak', C.LEVEL_5_FREEZEEZY_PEAK),
    place(C.MAP_48_FP_MUMBOS_SKULL, 'fp-mumbos-skull', "Mumbo's Skull", C.LEVEL_5_FREEZEEZY_PEAK),
    place(C.MAP_5A_CCW_SUMMER_ZUBBA_HIVE, 'ccw-summer-zubba-hive', 'Summer Zubba Hive', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_5B_CCW_SPRING_ZUBBA_HIVE, 'ccw-spring-zubba-hive', 'Spring Zubba Hive', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_5C_CCW_AUTUMN_ZUBBA_HIVE, 'ccw-autumn-zubba-hive', 'Autumn Zubba Hive', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_5E_CCW_SPRING_NABNUTS_HOUSE, 'ccw-spring-nabnuts-house', "Spring Nabnut's House", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_5F_CCW_SUMMER_NABNUTS_HOUSE, 'ccw-summer-nabnuts-house', "Summer Nabnut's House", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_60_CCW_AUTUMN_NABNUTS_HOUSE, 'ccw-autumn-nabnuts-house', "Autumn Nabnut's House", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_61_CCW_WINTER_NABNUTS_HOUSE, 'ccw-winter-nabnuts-house', "Winter Nabnut's House", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_62_CCW_WINTER_HONEYCOMB_ROOM, 'ccw-winter-honeycomb-room', 'Winter Honeycomb Room', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_63_CCW_AUTUMN_NABNUTS_WATER_SUPPLY, 'ccw-autumn-nabnuts-water-supply', "Autumn Nabnut's Water Supply", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_64_CCW_WINTER_NABNUTS_WATER_SUPPLY, 'ccw-winter-nabnuts-water-supply', "Winter Nabnut's Water Supply", C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_65_CCW_SPRING_WHIPCRACK_ROOM, 'ccw-spring-whipcrack-room', 'Spring Whipcrack Room', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_66_CCW_SUMMER_WHIPCRACK_ROOM, 'ccw-summer-whipcrack-room', 'Summer Whipcrack Room', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_67_CCW_AUTUMN_WHIPCRACK_ROOM, 'ccw-autumn-whipcrack-room', 'Autumn Whipcrack Room', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_68_CCW_WINTER_WHIPCRACK_ROOM, 'ccw-winter-whipcrack-room', 'Winter Whipcrack Room', C.LEVEL_8_CLICK_CLOCK_WOOD),
    place(C.MAP_69_GL_MM_LOBBY, 'gl-mm-lobby', "Mumbo's Mountain Lobby", C.LEVEL_6_LAIR),
    place(C.MAP_6A_GL_TTC_AND_CC_PUZZLE, 'gl-ttc-and-cc-puzzle', "Treasure Trove Cove and Clanker's Cavern Puzzle", C.LEVEL_6_LAIR),
    place(C.MAP_6B_GL_180_NOTE_DOOR, 'gl-180-note-door', '180 Note Door', C.LEVEL_6_LAIR),
    place(C.MAP_6C_GL_RED_CAULDRON_ROOM, 'gl-red-cauldron-room', 'Red Cauldron Room', C.LEVEL_6_LAIR),
    place(C.MAP_6D_GL_TTC_LOBBY, 'gl-ttc-lobby', 'Treasure Trove Cove Lobby', C.LEVEL_6_LAIR),
    place(C.MAP_70_GL_CC_LOBBY, 'gl-cc-lobby', "Clanker's Cavern Lobby", C.LEVEL_6_LAIR),
    place(C.MAP_71_GL_STATUE_ROOM, 'gl-statue-room', 'Statue Room', C.LEVEL_6_LAIR),
    place(C.MAP_72_GL_BGS_LOBBY, 'gl-bgs-lobby', 'Bubblegloop Swamp Lobby', C.LEVEL_6_LAIR),
    place(C.MAP_6E_GL_GV_LOBBY, 'gl-gv-lobby', "Gobi's Valley Lobby", C.LEVEL_6_LAIR),
    place(C.MAP_6F_GL_FP_LOBBY, 'gl-fp-lobby', 'Freezeezy Peak Lobby', C.LEVEL_6_LAIR),
    place(C.MAP_74_GL_GV_PUZZLE, 'gl-gv-puzzle', "Gobi's Valley Puzzle", C.LEVEL_6_LAIR),
    place(C.MAP_75_GL_MMM_LOBBY, 'gl-mmm-lobby', 'Mad Monster Mansion Lobby', C.LEVEL_6_LAIR),
    place(C.MAP_7A_GL_CRYPT, 'gl-crypt', 'Crypt', C.LEVEL_6_LAIR),
    place(C.MAP_76_GL_640_NOTE_DOOR, 'gl-640-note-door', '640 Note Door', C.LEVEL_6_LAIR),
    place(C.MAP_77_GL_RBB_LOBBY, 'gl-rbb-lobby', 'Rusty Bucket Bay Lobby', C.LEVEL_6_LAIR),
    place(C.MAP_78_GL_RBB_AND_MMM_PUZZLE, 'gl-rbb-and-mmm-puzzle', 'Rusty Bucket Bay and Mad Monster Mansion Puzzle', C.LEVEL_6_LAIR),
    place(C.MAP_79_GL_CCW_LOBBY, 'gl-ccw-lobby', 'Click Clock Wood Lobby', C.LEVEL_6_LAIR),
    place(C.MAP_80_GL_FF_ENTRANCE, 'gl-ff-entrance', 'Furnace Fun Entrance', C.LEVEL_6_LAIR),
    place(C.MAP_8E_GL_FURNACE_FUN, 'gl-furnace-fun', 'Furnace Fun', C.LEVEL_6_LAIR),
    place(C.MAP_93_GL_DINGPOT, 'gl-dingpot', "Dingpot's room", C.LEVEL_6_LAIR),
    place(C.MAP_90_GL_BATTLEMENTS, 'gl-battlements', 'Battlements (Gruntilda)', C.LEVEL_C_BOSS),
    place(C.MAP_7F_FP_WOZZAS_CAVE, 'fp-wozzas-cave', "Wozza's Cave", C.LEVEL_5_FREEZEEZY_PEAK),
    place(C.MAP_8C_SM_BANJOS_HOUSE, 'sm-banjos-house', "Banjo's House", C.LEVEL_B_SPIRAL_MOUNTAIN),
    place(C.MAP_91_FILE_SELECT, 'file-select', 'File select', C.LEVEL_B_SPIRAL_MOUNTAIN),
];

export const placeByMapId = (mapId: number) => BK_PLACES.find(p => p.mapId === mapId);

/** The places a player is reported in: cutscene maps read as `cutscene`, file select as `menus`. */
export const BK_LOCATIONS = BK_PLACES.filter(p => p.level !== C.LEVEL_D_CUTSCENE && p.mapId !== C.MAP_91_FILE_SELECT);

/** The levels, by level_e, with the slug their missions and counters use. */
export const BK_LEVELS: ReadonlyArray<{ id: number; slug: string; name: string }> = [
    { id: C.LEVEL_B_SPIRAL_MOUNTAIN, slug: 'sm', name: 'Spiral Mountain' },
    { id: C.LEVEL_6_LAIR, slug: 'lair', name: "Gruntilda's Lair" },
    { id: C.LEVEL_1_MUMBOS_MOUNTAIN, slug: 'mm', name: "Mumbo's Mountain" },
    { id: C.LEVEL_2_TREASURE_TROVE_COVE, slug: 'ttc', name: 'Treasure Trove Cove' },
    { id: C.LEVEL_3_CLANKERS_CAVERN, slug: 'cc', name: "Clanker's Cavern" },
    { id: C.LEVEL_4_BUBBLEGLOOP_SWAMP, slug: 'bgs', name: 'Bubblegloop Swamp' },
    { id: C.LEVEL_5_FREEZEEZY_PEAK, slug: 'fp', name: 'Freezeezy Peak' },
    { id: C.LEVEL_7_GOBIS_VALLEY, slug: 'gv', name: "Gobi's Valley" },
    { id: C.LEVEL_A_MAD_MONSTER_MANSION, slug: 'mmm', name: 'Mad Monster Mansion' },
    { id: C.LEVEL_9_RUSTY_BUCKET_BAY, slug: 'rbb', name: 'Rusty Bucket Bay' },
    { id: C.LEVEL_8_CLICK_CLOCK_WOOD, slug: 'ccw', name: 'Click Clock Wood' },
    { id: C.LEVEL_C_BOSS, slug: 'boss', name: 'The final battle' },
    { id: C.LEVEL_D_CUTSCENE, slug: 'cutscene', name: 'Cutscenes' },
];

export function getLevel(id: number) {
    const level = BK_LEVELS.find(l => l.id === id);
    if (!level) throw new Error(`Banjo-Kazooie level ${id} is not a level`);
    return level;
}

/** The nine worlds with notes, jiggies and a Jinjo set (the note scores' levels, code_BEF20.c). */
export const NOTE_LEVELS = BK_LEVELS.filter(l => l.id >= C.LEVEL_1_MUMBOS_MOUNTAIN && l.id <= C.LEVEL_A_MAD_MONSTER_MANSION && l.id !== C.LEVEL_6_LAIR);

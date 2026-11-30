/*
 * Addresses from the hm64 decompilation (commit 9824b88), by
 * gameslate-plugin addresses hm64-addresses.json:
 * - symbols from config/us/symbol_addrs.txt;
 * - offsets, sizes and constants from a probe of common.h, mainLoop.h, game/player.h, game/npc.h, game/cutscenes.h, game/time.h, game/weather.h, assetIndices/cutscenes.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -D_LANGUAGE_C -DF3DEX_GBI_2 -D_MIPS_SZLONG=32 -DVERSION_US -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    mainLoopCallbackCurrentIndex: 0x8020564a,
    gPlayer: 0x80189060,
    gMaximumStamina: 0x8020563f,
    gYear: 0x801f6f30,
    gSeason: 0x80182db1,
    gDayOfMonth: 0x80158260,
    gDayOfWeek: 0x801fad90,
    gHour: 0x801fb5ca,
    gMinutes: 0x8017027f,
    gGold: 0x801fd60c,
    gWeather: 0x802373a9,
    gBaseMapIndex: 0x80170458,
    npcAffection: 0x801c3f90,
    gCutsceneFlags: 0x8016fe00,
    gCutsceneIndex: 0x801c3b66,
} as const;

export const OFFSETS = {
    "Player.currentStamina": 0x0,
    "Player.currentTool": 0x1d,
    "Player.toolLevels": 0x1f,
    "Player.heldItem": 0x2c,
    "Player.coordinates": 0x48,
    "Player.direction": 0x6d,
} as const;

export const SIZES = {
    Player: 0x78,
} as const;

export const CONSTANTS = {
    MAIN_GAME: 1,
    MAP_LOAD: 2,
    OVERLAY_SCREEN_LOAD: 7,
    ROTATING: 8,
    DREAM_CUTSCENES: 3,
    LEVEL_LOAD: 5,
    EXIT_LEVEL: 6,
    DIALOGUE: 9,
    MESSAGE_BOX: 10,
    END_CUTSCENE: 11,
    DIALOGUE_SELECTION: 12,
    END_OF_DAY_1: 13,
    END_OF_FESTIVAL_DAY_2: 17,
    TV: 18,
    SHOP_DIALOGUE: 19,
    PAUSE_SCREEN_LOAD: 20,
    LOTTERY_LOAD: 34,
    PAUSE_SCREEN: 35,
    LOTTERY: 49,
    TITLE_SCREEN: 50,
    NAMING_SCREEN: 52,
    SELECT_GAME: 53,
    FARM_RANKING_SCREEN: 54,
    CUTSCENE_ACTIVE: 1,
    CUTSCENE_DEMO_1: 1500,
    CUTSCENE_DEMO_3: 1503,
    CUTSCENE_HOW_TO_PLAY_INTRO: 1600,
    CUTSCENE_HOW_TO_PLAY_DOG: 1611,
    MAX_NPCS: 48,
    MAX_STAMINA: 250,
    SPRING: 1,
    SUMMER: 2,
    AUTUMN: 3,
    WINTER: 4,
    SUNNY: 1,
    RAIN: 2,
    SNOW: 3,
    TYPHOON: 5,
    MARIA: 0,
    POPURI: 1,
    ELLI: 2,
    ANN: 3,
    KAREN: 4,
    CUTSCENE_FUNERAL: 1450,
    CUTSCENE_FUNERAL_EPILOGUE: 1452,
    CUTSCENE_OPENING_LOGOS: 1456,
} as const;

/*
 * Addresses from the puzzleleague64 decompilation (commit cd3d731), by
 * gameslate-plugin addresses ppl-addresses.json:
 * - symbols from config/usa/symbol_addrs/symbol_addrs_main.txt;
 * - offsets, sizes and constants from a probe of the_game.h, main_variables.h, unknown_structs.h, game_status.h, dimension.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -fsigned-char -DVERSION_USA=1 -D_LANGUAGE_C -DF3DEX_GBI -D_MIPS_SZLONG=32 -D__USE_ISOC99 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gMain: 0x800be348,
    gDemo: 0x8019cec0,
    gWorld: 0x8019cf98,
    gTheGame: 0x8019d170,
    gGameStatus: 0x801ab8e0,
    geTypeMenu: 0x8018a84c,
} as const;

export const OFFSETS = {
    "Game.tetrisWell": 0x0,
    "Game.totalPlayer": 0x9c08,
    "Game.dimension": 0x9c0c,
    "Game.hour": 0x9c14,
    "Game.minute": 0x9c18,
    "Game.second": 0x9c1c,
    "Game.menu": 0x9c28,
    "menu_t.game": 0x0,
    "menu_t.stage": 0x4,
    "menu_t.speed": 0x8,
    "tetWell.score": 0x43ac,
    "tetWell.menu": 0x4420,
    "tetWell.state": 0x43c8,
    "state_t.currLevel": 0x18,
} as const;

export const SIZES = {
    tetWell: 0x4430,
    menu_t: 0x10,
    Game: 0xda28,
} as const;

export const CONSTANTS = {
    GAME_BUFFER_LEN: 2,
    GAME_PLAYER_COUNT: 8,
    GMAIN_TITLE: 500,
    GMAIN_MIMIC: 833,
    GMAIN_TUTORIAL: 844,
    GMAIN_STAGE_CLEAR_INTRO: 855,
    GMAIN_BONUS: 877,
    GMAIN_EDITOR: 888,
    GMAIN_STORY: 899,
    GMAIN_14D: 333,
    GMAIN_258: 600,
    GMAIN_28A: 650,
    GMAIN_2BC: 700,
    GMAIN_384: 900,
    GMAIN_387: 903,
    GMAIN_388: 904,
    GMAIN_38E: 910,
    GMAIN_395: 917,
    GAME_STATUS_FLAG_80: 128,
    DIMENSION_2D: 1,
    DIMENSION_3D: 2,
} as const;

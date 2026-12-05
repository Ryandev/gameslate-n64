/*
 * Addresses from the drmario64 decompilation (commit b552609), by
 * gameslate-plugin addresses dm64-addresses.json:
 * - symbols from config/us/symbol_addrs/symbol_addrs_main_segment.txt;
 * - offsets, sizes and constants from a probe of ultra64.h, main.h, main1x.h, dm_game_main.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -D_LANGUAGE_C -D_MIPS_SZLONG=32 -DVERSION_US -DBUILD_VERSION=VERSION_I -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    main_no: 0x800ebcf0,
    evs_gamesel: 0x800efcd0,
    evs_gamemode: 0x801236f0,
    game_state_data: 0x80123700,
    evs_story_no: 0x80088409,
    evs_story_level: 0x8008840a,
    evs_story_flg: 0x80088408,
    evs_playcnt: 0x80088403,
} as const;

export const OFFSETS = {
    "struct_game_state_data.game_score": 0x0,
    "struct_game_state_data.mode_now": 0xc,
    "struct_game_state_data.virus_number": 0x25,
    "struct_game_state_data.virus_level": 0x26,
    "struct_game_state_data.cap_def_speed": 0x2c,
    "struct_game_state_data.flg_game_over": 0x49,
    "struct_game_state_data.cnd_static": 0x20,
    "struct_game_state_data.player_type": 0x4c,
} as const;

export const SIZES = {
    struct_game_state_data: 0x3c4,
    enum_main_no: 0x4,
    enum_evs_gamesel: 0x4,
    enum_evs_gamemode: 0x4,
} as const;

export const CONSTANTS = {
    MAIN_GAME: 5,
    MAIN_MENU: 6,
    MAIN_TITLE: 3,
    MAIN_STORY: 2,
    MAIN_MANUAL: 4,
    MAIN_TECHMES: 7,
    MAIN_11: 0,
    MAIN_12: 1,
    GSL_1PLAY: 0,
    GSL_1DEMO: 4,
    GSL_4DEMO: 6,
    GMD_NORMAL: 0,
    GMD_FLASH: 1,
    GMD_TaiQ: 2,
    GMD_TIME_ATTACK: 3,
    dm_mode_stage_clear: 10,
    dm_mode_game_over: 11,
    dm_mode_pause: 23,
    dm_mode_pause_retry: 24,
    dm_cnd_win: 5,
    dm_cnd_lose: 8,
    MAX_PLAYERS: 4,
    PLAYERTYPE_0: 0,
    PLAYERTYPE_1: 1,
    dm_cnd_clear_wait: 19,
    dm_cnd_gover_wait: 21,
    dm_cnd_retire_wait: 23,
    dm_cnd_null: 0,
    dm_cnd_wait: 1,
    dm_cnd_pause: 13,
    dm_cnd_draw: 11,
    dm_cnd_game_over: 4,
    dm_cnd_clear_result: 20,
    dm_cnd_gover_result: 22,
    dm_cnd_retire_result: 24,
} as const;

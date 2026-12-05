/*
 * Addresses from the triage-pokestadium decompilation (commit 6995f32), by
 * gameslate-plugin addresses pokestadium-addresses.json:
 * - symbols from build/pokestadium-us.map;
 * - offsets, sizes and constants from a probe of variables.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -fsigned-char -D_LANGUAGE_C -D_FINALROM -DF3DEX_GBI_2 -DTARGET_N64 -D_MIPS_SZLONG=32 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gCurrentGameState: 0x80075668,
} as const;

export const OFFSETS = {
} as const;

export const SIZES = {
} as const;

export const CONSTANTS = {
    STATE_N64_LOGO_INTRO: 1,
    STATE_TITLE_SCREEN: 2,
    STATE_N64DD_BOOT_UNUSED: 3,
    STATE_MENU_SELECT: 4,
    STATE_AREA_SELECT: 16,
    STATE_GALLERY: 17,
    STATE_EVENT_BATTLE: 18,
    STATE_OPTIONS: 19,
    STATE_FAST_N64_LOGO: 64,
    STATE_STADIUM_MENU: 32,
    STATE_FREE_BATTLE: 33,
    STATE_VS_MEWTWO: 34,
    STATE_KIDS_CLUB: 35,
    STATE_VICTORY_PALACE: 36,
    STATE_POKEMON_LAB: 37,
    STATE_GB_TOWER: 38,
    STATE_GYM_LEADER_CASTLE: 39,
    STATE_BATTLE_NOW_1P: 40,
    STATE_BATTLE_NOW_2P: 41,
    STATE_BATTLE_FROM_EVENT: 42,
    STATE_STUBBED_DEBUG: 128,
    STATE_FAST_BATTLE: 129,
    STATE_KIDS_CLUB_TITLE: 130,
} as const;

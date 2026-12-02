/*
 * Addresses from the quest64 decompilation (commit d964ce0), by
 * gameslate-plugin addresses q64-addresses.json:
 * - symbols from symbol_addrs.txt;
 * - offsets, sizes and constants from a probe of common.h, 33D0.h, map_ids.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -D_LANGUAGE_C -D_MIPS_SZLONG=32 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gGameMode: 0x8007b2e0,
    gGameState: 0x8007b2e4,
    gPlayerMainData: 0x8007ba80,
    gPlayerData1: 0x8007bacc,
    gCurrentMap: 0x80084eec,
    gCurrentSubmap: 0x80084ef0,
    gCurrentDay: 0x800859e0,
} as const;

export const OFFSETS = {
    "PlayerMainData.currHP": 0x4,
    "PlayerMainData.maxHP": 0x6,
    "PlayerMainData.currMP": 0x8,
    "PlayerMainData.maxMP": 0xa,
    "PlayerMainData.agi": 0xc,
    "PlayerMainData.def": 0xe,
    "PlayerMainData.exp": 0x10,
    "PlayerMainData.elements": 0x24,
    "PlayerPosData.posrot": 0x0,
} as const;

export const SIZES = {
    PlayerMainData: 0x4c,
} as const;

export const CONSTANTS = {
    MAP_MONASTERY: 13,
    MAP_NEPTY: 35,
    SUBMAP_ABBOTS_CHAMBER: 17,
} as const;

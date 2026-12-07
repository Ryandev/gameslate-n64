/*
 * Addresses from the triage-pokestadium decompilation (commit 6995f32), by
 * gameslate-plugin addresses pokestadium-addresses.json:
 * - symbols from build/pokestadium-us.map;
 * - offsets, sizes and constants from a probe of variables.h, src/memmap.h, src/29BA0.h,
 *   with struct MemoryMap lifted from src/memmap.c,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -fsigned-char -D_LANGUAGE_C -D_FINALROM -DF3DEX_GBI_2 -DTARGET_N64 -D_MIPS_SZLONG=32 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gCurrentGameState: 0x80075668,
    gFragments: 0x800a58f0,
    D_800AE540: 0x800ae540,
    D_8438E7A0: 0x8438e7a0,
} as const;

export const OFFSETS = {
    "struct MemoryMap.vaddr": 0x0,
    "Fragment.magic": 0x8,
    "unk_D_800AE540.unk_0004": 0x4,
    "unk_D_800AE540.unk_1194": 0x1194,
    "unk_D_800AE540_0004.unk_002": 0x2,
    "unk_D_800AE540_0004.unk_01C": 0x1c,
    "unk_D_800AE540_1194.unk_04": 0x4,
    "unk_D_800AE540_1194.unk_08": 0x8,
    "unk_func_80026268_arg0.unk_00.unk_00": 0x0,
    "unk_func_80026268_arg0.unk_02": 0x2,
    "unk_func_80026268_arg0.unk_24": 0x24,
    "unk_func_80026268_arg0.unk_26": 0x26,
} as const;

export const SIZES = {
    "struct MemoryMap": 0x8,
    unk_D_800AE540: 0x11f8,
    unk_D_800AE540_0004: 0x21c,
    unk_D_800AE540_1194: 0x28,
    unk_func_80026268_arg0: 0x54,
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

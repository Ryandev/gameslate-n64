/*
 * Addresses from the bodyharvest-decomp decompilation (commit 6e67d4a), by
 * gameslate-plugin addresses bodyharvest-addresses.json:
 * - symbols from symbol_addrs.us.txt, undefined_syms.us.txt;
 * - offsets, sizes and constants from a probe of structs.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -fsigned-char -D_LANGUAGE_C -DF3DEX_GBI_2 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    currentLevel: 0x80047f90,
    gameplayMode: 0x80052adc,
    D_80052B34: 0x80052b34,
} as const;

export const OFFSETS = {
    "VehicleInstance.typeIndex": 0x1a,
    "VehicleInstance.hitPoints": 0x1c,
} as const;

export const SIZES = {
    VehicleInstance: 0x5c,
} as const;

export const CONSTANTS = {
    GAMEPLAY_MODE_LEVEL_MAP: 0,
    GAMEPLAY_MODE_NORMAL: 1,
    GAMEPLAY_MODE_PAUSE_MENU: 2,
    GAMEPLAY_MODE_LEVEL_START_CUTSCENE: 3,
    GAMEPLAY_MODE_SAVE_BEACON: 4,
    GAMEPLAY_MODE_UNK5: 5,
    GAMEPLAY_MODE_INSIDE: 6,
    GAMEPLAY_MODE_LOADING_LEVEL: 7,
    GAMEPLAY_MODE_UNK8: 8,
    GAMEPLAY_MODE_DIALOGUE: 9,
    GAMEPLAY_MODE_END_OF_LEVEL: 10,
    GAMEPLAY_MODE_UNKB: 11,
    GAMEPLAY_MODE_LEVEL_ENDING: 12,
    GAMEPLAY_MODE_FRONTEND: 13,
    GAMEPLAY_MODE_UNKE: 14,
    GAMEPLAY_MODE_LEVEL_ENDED: 15,
    GAMEPLAY_MODE_INVENTORY: 16,
    LEVEL_GREECE: 1,
    LEVEL_JAVA: 2,
    LEVEL_AMERICA: 3,
    LEVEL_SIBERIA: 4,
    LEVEL_COMET: 5,
    VEHICLE_TYPE_ON_FOOT: 0,
} as const;

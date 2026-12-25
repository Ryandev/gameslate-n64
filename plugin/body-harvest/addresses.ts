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
    alienInstances: 0x80048198,
    alienTypes: 0x80256680,
    waterLevel: 0x80222a70,
    D_8004D150: 0x8004d150,
    missionCompleteSet: 0x8004d154,
    missionFailSet: 0x8004d158,
    weaponSlots: 0x80048138,
} as const;

export const OFFSETS = {
    "VehicleInstance.typeIndex": 0x1a,
    "VehicleInstance.hitPoints": 0x1c,
    "VehicleInstance.unk0": 0x0,
    "VehicleInstance.unk2": 0x2,
    "VehicleInstance.unk4": 0x4,
    "VehicleInstance.unkE": 0xe,
    "VehicleInstance.flags": 0x20,
    "VehicleInstance.fuel": 0x3c,
    "AlienInstance.unk0": 0x0,
    "AlienInstance.unk2": 0x2,
    "AlienInstance.unk4": 0x4,
    "AlienInstance.typeIndex": 0x1a,
    "AlienInstance.hitPoints": 0x1c,
    "AlienInstance.flags": 0x20,
    "AlienType.unk3A": 0x3a,
} as const;

export const SIZES = {
    VehicleInstance: 0x5c,
    AlienInstance: 0x50,
    AlienType: 0x68,
    TerrainCell: 0x2,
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
    ALIEN_TYPE_NOTHING: 0,
    ALIEN_TYPE_HUMAN: 1,
    ALIEN_TYPE_HCU: 2,
    ALIEN_TYPE_BLACK_ADAM: 18,
    ALIEN_TYPE_HARVESTER: 25,
    ALIEN_TYPE_PROCESSOR: 26,
    ALIEN_TYPE_BOSS: 27,
    ALIEN_FLAG_DEAD: 1048576,
    VEHICLE_FLAG_AIRBORNE: 2,
} as const;

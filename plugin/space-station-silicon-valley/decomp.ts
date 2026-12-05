/*
 * Addresses from the sssv decompilation (commit d2690ef), by
 * gameslate-plugin addresses sssv-addresses.json:
 * - symbols from symbol_addrs.us.txt;
 * - offsets, sizes and constants from a probe of ultra64.h, common.h, animals.h, levels.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -fsigned-char -D_LANGUAGE_C -D_FINALROM -DF3DEX_GBI -DWIN32 -DSSSV -DNDEBUG -DVERSION_US -D_MIPS_SZLONG=32 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gGameState: 0x803f2d30,
    gAnimalState: 0x801d9ed8,
    gCurrentAnimalIndex: 0x803d5534,
    gNumAnimalsInLevel: 0x803d553e,
    D_803F2D50: 0x803f2d50,
    D_80204280: 0x80204280,
} as const;

export const OFFSETS = {
    "GameState.score": 0x0,
    "GameState.level": 0x8,
    "struct050.animals": 0x3eb0,
    "Animal2.unk0": 0x0,
    "Animal2.animal": 0x4,
    "Animal.position": 0x4,
    "Animal.xVelocity": 0x1c,
    "Animal.zVelocity": 0x20,
    "Animal.yRotation": 0x2c,
    "Animal.Info.health": 0x14c,
    "Position.xPos": 0x0,
    "Position.zPos": 0x4,
    "Position.yPos": 0x8,
    "struct035.animalType": 0x9c,
    "LevelConfig.ready": 0xdc,
    "Animal.movementMode": 0x366,
} as const;

export const SIZES = {
    GameState: 0x20,
    struct050: 0xffe0,
    Animal2: 0x8,
    Position: 0xc,
} as const;

export const CONSTANTS = {
    BIG_CELEBRATION_PARADE: 31,
    END_CREDITS: 35,
    DMA_INTRO: 36,
    EVO_MICROCHIP: 61,
    EVO_TRANSFER: 62,
    EVO: 63,
    EVO_SHELLSUIT: 67,
    MOVEMENT_MODE_DEACTIVATED: 5,
    MOVEMENT_MODE_DELETED: 6,
} as const;

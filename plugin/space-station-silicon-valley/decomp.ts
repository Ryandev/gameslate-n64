/*
 * Addresses from the sssv decompilation (commit d2690ef), by
 * gameslate-plugin addresses sssv-addresses.json:
 * - symbols from symbol_addrs.us.txt;
 * - offsets, sizes and constants from a probe of ultra64.h, common.h, animals.h, levels.h, objects.h,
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
    gTasksCompleted: 0x803e4d2c,
    gPlayerEeprom: 0x8023f260,
    D_801E9EB8: 0x801e9eb8,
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
    "GameState.powercells": 0xc,
    "Objects.unk0": 0x0,
    "Objects.objects": 0x4,
    "Entity.waypointStartXPos": 0x17e,
    "Entity.waypointStartZPos": 0x180,
    "Entity.unk16C": 0x16c,
    "Entity.unk26C": 0x26c,
    "PlayerEeprom.level": 0x4,
    "PlayerEeprom.speciesSeen": 0x28,
    "PlayerEeprom.evoPartsCollected": 0x3b,
    "struct090.id": 0x0,
    "struct090.x": 0x2,
    "struct090.z": 0x4,
    "struct090.y": 0x6,
} as const;

export const SIZES = {
    GameState: 0x20,
    struct050: 0xffe0,
    Animal2: 0x8,
    Position: 0xc,
    Entity: 0x270,
    Objects: 0x1a118,
    PlayerEeprom: 0x40,
    ObjectData: 0x9c,
    struct090: 0x16,
    Progress: 0x1,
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
    MAX_OBJECTS: 169,
    AID_MAX_ANIMALS: 68,
    OBJECT_POWERCELL_2: 34,
    OBJECT_ENTRANCE_TELEPORTER: 55,
    OBJECT_EXIT_TELEPORTER: 56,
    GIVE_A_DOG_A_BONUS: 10,
    WALRACE_64: 17,
    EVOS_ESCAPE: 23,
    PUNCHUP_PYRAMID: 30,
    EVO_TORSO: 1,
    EVO_HEAD: 2,
    EVO_ARMS: 4,
    EVO_LEGS: 8,
} as const;

/*
 * Addresses from the quest64 decompilation (commit d964ce0), by
 * gameslate-plugin addresses q64-addresses.json:
 * - symbols from symbol_addrs.txt;
 * - offsets, sizes and constants from a probe of common.h, 33D0.h, 1D160.h, monsters.h, map_ids.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -D_LANGUAGE_C -D_MIPS_SZLONG=32 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gGameMode: 0x8007b2e0,
    gGameState: 0x8007b2e4,
    gPlayerMainData: 0x8007ba80,
    gPlayerData1: 0x8007bacc,
    gNextMap: 0x80084ee4,
    gNextSubmap: 0x80084ee8,
    gCurrentDay: 0x800859e0,
    gNPCData: 0x8007bd30,
    gInventory: 0x8008cf78,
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
    "PlayerMainData.spiritLevel": 0x34,
    "PlayerPosData.posrot": 0x0,
    "PlayerPosData.posrot.rot.y": 0x10,
    "EnemyAction.currHP": 0xa,
    "EnemyAction.monBaseData": 0x20,
    "EnemyAction.battleData": 0x24,
    "MonsterBaseData.maxHP": 0x6,
    "MonsterBattleData.posrot": 0x0,
    "MonsterBattleData.monster_id": 0x50,
    "MapData.rom_start": 0x4,
    "MapData.rom_end": 0x8,
    "MapData.map_ram_ptr": 0xc,
    "MapData.submap_data": 0x18,
    "MapData.unk2C": 0x2c,
    "MapData.num_submaps": 0x40,
    "unkSubmapData.unk4": 0x4,
    "unkSubmapData.unk8": 0x8,
} as const;

export const SIZES = {
    PlayerMainData: 0x4c,
    EnemyAction: 0x128,
    MonsterBaseData: 0x38,
    MapData: 0x44,
    unkSubmapData: 0x18,
} as const;

export const CONSTANTS = {
    MAP_MONASTERY: 13,
    MAP_NEPTY: 35,
    SUBMAP_ABBOTS_CHAMBER: 17,
    INVENTORY_BYTES: 150,
} as const;

/*
 * Addresses from the triage-marioparty3 decompilation (commit 00e1059), by
 * gameslate-plugin addresses mp3-addresses.json:
 * - symbols from symbol_addrs.txt;
 * - offsets, sizes and constants from a probe of common.h, game/gamework_data.h, enums.h, game/board.h, game/data.h, decode.h, game/object.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -fsigned-char -D_LANGUAGE_C -DF3DEX_GBI_2 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    omovl: 0x800ce200,
    GwSystem: 0x800cd058,
    GwPlayer: 0x800d1108,
    gTotalSpaces: 0x80105210,
    GwStory: 0x800d0308,
} as const;

export const OFFSETS = {
    "GW_SYSTEM.playMode": 0x0,
    "GW_SYSTEM.current_board_index": 0x1,
    "GW_SYSTEM.total_turns": 0x2,
    "GW_SYSTEM.current_turn": 0x3,
    "GW_SYSTEM.current_star_spawn": 0x5,
    "GW_SYSTEM.star_spawn_indices": 0x6,
    "GW_SYSTEM.current_player_index": 0xf,
    "GW_SYSTEM.boardData": 0x3e,
    "GW_SYSTEM.bank_coins": 0x5c,
    "GW_PLAYER.chr": 0x3,
    "GW_PLAYER.stat": 0x4,
    "GW_PLAYER.coin": 0xa,
    "GW_PLAYER.star": 0xe,
    "GW_PLAYER.clink": 0xf,
    "GW_PLAYER.cidx": 0x10,
    "GW_PLAYER.rev": 0x17,
    "GW_PLAYER.itemNo": 0x18,
    "GW_PLAYER.player_obj": 0x24,
    "GW_PLAYER.gamePrize": 0x28,
    "GW_PLAYER.coinPrize": 0x2a,
    "GW_PLAYER.stats.prize.hatenaPrize": 0x2c,
    "GW_PLAYER.stats.partners.frontID": 0x34,
    "GW_PLAYER.stats.partners.backID": 0x35,
    "GW_PLAYER.stats.partners.frontHp": 0x2e,
    "GW_PLAYER.stats.partners.backHp": 0x2f,
    "GW_PLAYER.stats.partners.frontPower": 0x32,
    "GW_PLAYER.stats.partners.backPower": 0x33,
    "GW_PLAYER.stats.partners.frontCost": 0x30,
    "GW_PLAYER.stats.partners.backCost": 0x31,
    "SpaceData.space_type": 0x1,
    "SpaceData.coords": 0x8,
    "LinkData.chainIndicies": 0x0,
    "LinkData.spaces": 0x4,
    "Object.coords": 0xc,
    "GW_STORY.unk0": 0x0,
    "GW_STORY.unk1": 0x1,
    "GW_STORY.unk2": 0x2,
    "GW_STORY.unk3": 0x3,
    "GW_STORY.unkF": 0xf,
    "GW_STORY.unk10": 0x10,
    "GW_STORY.unk58": 0x58,
    "GW_STORY.unk5E": 0x5e,
} as const;

export const SIZES = {
    GW_PLAYER: 0x38,
    SpaceData: 0x24,
    LinkData: 0x8,
    Object: 0x48,
    GW_STORY: 0x74,
} as const;

export const CONSTANTS = {
    PLAYER_IS_CPU: 1,
    ITEM_NONE: -1,
    STAR_POSITIONS_TOTAL: 8,
    DECODE_LZ: 1,
    DIR_BOARD_DEFS: 19,
    PARTNER_NONE: -1,
    CPU_EASY: 0,
    CPU_NORMAL: 1,
    CPU_HARD: 2,
    CPU_VERY_HARD: 3,
} as const;

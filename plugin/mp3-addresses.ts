/*
 * Addresses from the triage-marioparty3 decompilation (commit 00e1059), by
 * gameslate-plugin addresses mp3-addresses.json:
 * - symbols from symbol_addrs.txt;
 * - offsets, sizes and constants from a probe of common.h, game/gamework_data.h, enums.h, game/board.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -fsigned-char -D_LANGUAGE_C -DF3DEX_GBI_2 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    omovl: 0x800ce200,
    GwSystem: 0x800cd058,
    GwPlayer: 0x800d1108,
} as const;

export const OFFSETS = {
    "GW_SYSTEM.playMode": 0x0,
    "GW_SYSTEM.current_board_index": 0x1,
    "GW_SYSTEM.total_turns": 0x2,
    "GW_SYSTEM.current_turn": 0x3,
    "GW_SYSTEM.current_player_index": 0xf,
    "GW_SYSTEM.bank_coins": 0x5c,
    "GW_PLAYER.chr": 0x3,
    "GW_PLAYER.stat": 0x4,
    "GW_PLAYER.coin": 0xa,
    "GW_PLAYER.star": 0xe,
    "GW_PLAYER.itemNo": 0x18,
    "GW_PLAYER.gamePrize": 0x28,
    "GW_PLAYER.coinPrize": 0x2a,
    "GW_PLAYER.stats.prize.hatenaPrize": 0x2c,
} as const;

export const SIZES = {
    GW_PLAYER: 0x38,
} as const;

export const CONSTANTS = {
    PLAYER_IS_CPU: 1,
    ITEM_NONE: -1,
} as const;

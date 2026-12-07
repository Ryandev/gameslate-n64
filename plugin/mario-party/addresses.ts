/*
 * Addresses from the marioparty decompilation (commit 26dca4f), by
 * gameslate-plugin addresses mp1-addresses.json:
 * - symbols from symbol_addrs.txt;
 * - offsets, sizes and constants from a probe of common.h, spaces.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -fsigned-char -D_LANGUAGE_C -DF3DEX_GBI_2 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    GwSystem: 0x800ed5c0,
    GwPlayer: 0x800f32b0,
    omovlhisidx: 0x800c597e,
    GwQuest: 0x800f37b8,
    spaceCnt: 0x800d8100,
} as const;

export const OFFSETS = {
    "GW_SYSTEM.curBoardIndex": 0x2,
    "GW_SYSTEM.maxTurns": 0x6,
    "GW_SYSTEM.currentTurn": 0x8,
    "GW_SYSTEM.curPlayerIndex": 0x1c,
    "GW_PLAYER.character": 0x4,
    "GW_PLAYER.flags": 0x6,
    "GW_PLAYER.coins": 0x8,
    "GW_PLAYER.stars": 0xc,
    "GW_PLAYER.cur_chain": 0xe,
    "GW_PLAYER.cur_space": 0x10,
    "GW_PLAYER.player_obj": 0x20,
    "GW_PLAYER.coins_total": 0x24,
    "GW_PLAYER.coins_max": 0x26,
    "GW_PLAYER.happening_count": 0x28,
    "GW_PLAYER.red_count": 0x29,
    "GW_PLAYER.blue_count": 0x2a,
    "GW_PLAYER.minigame_count": 0x2b,
    "GW_PLAYER.chance_count": 0x2c,
    "GW_PLAYER.mushroom_count": 0x2d,
    "GW_PLAYER.bowser_count": 0x2e,
    "Object.coords": 0xc,
    "Object.unk_18": 0x18,
    "BoardSpace.spaceType": 0x1,
    "GWQUEST.lifeNum": 0x3,
    "GWQUEST.coinNum": 0xc,
} as const;

export const SIZES = {
    GW_PLAYER: 0x30,
    GW_SYSTEM: 0x26,
    BoardSpace: 0x20,
    GWQUEST: 0xf,
} as const;

export const CONSTANTS = {
    M_MARIO: 0,
    M_DK: 5,
    NUM_OF_PLAYERS: 4,
} as const;

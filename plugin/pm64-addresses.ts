/*
 * Addresses from the papermario decompilation (commit 222af07), by
 * gameslate-plugin addresses pm64-addresses.json:
 * - symbols from ver/us/symbol_addrs.txt;
 * - offsets, sizes and constants from a probe of common.h, game_modes.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -D_LANGUAGE_C -DF3DEX_GBI_2 -D_MIPS_SZLONG=32 -DVERSION_US -DM2CTX -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gGameStatus: 0x80074024,
    gPlayerData: 0x8010f290,
    gPlayerStatus: 0x8010efc8,
    gCurrentSaveFile: 0x800dacc0,
    gMainGameMode: 0x80151700,
    state_step_startup: 0x80033568,
    state_step_logos: 0x800340a4,
    state_step_title_screen: 0x800370b4,
    state_step_file_select: 0x800354ec,
    state_step_exit_file_select: 0x80035b40,
    state_step_intro: 0x80036854,
    state_step_demo: 0x800380f4,
    state_step_enter_world: 0x80035eec,
    state_step_world: 0x80035d54,
    state_step_change_map: 0x8003617c,
    state_step_battle: 0x800338e4,
    state_step_end_battle: 0x80033bc0,
    state_step_pause: 0x8003497c,
    state_step_unpause: 0x80034c3c,
    state_step_game_over: 0x8003646c,
} as const;

export const OFFSETS = {
    "GameStatus.context": 0x70,
    "GameStatus.demoState": 0x71,
    "GameStatus.areaID": 0x86,
    "GameStatus.mapID": 0x8c,
    "PlayerData.curHP": 0x2,
    "PlayerData.curMaxHP": 0x3,
    "PlayerData.curFP": 0x5,
    "PlayerData.curMaxFP": 0x6,
    "PlayerData.maxBP": 0x8,
    "PlayerData.level": 0x9,
    "PlayerData.coins": 0xc,
    "PlayerData.starPieces": 0xf,
    "PlayerData.starPoints": 0x10,
    "PlayerData.curPartner": 0x12,
    "PlayerData.partners": 0x14,
    "PlayerData.keyItems": 0x74,
    "PlayerData.badges": 0xb4,
    "PlayerData.invItems": 0x1b4,
    "PlayerData.equippedBadges": 0x208,
    "PlayerData.bootsLevel": 0x0,
    "PlayerData.hammerLevel": 0x1,
    "PlayerData.maxStarPower": 0x28e,
    "PlayerData.starPower": 0x290,
    "PlayerStatus.pos": 0x28,
    "PlayerStatus.curYaw": 0x84,
    "SaveData.globalBytes": 0x10b0,
    "GameMode.step": 0x8,
} as const;

export const SIZES = {
    PlayerData: 0x428,
    PartnerData: 0x8,
    GameStatus: 0x178,
    PlayerStatus: 0x288,
    SaveData: 0x1380,
    GameMode: 0x18,
} as const;

export const CONSTANTS = {
    STORY_CH0_RETURNED_TO_TOAD_TOWN: -103,
    STORY_CH1_STAR_SPIRIT_RESCUED: -77,
    STORY_CH2_STAR_SPIRIT_RESCUED: -55,
    STORY_CH3_STAR_SPIRIT_RESCUED: -15,
    STORY_CH4_STAR_SPIRIT_RESCUED: 5,
    STORY_CH5_STAR_SPRIT_DEPARTED: 39,
    STORY_CH6_STAR_SPIRIT_RESCUED: 57,
    STORY_CH7_STAR_SPIRIT_RESCUED: 87,
    STORY_EPILOGUE: 96,
    PARTNER_GOOMBARIO: 1,
    PARTNER_KOOPER: 2,
    PARTNER_BOMBETTE: 3,
    PARTNER_PARAKARRY: 4,
    PARTNER_GOOMPA: 5,
    PARTNER_WATT: 6,
    PARTNER_SUSHIE: 7,
    PARTNER_LAKILESTER: 8,
    PARTNER_BOW: 9,
    PARTNER_GOOMBARIA: 10,
    PARTNER_TWINK: 11,
    CONTEXT_BATTLE: 1,
} as const;

/*
 * Addresses from the ssb64 decompilation (commit 572a747), by
 * gameslate-plugin addresses ssb64-addresses.json:
 * - symbols from symbols/symbols_us.txt;
 * - offsets, sizes and constants from a probe of ssb_types.h, sc/sctypes.h, ft/ftdef.h, gr/grdef.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -D_LANGUAGE_C -DF3DEX_GBI_2 -D_MIPS_SZLONG=32 -DNDEBUG -DN_MICRO -D_FINALROM -DREGION_US -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gSCManagerSceneData: 0x800a4ad0,
    gSCManagerBattleState: 0x800a50e8,
    gSCManager1PGameBattleState: 0x800a4b18,
    gSCManagerVSBattleState: 0x800a4ef8,
} as const;

export const OFFSETS = {
    "SCCommonData.scene_curr": 0x0,
    "SCCommonData.scene_prev": 0x1,
    "SCCommonData.player": 0x13,
    "SCCommonData.fkind": 0x14,
    "SCBattleState.gkind": 0x1,
    "SCBattleState.game_rules": 0x3,
    "SCBattleState.stocks": 0x7,
    "SCBattleState.game_status": 0x11,
    "SCBattleState.time_remain": 0x14,
    "SCBattleState.time_passed": 0x18,
    "SCBattleState.players": 0x20,
    "SCPlayerData.pkind": 0x2,
    "SCPlayerData.fkind": 0x3,
    "SCPlayerData.stock_count": 0xb,
    "SCPlayerData.falls": 0x10,
    "SCPlayerData.score": 0x14,
    "SCPlayerData.total_kos_players": 0x18,
    "SCPlayerData.stock_damage_all": 0x4c,
    "SCPlayerData.place": 0xd,
    "SCBattleState.time_limit": 0x6,
} as const;

export const SIZES = {
    SCCommonData: 0x48,
    SCBattleState: 0x1f0,
    SCPlayerData: 0x74,
} as const;

export const CONSTANTS = {
    nSCKindTitle: 1,
    nSCKindModeSelect: 7,
    nSCKindVSBattle: 22,
    nSCKind1PGame: 52,
    nSCKind1PBonusStage: 53,
    nSCKind1PTrainingMode: 54,
    nSCKindAutoDemo: 61,
    nSCKindStartup: 27,
    nSCKindOpeningRoom: 28,
    nSCKindOpeningNewcomers: 46,
    nSCKindExplain: 60,
    nSCKindEnding: 48,
    nSCKindStaffroll: 56,
    nSCKindCongra: 55,
    nSCKind1PIntro: 14,
    nSCKind1PChallenger: 13,
    nSCKind1PStageClear: 51,
    nSCKindUnknownMario: 23,
    nFTKindMario: 0,
    nFTKindPlayableEnd: 11,
    GMCOMMON_PLAYERS_MAX: 4,
    nFTKindBoss: 12,
    nFTKindMMario: 13,
    nFTKindNStart: 14,
    nFTKindNNess: 25,
    nFTKindGDonkey: 26,
    SCBATTLE_TIMELIMIT_INFINITE: 100,
} as const;

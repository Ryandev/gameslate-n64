/*
 * Addresses from the triage-Wave-Race-64 decompilation (commit 28f6c6a), by
 * gameslate-plugin addresses wr64-addresses.json:
 * - symbols from build/waverace64.us.rev1.map;
 * - offsets, sizes and constants from a probe of global.h, wr64dma.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -funsigned-char -D_LANGUAGE_C -DLANGUAGE_C -D_FINALROM -DTARGET_N64 -DVERSION_US=1 -D_MIPS_SZINT=32 -D_MIPS_SZLONG=32 -D_MIPS_SZPTR=32 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gGameState: 0x800dab24,
    gGameModes: 0x801ce620,
    gGameModeState: 0x801ce650,
    gDifficulty: 0x801cb338,
    gCourseID: 0x800d8170,
    gCurrentPauseMenuOption: 0x801ce624,
    D_801CE608: 0x801ce608,
    D_801C2938: 0x801c2938,
    D_801C3C60: 0x801c3c60,
    gRiders: 0x801982f0,
    D_80192690: 0x80192690,
    D_800D45EC: 0x800d45ec,
    D_800DC698: 0x800dc698,
    D_800D6334: 0x800d6334,
    D_800D63AC: 0x800d63ac,
    D_800D6424: 0x800d6424,
    D_800D699C: 0x800d699c,
    D_800D69CC: 0x800d69cc,
    D_800D69FC: 0x800d69fc,
    D_800D6A2C: 0x800d6a2c,
    D_800D6B1C: 0x800d6b1c,
    D_800D6B4C: 0x800d6b4c,
    D_800D6B7C: 0x800d6b7c,
    D_800D6BAC: 0x800d6bac,
    D_801CB280: 0x801cb280,
} as const;

export const OFFSETS = {
    "Game_801CE608.lapCount": 0x10,
    "RiderStruct.lapCount": 0x0,
    "RiderStruct.racePosition": 0x4,
    "RiderStruct.unk19C": 0x19c,
    "struct UnkStruct_801C3C60.unk0.currentRider": 0x4,
    "UnkStruct_80192690.unk44": 0x44,
    "UnkStruct_80192690.unk6C": 0x6c,
    "UnkStruct_80192690.unk74": 0x74,
    "DmaEntry.segRomStart": 0x0,
    "DmaEntry.segRomEnd": 0x4,
    "DmaEntry.flag": 0x8,
} as const;

export const SIZES = {
    Game_801CE608: 0x18,
    RiderStruct: 0x378,
    "struct UnkStruct_801C3C60": 0xe8,
    UnkStruct_80192690: 0x1718,
    DmaEntry: 0x10,
} as const;

export const CONSTANTS = {
    GAME_STATE_0: 0,
    GAME_STATE_TITLE_SCREEN: 2,
    GAME_STATE_MAIN_MENU: 3,
    GAME_STATE_BOOT_UP: 5,
    GAME_STATE_DEMO: 7,
    GAME_STATE_8: 8,
    GAME_STATE_RACE: 40,
    GAME_STATE_29: 41,
    GAME_STATE_2A: 42,
    GAME_STATE_2B: 43,
    GAME_STATE_2C: 44,
    GAME_STATE_2D: 45,
    GAME_STATE_TIME_TRIALS_RESULTS: 50,
    GAME_STATE_RACE_RESULTS: 52,
    GAME_STATE_STUNT_MODE_RESULTS: 56,
    GAME_STATE_CEREMONY: 102,
    GAME_STATE_67: 103,
    GMODE_TIME_TRIALS: 0,
    GMODE_2P_VS: 1,
    GMODE_CHAMPIONSHIP: 4,
    GMODE_STUNT: 11,
    GMODE_STATE_STARTED: 3,
    DIFFICULTY_NORMAL: 0,
    DIFFICULTY_HARD: 1,
    DIFFICULTY_EXPERT: 2,
    DOLPHIN_PARK: 0,
    SOUTHERN_ISLAND: 8,
    RIDER_RHAYAMI: 0,
    RIDER_MJETER: 3,
    COURSE_COUNT: 9,
} as const;

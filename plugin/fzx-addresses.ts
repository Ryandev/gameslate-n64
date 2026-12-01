/*
 * Addresses from the fzerox decompilation (commit 4b00f36), by
 * gameslate-plugin addresses fzx-addresses.json:
 * - symbols from build/us/rev0/fzerox.us.rev0.map, linker_scripts/us/rev0/symbol_addrs.txt;
 * - offsets, sizes and constants from a probe of global.h, fzx_racer.h, fzx_game.h, fzx_course.h, fzx_machine.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -funsigned-char -D_LANGUAGE_C -DLANGUAGE_C -DNDEBUG -DF3DEX_GBI_2 -D_MIPS_SZLONG=32 -DVERSION_US=1 -DBUILD_REVISION=REVISION_B -DLANGUAGE=LANGUAGE_ENG -DOS_TV_TYPE=OS_TV_TYPE_NTSC -DBUILD_VERSION=VERSION_I -DASSET_VERSION=us -DASSET_REVISION=rev0 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gGameMode: 0x800dce44,
    gGameModeChangeState: 0x800cd044,
    gTitleDemoState: 0x800cd010,
    gGamePaused: 0x800dce5c,
    gNumPlayers: 0x800cd000,
    gCupType: 0x800cd004,
    gDifficulty: 0x800cd008,
    gTotalLapCount: 0x800cd00c,
    gCourseIndex: 0x800f8514,
    gRacers: 0x802c4920,
    gCupNumDifficultiesCleared: 0x800e4174,
} as const;

export const OFFSETS = {
    "Racer.stateFlags": 0x4,
    "Racer.energy": 0x228,
    "Racer.maxEnergy": 0x22c,
    "Racer.raceTime": 0x2a0,
    "Racer.lap": 0x2a8,
    "Racer.position": 0x2ac,
    "Racer.character": 0x2c8,
    "Racer.customType": 0x167,
} as const;

export const SIZES = {
    Racer: 0x3a8,
} as const;

export const CONSTANTS = {
    GAMEMODE_TITLE: 0,
    GAMEMODE_GP_RACE: 1,
    GAMEMODE_PRACTICE: 2,
    GAMEMODE_VS_2P: 3,
    GAMEMODE_VS_3P: 4,
    GAMEMODE_VS_4P: 5,
    GAMEMODE_SKIPPABLE_CREDITS: 11,
    GAMEMODE_UNSKIPPABLE_CREDITS: 12,
    GAMEMODE_TIME_ATTACK: 14,
    GAMEMODE_GP_END_CS: 17,
    GAMEMODE_DEATH_RACE: 21,
    GAMEMODE_MODE_MASK: 31,
    GAMEMODE_UPDATE: 0,
    TITLE_DEMO_INACTIVE: 0,
    RACER_STATE_RETIRED: 262144,
    RACER_STATE_FINISHED: 33554432,
    RACER_STATE_CRASHED: 134217728,
    CUSTOM_MACHINE_SUPER_FALCON: 2,
    CUSTOM_MACHINE_SUPER_STINGRAY: 3,
    CUSTOM_MACHINE_SUPER_CAT: 4,
    NOVICE: 0,
    MASTER: 3,
    JACK_CUP: 0,
    JOKER_CUP: 3,
    X_CUP: 4,
    COURSE_BIG_HAND: 23,
    COURSE_EDIT_1: 24,
    COURSE_EDIT_6: 29,
    COURSE_X_1: 48,
    COURSE_X_6: 53,
    COURSE_DEATH_RACE: 54,
    COURSE_ENDING: 55,
    BLOOD_FALCON: 29,
    TOTAL_RACER_COUNT: 30,
} as const;

/*
 * Addresses from the sm64 decompilation (commit 9921382), by
 * gameslate-plugin addresses sm64-addresses.json:
 * - symbols from build/us/sm64.us.map;
 * - offsets, sizes and constants from a probe of ultra64.h, types.h, sm64.h, course_table.h, game/area.h, game/level_update.h, game/save_file.h, game/camera.h, level_table.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -D_LANGUAGE_C -D_MIPS_SZLONG=32 -DVERSION_US=1 -DF3D_OLD=1 -D_FINALROM=1 -DTARGET_N64=1 -DNON_MATCHING=1 -DAVOID_UB=1 -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    gMarioStates: 0x8033b170,
    gHudDisplay: 0x8033b260,
    gCurrCourseNum: 0x8033bac6,
    gCurrActNum: 0x8033bac8,
    gCurrLevelNum: 0x8032ddf8,
    gCurrAreaIndex: 0x8033baca,
    gCurrSaveFileNum: 0x8032ddf4,
    gSaveBuffer: 0x80207700,
    sCurrPlayMode: 0x8033b238,
    gMenuMode: 0x803314f8,
    gMarioObject: 0x80361158,
    gCurrentArea: 0x8032ddcc,
    gCurrDemoInput: 0x8032d5f0,
    gCurrCreditsEntry: 0x8032ddd0,
} as const;

export const OFFSETS = {
    "struct MarioState.action": 0xc,
    "struct MarioState.flags": 0x4,
    "struct MarioState.faceAngle": 0x2c,
    "struct MarioState.pos": 0x3c,
    "struct MarioState.numCoins": 0xa8,
    "struct MarioState.numStars": 0xaa,
    "struct MarioState.numLives": 0xad,
    "struct MarioState.health": 0xae,
    "struct MarioState.capTimer": 0xb6,
    "struct HudDisplay.lives": 0x0,
    "struct HudDisplay.coins": 0x2,
    "struct HudDisplay.stars": 0x4,
    "struct HudDisplay.wedges": 0x6,
    "struct HudDisplay.keys": 0x8,
    "struct HudDisplay.flags": 0xa,
    "struct HudDisplay.timer": 0xc,
    "struct SaveFile.flags": 0x8,
    "struct SaveFile.courseStars": 0xc,
    "struct SaveFile.courseCoinScores": 0x25,
} as const;

export const SIZES = {
    "struct MarioState": 0xc8,
    "struct HudDisplay": 0xe,
    "struct SaveFile": 0x38,
    "struct SaveBuffer": 0x200,
} as const;

export const CONSTANTS = {
    COURSE_NONE: 0,
    COURSE_MIN: 1,
    COURSE_STAGES_MAX: 15,
    COURSE_BONUS_STAGES: 16,
    COURSE_MAX: 25,
    COURSE_CAKE_END: 25,
    COURSE_COUNT: 25,
    COURSE_STAGES_COUNT: 15,
    NUM_SAVE_FILES: 4,
    SAVE_FLAG_FILE_EXISTS: 1,
    SAVE_FLAG_HAVE_WING_CAP: 2,
    SAVE_FLAG_HAVE_METAL_CAP: 4,
    SAVE_FLAG_HAVE_VANISH_CAP: 8,
    SAVE_FLAG_HAVE_KEY_1: 16,
    SAVE_FLAG_HAVE_KEY_2: 32,
    SAVE_FLAG_UNLOCKED_BASEMENT_DOOR: 64,
    SAVE_FLAG_UNLOCKED_UPSTAIRS_DOOR: 128,
    SAVE_FLAG_DDD_MOVED_BACK: 256,
    SAVE_FLAG_MOAT_DRAINED: 512,
    SAVE_FLAG_UNLOCKED_PSS_DOOR: 1024,
    SAVE_FLAG_UNLOCKED_WF_DOOR: 2048,
    SAVE_FLAG_UNLOCKED_CCM_DOOR: 4096,
    SAVE_FLAG_UNLOCKED_JRB_DOOR: 8192,
    SAVE_FLAG_UNLOCKED_BITDW_DOOR: 16384,
    SAVE_FLAG_UNLOCKED_BITFS_DOOR: 32768,
    SAVE_FLAG_UNLOCKED_50_STAR_DOOR: 1048576,
    SAVE_FLAG_COLLECTED_TOAD_STAR_1: 16777216,
    SAVE_FLAG_COLLECTED_MIPS_STAR_1: 134217728,
    MARIO_VANISH_CAP: 2,
    MARIO_METAL_CAP: 4,
    MARIO_WING_CAP: 8,
    ACT_FLAG_PAUSE_EXIT: 134217728,
    LEVEL_CASTLE: 6,
    LEVEL_CASTLE_GROUNDS: 16,
    LEVEL_CASTLE_COURTYARD: 26,
    LEVEL_ENDING: 25,
    LEVEL_BOB: 9,
} as const;

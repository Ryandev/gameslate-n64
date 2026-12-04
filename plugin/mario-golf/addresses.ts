/*
 * Addresses from the triage-mariogolf64 decompilation (commit e67090f), by
 * gameslate-plugin addresses mg64-addresses.json:
 * - symbols from build/mariogolf64.map;
 * - offsets, sizes and constants from a probe of game/scene.h, round/game_state.h, round/player.h, course/course.h, characters/character.h,
 *   compiled by clang-18 --target=mips-unknown-linux-gnu -mabi=32 -fno-pic -std=gnu89 -funsigned-char -D_LANGUAGE_C -D_MIPS_SZLONG=32 -D_MIPS_SZINT=32 -DF3DEX_GBI_2 -DNDEBUG -D_FINALROM -DBUILD_VERSION=VERSION_J -ffreestanding -nostdinc -isystem /usr/lib/llvm-18/lib/clang/18/include -Wno-everything.
 * Generated: rerun `gameslate-plugin addresses` rather than editing.
 */

export const SYMBOLS = {
    g_Scene: 0x800bb020,
    g_GameState: 0x801b6088,
    g_Players: 0x801b71d0,
    g_CourseRecords: 0x800c1420,
    f_RingShotHoles: 0x800c1b28,
} as const;

export const OFFSETS = {
    "GameState.step": 0x0,
    "GameState.gameMode": 0x4,
    "GameState.playerCount": 0x8,
    "GameState.courseIndex": 0xc,
    "GameState.holeIndex": 0x10,
    "GameState.currentPlayerIndex": 0x20,
    "Player.state": 0xc,
    "Player.ballPosition": 0x10,
    "Player.characterIndex": 0x1d,
    "Player.isComputer": 0x1e,
    "Player.strokeCount": 0x23,
    "Player.puttCount": 0x24,
    "Player.holeStatus": 0x26,
    "Player.powerShotCount": 0x28,
    "Player.holes": 0x2b,
    "CourseRecord.holes": 0x14,
    "HoleRecord.par": 0x0,
    "PlayerHole.strokeCount": 0x0,
    "RingShotHole.courseRecordIndex": 0x0,
    "RingShotHole.holeIndex": 0x1,
} as const;

export const SIZES = {
    GameState: 0x44,
    Player: 0xb8,
    CourseRecord: 0xc8,
    HoleRecord: 0xa,
    PlayerHole: 0x2,
    RingShotHole: 0x2,
} as const;

export const CONSTANTS = {
    SCENE_PLAY_HOLE: 7,
    SCENE_PLAY_ROUND: 12,
    SCENE_PLAY_BEST_SHOT_REPLAY: 13,
    SCENE_MENU: 14,
    SCENE_OPENING: 19,
    SCENE_TITLE_SCREEN: 21,
    SCENE_SWAPPING_MODULES: 25,
    SCENE_CONFIRM_WAIT: 26,
    SCENE_BOOT_LOGOS: 27,
    SCENE_TRANSMIT: 29,
    SCENE_STAFF_ROLL: 30,
    GAME_STATE_TAKING_TURNS: 6,
    GAME_STATE_REPEATING_HOLE: 11,
    GAME_STATE_HOLE_INTRO: 3,
    GAME_STATE_FLYOVER: 4,
    GAME_MODE_STROKE: 0,
    GAME_MODE_UNLISTED_STROKE: 1,
    GAME_MODE_MATCH_GAME: 2,
    GAME_MODE_TRAINING: 3,
    GAME_MODE_GET_CHARACTER: 4,
    GAME_MODE_TOURNAMENT: 5,
    GAME_MODE_UNRECORDED_STROKE: 6,
    GAME_MODE_SPEED_GOLF: 7,
    GAME_MODE_RECORD_REPLAY: 8,
    GAME_MODE_RING_SHOT: 9,
    GAME_MODE_SKINS_MATCH: 10,
    GAME_MODE_CLUB_SLOTS: 11,
    GAME_MODE_TITLE_HOLE: 12,
    PLAYER_COUNT_MAX: 4,
    COURSE_HOLE_COUNT: 18,
    COURSE_RECORD_COUNT: 9,
    COURSE_INDEX_COUNT: 13,
    MINI_GOLF_COURSE_INDEX: 6,
    MINI_GOLF_COURSES_PER_RECORD: 3,
    DRIVING_RANGE_COURSE_INDEX: 12,
    CHARACTER_COUNT: 18,
    WORLD_TO_COURSE_SCALE: 1024,
    HOLE_STATUS_PLAYING: 0,
    POWER_SHOTS_UNLIMITED: -1,
    RING_SHOT_COURSE_COUNT: 6,
    RING_SHOT_HOLE_COUNT: 6,
} as const;

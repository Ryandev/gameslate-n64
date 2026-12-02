/*
 * Yoshi's Story, US (ROM header NYSE, version 0). The triage-yoshis-story decompilation builds
 * this ROM byte-identical (sha1 b13072fe…) but names almost nothing, so every address below is a
 * lead checked live, with its evidence. Nearly all of them are fields of one game struct,
 * D_800F7EA0 (the map's name), given here as absolute addresses with the struct offset noted.
 *
 * Found on 2026-12-01 by replaying Bobmario511's 100% TAS (TASVideos user file 18989538561483995)
 * in Windows BizHawk 2.9.1 with `gameslate drive tas --emulator bizhawk`. The movie was recorded
 * on 1.8.1 with the dynarec; it ran here only with its SyncSettings `Core` set to the cached
 * interpreter, a deviation that was shown to keep sync (Lucky Fruit melon, 30 fruit with all 8
 * petals through 1-1, level clears, every reset crossed). Snapshots of RDRAM at menus and level
 * starts on pages 1-3 were compared with BizHawk's screenshots, and each field's writer or reader
 * found in the decomp's asm (asm/us/main/*.s).
 */

export const YS = {
    /*
     * u8 D_800F7EA1, the running scene (D_800F7EA2 is the next): 0 the storybook menus (Story
     * Mode, page select, Lucky Fruit), 6 Yoshi select, 7 a level, 9 the level-clear tally. Live
     * at frames 700-1300, 1500, 1800-4700, 7200. func_8006E06C runs levels for 7, 8 and 5;
     * func_8002CDxx stores 9 into D_800F7EA2 when a level ends.
     */
    scene: 0x800f7ea1,
    /*
     * s32 +0x5B4, the stage id: page * 4 + level + 1 in a level (1 on 1-1, 5 on 2-1, 9 on 3-1,
     * 10 on 3-2), 0 in the menus, 26/27 in other scenes. func_8006D1CC compares it with the next
     * stage and stores it (`sw a3, 0x5B4`).
     */
    stageId: 0x800f8454,
    /*
     * u8 +0xF5C page (0-5) and u8 +0xF5D level on it (0-3), the storybook's choice: 0/0 at
     * P.1 Treasure Hunt, 1/0 at P.2 Bone Dragon Pit, 2/0 at P.3 Cloud Cruising, 2/1 on the next
     * level. func_80049318 reads both and tests bit page * 4 + level of +0xFBC.
     */
    page: 0x800f8dfc,
    level: 0x800f8dfd,
    /*
     * u32 +0xFBC, levels cleared: bit page * 4 + level (func_80049318). 0 before 1-1 is done,
     * 0x1 after it, 0x11 after 2-1. GameShark "Enable All Levels" writes 7FFF FFFF here.
     */
    clearedLevels: 0x800f8e5c,
    /*
     * s32 +0xB30, fruit eaten this level (0-30), and s32[30] +0xB34, each fruit eaten in order
     * (0 apple, 2 watermelon, 3 grapes, 4 melon: the HUD's icons). Zeroed together at level
     * start (8006D088, memset of 0x78 bytes); 30 at 1-1's end with all 30 HUD slots melons.
     */
    fruitCount: 0x800f89d0,
    fruits: 0x800f89d4,
    /*
     * s32 +0xAC0, melons eaten this level: the scoring routine adds one when the fruit's type is
     * 4 (8002B340-8002B350). 10, 19, 30 at the TAS's 1-1 snapshots, equal to the type-4 entries
     * in the list; zeroed with the score block at level start (8006D068). A melon is not the
     * Lucky Fruit roulette's watermelon (type 2, +0xAA0).
     */
    melons: 0x800f8960,
    /* s32 +0xAA0 Lucky Fruit: 2 (watermelon) once the roulette stops on it (8002B328 compares) */
    luckyFruit: 0x800f8940,
    /* s32 +0xAB0 score, in the game's units (8002B324: points times the lucky bonus, at least 0) */
    score: 0x800f8950,
    /*
     * s32 +0xF10 the Yoshi being played (an index), and s32[8] +0xF14 each Yoshi's petals (0-8):
     * func_8002B428 raises petals[current] to its argument; full after the Lucky Fruit (a watermelon) was eaten. GameShark
     * infinite-health codes write 8 to +0xF14 + 4 * n (800F8DB7 green … 800F8DD3 black). Read 9
     * once in the TAS (frame 4000), so 8 isn't a hard ceiling.
     */
    currentYoshi: 0x800f8db0,
    petals: 0x800f8db4,
} as const;

export const SCENES = {
    STORYBOOK: 0,
    YOSHI_SELECT: 6,
    LEVEL: 7,
    LEVEL_CLEAR: 9,
} as const;

export const FRUITS_PER_LEVEL = 30;
export const YOSHIS = 8;
export const PAGES = 6;
export const LEVELS_PER_PAGE = 4;

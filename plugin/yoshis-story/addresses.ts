/*
 * Yoshi's Story, US (ROM header NYSE, version 0). The triage-yoshis-story decompilation builds
 * this ROM byte-identical (sha1 b13072fe…). Every address below cites its verification against
 * Bobmario511's 100% BizHawk TAS replay and its exact instruction in `asm/us/main/*.s`.
 */

export const YS = {
    /*
     * u8 D_800F7EA1, the running scene (D_800F7EA2 is the next): 0 the storybook menus (Story
     * Mode, page select, Lucky Fruit), 6 Yoshi select, 7 a level, 9 the level-clear tally.
     */
    scene: 0x800f7ea1,
    /*
     * u8 D_800F8438 (+0x598): fallback active areaId when D_800F8290 == 0 (6DF40.s:790-793).
     * u32 D_800F843C (+0x59C): active AreaSlot* in KSEG0; AreaSlot + 0x01 holds u8 areaId 0..176
     * (6DF40.s:564, 809-810).
     */
    areaFallback: 0x800f8438,
    areaSlotPtr: 0x800f843c,
    /*
     * s32 +0x5B4, the stage id: page * 4 + level + 1 in a level (1..24), 0 in menus (6DBC0.s:163).
     */
    stageId: 0x800f8454,
    /* u32[4] +0x5BC: activated Miss Warp flags 1..4 in the current stage (6DBC0.s:230-254). */
    missWarps: 0x800f845c,
    /*
     * Actor* D_800F8828: live Yoshi actor pointer in D_800C88E0 (actormanager.s:654, 1048;
     * 0 when despawned).
     */
    yoshiPtr: 0x800f8828,
    /* s32 +0xAA0 Lucky Fruit: 2 (watermelon) once the roulette stops on it (8002B328 compares) */
    luckyFruit: 0x800f8940,
    /* s32 +0xAB0 score, in the game's units (8002B324: points times the lucky bonus, at least 0) */
    score: 0x800f8950,
    /* s32 +0xABC Special / Wonder Hearts collected in the stage 0..3 (6DF40.s:1943, 538D0.s:353) */
    specialHearts: 0x800f895c,
    /* s32 +0xAC0, melons eaten this level (8002B340-8002B350) */
    melons: 0x800f8960,
    /* s32 +0xB30, fruit eaten this level (0-30), and s32[30] +0xB34, each fruit eaten in order */
    fruitCount: 0x800f89d0,
    fruits: 0x800f89d4,
    /* s32 +0xF10 the Yoshi being played (0-7), and s32[8] +0xF14 each Yoshi's petals (0-8) */
    currentYoshi: 0x800f8db0,
    petals: 0x800f8db4,
    /* u8 +0xF5C page (0-5) and u8 +0xF5D level on it (0-3) (func_80049318) */
    page: 0x800f8dfc,
    level: 0x800f8dfd,
    /* u32 +0xFBC, levels cleared: bit page * 4 + level (func_80049318) */
    clearedLevels: 0x800f8e5c,
    /* Actor[100] D_800C88E0: global live actor pool, 0x27C bytes per slot (800B4CB0.bss.s:446, 1E360.s:43580) */
    actorPool: 0x800c88e0,
} as const;

/** Actor struct layout in D_800C88E0 (actormanager.s:650-1048, 1E360.s:26-42, 43490-44230). */
export const ACTOR = {
    MAGIC_VALUE: 0x19971110,
    STRIDE: 0x27c,
    SLOTS: 100,
    magic: 0x000,
    disabledFlag: 0x004,
    poolState: 0x006,
    castId: 0x00c,
    x: 0x084,
    y: 0x088,
    z: 0x08c,
    facing: 0x138,
    unitPtr: 0x168,
    hitInfo: 0x174,
    /* u8: 3 once killed (func_80044658, 1E360.s:44541), until the pool frees the slot */
    activeListState: 0x17d,
    /*
     * PlacedEntry*: the area entry the actor was spawned from (func_80048BD8,
     * actormanager.s:4185); zeroed when the slot is freed (func_800468E8, actormanager.s:1635)
     */
    spawnEntry: 0x1d8,
} as const;

/** `activeListState` of a killed actor */
export const ACTOR_KILLED = 3;

/*
 * The actor manager's other pools: D_800D9800 holds up to 150 pool pointers (the list
 * func_80044EC0 sets up, 1E360.s:45191), 0 where there is none. A pool is a u32 next index, a u32
 * count and the address of its first element (func_800464BC, actormanager.s:1326). An element is
 * 0x280 bytes: a u8 in use, then an Actor from +4 (func_80046448, actormanager.s:1295). Freeing
 * one clears the byte and the actor's spawn entry (func_800468E8, actormanager.s:1635). Fruit
 * that another object spawns, such as a melon a holder spawns, lives in one of these, not in
 * D_800C88E0. An actor keeps its element's index + 1 in a u8 at Actor + 5 (func_80046448), and
 * freeing finds the element by it, with 0 a fault and 0xFF "no element" (func_800468E8): so a pool
 * the game can free from has at most 254 elements, MAX_ELEMENTS. Seen across the TAS snapshots:
 * at most 31 pools and 30 elements in one.
 */
export const SUB_POOLS = {
    list: 0x800d9800,
    MAX_POOLS: 150,
    count: 0x4,
    first: 0x8,
    HEADER_BYTES: 0xc,
    ELEMENT_STRIDE: 0x280,
    inUse: 0x0,
    actor: 0x4,
    MAX_ELEMENTS: 254,
} as const;

/*
 * An AreaSlot (0xA94 bytes, laid out by func_8006D508, 6DF40.s:146): the area header copy from
 * +0x04, its one-cell placement grid at +0x128 (`+0x60` points there), the cell's s16 entry count
 * at +0x12C and its entry pointer at +0x130, aimed at the 150 16-byte entries from +0x134.
 * func_8006D85C (6DF40.s:396) copies the ROM's 12-byte entries in order (refusing 150 or more),
 * so entry k here is entry k of the area's list in the ROM.
 */
export const AREA_SLOT = {
    areaId: 0x01,
    gridPtr: 0x60,
    grid: 0x128,
    count: 0x12c,
    entriesPtr: 0x130,
    entries: 0x134,
    ENTRY_STRIDE: 0x10,
    MAX_ENTRIES: 150,
} as const;

/*
 * An entry's first word while its actor is out: func_80059FD4 (frameManager.s:1345) spawns the
 * actor, links it (func_80048E9C, actormanager.s:4397) and writes -1 over the word
 * (func_8006D340, 6DF40.s:11). Going off screen or into a hazard writes the word back before the
 * kill (func_80048CA4, actormanager.s:4249), and so does leaving the area for every actor not
 * already killed (func_80043F00, 1E360.s:44000, through func_80048CF8, actormanager.s:4275);
 * being eaten kills it without (func_80032984, 1E360.s:24140), so the word stays -1 with no actor
 * left on it. An actor can share its entry with one it spawns (func_80048BE8,
 * actormanager.s:4191) or hand it over (func_80048C00, actormanager.s:4199), so the actor on an
 * entry may not be the one placed there.
 */
export const ENTRY_OUT = 0xffffffff;

/** Static ROM tables in main .data (VROM = VRAM - 0x80000000 + 0xC00; yoshisstory-us.yaml:206). */
export const ROM_TABLES = {
    /** u32 segBases[16] at D_800A6DD4 (func_8006758C.s:5-10) */
    segmentBases: 0x0a79d4,
    /** CastDBEntry[0x62E] (12 bytes each) at D_800A1090 (511F0.s:501) */
    castDb: 0x0a1c90,
    /** u8 areaId[4] per stageId at D_800A77D0 (6DBC0.s:98-128) */
    missWarpAreas: 0x0a83d0,
    /** AreaTableEntry[177] (8 bytes each) at D_800A78A0 (6DF40.s:888-891) */
    areaTable: 0x0a84a0,
    AREA_COUNT: 177,
    CAST_DB_MAX: 0x62e,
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

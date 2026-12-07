/*
 * Bomberman Hero, US (ROM header NBDE, version 0; sha1 a36364b7…). Every address was found from a
 * TAS replay (`memory-offsets.md`, "addresses found from TAS runs"): TASVideos 8700S,
 * Captain_Forehead's "100%" run (BizHawk 2.8, the same ROM), replayed on 2026-12-04 by
 * `gameslate drive tas --emulator bizhawk`, with a snapshot every 2500 frames to frame 242500 (of
 * 307110). The leads came from the GameShark codes at
 * https://almarsguides.com/retro/walkthroughs/N64/Games/BombermanHero/Gameshark/ (read with
 * `gameslate drive codes`); each value below was then checked against BizHawk's screenshot of the
 * frame. Hand-written: each address carries its evidence.
 *
 * Decomp cross-check (2026-12-07): https://github.com/Bomberhackers/bmhero (commit a07c57e) is a
 * work-in-progress decompilation of this ROM (its splat.yaml names sha1 a36364b7…). It has no
 * licence, so it is read for facts only (symbol names, struct layouts, constants), and no code of
 * it is here. Each address below names the decomp's symbol (tools/symbol_addrs.txt,
 * include/variables.h) or struct field (include/obj.h, include/types.h) it matches: all match.
 */

export const ADDRESSES = {
    /*
     * u8, the red segments of the health bar. The bar matched it at 4 of 4 (5000), 1 of 4
     * (45000), 2 of 5 (62500) and 8 of 8 (220000); it changed in 26 of the series' steps.
     * GameShark "Health" 80165244. Decomp: gHealthCount (s8).
     */
    health: 0x80165244,
    /*
     * u8, the bar's length (segments). 4 (5000), 5 (62500), 7 (150000), 8 (220000): it grew by one
     * four times and never fell. GameShark "Life slots" 80165245. Its writers: a new game sets 4
     * (0x800880A0 and the like), a load copies the saved length (0x80088364), and the one increment
     * (0x80022DD4) adds one unless it is 8, the bar's longest. Nothing writes 0: it reads 0, as the
     * boot cleared it, on the licence and white screens before the first game (frames 200 to 600 of
     * a replay from power-on, 2026-12-06), and 4 from 800 on, the HUD showing four segments at 1200.
     * Decomp: gMaxHealth (s8).
     */
    healthMax: 0x80165245,
    /*
     * u8, one less than the bomb count the HUD shows: 2 read "3" (5000), 3 read "4" (15000
     * onward); it was 1 at 2500. GameShark "Bomb count" 8016523F. Decomp: gBombCount (s8).
     */
    bombs: 0x8016523f,
    /*
     * u8, one less than the fire level the HUD shows: 1 read "2" (5000), 2 read "3" (15000), 3
     * read "4" (30000 onward). GameShark "Fire/explosion level" 80165240. Decomp: gFireCount (s8).
     */
    fire: 0x80165240,
    /*
     * u8, the HUD's gem count: 26 (5000), 57 (15000), 131 (30000), 189 (45000), 49 (60000), 106
     * (75000), 195 (100000), 76 (125000), 24 (150000), 118 (175000), 193 (200000), 39 (220000),
     * 88 (230000), 147 (240000). GameShark "Gems" 80165241. Decomp: gGemCount (u8). Its pickup case
     * (func_80022B54) adds 1 or 5 and takes 200 off once the count reaches 200 (a segment or a
     * life), so it holds 0 to GEMS_MAX between pickups.
     */
    gems: 0x80165241,
    /*
     * s16, a tenth of the number the HUD's top right shows: 350 read 03500 (5000), 135 read 01350
     * (15000), 859 read 08590 (62500), 985 read 09850 (175000). It changed in 61 of the series' steps.
     * Action Replay "Score" 81177608. Decomp: gScore (s16). It is the score on stage maps (kind 0)
     * only; elsewhere gScore is a timer (func_8006AD28): the map set-up copies the record's kind
     * (LevelInfo.unk6, MAP_RECORD.kind) to D_801779E0, Score_Update (0x8006AF18) returns at once while
     * that isn't 0, and kinds 1 to 3 count gScore down from 1000 (kind 5 up to 18000). 62500 and
     * 175000 above are such frames (a boss and a bonus map). In the replay D_801779E0 (u8) read its
     * map's kind in every frame in play (0 in 82, 1 at 50000 and 175000, 2 at 62500, 125000 and
     * 210000), so the pack reads the kind and not the copy. On a stage map Score_Update holds it to 0
     * to SCORE_TENTHS_MAX (the HUD's 99990).
     */
    scoreTenths: 0x80177608,
    /*
     * u32, the map the game is on: an index into mapRecords (and the ROM's per-map file table). Found
     * by the game's own debug display (code at 0x800FF3xx, which prints "STAGE=%d AREA=%d MAP=%d
     * CLEAR=%d" from the record this index picks). Across the replay it stepped 2 (frame 2500,
     * planet 1 area 1 stage 1), 3 (7500, stage 2), 6 (15000, stage 3), 4 (20000, stage 4) … 0x41
     * (240000, planet 4 area 2 stage 2), and its record's planet and area agree with the planet
     * screens at 127500 (Planet 2 Primus: area 1 of 5 stages, area 2 of 6, area 3 of 4; the run
     * was on 2/3/4) and 212500 (Planet 3 Kanatia, on 3/3/5). The positions below lie on the
     * floors of the map it names (README, Verification). Decomp: gCurrentLevel (s32); its
     * include/map_ids.h names each index (MAP_BATTLE_ROOM is 2).
     */
    mapIndex: 0x8016e428,
    /*
     * MAP_COUNT pointers, one a map index, each to a MAP_RECORD (byte 0 the planet, 1 the area, 2
     * the stage, 6 the kind), read by the debug display above. Static data: the ROM holds it at
     * this address less DATA_RAM_TO_ROM. Decomp: gLevelInfo, pointers to struct LevelInfo, whose
     * bytes 0 to 3 it names Stage, Area, Map and Clear after the debug display's words (our planet,
     * area and stage), and byte 6 unk6 (our kind).
     */
    mapRecords: 0x8010b3fc,
    /*
     * MAP_COUNT pointers to each map's file entry (MAP_FILES), read by the map loader (0x8002F000)
     * with mapIndex: it unpacks the entry's model into segment 27 and its other file into segment
     * 28. Static data, like mapRecords. Decomp: D_80108238, pointers to struct UnkStruct80108238
     * (nine words: the entrances' s16 positions at 0, MAP_FILES' words unnamed).
     */
    mapFiles: 0x80108238,
    /*
     * f32 x, y, z of the player: the first object of the array at 0x80154150 (0x150 bytes each),
     * which the map loader (0x8002F0C4) points the player global 0x8017753C at; the debug display
     * prints these three as "PLAY.POS X=%5d Y=%5d Z=%5d". World units, y up, the frame the map
     * model's vertices use: in 19 snapshots on 18 maps it stands on a drawn floor
     * (README, Verification). Decomp: gObjects (struct ObjectStruct[207], 0x150 bytes each), Pos;
     * gPlayerObject is 0x8017753C.
     */
    playerPosition: 0x80154150,
    /*
     * f32, the player's facing in degrees, 0 to 360 (the second of three rotation floats at
     * +0x18; "PLAY.ROT"). The facing test at 0x8002A640 compares it with
     * atan2deg(-dz, dx) + 90 (0x80015634), so a facing θ looks along (sin θ, cos θ) in x/z: 0 is
     * +z, 90 is +x. The replay's long runs agree: 180.0 and 193.5 as z fell from 7115 to -5345
     * (30000 to 32500), 180.0 twice as z fell from 8646 to -6798 (100000 to 102500), 88.3 and 89.4
     * as x rose from -2612 to 3023 (230000 to 232500), 90.0 as x rose from 2179 to 5629 (240000 to
     * 242500); a mirrored x or z would turn each of these round. Decomp: gObjects[0].Rot.y (Rot at
     * +0x18), and Math_CalcAngleRotated is 0x80015634.
     */
    playerYaw: 0x8015416c,
    /*
     * u8, the screen's fade: 0 in all 83 snapshots in play, 3 on the stage results screens
     * (with their clear-point medal: 17500, 35000, 47500, 85000, 90000, 217500) and the planet screens (127500,
     * 212500), 2 or 3 on the white loading screens (65000, 110000, 145000, 167500, 177500). The
     * player's position reads 0,0,0 or 0,30,0 under them. Decomp: D_8016E3CC (s8, unnamed): its
     * level exit (func_80069AD8) sets 3 when the map's LevelInfo.Clear is set, else 2, and play
     * resets it to 0.
     */
    fade: 0x8016e3cc,
    /*
     * u8 × 126, the stage table (stages.ts): one byte a stage, its low nibble 0 locked, 6 open, 1 to 5
     * cleared with that many clear points. The game's code reads it so: the stage-select check at
     * 0x8005FE88 counts every value but 0 and 6 as cleared, the save packs the nibbles two a byte
     * (0x800250A0) into the save slot at 0x80057450, and a new game (0x8005FBD0) zeroes it and opens
     * planet 1's first stage with 6. On screen: the planet screen at 127500 shows planet 2's 15
     * stages (5, 6 and 4 by area) each with the clear-point medal 5 and a clear-point total of 75, where
     * the table reads 5 at all 15 (bytes 21 to 25, 28 to 33, 35 to 38); at 212500 planet 3's first
     * area shows five medals of 5, as bytes 42 to 46 read. The results screens agree as each stage
     * turns 5: 1/1/3 at 17500 (medal 5), 1/2/6 at 47500 (5), 2/1/5 at 90000 (5); at 35000 the
     * medal is still counting up while 1/2/2's byte already reads 5. The run opens stages in
     * order (each 0 to 6 as the one before clears) and opened 1/1/4 from 1/1/2, 1/2/5 from 1/2/3
     * and 4/1/4 from 4/1/2, the stages where the byte read 1 before the stage's results (10000,
     * 37500, 220000): the game counts a stage cleared at 1 there (README, Limitations).
     * Medals 1 to 4 (2026-12-07): a save shared on GameFAQs (1148), file 1, on its Score pages in
     * BizHawk 2.9.1: planet 1's 4,3,5,4,4 / 4,3,4,2,3,3,2 / 4,3,2,4 (total 54, frame 6180) and
     * planet 2's 2,1,2,3,2 / 2,2,1,4,1,1 / 4,3,5,1 (total 34, 7200), each as its byte reads.
     * Decomp: D_80134808 (u8[], unnamed), indexed planet × 21 + area × 7 + stage with the current
     * planet, area and stage in D_80134801 to D_80134803; the game masks the low nibble (& 0xF).
     */
    stageTable: 0x80134808,
    /*
     * 6 planets × 3 areas × 8 bytes, static data: the stage count of each area (byte 0) and its
     * stage list (a pointer at +4), read by the stage-select check (0x8005FE88). STAGE_COUNTS in
     * stages.ts is its copy (stages.test.ts checks it against the ROM). Decomp: D_80103B3C,
     * u8[6][3][8], byte 0 read as the area's stage count.
     */
    areaStages: 0x80103b3c,
    /*
     * 6 planets × 4 s16, static data: the clear-point totals the planet medal check (0x800697F0)
     * compares a planet's sum with, best medal first. The first of each is the planet's stage count
     * times 5 (reference.test.ts, against the ROM): the top medal needs every stage at 5. Only that
     * rule is used; the lower thresholds are gameplay values and aren't copied (README, Reference).
     * Decomp: no symbol yet.
     */
    medalThresholds: 0x8010bc00,
    /*
     * s8, the save slot the game plays in: the pickup code (0x80022EB8) and the spawner (0x8002638C)
     * index the save area with it. Only two stores write it: 0 (0x800832D8, before a game starts)
     * and 3 (0x80082E64, a start-up menu path); 0 in all 109 snapshots. Any other value throws.
     * Decomp: D_8013488C (s8, unnamed), passed as the slot to every save routine.
     */
    saveSlot: 0x8013488c,
    /*
     * The save area: SAVE_SLOT.stride bytes a slot. In each, 3 bytes of gold (Adok) bombs at +0x45
     * and 3 of treasures at +0x48 (SAVE_SLOT). The pickup code sets them: touching an object of type
     * 0x27 calls 0x80025568, which ORs 1 << (n & 7) into byte n >> 3 of the gold bombs, n the
     * object's s16 at +0xA6; types 0x36, 0x37 and 0x38 call 0x80025810, which ORs 1 << (n & 7)
     * into treasure byte 0, 1 or 2. The test at 0x800254E8 counts all 24 gold bits. In the replay
     * the gold bits rise one at a time, bit 0 first, 21 set by 242500, each while the game is on the
     * stage whose placement holds that bit (collectibles.test.ts); the treasures read 0 throughout.
     * Decomp: D_80057450 (bss), which the EEPROM read fills (512 bytes), each slot at its index
     * × 0x78.
     */
    saveArea: 0x80057450,
    /*
     * The byte the spawner (0x800263CC) tests before placing a treasure: none is placed while it is
     * 0, as in all 109 snapshots. Stores write 0 (0x800831D0, 0x800833A4) and 1 to 4 (0x8008343C to
     * 0x8008355C, on start-up menu paths that also pick a map); the gold bombs' grid screen
     * (0x80070014) branches on it too. Past 4 it throws. Decomp: D_80177630 (s8, unnamed); its
     * spawner (func_8002629C) skips types 0x36 to 0x38 while it is 0.
     */
    treasureMode: 0x80177630,
    /*
     * MAP_COUNT pointers, one a map, each to its placement list (PLACEMENT), static data. The
     * loader at 0x80000FF4 copies the list from ROM (pointer less PLACEMENT.ramBase, plus
     * PLACEMENT.romBase) to 0x8016E450, and the spawner (0x800262D0) places one object a record,
     * up to 128: at 22500 the RAM list of map 05 holds a type-0x27 record with parameter 1, and the
     * object array holds a type-0x27 object at exactly that record's position, with 1 at +0xA6. A gold bomb or treasure whose save bit is set isn't placed again.
     * Decomp: D_8010BC30 (u32[]); func_80000FF4 loads 0x800 bytes from unk_bin_53 (ROM 0x2193A0,
     * vram 0x80300000) to D_8016E450.
     */
    placements: 0x8010bc30,
} as const;

/** A save slot in saveArea, and its gold bomb and treasure sets. */
export const SAVE_SLOT = { stride: 0x78, goldBombs: 0x45, treasures: 0x48, setBytes: 3 } as const;
/* the gems between pickups (gems), and the score's tenths on a stage map (Score_Update's cap; elsewhere it is a timer) */
export const GEMS_MAX = 199;
export const SCORE_TENTHS_MAX = 9999;
/* the only values the code stores in saveSlot */
export const SAVE_SLOTS_WRITTEN: readonly number[] = [0, 3];
/* treasureMode's stores: 0 to 4 */
export const TREASURE_MODE_MAX = 4;

/**
 * A placement record: 16 bytes, an s16 type, x, y, z (world units, the player's frame) and the
 * parameter at +10 (a gold bomb's or treasure's bit). A list ends at a record of type END. Its ROM
 * offset is the pointer less ramBase plus romBase (0x80000FF4). The spawner skips a record with any
 * coordinate at `unplaced` (0x80026310 to 0x80026338): maps 29 and 2F hold a gold bomb so, bit 0's
 * duplicate, which is never placed. Decomp: UnkStruct80165100 (16 bytes: unk0 the type, unk2 to
 * unk6 the position, unkA the parameter); func_8002629C skips 0x7530 and stops at 0x80 records.
 */
export const PLACEMENT = { size: 16, type: 0, x: 2, y: 4, z: 6, param: 10, end: 0xffff, max: 128, ramBase: 0x80300000, romBase: 0x2193a0, unplaced: 30000 } as const;
/*
 * The object array (the player is its first object, playerPosition): OBJECT.stride bytes an object,
 * x, y, z floats at 0, 4, 8, the s16 type at +0xE4 (the pickup code's switch, 0x80022BA4) and the
 * s16 parameter at +0xA6 (its gold bomb and treasure cases pass it as the bit, 0x80022EE0). The
 * placed objects' update and draw loops (0x80026580, 0x8001C46C) and the find-by-type search
 * (0x80026DBC) run from slot 14 to 77 (`slti at, t, 78`) and pass over a slot whose s16 at +0xA4 is 0.
 * Decomp: struct ObjectStruct (sizeof 0x150, gObjects' 0x10FB0 bytes over 207), with objID at
 * +0xE4, unkA6 at +0xA6 and actionState at +0xA4 (0 is ACTION_NONE); Get_ObjIdx_ById is
 * 0x80026DBC, and its loops run 0xE to 0x4E.
 */
export const OBJECT = { stride: 0x150, type: 0xe4, param: 0xa6, live: 0xa4, firstPlaced: 14, slots: 78 } as const;
/*
 * Object types, from the pickup code's switch (0x80022B54): its gold bomb case, its three treasure
 * cases, and the cases whose effect the Ref panel gives (reference.ts): one more bomb, a longer
 * blast, a heart, a full heart, a life, and the gem case, which adds 1 for type 0x25 and 5 for any
 * other (0x80022D58), 0x31 the other type it takes. Decomp (include/obj.h, enum ObjIds): OBJ_ITMBALL
 * 0x27; OBJ_ITMTATE, OBJ_ITMROD and OBJ_ITMCROWN 0x36 to 0x38; OBJ_ITMBOM 0x20, OBJ_ITMFIRE 0x21,
 * OBJ_ITMLIFE 0x23, OBJ_ITMFULL 0x24, OBJ_ITMCRSTL 0x25, OBJ_ITM1UP 0x26, OBJ_ITMCRSTL2 0x31; the
 * switch is func_80022B54.
 */
export const OBJECT_TYPE = {
    goldBomb: 0x27,
    treasures: [0x36, 0x37, 0x38],
    pickups: { extraBomb: 0x20, fire: 0x21, heart: 0x23, fullHeart: 0x24, gem: 0x25, extraLife: 0x26, fiveGems: 0x31 },
    /*
     * Enemies: the types the decomp's type table (OBJECT_INFO) marks as targets that score, seen as
     * a creature on the screen at the place the camera (CAMERA) puts the object, and off their
     * map's placement record (moved since placed) in at least two of TAS 8700S's snapshots in play.
     * 0x7F also hops in a window of the replay resumed at 22500 (28 snapshots 15 frames apart,
     * 22515 to 22920: each of its two travels over 800 units while live). placements.test.ts holds
     * every frame named here, and checks each type's flags in the player's ROM. By type, with the
     * decomp's name (enum ObjIds): 0x6F SAKUSAKU a cone-headed creature (165000); 0x7F PYONPYON a
     * red creature hopping on a spring beside the player (22500); 0x88 FUWAFUWA, 0x89 FUWANUM2 and
     * 0x8A FUWANUM3 yellow ball creatures with arms (162500; 182500, 185000, 190000; 200000); 0x8B
     * MONGARA red spiked creatures (132500, 135000, 137500); 0x8C ORAN_BD walking bombs (27500);
     * 0x94 KTSC flying swords (152500); 0x96 UNI_BD a one-eyed spiked creature with an orange body
     * (80000); 0xA2 PUL_RED a red blob (95000, 105000); 0xB8 SYASLM a small orange-headed creature
     * on a mound (72500); 0xBA KILCHES2 a round yellow creature (160000); 0xBC SIOSC pink
     * squid-like creatures (195000, 200000); 0xBD EIEI blue rays (80000); 0xBE BASURA a
     * spider-legged creature (40000); 0xC3 GURAT a robot with antennae (157500); 0xC4 KOKEKO a white
     * hen, its object at its feet (25000); 0xC5 HIYOKO and 0xC8 HIYOKO2 yellow chicks (25000; 5000);
     * 0xD4 BROSER red flower creatures (222500); 0x122 BRISLAVE a blue capsule drone (100000);
     * 0x136 WARU_R armoured robots (57500, 60000, 92500); 0x138 OBJ_TRAINING_ROBO (ROBO_R) a domed
     * robot at the foot of the screen (10000); 0x13A WARU_R3 robots on hover boards (142500); 0x167
     * ICE_2 floating ice crystals (225000); 0x171 WDSM a blue fish in the water (115000). Left out
     * (README, Limitations): the decomp's other scoring targets, which no snapshot confirms; bosses;
     * hazards, which don't move or weren't confirmed (0x15F OBJ_D_BOM, the skull bombs, carries the
     * enemy marks but never left its place); platforms, which aren't targets; and the robot
     * dispenser the 0x138s come from (0x187 OBJ_E_ROBO, not a target).
     */
    enemies: [0x6f, 0x7f, 0x88, 0x89, 0x8a, 0x8b, 0x8c, 0x94, 0x96, 0xa2, 0xb8, 0xba, 0xbc, 0xbd, 0xbe, 0xc3, 0xc4, 0xc5, 0xc8, 0xd4, 0x122, 0x136, 0x138, 0x13a, 0x167, 0x171],
} as const;
/*
 * The switch subtracts 0x20 from the type and jumps through PICKUP_SWITCH.table (code,
 * CODE_RAM_TO_ROM). placements.test.ts checks, in the player's ROM, that each pinned type's case
 * does what its pin says: which globals it loads and stores, what it adds, what it calls. In the
 * replay's frames in play, 287 live objects of these types were seen in slots 14 on (sightings,
 * not distinct objects): 285 sat within a unit of a placement record of their type on the map
 * being played, and 2 (an extra bomb at 2000 and at 75000) on none: drops, or moved since placed.
 */
export const PICKUP_SWITCH = { first: 0x20, table: 0x8004bd40 } as const;
/*
 * The camera, three floats each: the point it looks at, its eye and its up. Tests only (the enemy
 * checks in placements.test.ts). In TAS 8700S's snapshots 2200, 2400, 22500, 25000, 80000 and 95000
 * it is the only float triple 200 to 4000 units from the player and above it; the eye's x is the
 * look-at's, and its z is larger: the game looks along -z, x to the right, as the screens show.
 * Points projected through it land on the player and on the creatures OBJECT_TYPE.enemies names.
 * Decomp: gView (struct View: at, eye, rot, up, dist), passed to guLookAt with its up, after
 * guPerspective with a vertical field of view of fovYDeg at 4:3 (func_800821E0 in play, and
 * func_800FE6D8 for the debug view). The up reads (0, 1, 0) in every snapshot in play.
 */
export const CAMERA = { lookAt: 0x8016e140, eye: 0x8016e14c, up: 0x8016e164, fovYDeg: 50, aspect: 4 / 3 } as const;
/*
 * The decomp's object type table: gObjInfo (struct UnkStruct_80026548, OBJECT_INFO.size bytes a
 * type, indexed by objID), static data. Tests only (placements.test.ts reads it in the player's
 * ROM). Its byte `flags` (unk0) is 0 for a creature and set for blocks, switches, doors and
 * pickups; `target` (unk1) non-zero marks what the homing bomb steers at (func_8007C8A0, over slots
 * 14 to 77); `collect` (unk2) 0 makes touching the object hurt the player (interactionType 4,
 * INTERACT_HIT_BY_ENEMY) and non-zero collects it (5); and `score` (scorePoints) is what a kill adds
 * to gScore (func_800225D8, Score_Update). Only these meanings are used, never the values beyond
 * zero or not.
 */
export const OBJECT_INFO = { table: 0x80124d90, size: 0x60, flags: 0, target: 1, collect: 2, score: 6 } as const;

/*
 * The game's code (0x80000400 on) is loaded linearly from ROM 0x1000. Instructions the Ref panel
 * relies on, decoded in the player's ROM by reference.test.ts (the instruction and its immediate,
 * never the word): the pickup code's gem limit (`slti` 200 at 0x80022DA4), its bar limit (`li` 8 at
 * 0x80022DD8), and the bomb and fire limits (`slti` 3 at 0x80022BE4 and 0x80022C40: stored 3, the HUD's 4).
 */
export const CODE_RAM_TO_ROM = 0x7ffff400;
export const PICKUP_CODE: ReadonlyArray<{ address: number; instruction: 'slti' | 'li'; imm: number; what: string }> = [
    { address: 0x80022da4, instruction: 'slti', imm: 200, what: 'gems' },
    { address: 0x80022dd8, instruction: 'li', imm: 8, what: 'bar' },
    { address: 0x80022be4, instruction: 'slti', imm: 3, what: 'bombs' },
    { address: 0x80022c40, instruction: 'slti', imm: 3, what: 'fire' },
];

/** An area's entry in areaStages. */
export const AREA_STAGES = { count: 0, list: 4, size: 8 } as const;

/* the ROM's static data (0x4DFF0 to 0x126CB0) is loaded linearly at 0x8005BAD0 */
export const DATA_RAM_TO_ROM = 0x8000dae0;
export const DATA_RAM_START = 0x8005bad0;
export const DATA_RAM_END = 0x80134790;
/* mapRecords and mapFiles both hold 0xC0 entries; the next word in each is not a pointer */
export const MAP_COUNT = 0xc0;

/** A map record's bytes (mapRecords). */
export const MAP_RECORD = { planet: 0, area: 1, stage: 2, kind: 6, size: 7 } as const;

/** A map index and its record's bytes. */
export interface MapRecord {
    index: number;
    planet: number;
    area: number;
    stage: number;
    kind: number;
}

/*
 * A record's kind byte. Play: 0 on stages, 1 on bonus stages (2/2/6, the planet screen's sixth
 * stage of area 2, at 112500; 1/2/7 at 50000), 2 on each planet's last stage before the next
 * planet (1/3/4 at 62500, 2/3/4 at 125000, 3/3/5 at 210000). Event: 4 on the
 * maps the planet screens and the story scenes run on (110000, 127500, 145000, 167500, 212500),
 * where the position isn't the player's. Kind 5 is map 0x6E only, never seen in the replay, so it
 * has no name here and a poll on it throws.
 */
export const MAP_KIND = { stage: 0, bonus: 1, boss: 2, event: 4 } as const;

/**
 * A map's file entry (mapFiles): ROM start and end of its model file, then three words, each the
 * offset in the unpacked file of one model (a `0x3634` header and its display lists, segment 2
 * based at that offset), or NO_LAYER. The file entry of map 0E names 4 entries of floor at offset
 * 0 and 30 at 0xAF8, and the replay stands on the second at 45000 (y 0), as on map 12's second
 * at 57500 (y 1298) and map 08's (whose first word is NO_LAYER, its model at 0 named by the
 * second) at 142500 (y 0): every play map's models were checked against the ROM (map.test.ts).
 */
export const MAP_FILES = { modelStart: 12, modelEnd: 16, layers: [0x14, 0x18, 0x1c] } as const;
export const NO_LAYER = 0xffffffff;
/*
 * Map 0B's second layer word is 0xAF8, map 0E's value, but its file holds texture data there, not a
 * model (no 0x3634 header): the one play map whose layer word names no model (map.test.ts, BMH_ROM).
 * Its stage is drawn from its first model alone. Only that word is skipped: any other value in the
 * slot is a ROM this was never checked against, and throws.
 */
export const STRAY_LAYERS: ReadonlyArray<{ map: number; layer: number; word: number }> = [{ map: 0x0b, layer: 1, word: 0xaf8 }];

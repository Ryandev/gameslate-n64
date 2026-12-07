/*
 * Bomberman Hero, US (ROM header NBDE, version 0; sha1 a36364b7…). No decompilation covers this
 * game, so every address was found from a TAS replay (`memory-offsets.md`, "addresses found from
 * TAS runs"): TASVideos 8700S, Captain_Forehead's "100%" run (BizHawk 2.8, the same ROM), replayed
 * on 2026-12-04 by `gameslate drive tas --emulator bizhawk`, with a snapshot every 2500 frames to
 * frame 242500 (of 307110). The leads came from the GameShark codes at
 * https://almarsguides.com/retro/walkthroughs/N64/Games/BombermanHero/Gameshark/ (read with
 * `gameslate drive codes`); each value below was then checked against BizHawk's screenshot of the
 * frame. Hand-written: each address carries its evidence.
 */

export const ADDRESSES = {
    /*
     * u8, the red segments of the health bar. The bar matched it at 4 of 4 (5000), 1 of 4
     * (45000), 2 of 5 (62500) and 8 of 8 (220000); it changed in 26 of the series' steps.
     * GameShark "Health" 80165244.
     */
    health: 0x80165244,
    /*
     * u8, the bar's length (segments). 4 (5000), 5 (62500), 7 (150000), 8 (220000): it grew by one
     * four times and never fell. GameShark "Life slots" 80165245. Its writers: a new game sets 4
     * (0x800880A0 and the like), a load copies the saved length (0x80088364), and the one increment
     * (0x80022DD4) adds one unless it is 8, the bar's longest. Nothing writes 0: it reads 0, as the
     * boot cleared it, on the licence and white screens before the first game (frames 200 to 600 of
     * a replay from power-on, 2026-12-06), and 4 from 800 on, the HUD showing four segments at 1200.
     */
    healthMax: 0x80165245,
    /*
     * u8, one less than the bomb count the HUD shows: 2 read "3" (5000), 3 read "4" (15000
     * onward); it was 1 at 2500. GameShark "Bomb count" 8016523F.
     */
    bombs: 0x8016523f,
    /*
     * u8, one less than the fire level the HUD shows: 1 read "2" (5000), 2 read "3" (15000), 3
     * read "4" (30000 onward). GameShark "Fire/explosion level" 80165240.
     */
    fire: 0x80165240,
    /*
     * u8, the HUD's gem count: 26 (5000), 57 (15000), 131 (30000), 189 (45000), 49 (60000), 106
     * (75000), 195 (100000), 76 (125000), 24 (150000), 118 (175000), 193 (200000), 39 (220000),
     * 88 (230000), 147 (240000). GameShark "Gems" 80165241.
     */
    gems: 0x80165241,
    /*
     * u16, a tenth of the HUD's score: 350 read 03500 (5000), 135 read 01350 (15000), 859 read
     * 08590 (62500), 985 read 09850 (175000). It changed in 61 of the series' steps. Action Replay
     * "Score" 81177608.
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
     * floors of the map it names (README, Verification).
     */
    mapIndex: 0x8016e428,
    /*
     * MAP_COUNT pointers, one a map index, each to a MAP_RECORD (byte 0 the planet, 1 the area, 2
     * the stage, 6 the kind), read by the debug display above. Static data: the ROM holds it at
     * this address less DATA_RAM_TO_ROM.
     */
    mapRecords: 0x8010b3fc,
    /*
     * MAP_COUNT pointers to each map's file entry (MAP_FILES), read by the map loader (0x8002F000)
     * with mapIndex: it unpacks the entry's model into segment 27 and its other file into segment
     * 28. Static data, like mapRecords.
     */
    mapFiles: 0x80108238,
    /*
     * f32 x, y, z of the player: the first object of the array at 0x80154150 (0x150 bytes each),
     * which the map loader (0x8002F0C4) points the player global 0x8017753C at; the debug display
     * prints these three as "PLAY.POS X=%5d Y=%5d Z=%5d". World units, y up, the frame the map
     * model's vertices use: in 19 snapshots on 18 maps it stands on a drawn floor
     * (README, Verification).
     */
    playerPosition: 0x80154150,
    /*
     * f32, the player's facing in degrees, 0 to 360 (the second of three rotation floats at
     * +0x18; "PLAY.ROT"). The facing test at 0x8002A640 compares it with
     * atan2deg(-dz, dx) + 90 (0x80015634), so a facing θ looks along (sin θ, cos θ) in x/z: 0 is
     * +z, 90 is +x. The replay's long runs agree: 180.0 and 193.5 as z fell from 7115 to -5345
     * (30000 to 32500), 180.0 twice as z fell from 8646 to -6798 (100000 to 102500), 88.3 and 89.4
     * as x rose from -2612 to 3023 (230000 to 232500), 90.0 as x rose from 2179 to 5629 (240000 to
     * 242500); a mirrored x or z would turn each of these round.
     */
    playerYaw: 0x8015416c,
    /*
     * u8, the screen's fade: 0 in all 83 snapshots in play, 3 on the stage results screens
     * (with their clear-point medal: 17500, 35000, 47500, 85000, 90000, 217500) and the planet screens (127500,
     * 212500), 2 or 3 on the white loading screens (65000, 110000, 145000, 167500, 177500). The
     * player's position reads 0,0,0 or 0,30,0 under them.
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
     */
    stageTable: 0x80134808,
    /*
     * 6 planets × 3 areas × 8 bytes, static data: the stage count of each area (byte 0) and its
     * stage list (a pointer at +4), read by the stage-select check (0x8005FE88). STAGE_COUNTS in
     * stages.ts is its copy (stages.test.ts checks it against the ROM).
     */
    areaStages: 0x80103b3c,
} as const;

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

/*
 * Space Station Silicon Valley, US (ROM header NSVE, version 0; sha1 e5e09205…). Every address was
 * checked on a TAS replay (`memory-offsets.md`, "addresses found from TAS runs"): TASVideos 4012M
 * (submission 6256S, BizHawk 1.11.3, the same ROM), replayed on 2026-12-04 by
 * `gameslate drive tas --emulator bizhawk` on 2.2.1 to its end (frame 204987, in sync), with a
 * snapshot every 2500 frames and at each change of `level`: 116 in all.
 * The leads are the GameShark codes at
 * https://almarsguides.com/retro/walkthroughs/N64/Games/SpaceStationSiliconValley/Gameshark/ and
 * its level modifier page, and ScriptHawk's `games/sssv.lua` and SSSV watch file (Isotarge, MIT,
 * https://github.com/Isotarge/ScriptHawk), which agree; each value below was then checked against
 * BizHawk's screenshot. The mkst/sssv decomp (CC0, commit d2690ef, which builds this ROM) later
 * agreed on all three: `gGameState.score` (s32 at 0x803F2D30), `gGameState.level` (s16 at
 * 0x803F2D38, so the byte read here is its low half) and `D_803F7DE0`, "levels available" (s8[32]).
 * The animals and the level-loaded gate come from that decomp (decomp.ts).
 * Hand-written: each address carries its evidence.
 */

export const ADDRESSES = {
    /*
     * u32, the HUD's score: 400 (25000), 1350 (37500), 1550 (40000), 2950 (47500), 4750 (62500),
     * 30150 (125000) read the same on screen. Big Celebration Parade keeps its own: 0 (197500),
     * 2800 (200000), 7950 (204987) on its HUD, after 37500 before it.
     * GameShark "Score" 813F2D30/813F2D32.
     */
    score: 0x803f2d30,
    /*
     * u8, the level (levels.ts): 0x24 through the intro (455..5000), 0 on the bank select screen
     * (5688, its screenshot), then each of the 31 levels as the run entered it, changing on the
     * loading screen or on Zone Select once a level is picked. The environment byte 0x803F2D71,
     * which the GameShark codes name, grouped them as their names do: 0 for 0x01..0x0A, 1 (snow on
     * screen) for 0x0B..0x11, 3 (jungle) for 0x12..0x17, 2 (desert) for 0x18..0x1E, 5 for the
     * parade (0x1F). GameShark "Level modifier" 803F2D39; ScriptHawk `map_index`.
     */
    level: 0x803f2d39,
    /*
     * u8 × 31, one per level (level n at byte n-1), 0 or 1: the levels open. The GameShark code
     * writes one more byte (813F7DFE 0101 covers bytes 30 and 31), but no level 0x20 exists, so
     * byte 31 isn't read. Every level the run
     * entered had its byte on by then, and none turned back. Bytes turned on before the run went
     * there, or for levels it skipped: Snow Joke's (level 0x0B, byte 0x0A) at 24260, 16700 frames before the run
     * entered it at 40969; Stinky Sewer's (level 8, byte 7) at 40969, once Rocky Hard Place was done, though the
     * run skipped Stinky Sewer. 14 were on at 62500, all 31 by the parade (190387). GameShark "All levels open" 813F7DE0..813F7DFE 0101.
     */
    levelsOpen: 0x803f7de0,
} as const;

export const LEVELS_OPEN_BYTES = 31;

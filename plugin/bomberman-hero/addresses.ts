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
     * four times and never fell. GameShark "Life slots" 80165245.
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
} as const;

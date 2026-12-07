/*
 * Mario Tennis, US (ROM header NM8E, version 0; sha1 999047f0…). No decomp names these fields (the
 * README's decomp search), so every address was found from TAS replays (`memory-offsets.md`,
 * "addresses found from TAS runs"), on 2026-12-05 with `gameslate drive tas --emulator bizhawk` on
 * BizHawk 2.9.1 (the interpreter core and the Angrylion renderer, a copy of the movie's sync
 * settings: its dynarec and Jabo aren't in 2.x):
 * - TASVideos user file 20199781441325454 (BizHawk 1.9.1, the same ROM): an exhibition, Mario
 *   against Luigi, one set on frames 1500–6200, the results screen, then the title and menus.
 *   Snapshots every 100 frames from 1500 to 8300. Mario loses every point, so the replay has
 *   probably desynced from the original; the screens are what the values were checked against.
 * - The same ROM with 36000 neutral frames: the intro, the title and five attract demos.
 * The leads came from the GameShark codes at
 * https://almarsguides.com/retro/walkthroughs/N64/Games/MarioTennis/Gameshark (and its "other
 * modifier" page for the characters), read with `gameslate drive codes`; each value below was then
 * checked against BizHawk's screenshot of the frame. Hand-written: each address carries its evidence.
 * P1 is the near court's player, P2 the far one's.
 */

/*
 * Where the core finds the console's RAM. Mario Tennis boots a decompressor at its entry point
 * (0x80300000) and then draws over it, and over the code 4 KB in, so neither boot anchor is in RAM
 * once it runs (it never attached on the PC, 2026-12-05). DellM-79/MarioTennisN64's export of that
 * decompressor (0x80300080) unpacks the main code to 0x80031000. The 64 bytes at ROM 0x1300
 * (libultra's cache code) sit at 0x80042F50, exactly once, in all 171 rdram.bin snapshots of the
 * three replays above (frames 65 to 36000); MarioTennisRecomp's symbol map puts them inside
 * libultra's osInvalICache (0x80042F20, 0x74 bytes).
 */
export const RAM_ANCHOR = { romOffset: 0x1300, ramAddress: 0x80042f50 };

export const ADDRESSES = {
    /*
     * u8, 1 in the player's own match and its results screen, 0 everywhere else: frames 1500–6800
     * read 1; 1200 (the court-select star), the title, main menu, Continue screen and all five
     * attract demos read 0. Found by search: no lead names it.
     */
    playerMatch: 0x8005dd21,
    /*
     * u8, 3 while any match is on the court (the player's, its results screen, and every attract
     * demo: 10200, 13200, 16200, 36000), 5 on the intro, title and menus, 0 on the frame between
     * (7000, 24600). Found by search.
     */
    onCourt: 0x80063243,
    /*
     * u8 each, the current game's points as an index: 0 love, 1 fifteen, 2 thirty, 3 forty. P2 read
     * 1 at 1800 ("0-15"), 2 at 2300 ("0-30"), 3 at 2800 ("0-40"), 1 at 4200 ("15-0", the server's
     * score first) and 2 at 4500 ("30-0"). No point past 40 was played, so deuce and advantage
     * aren't read (README). GameShark "Score Modifier" P1 8015344A, P2 8015344B.
     */
    p1Points: 0x8015344a,
    p2Points: 0x8015344b,
    /*
     * u8 each, games won in the set: P2's went to 1 with "GAME LUIGI" (3200) and the 0-1 banner
     * (3300), and back to 0 when the set was won (5500). GameShark "Games Won" 8015344D, 8015344E.
     */
    p1Games: 0x8015344d,
    p2Games: 0x8015344e,
    /*
     * u8 each, sets won: P2's read 1 from 5500, and the results screen (6400) showed sets 0 and 1.
     * GameShark "Sets Won" 8015344F, 80153450.
     */
    p1Sets: 0x8015344f,
    p2Sets: 0x80153450,
    /*
     * u16 each, the match's service aces: P2's read 2 at 4500 (the Service Aces box: Mario 0, Luigi
     * 2) and 4 at the results screen (Service Aces 0 and 4). GameShark "Aces" 81153454, 81153456.
     */
    p1Aces: 0x80153454,
    p2Aces: 0x80153456,
    /*
     * u8 each, the player's character (the game's own numbering, which the GameShark list's table
     * gives in full). Read against the court: 2 Mario and 10 Luigi (the TAS match), 12 Birdo against
     * 2 Mario (demo, 10200), 9 Wario against 12 Birdo (demo, 16200). GameShark "Model Modifier" P1
     * 80153537, P2 8015353B.
     */
    p1Character: 0x80153537,
    p2Character: 0x8015353b,
} as const;

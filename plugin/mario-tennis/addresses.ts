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
 * - The same ROM with 18600 neutral frames (`gameslate drive attract <rom> 18600 --video angrylion`,
 *   resumed at 9600 with `--every 10`, 2026-12-08): a snapshot every 10 frames from 9610 to 18600, 901
 *   in all, through the first two demos: Birdo (P1) v Mario (P2), singles on a hard court
 *   (10010-14310), and Wario and character 15 (P1, P3) v Birdo and Luigi (P2, P4), doubles on Bowser's
 *   court (15300 on). Its frame 9600 matches the 36000-frame run's in all but one byte.
 * The leads came from the GameShark codes at
 * https://almarsguides.com/retro/walkthroughs/N64/Games/MarioTennis/Gameshark (and its "other
 * modifier" page for the characters), read with `gameslate drive codes`; each value below was then
 * checked against BizHawk's screenshot of the frame. Hand-written: each address carries its evidence.
 * P1 and P2 are the two sides' players (P3 and P4 their partners in doubles). P1 starts at the near
 * end (+z, court.ts) and the players change ends with the games: after the TAS match's first game
 * (frame 3800 on) Mario, P1, plays the far end.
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
    /*
     * u8 each, the doubles partners' characters, at the same stride: in the doubles demo (16200 on)
     * P3 read 15 (the koopa beside Wario in the first-serve banner's faces, 17300) and P4 10, Luigi, the far
     * player in green (16240, 17300); both read 0 in singles. 0 is no gap marker: in the third demo
     * (20400 on) P2 reads 0 while placed on court, one of the far pair, so a character byte of 0 is a
     * character.
     */
    p3Character: 0x8015353f,
    p4Character: 0x80153543,
    /*
     * u32, the players on court: 2 in every singles snapshot (the TAS match from 1241, the first demo),
     * 4 in every doubles one (the second demo, 15300 on; and the third, 20400 on, in the 36000-frame
     * run). Found by search (`drive find --values 2,2,2,2,4,4,4,4`).
     */
    playerCount: 0x80153438,
    /*
     * u32, 1 while the game shows a replay of the last point, 0 otherwise: the only address that
     * read 0 or 1 as the replay banner was off or on across 13 frames of both demos (`drive find`),
     * and in the TAS match it reads 1 in every snapshot showing the banner (1900, 2400-2500, 2900,
     * 3400-3700, 4600-4700, 5200-5300, 5700-6000), at the wipe that opens a replay (3300, 5100) and
     * through the match's closing replay (6100-6300), and 0 in the rest. During a replay the players' structs
     * hold the replayed point and the shadow list's slots move, so nothing is placed then.
     */
    replay: 0x8015343c,
    /*
     * u8, 1 from the serve's toss until the point is decided, 0 while the server holds the ball and
     * after the point: 0 at 10150 (Birdo at her serve with the ball in hand), 1 at 10220 (the ball
     * tossed above her), 0 at 10520 (the banner calling the point, love-fifteen); in the TAS match 0 at 2000 (Mario waiting at
     * his serve), 1 at 2100-2200 (the rally), 0 at 2300 (the love-thirty banner). Between points the
     * ball's slot keeps the last point's ball (17300: where it stopped, while Wario holds the ball
     * under the first-serve banner), so the ball is placed only while this is 1. Found by comparing those frames
     * (6 bytes split them; this one alone also splits the TAS match's).
     */
    ballInPlay: 0x8015b171,
    /*
     * The players, one struct each at this stride: f32 x at +0, y at +4 (0 standing, up to 19 in a
     * jump), z at +8 and heading at +0x10 (CONSTANTS). Found as the only other copy of the shadow
     * list's player slots (below) in five TAS snapshots, P1 here and P2 0x788 on; P3 and P4 follow at
     * the same stride in the doubles demo (two instances of the stride, three of the fields).
     * Checked against the screen (court.ts's scale, court.test.ts) at:
     * - TAS 1700: Mario (P1) at x -61.6, z 163.1, wide on the near court's left by its singles
     *   sideline; Luigi (P2) at -17.5, -103.6, in the far court.
     * - TAS 2700: Mario at 14.1, 157.6 near the near baseline, right of centre; Luigi at -47.6, -161.2.
     * - TAS 4000: after the change of ends, Mario at -131.2, -167.6, far left past the doubles
     *   alley, and Luigi at 22.9, 184.0 serving from the near end.
     * - Demo 11130: Birdo (P1) at 35.8, 183.2, right of the centre mark on the near baseline; Mario
     *   (P2) at 6.7, -137.6, on the far court's centre line.
     * - Demo 12930: Birdo at -56.5, 169.4 near the left singles sideline; Mario at 54.1, -171.3, on
     *   the far baseline's right.
     * - Demo 16240 (doubles, Bowser's court): Wario (P1) at -24.0, 169.4, Birdo (P2) at -14.3, -101.0,
     *   character 15 (P3) at 23.0, 38.3 by the net, Luigi (P4) at 59.3, -173.4.
     * The heading is in radians, 0 to 2π (0.00 to 6.28 over all 853 on-court snapshots), facing
     * (sin θ, cos θ) in (x, z): over 404 sideways runs between 10-frame snapshots, 316 headed within
     * a radian of that way and 18 of the mirrored one; a server stands side-on, 1.57 (π/2, facing +x).
     */
    players: 0x800d8458,
    /*
     * The shadow list: f32 (x, y, z) per entry, 12 bytes each, the players first (y their body's
     * height, 18.3 standing) and then the ball and its shadow on the ground. The ball is the entry
     * after the players: 0x801400b8 in singles, 0x801400d0 in doubles. Its shadow (the next entry)
     * keeps its x and z with y 0. In flight it projects onto the screen's ball within the frame or two
     * the framebuffer lags RAM (it moves 6 to 9 units a frame): crossing the net at 11130 (13.9,
     * 25.5, -3.2), at 12930 (-6.5, 20.9, 13.5) and in doubles at 16240 (25.7, 19.9, 4.0); tossed above
     * Birdo at 10220 (59.6, 27.1, 180.4); past the near baseline at TAS 1800 (90.9, 5.4, 253.1).
     * No other copy of it exists in RAM but a trail of past positions.
     */
    shadowList: 0x801400a0,
} as const;

export const CONSTANTS = {
    SINGLES: 2,
    DOUBLES: 4,
    PLAYER_STRIDE: 0x788,
    PLAYER_X: 0,
    PLAYER_Y: 4,
    PLAYER_Z: 8,
    PLAYER_HEADING: 0x10,
    PLAYER_READ_BYTES: 0x14,
    SHADOW_STRIDE: 12,
    FULL_TURN: 2 * Math.PI,
} as const;

/*
 * Castlevania: Legacy of Darkness, US (ROM header ND4E, version 0; sha1 879ead98…). No
 * decompilation covers this game, so every address was found from a TAS replay
 * (`memory-offsets.md`, "addresses found from TAS runs"): TASVideos 10360S, zggzdydp's "Cornell"
 * run (BizHawk 2.9.1, the same ROM), replayed on 2026-12-04 by `gameslate drive tas --emulator
 * bizhawk`, with snapshots every 3000 frames, at each change of the map id, and 240 frames after
 * each change (when the stage's title card shows). The leads came from the GameShark codes at
 * https://almarsguides.com/retro/walkthroughs/N64/Games/CastlevaniaLegacyOfDarkness/Gameshark/
 * (read with `gameslate drive codes`); each value below was then checked against BizHawk's
 * screenshot of the frame. Hand-written: each address carries its evidence.
 */

export const ADDRESSES = {
    /*
     * u16, 10000 when full. The health bar matched it: full at 10000 (frames 3000 onward), about
     * 44% at 4445 (28518), two thirds at 6667 (42000), empty at 1 (15000, a low-health stretch
     * of the run); it fell and refilled 10 times in the series. GameShark "Health" 811CAB3A.
     */
    health: 0x801cab3a,
    /*
     * u8. The HUD's jewel count matched it at 5 (3000), 0 (9000), 50 (24000), 53 (28518), 59
     * (42000), 77 (33000) and 48 (57000); it changed in 22 of the series' steps. GameShark "Red
     * jewels" 801CAB45.
     */
    jewels: 0x801cab45,
    /*
     * u8, the stage loaded (GameShark "Level modifier" 801CAE79). Each title card read 240 frames
     * after a change named the stage the GameShark list gives for the id: Foggy Lake 0x10
     * (1275), Forest of Silence 0x00 (7517), Castle Wall 0x02 (20320), Villa 0x03 (31910), The
     * Outer Wall 0x2A (40188), Art Tower 0x25 (45555), Tower of Ruins 0x23 (53303), Tower of
     * Science 0x21 (67229), Duel Tower 0x27 (77532), Tower of Execution 0x1E (83598), Tower of
     * Sorcery 0x1D (92452), Room of Clocks 0x1B (98358), Clock Tower 0x17 (98715), Castle Keep
     * 0x14 (114096). It changed in 45 of the series' steps.
     */
    map: 0x801cae79,
    /*
     * u8, 0x2C from the Konami logo through the title and player select, 0 once a game starts.
     * Found by a search of the series for a byte constant on the title (frames 157-1035) and
     * different through play, then watched through the whole movie (`--watch 0x800C616B:1`): it
     * changed twice, 0 to 0x2C at frame 26 (boot) and 0x2C to 0 at 1064 (Foggy Lake's start), and
     * held 0 through all 116 play snapshots, the ending and its scenes to frame 155092. The run
     * never returns to the title, so a return (after a game over) isn't confirmed.
     */
    titleScene: 0x800c616b,
} as const;

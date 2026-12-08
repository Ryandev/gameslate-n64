/*
 * Castlevania: Legacy of Darkness, US (ROM header ND4E, version 0; sha1 879ead98…). No
 * decompilation covers this game (README, the dated decomp search), so every address was found
 * from a TAS replay (`memory-offsets.md`, "addresses found from TAS runs"): TASVideos 10360S, zggzdydp's "Cornell"
 * run (BizHawk 2.9.1, the same ROM), replayed on 2026-12-04 by `gameslate drive tas --emulator
 * bizhawk`, with snapshots every 3000 frames, at each change of the map id, and 240 frames after
 * each change (when the stage's title card shows). The leads came from the GameShark codes at
 * https://almarsguides.com/retro/walkthroughs/N64/Games/CastlevaniaLegacyOfDarkness/Gameshark/
 * (read with `gameslate drive codes`); each value below was then checked against BizHawk's
 * screenshot of the frame. Hand-written: each address carries its evidence.
 *
 * The live run (2026-12-07): the maintainer played the US ROM on the gaming PC in RetroArch
 * (mupen64plus-next) as Cornell, on Foggy Lake, while a debug build of the reader logged the words
 * 0x801CAB00-0x801CABFF, the pack's counters and its event flags whenever one changed, with the
 * time; he noted what the HUD showed against the log's times. The logs stay off the repo.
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
     * Live (the PC, 2026-12-07): 0 to 5 (20:51:36) and 5 to 10 (20:52:41) at red jewel
     * pickups, +10 at 20:53:45, 20:54:33 and 20:58:35 (to 21), and down 1 at each knife throw
     * (`subWeapon`); the HUD read 21 while it did (20:58:35 to 20:59:24).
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
     * It is the map the game is going to: it changes when a transition starts, while the old room
     * is still drawn (frames 5292, 31670, 39948 and 87808 show the old room with this byte already
     * on the next map). `currentMap` changes when the new room is in.
     */
    map: 0x801cae79,
    /*
     * u8, the map the player is in. Found by a search of every byte for one that holds the
     * previous map at the 37 snapshots taken as `map` changed (where BizHawk's screen still shows
     * the old room, e.g. frames 5292, 31670, 39948, 87808) and `map`'s value at the 47 snapshots
     * between changes with the same player model before and after: it is the only byte that does.
     * It equals `map` at all 14 title-card frames above.
     */
    currentMap: 0x801cab91,
    /*
     * u32, a pointer to the player's model (the struct the game draws him from). In the 87 play
     * snapshots with a room in (in play, `map` = `currentMap`, not a story scene) it pointed
     * into RAM, and the model's position at `PLAYER_MODEL.position` equalled:
     * - the newest entry of the game's own 30-entry trail of the player's positions (f32 x, y, z
     *   from 0x801CAC34, next-slot index s16 at 0x801CAC32) in 78 of them. The rest are the first
     *   frame after a spawn (5532, the trail reset) and the final battle and ending (120000 on),
     *   where the trail stops;
     * - the translation row of the model's own matrix (+0xA8) in 71 (the matrix lags a frame while
     *   he moves);
     * - the height of a floor triangle under him in the map's own display lists (read from the
     *   ROM on the dev machine, nothing committed), to the unit, in 18 of them away from the
     *   origin (9000: y 0 on Forest of Silence's ground; 15000: y -250 in the forest's pit;
     *   45000: y 710 on top of The Outer Wall; 70775: y 760 in the Tower of Science). The other
     *   rooms place most of their floors at run time (README, Known Gaps).
     * A new model is made for each room: the pointer changed at every room change.
     * Poked (2026-12-08, TAS 10360S resumed at 6805 on Foggy Lake, standing still; `verify/
     * castlevania-legacy-of-darkness-position-*.pokes`): the model's x written to 300 read 236.4
     * again by 6835, so the game rewrites it each frame. Its source is the f32 x, y, z at +0x1C of
     * the struct the next word (0x801CAC24) points to: it equalled the model's position in 164 of
     * the 183 play snapshots (not in the final arena, the ending, two knock-backs a frame behind,
     * nor a room's first frame), and its x written to 300 moved the model to 300 at 6835 and he
     * went on from there (305 at 6925, against 244 unpoked). The same write on Forest of Silence
     * (24450, x + 60) moved the view with him (he dropped out of shot by 24480; Foggy Lake's frames
     * show the boss camera). The model is what the game draws him from, so the map reads it; in the
     * final arena and the ending the two differ, and which one the screen follows there isn't
     * checked.
     */
    playerModel: 0x801cac20,
    /*
     * u16, the sub-weapon in the HUD's box. 0 while the box was empty (every play snapshot from
     * 1064 to 6000), 4 with the axe's icon in it from frame 6114 (a `--watch` caught the change)
     * through 147000 (90 snapshots), back to 0 as the ending's credits clear the game (149089).
     * Live (the PC, 2026-12-07): 0 to 1 at 20:52:48 as the player picked up a throwing
     * dagger (the knife), and from then `jewels` fell by 1 at each throw (20:53:44, 20:54:18 ...
     * 20:56:26 ...), the knife's cost. The ids match the Castlevania 64 decomp's `SubweaponID`
     * (k64ret/cv64 `save.h`, no licence, facts only: knife 1, holy water 2, cross 3, axe 4), a
     * lead for 2 and 3, settled by poking it (2026-12-08, TAS 10360S on Foggy Lake in BizHawk
     * 2.9.1, `verify/castlevania-legacy-of-darkness-hud.pokes`): the box drew its icon at once, a
     * bottle of holy water with 2 (1820 to 2050), the cross with 3 (2120 to 2440), the knife with 1
     * (2510 to 2830) and the axe with 4 (2900 to 2990).
     */
    subWeapon: 0x801cab3e,
    /*
     * u32, the gold the HUD shows (GameShark "Gold" 811CAB42 writes its low half).
     * Live (the PC, 2026-12-07): the HUD showed 0 at the start and 500 at 20:51:07, as the word
     * read (0x1F4, from 0); the word then read 600 (21:00:17), 900 (21:02:28) and 1000 (21:02:40),
     * and the HUD showed 1000 at the end. In TAS 10360S it never changed (watched from frame 6000 to the end):
     * the run never picks gold up, and the HUD read 0 in every play snapshot. The sister game's
     * save puts a u32 `gold` right after the s16 sub-weapon (k64ret/cv64 `SaveData`, facts only),
     * as here.
     */
    gold: 0x801cab40,
    /*
     * u8, the digit in the sub-weapon box's corner, less one (GameShark "Weapon power-up level
     * (0-2)" 801CAE27). The HUD read 1 while it held 0 (7277, 9000, 12000), 2 while it held 1
     * (15000, 24000, 33000) and 3 while it held 2 (34796, 42000, 90000, 114000). A search of all
     * 8 MB for 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2 at those frames found this byte alone.
     * All of those frames had the axe in the box. Poked (2026-12-08, TAS 10360S on Foggy Lake in
     * BizHawk 2.9.1), the byte doesn't redraw the digit by itself: held at 0, 1 and 2 under each
     * sub-weapon (`verify/castlevania-legacy-of-darkness-hud.pokes`, 1700 to 2990) the digit stayed
     * 1, the axe's too with the byte at 1. The TAS's red jewel pickup (jewels 0 to 5 by 1480) redraws
     * it: with the byte held from 1300, the cross and holy water drew 3 with 2 and the knife 2 with 1
     * (1480 to 1600, `-redraw.pokes`, `-redraw-holy-water.pokes`, `-redraw-knife.pokes`), and an
     * empty box draws none. So every sub-weapon's digit is this byte plus one. (A run holding the knife
     * through the Villa's power-up pickup, `-knife-powerup.pokes`, proved nothing: the knife
     * changed what the TAS hit and no pickup came.) In the live run (the PC, 2026-12-07) the byte
     * stayed 0 with the knife through what was taken for a power-up pickup (about 20:59:40 to
     * 21:00:00); the HUD wasn't read then, so whether that was a power-up stays open.
     */
    powerUp: 0x801cae27,
    /*
     * The pause menu's item counts, a u8 per item (GameShark "Item counts start here" 801CAB47).
     * Replayed with `--watch` on the table (2026-12-06), these rows named from the screen:
     * - +0x10, Sun card: 1 at 23638 as Castle Wall's boss fell, its "Sun card" text box at 23691;
     *   2 at 24081. Used at 46094 (the pause menu showed the red card, the clock 01:26) and 49308:
     *   both times the clock went to 6:00 (47274 read 06:20, 50894 6:30).
     * - +0x11, Moon card: 1 at 23691, 2 at 23963. Used at 28012 (the menu showed the blue card,
     *   the clock 11:08) and 47274 (blue card, 06:20): both times the clock went to 18:00 (28518
     *   18:04, 48000 18:07).
     * - +0x12, Winch Lever: 1 at 24467 in the sack room, its "Winch Lever" text box at 24550; 0 at
     *   27226, when the player used the winch.
     * - +0x04, Roast beef: 1 at 33928 in the Villa's garden, "Roast beef" on screen at 33988 and
     *   34048; held 1 in every play snapshot to 147000, 0 as the credits clear the game (149089).
     * - +0x1E, Deck Key: live (the PC, 2026-12-07), 0 to 1 at 20:57:43 as the
     *   maintainer picked up the Deck Key on Foggy Lake (map 0x10), its event flag 0x27C set at
     *   20:57:44 (`eventFlags`); 0 again at 21:01:37 at a door, flag 0x28E set with it, and the
     *   room changed to map 0x11 at 21:01:40.
     * Keys, each picked up and then spent at a door (the frames of the rise and the fall), named by
     * the text box 60-120 frames after the rise:
     * - +0x24, Art Tower Key 2: 48034 to 50764, "Art Tower Key 2" at 48094 and 48154.
     * - +0x25, Control Room Key: 74635 to 75921, "Control Room Key" at 74695 and 74755.
     * - +0x29, Clocktower Key B: 101324 to 101451, "Clocktower Key B" at 101451.
     * - +0x22, Clocktower Key D: 105493 to 105921, "Clocktower Key D" at 105553 and 105613.
     * - +0x27, Clocktower Key E: 107145 to 107826, "Clocktower Key E" at 107205 and 107265.
     * +0x28 held 1 from 99631 to 100379 (a key spent at a door), but its text box was queued
     * behind "Red jewel(L)" (99691, 99751); the poke run below names it. Watched from frame 6000
     * to the movie's end, no other byte of +0x00 to +0x0C and +0x15 to +0x2C ever changed; +0x0D
     * to +0x14, watched from 22908 to 59100 and read at every snapshot elsewhere, changed only as
     * above.
     * The rest, poked (2026-12-08, TAS 10360S resumed at 9000 on Forest of Silence in BizHawk
     * 2.9.1, where Cornell carries nothing): each count written at 9010 to a value no other byte
     * held, then Start, A on Item and D-pad down through the item panel, which lists each carried
     * item's name with ×N:
     * - `verify/castlevania-legacy-of-darkness-items.pokes` (+0x00 1, +0x01 2, +0x02 3, +0x03 4,
     *   +0x05 5, +0x06 6): Roast chicken ×04, Healing kit ×05, Purifying ×06, Special1 ×01,
     *   Special2 ×02 (9264 to 9512; the panel shows five rows and +0x02's was below them).
     * - `-items-all.pokes` (each of +0x02, +0x07 to +0x0F, +0x13 to +0x1D, +0x1F to +0x21, +0x23,
     *   +0x26, +0x28 and +0x2A to +0x2C set to its own index, the panel's ×N in decimal): Cure
     *   ampoule ×07, PowerUp ×08, Special3 ×02, The contract ×13, Magical Nitro ×14, Mandragora
     *   ×15, Oldreys Diary ×19, Crest Half A ×20, Crest Half B ×21, Rose Brooch ×22, Archives key
     *   ×23, Left Tower Key ×24, Storeroom Key ×25, Garden Key ×26, Copper Key ×27, Chamber Key
     *   ×28, Execution Key ×29, Rose Garden key ×31, Thorn Key ×32, Clocktower Key C ×33, Art Tower
     *   Key 1 ×35, Wall Key ×38, Clocktower Key A ×40 (9268 to 10254, the cursor stopping on the
     *   last). `-items-older.pokes` set the ten bytes above (+0x04 to +0x29) each to its index:
     *   Roast beef ×04, Sun card ×16, Moon card ×17, Winch Lever ×18, Deck Key ×30, Clocktower Key
     *   D ×34, Art Tower Key 2 ×36, Control Room Key ×37, Clocktower Key E ×39, Clocktower Key B ×41
     *   (9268 to 9642). In the first two runs ×09 to ×12 and ×42 to ×44 were never listed: +0x09 to +0x0C and +0x2A to +0x2C name
     *   nothing in the panel, and aren't read.
     */
    items: 0x801cab47,
    /*
     * u16 hour and u16 minute of the game's clock (GameShark "Hour of day" 801CAB21, "timer"
     * 811CAB22). The pause menu's clock read 11:08 (frame 28012), 01:26 (46094) and 06:20
     * (47274), each matching; the hour moved to 18 after both Moon cards and to 6 after both Sun
     * cards (`items`), and ran 8 to 11 through Castle Wall (20080-28012).
     * The HUD's clock face (a 12-hour dial, the blue hand the hour, the red the minute) follows them
     * at once when poked (2026-12-08, TAS 10360S on Foggy Lake in BizHawk 2.9.1,
     * `verify/castlevania-legacy-of-darkness-hud.pokes`): 06:00 (hour hand at 6, minute hand up,
     * 1820), 12:00 (both up, 2050), 18:00 (2340) and 03:30 (hour hand at 3, minute hand down, 2640);
     * unpoked, 00:06 at 1500 put the minute hand near 1. Its icon is a sun from 06:00 and a moon from
     * 18:00 (`-redraw.pokes`, 05:58 and 17:58 poked and left to run): the moon
     * at 05:59 (1730), the sun at 06:00 (1775, after a lag: 1750 still the moon), the sun at 17:59
     * (2030), the moon at 18:00 (2075).
     */
    hour: 0x801cab20,
    minute: 0x801cab22,
    /*
     * u16, the character the player plays, read in play (state 3) only: 0 Reinhardt, 1 Carrie, 2
     * Cornell, 3 Henry (`CHARACTERS` in source.ts). A lead from moisesPC/cvlod_extendedStageSelect's
     * `save.h` (MIT, `enum_player_character`), then four blind runs of the US ROM in BizHawk 2.9.1
     * (2026-12-07) loading a save shared on GameFAQs (22810), each taking Normal and pushing the
     * stick right 0 to 3 times at the player select (Cornell, Reinhardt, Carrie, Henry, cursor on
     * Cornell): from the pick to the run's end at 7200 it read 2, 0, 1 and 3 (the one-push run's
     * screenshot at 3240 has the cursor on Reinhardt as it reads 0); the other three runs' intros
     * at 7200 name Reinhardt, Carrie and Henry and show their models. It is 2 in every play frame of TAS 10360S
     * (Cornell). Outside play it isn't the character: it takes the loaded file's value at the file
     * select (3 from frame 2640, state 8) and changes at the pick, and it stays 0 through the
     * attract demo (state 7), where Cornell plays.
     */
    character: 0x801cab34,
    /*
     * u32, a pointer to the game's state manager: the object (id 1, no parent) whose s32 at
     * `GAME_STATE_MANAGER.state` holds which of the game's states runs. A lead from the LoD
     * recomp's symbol list (fliperama86/cvlod_recomp, GPL-3.0, facts only): its `gamestate_change`
     * (0x8000053C) loads this pointer and stores the next state's id, negated, at +0x24, and
     * `GameStateMgr_execute` (0x80000578) builds the state when it reads a negative id there.
     * In every snapshot of both sets (TAS 10360S and the attract run, 400 of them) it pointed to
     * an object with id 1 and no parent; it is 0 only at boot (frames 23 and 26 of both).
     */
    gameStateManager: 0x800c1520,
    /*
     * The save's event flags: 46 u32 (184 bytes), flag f at byte f >> 3, bit 0x80 >> (f & 7). The
     * layout is a lead from moisesPC/cvlod_extendedStageSelect's `save.h` (MIT: `event_flags[46]`
     * first, the character at +0xD4, which puts it here, `character` being 0x801CAB34). In TAS
     * 10360S each item a spawn entry placed (pins.ts) set the flag its entry names between the
     * count's rise and the pickup's text box, and not before: 0x42 (Winch Lever, 24467 to 24550),
     * 0x60 (Roast beef, 33928 to 33988), 0x287 (Art Tower Key 2, 48034 to 48094), 0x288 (Control
     * Room Key, 74635 to 74695), 0x28A (Clocktower Key B, 101324 to 101451). Read as one u32 or
     * as bytes, only the high-bit-first order gives all five. The US ROM's spawn gate (code at
     * 0x801420A8) tests these flags for its 0x20 and 0x80 entries.
     * Live (the PC, 2026-12-07, on Foggy Lake): byte 39 went 0x02 to 0x0A (20:55:38) and
     * 0x0A to 0x0E (20:57:13), once at each of two mast switches (flags 0x13C, 0x13D); 0x27C (byte
     * 79, 0x08) was set a second after the Deck Key's count rose (20:57:44), and 0x28E (byte 81,
     * 0x02) as the key was spent at a door (21:01:37). No variable of any spawn entry in the US ROM
     * holds 0x27C (nor 0x28E or the switches' flags), so no item pin is the Deck Key: whatever
     * placed it isn't a spawn entry the pins read.
     */
    eventFlags: 0x801caa60,
    eventFlagBytes: 184,
    /*
     * u8, the low byte of the save's flags (u32 at 0x801CAB18, the save's +0xB8; the lead's
     * `flags`, whose EASY, NORMAL and HARD are 0x10, 0x20 and 0x40). The spawn gate (0x801420A8)
     * reads this word and lets an entry with difficulty bits spawn only when the bit (0x100,
     * 0x200, 0x400) matching the set one of 0x10, 0x20, 0x40 is set. It read 0x20 in every TAS
     * play snapshot and in the save runs, which picked Normal on screen; there, entries with 0x200
     * spawned and those with only 0x100 or 0x400 never did (TAS, 2026-12-07).
     */
    saveFlags: 0x801cab1b,
    /*
     * u8, the top byte of the save's u32 player status (0x801CAB84; the place is a lead from the
     * Castlevania 64 decomp's save layout, k64ret/cv64, no licence, facts only; GameShark "Status"
     * names the same byte). LoD's bits are not Castlevania 64's: there 0x10 is poison and 0x08
     * vampirism. Here, poked and held in TAS 10360S on Foggy Lake (BizHawk 2.9.1, 2026-12-08, a
     * poke-and-watch run): 0x08 from frame 1950, the HUD's status read poison at 1980 and 2100,
     * health drained 9250 to 3700 and the s16 at 0x801CAB88 counted down; 0x04 from 2450, the HUD
     * read vampirism at 2480 and 2570; 0x10 (1700) and 0x20 (2200), the HUD read good; 0 from
     * 2700, good at 2730, 2820 and 2990. Two more runs that day, each byte held about 250 frames
     * from frame 1700: 0x01, 0x02 and 0x40, the HUD read good (1820, 2070, 2320); 0x80, the HUD
     * read good while health fell to 0 within 30 frames and the game went to game over (2480,
     * 2570; state 11 from 2700); 0x0C, the HUD read one combined word, vampirism first (1850 to
     * 1950), and health drained 10000 to 6650. Every bit of the byte has now been held on screen.
     * Unpoked, it read 0x10 from TAS frame 14926 to 19624 with the HUD good, and 0 through the
     * live run (2026-12-07), where nothing poisoned or bit him.
     */
    status: 0x801cab84,
} as const;

/*
 * The state manager's fields. `state` is the game's state id (s32); while a change is pending it
 * holds the next id negated. The ids are named by moisesPC/cvlod_extendedStageSelect's
 * `gamestate.h` (MIT), each one seen below checked against BizHawk's screenshot:
 * - 1, Konami logo: the KCEK and Konami logos (attract 1200, 29100);
 * - 3, gameplay: every TAS snapshot from Foggy Lake's start (1064) to the end but the credits;
 * - 4, the Controller Pak warning (attract 300 to 900);
 * - 5, the opening: the forest chase, the castle, the skeletons on map 0x2B, the story text, the
 *   other characters' stages (maps 0x09 to 0x0C, 0x14, 0x15), and the title art at its end
 *   (attract 2138 to 26100, and from 29400 to the run's end at 40000);
 * - 6, the title screen with its two-item menu (the save runs of 2026-12-07, frames
 *   1920 to 2040, after Start skipped the opening);
 * - 7, the attract demo: Cornell on Foggy Lake with the HUD up (attract 26400 to 28800);
 * - 8, the menus before play: the save-data menu, the file select,
 *   the difficulty and the player select (TAS 674; the save runs from 2160 until play, 3480 to 3720);
 * - 10, the ending's credits (TAS 141000 to 147000);
 * - 12, the Expansion Pak screen (attract 1352 to 2100).
 * Pending (negative) ids showed black or fading frames between those: TAS 157, 309, 434, 788 to
 * 1035 and 149089 (the end card); the attract run at each map change inside the opening (5016, 6055,
 * 6991 ...), 26390 and 29383. 2 and 9 (options) were never seen; 11 (game over) was, from 2700 in
 * a status poke run (2026-12-08), the Game Over screen and its menu on screen.
 */
export const GAME_STATE_MANAGER = {
    state: 0x24,
} as const;

/*
 * The game's list of the enemies spawned in the room (`enemy_list` in the sister game's decomp,
 * k64ret/cv64 `enemy_list.h`, facts only: an s32 count, then entries of a state and an actor
 * pointer, compacted on removal). LoD's is laid out differently, so the sister game's shape scan
 * found nothing (README); it was found from the code:
 * - fliperama86/cvlod_recomp's symbol list (GPL-3.0, facts only) names `EnemyList_init` at
 *   0x80045640. In the TAS's RAM it zeroes 0x308 bytes from 0x800F9120 (`lui`/`addiu` to that
 *   address, `addiu` 0x308, then a call to the zeroing routine at 0x80000F30).
 * - The next routine (0x80045668, the sister game's `EnemyList_addOrModifyEntry`) reads the s32 at
 *   0x800F9120, refuses to add at 24 or more (`slti` 24), walks entries from 0x800F9124 in steps of
 *   0x1C comparing its actor argument with the word at +0x18, keeps the state word's high 24 bits
 *   and ors the new state into its low byte, stores the actor at +0x18 and counts one up. The one
 *   after (0x80045740) walks the same entries for an actor and returns its entry.
 * - The recomp's notes on the Art Tower knight (actor 0x20DD) say it sets "enemy-list state 0x03
 *   when far and 0x23 when near": the knights' entries read 0x23 at TAS frame 46094.
 * The states read across the TAS follow the sister game's flags (ALIVE 0x01, ACTIVE 0x02,
 * ATTACKING 0x04, DYING 0x10): 0 for a skeleton still under Castle Wall's floor, invisible at its
 * mark (23450 to 24150, frames where the screen shows the floor there), 3 for an enemy on screen,
 * 7 for a bat diving at the player (24450 to 24750), 0x12 for the Forest's giant skeleton as it
 * collapsed (19578, 19579) and 2 for a skeleton burning away (3285) and for Foggy Lake's boss after
 * its fall (6565 to 6985). Only the alive bit (0x01) is shown.
 */
export const ENEMY_LIST = {
    address: 0x800f9120,
    /* s32, the entries in use, compacted at the front */
    count: 0,
    entries: 4,
    entryBytes: 0x1c,
    slots: 24,
    /* the entry's u32 state, its low byte the flags above */
    state: 0,
    /* the entry's u32 actor pointer */
    actor: 0x18,
    alive: 0x01,
} as const;

/*
 * Fields of an enemy's actor (the game's 0x74-byte object): its u16 object id at +0 (the s16
 * `OBJ_ID`, read unsigned so ids compare as the hex the recomp lists) and at +0x24 the pointer to the model it is drawn from (the sister game's
 * `Actor.model`), whose position is at `PLAYER_MODEL.position` as the player's is. That position
 * marked on BizHawk's screenshot lands at the enemy's feet or base (ENEMY_TYPES' frames).
 */
export const ENEMY_ACTOR = {
    id: 0,
    model: 0x24,
    readBytes: 0x28,
} as const;

/*
 * The enemy types shown, by the actor's object id, each one's alive entries projected onto
 * BizHawk's screenshot in at least three frames and seen on the creature (its feet or base, a
 * floating one's centre). The
 * camera: the view matrix the game builds at 0x801CAE38 (the recomp's `gfx_build_cull_list`
 * projects through it), a 52° vertical field of view (the f32 52 before the 4/3 aspect in each of
 * the game's 11 perspective rows at 0x800AE568), 320 × 240. Frames from the TAS's enemy windows
 * (README, Verification), the folder `CVLOD_ENEMY_SNAPSHOTS` names (`enemies.test.ts` pins them):
 * - 0x20F0, Forest of Silence's hunched green creatures: 7590, 7650, 7710, 7770.
 * - 0x20CE, the Villa's hounds: 31980 (state 0x0B, hit), 32040, 32100. Their three dormant entries
 *   (state 0) sit by the gate with nothing there (31920); each turns 0x12 as its body falls.
 * - 0x20E7, the figure on a cart in the Villa's maze: 35840, 35900, 36140 (it runs behind the
 *   hedges in the rest).
 * - 0x252, the Tower of Science's red laser boxes: 71400 (its beam on screen), 71520 and 71580
 *   (the lock-on reticle on it).
 * - 0x20E8, Tower of Execution's axe-carrying creatures: 86820, 86880, 86940 (hit at the mark).
 * - 0x20DF, the Tower of Sorcery's green statues (state 0x103): 92520, 92580, 92820, the reticle on
 *   them.
 * - 0x20CC, Castle Wall's two dragons, whose necks come out of the tower: 22908 to 23450 (TAS
 *   10360S, state 3), the mark where both necks join it; 0 from 23550, after they fell.
 * - 0x20DD, Art Tower's two knights beside the statues: 45840 (state 3), 45870 and 45900 (0x23,
 *   striking), both marks at their feet; 2 while they stand as statues (45780).
 * - 0x23E, the Tower of Sorcery's big blue crystal, at its centre (it floats): 93060, 93090, 93120,
 *   93135 (state 1, the lock-on reticle on it in each, the mark within 6 px of the reticle's centre),
 *   0 at 93000 before the player nears it. The small crystals around it (0x23A to 0x23D) read 0.
 * - 0x20E9, the Forest's giant skeleton: 18000 (its right foot), 19000 (crawling, at its lower
 *   bones), 19400 (its right foot), state 3. The point is the base between its feet: in its wide
 *   lunge (18600, state 3) that is 35 px from either foot. The code loaded with it (0x803BF298 to
 *   0x803C3B78 in the 18600 snapshot) calls the list's add routine (0x80045668, which replaces the
 *   state's low byte; called through `lui`/`addiu` and `jalr`, the argument in a1 often set in the
 *   delay slot) with 2 from five places, 3 from three, 0x12 from one, 0 from one and a loaded word
 *   from one: it reads 2 or 0x0A (18060 to 18540, 18800, 19200) while it walks or is hit, so its
 *   dot shows only in its state-3 moves. Which moves those are isn't known, so the alive rule stays
 *   the bit.
 * - 0x20D8, Foggy Lake's boss, at its body joint (ENEMY_BODY_JOINTS), on its trunk: 6410, 6425,
 *   6470, 6550 (state 3 from 6410 to 6550, the boss bar up). It reads 2 from 6565, its bar short
 *   then gone (6625) as it sinks (6925, 6985): its code (0x80380608 to 0x80387240 in the 6685
 *   snapshot) calls the add routine with 3 from four places, 2 from one, 0x10 from one, 0 from two
 *   and a register from one, so 2 is a state of its own, not alive, and isn't drawn.
 * The other ids the list held weren't seen alive on screen in three frames, so they aren't shown
 * (README, Limitations): 0x20E4 (skeletons; the only alive entry in the TAS is off screen; two
 * three poke runs from 24081 didn't raise Castle Wall's four dormant ones, 70 to 140 units below
 * the player's floor: their entries held at 3 changed nothing on screen, the list mirroring the
 * actor's own state; the player's model position held beside one was put back by the game each
 * frame (24105 read the movie's (216, 313, 79)); and his source position (+0x1C of the struct the
 * word at 0x801CAC24 points to, 0x8034827C at 24081) held at (60, 240, 55) for 10 frames moved
 * him there, within 15 units of the one at (51, 234, 42) at 24105, and down into the courtyard
 * below by 24120, yet all four read 0 to 24300 while his model fell past them to y 90),
 * 0x20AA (bats or flying heads: the model's root doesn't move as the bat flies, (83, 90, 21)
 * through 24425 to 24575 while it dives at the player, and its child joints (MODEL_NODE.translation)
 * sit within 12 units of it; at 83630 to 84050 the roots stand over Tower of Execution's lava with nothing drawn there),
 * 0x20EA (alive only off screen), 0x20DE (alive only off screen, 5292), and 0x8000 (one alive frame on screen, 101451).
 */
export const ENEMY_TYPES: ReadonlyMap<number, string> = new Map([
    [0x20f0, 'Enemy'],
    [0x20ce, 'Hound'],
    [0x20e7, 'Enemy'],
    [0x252, 'Laser turret'],
    [0x20e8, 'Enemy'],
    [0x20df, 'Statue'],
    [0x20cc, 'Dragon'],
    [0x20dd, 'Knight'],
    [0x23e, 'Crystal'],
    [0x20e9, 'Giant skeleton'],
    [0x20d8, 'Boss'],
]);

/*
 * Fields of a model node (the sister game's `Model`): its first child at +0x14 (a sibling at
 * +0x10) and the translation row of its own matrix at +0xA8, in world units, which for a child
 * joint carries its parents' moves (a root's equals its `PLAYER_MODEL.position`; the player's
 * matrix rows are at +0x78).
 */
export const MODEL_NODE = {
    child: 0x14,
    translation: 0xa8,
} as const;

/*
 * Types drawn at a joint of their model rather than its root, by how many first children down
 * the joint sits. Foggy Lake's boss (0x20D8): its root lies under the water at y −20, below the
 * bridge, so its mark falls off the body on screen; the joint two down (its first 0x0010 node)
 * sits on the trunk just above the water, y 29 to 37 through the fight, and its mark lands on the
 * trunk in the frames ENEMY_TYPES names, its x and z within 35 units of the root's.
 */
export const ENEMY_BODY_JOINTS: ReadonlyMap<number, number> = new Map([[0x20d8, 2]]);

/* Fields of the model `playerModel` points to (TAS 10360S). */
export const PLAYER_MODEL = {
    /* f32 x, y, z (y up); the evidence is under `playerModel` */
    position: 0x50,
    /*
     * u16 yaw θ, a full turn in 65536. It matched the rotation of the model's own matrix (row 0
     * at +0x78 is (cos θ, 0, −sin θ) times the model's scale) within 1° in 85 of the 87 play
     * snapshots; the other two (30000, 84000) caught him turning. In 36 of the 48 snapshots where
     * the trail shows him moving 5 units or more over 5 entries, he moved along θ + 90° measured
     * as atan2(dx, dz), within 2°: he faces (cos θ, −sin θ) in x and z. The other 12 caught him
     * turning, knocked back or stepping back (117000: turned round, 180° off).
     */
    yaw: 0x5e,
    /* bytes read from the model: up to the end of the yaw */
    readBytes: 0x60,
} as const;

---
gameId: castlevania-legacy-of-darkness
title: 'Castlevania: Legacy of Darkness'
builds:
  - id: ND4E.0
    label: US N64 ROM (sha1 879ead98…)
    verification: tas_verified
map:
  status: open
  assetSource: none
  geometry: none
  layers: none
  controls:
    panZoom: false
    rotate2d: false
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: true
  actors:
    enemies: none
    npcs: none
    rivalsOrPlayers: none
  pins:
    exits: false
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
    pointsOfInterest: false
panels:
  vitals: [health, jewels, subWeapon, powerUp]
  inventory:
    items: partial
    equipment: true
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [stages]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Castlevania: Legacy of Darkness

Built from GameShark leads and a search of a TAS replay's memory, each value checked across the
replay: the stage, health, red jewels, the sub-weapon and its power-up, the game's clock, the items
and keys the replay named, and the player's position and facing in his
room. No map is drawn yet: the room formats are written up below as far as they are known.

## Builds & Asset Extraction

- **Supported Build (`ND4E.0`)**: the US N64 ROM (`sha1 879ead98…`), the one TASVideos 10360S was made on.
  - **No decompilation** covers this game, so the addresses were found from a TAS replay (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replay's snapshots with `gameslate drive codes`.
- **Asset Extraction**: none yet.

## Map

- **Status (`open`)**: the live position is read, but no room is drawn yet, so the game is still owed a map (a position alone isn't `partial`).
- **You**: the player's model, through the pointer at `0x801CAC20`: its f32 x, y, z (y up) and its u16 yaw θ (a turn in 65536). The heading is θ in degrees, the game's own sense: he faces (cos θ, −sin θ) in x and z (the replay's walking frames, `addresses.ts`). The layer's heading sign and offset are for the first drawn room to settle. The room is `roomId`, the map id of the room he is in (`0x801CAB91`).
- **No position between rooms**: the stage byte (`0x801CAE79`) moves to the next room as a transition starts, while the old room is still drawn; until the room byte follows, the old room's position would land on the next room's map, so none is sent. Story scenes and the title send none either; on the title the model pointer isn't read at all: the title has no player, though the pointer holds a heap address there from frame 309.
- **No other actors**: enemies aren't read (Known Gaps).
- **What is known of the room formats** (from the player's ROM and the replay's RAM, on the dev machine; nothing derived is committed):
  - **Files**: the ROM's `Nisitenma-Ichigo` table (ROM `0xB1B88`, then 8-byte entries: start with bit 31 set when compressed, then end; 472 files). A compressed file is a 4-byte header and a zlib stream (k64ret/k64-rom-decompressors, MIT, documents the table).
  - **Room graphics**: map id *m* loads file *m* + 2 whole at segment 6 (checked by finding the file in RAM in 29 of the visited rooms). It is textures and F3DEX2 display lists whose vertices are s16 world units for part of the room: the player's height matched a floor triangle there in 18 snapshots (`addresses.ts`), but most rooms place pieces at run time (at frame 24000 on Castle Wall he stood 279 units above the only triangle under him, and in all four snapshots of Clock Tower's map 0x29, 260 above), so drawing the lists alone would put floors in the wrong place.
  - **Collision**: files between 52 and 94 hold lists of 0x40-byte polygons: f32 normal and plane distance, up to four s16 x, y, z vertices, u16 vertex count (3 or 4) and a u16 kind not yet named, then an s16 bounding box. Lists sit under headers (an f32 box, a segment-6 pointer and a count) with BSP-like trees and index lists, and a table at the file's end points at them. Forest of Silence (map 0) used file 52, loaded whole at `0x8039AA28`. The lists are in their own local frames, placed at run time, so where each goes isn't known yet.
  - **The way on**: find the code that places the room pieces (the map's model hierarchy, as in Castlevania 64's `Model_buildHierarchy`, and its collision equivalent) and read their placements from the ROM, then check every play snapshot lands on a drawn floor.

## Vitals, Inventory, Missions & Reference

- **Title**: from the Konami logo through the title and player select, the phase is the title at "Menus", with no vitals (a byte that holds 0x2C there and 0 in play).
- **Place**: the stage, from the map id, named where the replay showed the stage's title card or walked into the id from a named stage (`places.ts`). An id the replay never visited (another character's stage) reads as "an area not named yet", with its id, never as a guessed name. The opening and ending scenes (ids 0x2C, 0x2D) read as a cutscene.
- **Health**: the health bar's value, full at 10000, shown as a percentage.
- **Red jewels**: the HUD's count.
- **Sub-weapon** and **Power-up**: the HUD's box, as "None" or "Axe" (the only one the replay held; another shows its id), and the digit in its corner (1 to 3), shown only with a sub-weapon in the box, as the HUD does.
- **Clock**: two counters, **Hour** (0-23) and **Minute** (0-59), from the game's own clock: at 11:08 in the pause menu's header they read 11 and 8.
- **Items**: Roast beef, Sun card, Moon card, Winch lever, and the keys Art Tower Key 2, Control Room Key, Clocktower Key B, D and E, each with its count (×2), from the pause menu's item table. The rest of the table isn't read: the replay never showed those items' names.
- **Reference**: the stages GameSlate names.
- **AI**: the stage, vitals, sub-weapon, time of day and the items carried as facts, and a chip asking where to heal when health is under a third.

## Limitations

- **Not shown:** no map is drawn: the room formats are only partly known (`## Map`), so the map panel shows no room yet, only the position read. The main repo's `docs/maps-backlog.md` entry stays open.
- **Not shown:** enemies aren't read. The game keeps a 0xB8-byte model node for everything it draws (the player's is one: position +0x50, yaw +0x5E), and a skinned character's root node starts `0x1010B000`, so the other roots are the candidates. But their position isn't where the screen draws them: at frame 24000 the one other root read y 90 while the enemy stood on the player's floor (y 319) beside him, so a root's position is in a frame placed at run time, the same blocker as the rooms (`## Map`). Until that placement is found, an enemy can't be put on a map, and which roots are enemies (not NPCs or props), and when one is alive, isn't known either.
- **Not shown:** gold and the status (poison, vampirism): the HUD showed zero gold and a normal status in every play snapshot, so neither ever changed on screen. Watched from frame 6000 to the end, the GameShark gold word (0x801CAB40) never changed; its status byte (0x801CAB84) read 0x10 from 14926 to 19624 while the HUD showed a normal status (15000, 18000), so it isn't the HUD's status as the list says.
- **Not shown:** the other items and keys (healing items, the other stages' keys). A key is read only once the replay showed its name in a pickup's text box; one more key (0x801CAB6F, held from frame 99631 to 100379 in the Clock Tower) had its text box queued behind a red jewel's, so it stays unread. The rest of the table never changed in the replay, so nothing ties those bytes to names; the GameShark list's order is a lead, not a source.
- **Not shown:** which character is playing isn't read, nor the other characters' stages. The replay plays Cornell alone (the pause menu names him), so a character byte would hold one value from boot to the end, like thousands of other bytes, and nothing tells them apart; the GameShark list's character byte (0x8031B22B) moved with the heap. A run with another character (Reinhardt, Carrie or Henry) is needed, and the same for their stages' ids.
- **Not shown:** the stages have no missions or collectibles: the pack lists the stages it names as reference only.
- **Not shown:** the player's position between rooms, in story scenes and on the title: the stage byte (`0x801CAE79`) moves to the next room as a transition starts, while the old room is still drawn, so none is sent until the room byte follows.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Can be wrong:** a room's first frame can read the new model at the origin before the game places it (frame 1064 read (0, 0, 0) on Foggy Lake's black first frame).
- **Can be wrong:** the heading on a map is unchecked: the convention comes from the replay's movement, not from a drawn room.
- **Can be wrong:** the title after a game over isn't confirmed: the replay reaches the title once, at boot. The first frames of boot (before frame 26) read as play at Forest of Silence with health 0.
- **Can be wrong:** the time of day is the game's clock as the pause menu shows it; the HUD's clock face wasn't checked against it.
- **Can be wrong:** not confirmed live: checked against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.
- **Not supported:** one character. The replay plays Cornell, so only his stages are named; another character's stage reads as "an area not named yet", with its id.
- **Not supported:** any build but the US ROM (`ND4E.0`).

## Verification

- **Sub-weapon, power-up, clock, items and keys, 2026-12-06**: the same movie replayed in BizHawk 2.9.1 from its frame-6000, 22908 and 33000 states with `--watch` on the HUD bytes and the item table to the movie's end, then each change set against BizHawk's screenshot 60-240 frames later. The sub-weapon went from none to the axe at 6114 (an empty box to 6000, the axe from 7277); the power-up digit read 1, 2 and 3 at 12 snapshots. The Sun card counted 1 at 23638 ("Sun card" on screen at 23691) and 2 at 24081; the Moon card 1 at 23691 and 2 at 23963; the Winch lever 1 at 24467 ("Winch Lever" at 24550) and 0 at 27226, at the winch. Each card's use showed in the pause menu (the blue card at 28012 and 47274, the red at 46094), with the clock 11:08, 06:20 and 01:26 matching the clock bytes, and the hour moved to 18:00 after each Moon card and to 6:00 after each Sun card. Roast beef rose at 33928 ("Roast beef" on screen at 33988). Each key rose at a pickup, showed its name 60-120 frames later, and fell to 0 at a door: Art Tower Key 2 (48034-50764), Control Room Key (74635-75921), Clocktower Key B (101324-101451), D (105493-105921) and E (107145-107826). The gold word never changed in the whole movie.

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`, including the player model through its pointer, the room-change gate, and the heading against the replay's trail at frame 33000.
- **Position, 2026-12-05**: in the 87 play snapshots with a room in, the model's position equalled the game's own trail of positions in 78, its matrix's translation in 71, and a floor triangle of the room's display lists in 18 (`addresses.ts`). Its yaw matched the matrix's rotation in 85, and the direction of travel in 36 of the 48 snapshots where he was walking.
- **TAS replay, 2026-12-04**: TASVideos 10360S ("Cornell", zggzdydp, BizHawk 2.9.1, the same ROM), replayed to its end (frame 155092) in BizHawk 2.9.1 by `gameslate drive tas --emulator bizhawk`. Snapshots every 3000 frames, at each change of the map id, and 240 frames after each change.
  - **Screens**: `screen.png` (drawn from RDRAM) came out blank for this game, so frames were judged by BizHawk's own screenshot (`bizhawk.png`).
  - **Jewels** matched the HUD at 0, 5, 48, 50, 53, 59 and 77. **Health** matched the bar: full, 44%, two thirds, and empty at 1. **Fourteen stage ids** matched their title cards (`addresses.ts`). The title byte, watched through the whole movie, changed only at boot and at the game's start.

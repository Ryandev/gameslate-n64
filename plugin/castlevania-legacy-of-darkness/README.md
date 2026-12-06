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
  vitals: [health, jewels]
  inventory:
    items: none
    equipment: false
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
replay: the stage, health, red jewels, and the player's position and facing in his room. No map is
drawn yet: the room formats are written up below as far as they are known.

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
- **Reference**: the stages GameSlate names.
- **AI**: the stage and vitals as facts, and a chip asking where to heal when health is under a third.

## Limitations

- **Not shown:** no map is drawn: the room formats are only partly known (`## Map`), so the map panel shows no room yet, only the position read. The main repo's `docs/maps-backlog.md` entry stays open.
- **Not shown:** enemies aren't read: no actor list was confirmed against the screen. The game keeps models like the player's (position at +0x50, yaw at +0x5E) for everything it draws, but which are enemies, and when one is alive, isn't known.
- **Not shown:** gold, items and keys (the run never changed them), the time of day (it reads 0-23 and 0-59 at 0x801CAB21 and 0x801CAB22, but the HUD's clock face is too small to read in a snapshot), the status (poison, vampirism) and the sub-weapon aren't read yet.
- **Not shown:** which character is playing isn't read: the GameShark list's character byte (0x8031B22B) moved with the heap.
- **Not shown:** the stages have no missions or collectibles: the pack lists the stages it names as reference only.
- **Not shown:** the player's position between rooms, in story scenes and on the title: the stage byte (`0x801CAE79`) moves to the next room as a transition starts, while the old room is still drawn, so none is sent until the room byte follows.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Can be wrong:** a room's first frame can read the new model at the origin before the game places it (frame 1064 read (0, 0, 0) on Foggy Lake's black first frame).
- **Can be wrong:** the heading on a map is unchecked: the convention comes from the replay's movement, not from a drawn room.
- **Can be wrong:** the title after a game over isn't confirmed: the replay reaches the title once, at boot. The first frames of boot (before frame 26) read as play at Forest of Silence with health 0.
- **Can be wrong:** not confirmed live: checked against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.
- **Not supported:** one character. The replay plays Cornell, so only his stages are named; another character's stage reads as "an area not named yet", with its id.
- **Not supported:** any build but the US ROM (`ND4E.0`).

## Verification

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`, including the player model through its pointer, the room-change gate, and the heading against the replay's trail at frame 33000.
- **Position, 2026-12-05**: in the 87 play snapshots with a room in, the model's position equalled the game's own trail of positions in 78, its matrix's translation in 71, and a floor triangle of the room's display lists in 18 (`addresses.ts`). Its yaw matched the matrix's rotation in 85, and the direction of travel in 36 of the 48 snapshots where he was walking.
- **TAS replay, 2026-12-04**: TASVideos 10360S ("Cornell", zggzdydp, BizHawk 2.9.1, the same ROM), replayed to its end (frame 155092) in BizHawk 2.9.1 by `gameslate drive tas --emulator bizhawk`. Snapshots every 3000 frames, at each change of the map id, and 240 frames after each change.
  - **Screens**: `screen.png` (drawn from RDRAM) came out blank for this game, so frames were judged by BizHawk's own screenshot (`bizhawk.png`).
  - **Jewels** matched the HUD at 0, 5, 48, 50, 53, 59 and 77. **Health** matched the bar: full, 44%, two thirds, and empty at 1. **Fourteen stage ids** matched their title cards (`addresses.ts`). The title byte, watched through the whole movie, changed only at boot and at the game's start.

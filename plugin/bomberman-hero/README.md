---
gameId: bomberman-hero
title: Bomberman Hero
builds:
  - id: NBDE.0
    label: US N64 ROM (sha1 a36364b7…)
    verification: tas_verified
map:
  status: partial
  assetSource: local_rom
  geometry: vector_surfaces
  layers: single
  controls:
    panZoom: true
    rotate2d: false
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: false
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
  vitals: [health, bombs, fire, gems, score]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: []
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Bomberman Hero

Built from GameShark leads and the game's own debug display, checked across a TAS replay: the map
the game is on (its planet, area and stage), the player's position and facing on a top-down map
of that stage built from the player's ROM, and the HUD (health, bombs, fire, gems, score).

## Builds & Asset Extraction

- **Supported Build (`NBDE.0`)**: the US N64 ROM (`sha1 a36364b7…`), the one TASVideos 8700S was made on.
  - **No decompilation** covers this game, so the addresses were found from a TAS replay (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replay's snapshots with `gameslate drive codes`; and the debug display left in the ROM, whose format strings (`STAGE=%d AREA=%d MAP=%d CLEAR=%d`, `PLAY.POS X=%5d Y=%5d Z=%5d`, `PLAY.ROT …`) name the globals its code reads.
- **Asset Extraction** (`assets.ts`, from the player's own US ROM, nothing committed): one map for each of the 95 maps play happens on (a record with a planet, and not an event's), named by the planet, area and stage its record gives (`Planet 3, area 3, stage 1`; with its map number when two maps share a stage).
  - **Tables**: `mapRecords` (0x8010B3FC) and `mapFiles` (0x80108238) are static data, at their RAM address less 0x8000DAE0 in the ROM. A map's file entry gives the ROM span of its model.
  - **Packing**: each file is a u32 little-endian packed length, then a textbook LZSS stream (4096-byte window, `lzss.ts`).
  - **Licence**: no decomp covers the game, and no code is ported. `lzss.ts` is the textbook LZSS algorithm written here; only its parameters (the window's start at 4078, the little-endian u32 length prefix) are facts taken from the game's unpacker at 0x80014BA0. The addresses, the tables' layouts and the model format are facts read from the ROM and the replay's RAM.
  - **Model**: a header (`0x3634`), then 12-byte entries; those with the float 1.0, up to the one marked 1, are F3DEX display lists in segment 2 (the model) whose vertices are in world units. `model.ts` walks them.

## Map

- **Partial**: each map's floors (its model's triangles that face up), in eight height bands drawn low to high, x right and z down: the view from above, unmirrored. Walls and ceilings are left out.
- **Player**: the position (x, z on the map, y for height) and facing (an arrow; a facing θ looks along (sin θ, cos θ), so the arrow turns 180 − θ). Placed only in play: not under a fade (loading, the results and planet screens) nor on an event map (story scenes).
- **Not drawn**: enemies and items (the object array the player heads is a lead, below), and the ground some maps keep outside their display lists (Known Gaps).

## Vitals, Inventory, Missions & Reference

- **Health**: the bar's red segments, out of its length (which grows with Heart pickups).
- **Bombs and fire**: as the HUD shows them; the game stores each one less.
- **Gems**: the HUD's count.
- **Score**: the HUD's score; the game keeps it in tens.
- **Where**: planet, area and stage, from the map's record.
- **AI**: where the player is and the HUD as facts, and a chip when one health segment is left.

## Limitations

- **Not shown:** enemies and items aren't on the map. The player is the first object of an array at 0x80154150 (0x150 bytes each) that holds other objects too, but no field telling an enemy from an item or a dead slot from a live one was confirmed.
- **Not shown:** crystal keys, the card key and data disk, bomb types, Millian's treasures and the gold bombs aren't read yet (the lists name them, but the HUD never showed them in the snapshots checked).
- **Not shown:** which stages are cleared: the pack has no catalogue missions or collectibles, only the HUD's counts and where the player is.
- **Not shown:** some ground isn't drawn. Each model has entries after its display lists (a word of 7, then another) holding data in another form, likely a tile or height grid, not decoded. Most maps draw whole without them, but 0E (planet 1, area 2, stage 6) draws 36 triangles and 12 (planet 1, area 3, stage 3) 156, and the replay stands off their drawn floors at 45000, 57500 and 60000. Decoding those entries is what makes the map `done`.
- **Not shown:** walls and ceilings aren't drawn, only floors; the map is flat, seen from above, and can't be turned or tilted; there are no exit pins.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Can be wrong:** the health bar's longest and the gem count's limit aren't known. Health is held to the bar's length, the bar to at least its starting 4 segments, bombs and fire to the HUD's one digit, the score to its five, the position to the maps' s16 range and the facing to 0 to 360. The bar's longest isn't known (8 by frame 242500 of a 100% run), nor the gem count's limit (a byte).
- **Can be wrong:** not confirmed live: checked against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.
- **Not supported:** the title and menus aren't recognised. The replay's first snapshot (frame 2500) is already in play, so no title memory was seen. A screen that clears the HUD's bytes is refused with an error rather than shown as play, as is a map index past the 192 tables or a record pointer outside the static data.
- **Not supported:** map 6E (its record's kind 5) was never seen in the replay, so a poll on it throws rather than guess whether it is play or a scene. Its map is still drawn, since its record names a planet.
- **Not supported:** any build but the US ROM (`NBDE.0`).

## Verification

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`; `lzss.test.ts`, `model.test.ts` and `map.test.ts` drive the unpacker, the display-list walk, the drawing (where the affine puts a floor, which way the arrow points) and the extractor with a synthetic ROM.
- **TAS replay, 2026-12-04**: TASVideos 8700S ("100%", Captain_Forehead, BizHawk 2.8, the same ROM), replayed in BizHawk 2.8 by `gameslate drive tas --emulator bizhawk` with a snapshot every 2500 frames. The run was stopped at frame 242500 of 307110; its 97 snapshots were filed afterwards.
  - **Gems** matched the HUD at 14 frames, from 26 to 195. **Health** matched the bar at 4/4, 1/4, 2/5 and 8/8. **Bombs and fire** read one less than the HUD at 2/3, 3/4 (bombs) and 1/2, 2/3, 3/4 (fire). **Score** read a tenth of the HUD at 350, 135, 859 and 985.
  - **Maps and position** (`map.test.ts`, with `BMH_ROM` and `BMH_SNAPSHOTS`): all 95 play maps build schema-valid; 82 snapshots are in play, and 79 of them land on their map's drawing (the other three on 0E and 12, above); in 19 snapshots on 18 maps where the player stands, a drawn floor lies within one unit of the position's height, right under it. 15 snapshots read as loading (fades, results and planet screens) and place nothing.

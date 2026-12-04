---
gameId: bomberman-hero
title: Bomberman Hero
builds:
  - id: NBDE.0
    label: US N64 ROM (sha1 a36364b7…)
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
    position: false
    heading: false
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

A first cut, built from GameShark leads checked across a TAS replay: the HUD (health, bombs, fire,
gems, score).

## Builds & Asset Extraction

- **Supported Build (`NBDE.0`)**: the US N64 ROM (`sha1 a36364b7…`), the one TASVideos 8700S was made on.
  - **No decompilation** covers this game, so the addresses were found from a TAS replay (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replay's snapshots with `gameslate drive codes`.
- **Asset Extraction**: none yet.

## Map

- **Not drawn yet (`open`)**: no position is read, and no stage geometry is extracted (the main repo's `docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Health**: the bar's red segments, out of its length (which grows with Heart pickups).
- **Bombs and fire**: as the HUD shows them; the game stores each one less.
- **Gems**: the HUD's count.
- **Score**: the HUD's score; the game keeps it in tens.
- **AI**: the HUD as facts, and a chip when one health segment is left.

## Known Gaps

- **No stage or planet.** The GameShark lists name no stage id, and a search of the replay's snapshots found no byte that steps once per stage. Every poll reads as play at one place ("playing").
- **The title and menus aren't recognised**, for the same reason, and the replay's first snapshot (frame 2500) is already in play, so no title memory was seen. A screen that clears the HUD's bytes (a bar under its starting 4 segments) is refused with an error rather than shown as play; one that keeps them reads as play.
- **Not read yet**: crystal keys, the card key and data disk, bomb types, Millian's treasures and the gold bombs (the lists name them, but the HUD never showed them in the snapshots checked).
- **Bounds**: health is held to the bar's length, the bar to at least its starting 4 segments, bombs and fire to the HUD's one digit, and the score to its five. The bar's longest isn't known (8 by frame 242500 of a 100% run), nor the gem count's limit (a byte).
- **Not confirmed live**: confirmed against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.

## Verification

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`.
- **TAS replay, 2026-12-04**: TASVideos 8700S ("100%", Captain_Forehead, BizHawk 2.8, the same ROM), replayed in BizHawk 2.8 by `gameslate drive tas --emulator bizhawk` with a snapshot every 2500 frames. The run was stopped at frame 242500 of 307110; its 97 snapshots were filed afterwards.
  - **Gems** matched the HUD at 14 frames, from 26 to 195. **Health** matched the bar at 4/4, 1/4, 2/5 and 8/8. **Bombs and fire** read one less than the HUD at 2/3, 3/4 (bombs) and 1/2, 2/3, 3/4 (fire). **Score** read a tenth of the HUD at 350, 135, 859 and 985.

---
gameId: wave-race-64
title: Wave Race 64
builds:
  - id: NWRE.1
    label: US Rev 1 N64 ROM (sha1 508dfc2d…)
    verification: live_played
map:
  status: partial
  assetSource: local_rom
  geometry: route_lanes
  layers: single
  controls:
    panZoom: true
    rotate2d: true
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: false
  actors:
    enemies: none
    npcs: none
    rivalsOrPlayers: dots
  pins:
    exits: false
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: false
    customNotes: true
    wayfinding: false
panels:
  vitals: [place, lap]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [courses, modes]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Wave Race 64

## Builds & Asset Extraction

- **Supported Build (`NWRE.1`)**: US Rev 1 N64 ROM (`sha1 508dfc2d…`), built byte-identically by `triage-Wave-Race-64` (`tools/wr64-addresses.json`, `RiderStruct` `0x378`).
- **Asset Extraction (`gameslate extract-assets wave-race-64`)**: Reads the course files copied by `D_800DC698` (`0x80306800`) and the Normal / Hard / Expert node & buoy lists selected by `func_80071E70` (`plugin/wave-race-64/course.ts`) across all 9 courses.

## Map

- **Geometry & Camera (`partial` · `route_lanes`)**: Draws the water lane band the riders race along, the start line, and red/yellow slalom buoys (`func_8006BE74`, filtered by active difficulty via `pinRules`), with pan/zoom and 2D rotation.
- **Live Entities**: Player 1's jet ski position and facing vector, plus rival CPU / Player 2 riders.
- **Pins**: Red (pass right) and yellow (pass left) buoys and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Vitals**: Race rank (`1`..`4` in Championship and 2P VS), lap (`1/3`), course, mode (Championship, Time Trials, Stunt Mode, 2P VS, Dolphin Park Warm-Up), and difficulty.
- **Inventory**: Selected rider (`Dave Mariner`, `Ryota Hayami`, `Ayumi Stewart`, `Miles Jeter` as `equipped`).
- **Reference & AI**: Courses and race modes reference, live race state facts, and course tips chips.

## Known Gaps

- Shoreline terrain, islands, and ramps inside unsplit MIO0 course meshes and Reverse-mode mirrored courses are not yet drawn (`route_lanes` only).
- Race clock, Stunt Mode score, and Championship save trophies are unnamed in the decomp and not yet read.
- US Rev 0 (`NWRE.0`) is not supported (US Rev 1 `NWRE.1` only).

## Verification

- Verified live in Gopher64 (Dolphin Park Warm-Up + Sunny Beach Championship) and RetroArch (40/40 rider samples on Sunny Beach Normal landed within 15 px of the extracted lane band; `test/wr64-map.test.ts`).

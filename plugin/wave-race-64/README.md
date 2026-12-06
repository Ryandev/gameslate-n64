---
gameId: wave-race-64
title: Wave Race 64
builds:
  - id: NWRE.1
    label: US Rev 1 N64 ROM (sha1 508dfc2d…)
    verification: live_played
map:
  status: done
  assetSource: local_rom
  geometry: vector_surfaces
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
    pointsOfInterest: true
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

- **Geometry & Camera (`done` · `vector_surfaces`)**: Draws each course's land from the game's own collision data in the course file (`plugin/wave-race-64/terrain.ts`): the ground triangles `func_8007F448` finds the floor in (`D_800D6B1C`… tables), split at the water line into shallows, shore and land (ramps and jumps above the water show as land), and the walls `func_80051CB4` pushes riders off (`D_800D699C`… tables) as banks. Over it: the water lane band the riders race along, the start line, and red/yellow slalom buoys (`func_8006BE74`, filtered by active difficulty via `pinRules`), with pan/zoom and 2D rotation.
- **Live Entities**: Player 1's jet ski position and facing vector, plus rival CPU / Player 2 riders.
- **Pins**: Red (pass right) and yellow (pass left) buoys and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Vitals**: Race rank (`1`..`4` in Championship and 2P VS), lap (`1/3`), course, mode (Championship, Time Trials, Stunt Mode, 2P VS, Dolphin Park Warm-Up), and difficulty.
- **Inventory**: Selected rider (`Dave Mariner`, `Ryota Hayami`, `Ayumi Stewart`, `Miles Jeter` as `equipped`).
- **Reference & AI**: Courses and race modes reference, live race state facts, and course tips chips.

## Limitations

- **Not shown:** the race clock, the Stunt Mode score and the Championship save's trophies: they're unnamed in the decomp and not yet read.
- **Can be wrong:** in a 2P VS race the map shows the one-player walls. 2P VS reads its own tables (`D_800D6A5C`…, and on Drake Lake and Port Blue another course file). Compared on 2026-12-03, they hold the same ground triangles and a variant set of walls (Drake Lake: 39 of the 1P map's 63 walls shared, of 47; Port Blue: 109 of 117, of 109).
- **Can be wrong:** the shoreline: the water line is taken as y 0 (the ground's heights and the visible beaches agree; the wave code isn't traced). Only Sunny Beach's terrain is checked against live rider positions (`map.test.ts`); the other eight come from the same tables: on all nine, every rebuilt triangle's centre passes the game's own inside test against its raw record (ROM-gated test), and the counts match an independent reading. A triangle within 0.001 of y 0 counts as on the water line.
- **Can be wrong:** maps built with n64 0.62.0 or earlier tag their buoy pins `Buoys`, which the pack no longer declares (it declares `buoys`): those buoys show on the map with no Buoys toggle until the maps are rebuilt. A new plugin release changes the asset code, so the cog's Rebuild remakes them, but nothing rebuilds them on its own.
- **Not supported:** Reverse mode's buoys: Reverse reuses the same terrain with its own buoy lists (`D_800D6564`…), which are not read yet; whether its picture is mirrored on screen is untraced.
- **Not supported:** US Rev 0 (`NWRE.0`): only US Rev 1 (`NWRE.1`).

## Verification

- Terrain: the reader's wall and ground counts for all nine courses match an independent decode of the tables (Sunny Beach 49 walls, 231 triangles; Port Blue no ground), every rebuilt triangle's centre passes the game's own inside test, and the eight live Sunny Beach rider samples sit off the drawn land.
- Shoreline (ROM-gated, `map.test.ts`): each course's drawing holds exactly the wall lines and shallows / shore / land triangles the tables give (walls, shallows, shore, land: Dolphin Park 55, 0, 70, 30; Sunny Beach 49, 76, 125, 30; Sunset Bay 63, 0, 16, 16; Marine Fortress 92, 0, 38, 40; Drake Lake 72, 0, 16, 6; Port Blue 117, 0, 0, 0; Twilight City 78, 0, 10, 6; Glacier Coast 59, 294, 7, 4; Southern Island 127, 0, 125, 40), and on all nine the start and every buoy float: wherever a ground triangle lies under one, its plane is below the water line there (Sunny Beach's sit over −50 shallows, Southern Island's second buoy over a shore triangle's wet side).
- Verified live in Gopher64 (Dolphin Park Warm-Up + Sunny Beach Championship) and RetroArch (40/40 rider samples on Sunny Beach Normal landed within 15 px of the extracted lane band; `map.test.ts`).

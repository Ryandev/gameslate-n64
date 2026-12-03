---
gameId: f-zero-x
title: F-Zero X
builds:
  - id: CFZE.0
    label: US N64 ROM (md5 753437d0…)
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
panels:
  vitals: [place, lap, energy, raceTime]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: false
  reference: [cups, classes]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# F-Zero X

## Builds & Asset Extraction

- **Supported Build (`CFZE.0`)**: US N64 ROM (`md5 753437d0…`), built byte-identically by the `fzerox` decomp (`tools/fzx-addresses.json`, `Racer` `0x3A8`).
- **Asset Extraction (`gameslate extract-assets f-zero-x`)**: Evaluates each course's cardinal spline control points, per-point tensions, left/right track radii, banking, and shape (`course.c`, `plugin/f-zero-x/course.ts`) across all 24 cup courses + Death Race.

## Map

- **Geometry & Camera**: Top-down track ribbon (`vector_surfaces`) shaded by track cross-section (road, pipe/tunnel, cylinder/half-pipe, jump/air) and elevation, with rough dirt strips, ice slip zones, guardrail vs guardrail-less drop-off edges, green pit-zone edges, jump ramp plates, directional boost-pad chevrons (including on pipe/cylinder/half-pipe walls), and 6-mine landmine clusters (`course_gadgets.c`), recentered and started after the start-line segment exactly as the race engine lays it out. Supports pan/zoom and 2D rotation.
- **Live Entities**: Player 1's machine (`segmentPositionInfo.pos`, heading from `trueBasis.x`) and all active rival/player machines (`gRacers`, named by pilot with `(P2)`..`(P4)` in VS; retired/destroyed machines omitted).
- **Pins**: Start/finish line, pit recharge zones, and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Vitals**: Place, lap (`1/3`, omitted in Death Race), energy vs max energy, race timer, mode (GP, Practice, Time Attack, Death Race, VS), and difficulty class.
- **Inventory**: Pilot and machine (`equipped`, including Super Falcon / Super Stingray / Super Cat).
- **Missions**: Jack, Queen, King, and Joker Cup missions with Novice / Standard / Expert / Master steps (`gCupNumDifficultiesCleared`).
- **Reference & AI**: Cups/courses and difficulty classes, live race telemetry facts, and course tips chips.

## Known Gaps

- Procedurally generated X Cup courses (`x-cup-1`..`6`) and 64DD edit courses have no static ROM track to extract.
- X Cup completion is not stored in `gCupNumDifficultiesCleared`.

## Verification

- Verified live in RetroArch on Mute City GP (472/472 sampled machine positions across all 30 racers landed inside the drawn ribbon, headings within 1° median; `test/fzx-map.test.ts`) and in Gopher64 attract races.

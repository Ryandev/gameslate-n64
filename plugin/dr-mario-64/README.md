---
gameId: dr-mario-64
title: Dr. Mario 64
builds:
  - id: NN6E.0
    label: US N64 ROM (md5 1a793636…)
    verification: live_route
map:
  status: puzzle_panel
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
  vitals: [viruses, virusLevel, score, speed]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [rules]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Dr. Mario 64

## Builds & Asset Extraction

- **Supported Build (`NN6E.0`)**: US N64 ROM (`md5 1a793636…`), matched by `AngheloAlf/drmario64` (`tools/dm64-addresses.json`, C89 probe verified against `0x3C4` player struct stride).
- **Asset Extraction**: None required — Dr. Mario 64 is a single-screen falling-capsule puzzle game with no spatial world to extract.

## Map

- **Puzzle Game (`puzzle_panel`)**: Play takes place inside fixed 8×16 virus bottles rather than a navigable map, so `map_2d` is intentionally omitted, the pack declares `panels: { map: false }` so the app leaves the map panel out, and the companion focuses on live bottle telemetry, rules, and strategy.

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Remaining viruses in Player 1's bottle, virus level, capsule speed (Low / Med / Hi), score, player mode (1P, 2P VS, 4P, VS COM, Story), rule set (Classic, Flash, Marathon, Score Attack), and win/loss flags. Attract demos and the How-to-Play manual report as `title` and `cutscene`.
- **Reference & AI**: Game mode & combo rules, live bottle state facts, and strategy prompt chips.

## Known Gaps

- Live 8×16 bottle grid visualization (capsule/virus cell rendering in place of a map) and opponents' virus counts in 2P–4P VS are not yet rendered.

## Verification

- Verified live on ChimeraOS (RetroArch) and via `verify/dm64-1p-level10.json` (passed 3 consecutive runs, matching HUD 44 viruses, level 10, Med speed, score 0).

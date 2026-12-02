---
gameId: kirby-64
title: "Kirby 64: The Crystal Shards"
builds:
  - id: NK4E.0
    label: US N64 ROM (sha1 6cea2d46…)
    verification: live_route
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
  vitals: [hp, lives, stars, completionPct]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: false
  reference: [worlds]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Kirby 64: The Crystal Shards

## Builds & Asset Extraction

- **Supported Build (`NK4E.0`)**: US N64 ROM (`sha1 6cea2d46…`), built byte-identically by `farisawan-2000/kirby64` (addresses cited per function/symbol in `plugin/kirby-64/source.ts`).
- **Asset Extraction**: Not yet implemented (stage room geometry extraction is open on the maps backlog).

## Map

- **Status (`open`)**: Current world and stage/boss (`pop-star-1` … `dark-star`) are tracked live, while 2.5D stage path/collision floorplans and Kirby's live position are still open.

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Kirby's HP (`max 6`), lives, stars, save-file completion %, total Crystal Shards (`0..66`), and per-stage shard bitsets.
- **Missions**: One Crystal Shard mission per world (Pop Star through Shiver Star), with a step per stage. Shard bits and % update when the game saves at stage end.
- **Reference & AI**: World directory, shard progress facts, and stage shard prompt chips (suppressed in boss stages that have no shards).

## Known Gaps

- Stage map floorplans and Kirby's live position are not yet extracted.
- Current copy ability / power combo has no named symbol in the decomp yet and is not read.
- Mid-stage Crystal Shards appear in mission progress once the stage saves on exit.

## Verification

- Verified live via `verify/kirby64-pop-star-1.json` (passed 3 consecutive runs, matching HUD 6/6 health, 2 lives, 0 stars, and file-select completion %).

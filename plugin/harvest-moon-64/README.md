---
gameId: harvest-moon-64
title: Harvest Moon 64
builds:
  - id: NYWE.0
    label: US N64 ROM (sha1 90631460…)
    verification: live_route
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
    npcs: dots
    rivalsOrPlayers: none
  pins:
    exits: true
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: true
    wayfinding: false
panels:
  vitals: [gold, stamina, year, day, hour, weather]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [bachelorettes]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Harvest Moon 64

## Builds & Asset Extraction

- **Supported Build (`NYWE.0`)**: US N64 ROM (`sha1 90631460…`), matched by `harvestwhisperer/hm64-decomp` (`tools/hm64-addresses.json`, `Player` `0x78`, `Entity` `0x6C`, `npcInfo` `0x28`).
- **Asset Extraction (`gameslate extract-assets harvest-moon-64`)**: Decodes `loadMapAddresses` (`0x8002CFD4`) and reads uncompressed `MapGrid`, mesh `yOffset`/`fallbackHeight`, `TerrainQuad` heights, and `gridToLevelInteractionIndex` across all 47 playable locations.

## Map

- **Geometry & Camera**: Tile-grid floorplans (`vector_surfaces`) shaded by modal ground baseline into water/barrier, ground, terrace, and structure bands, stroked with `entity.c`'s 24-unit collision-step walls, supporting pan/zoom and 2D rotation.
- **Live Entities**: Pete's per-frame position from `entities[0].coordinates` (`ENTITY_PLAYER`), world-compass heading (`gPlayer.direction`, independent of L/R farm camera rotation), and all active loaded villagers (`npcs` + `entities` on `gBaseMapIndex`) with names and headings. Background cutscene watchers (`mine-2`, Winter Cave, 5 PM Farm) keep live map tracking active unless `ENTITY_MAP_SPACE_INDEPENDENT` is set.
- **Pins**: Doorways/area exits (`levelInteractions.c`), Shipping Bins, and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Season (`variant`), year, day, 24h clock, weather, gold, stamina vs `gMaximumStamina`, tool in hand, upgrades of all 5 upgradable tools (`sickle`..`watering_can`), item carried in hands, and affection (`0..255`) for Maria, Popuri, Elli, Ann, and Karen.
- **Reference & AI**: Bachelorette directory, calendar/stamina/affection facts, and daily priority / low-stamina prompt chips.

## Known Gaps

- Rucksack item slots, livestock counts, and Evaluation/Party photo album flags are not yet read.
- Naming a horse, baby, or animal mid-game uses `NAMING_SCREEN` and reports `phase: 'menu'`.
- Mountain 1's Winter frozen-lake geometry (`map 20`) uses the 3-season Spring base slice (`map 17`).

## Verification

- Verified live via `verify/hm64-new-game.json` (passed 3 consecutive runs) and against all 47 playable maps + all 113 ROM `spawnPointToPlayerCoordinates` (`test/hm64-map.test.ts`).

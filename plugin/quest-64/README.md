---
gameId: quest-64
title: Quest 64
builds:
  - id: NETE.0
    label: US N64 ROM (sha1 91b96e93…)
    verification: live_route
map:
  status: done
  assetSource: local_rom
  geometry: vector_surfaces
  layers: per_room
  controls:
    panZoom: true
    rotate2d: true
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: true
  actors:
    enemies: dots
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
  vitals: [hp, mp, defense, agility, elements, day]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: false
  reference: [places]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Quest 64

## Builds & Asset Extraction

- **Supported Build (`NETE.0`)**: US N64 ROM (`sha1 91b96e93…`), matched by `Rainchus/Quest64-Decomp` (`tools/q64-addresses.json`, `PlayerMainData` `0x4C`).
- **Asset Extraction (`gameslate extract-assets quest-64`)**: Walks `MapData` (`0x80054F10`), `MapData.unk2C` (`func_8000FCBC`), and `unkSubmapData.unk4`/`unk8` (`func_8000FDE0`) to build collision wall polylines and doorway pins across all 36 maps (258 submaps).

## Map

- **Geometry & Layers**: Per-submap walkable floor surfaces + collision wall floorplans (`vector_surfaces`, `per_room` keyed by `0x80084EE8`), stitching room boundaries across open doorway/road mouths and carving out interior buildings/pillars via `evenodd`, with pan/zoom and 2D rotation.
- **Live Entities**: Brian's position, heading (`180° - rot.y`), and active submap, plus villagers in the current submap (`gNPCData`, `D_8007BCE4`) as `npcs` and active battle monsters (`D_8007C998`, `D_8007C990`) as `enemies`.
- **Pins**: Submap/town/field doorway warps (excluding self-looping sandstorm warps) and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: HP/maxHP, MP/maxMP, defense, agility, experience, combined spirit element levels, in-game day, and dialogue/message-box state.
- **Boss Missions**: The eight bosses in `gBossData` order (`src/C120.c`), each a main mission named by its map (Connor Fortress, Windward Forest, Nepty, Baragoon Tunnel, Boil Hole, Brannoch Castle's first and second, Mammon) and done once its bit in `D_8007D19C` is set (the bit `func_8000B530` checks before loading the boss; `D_8004D740` makes boss *i* bit `1 << i`). The map/submap table is checked against the US ROM in `test/q64.test.ts` when `Q64_ROM` is set.
- **Reference & AI**: Celtland locations directory, live stat/location facts, and next-step / low-HP prompt chips.

## Known Gaps

- The Fire / Earth / Water / Wind split is still summed as one total: the decomp leaves `PlayerMainData.elements[4]` unnamed, and two cheat-code lists disagree on the byte order (`8107BAA4..7` Fire, Earth, Water, Wind; the start table `80053D28..B` Fire, Water, Wind, Earth). Settling it needs a run that sets the four bytes to distinct values and reads the status screen.
- Pouch items are not shown: `gInventory` (`0x8008CF78`, 150 bytes, searched by `func_80021240`) holds item ids that the decomp leaves unnamed, with no known empty-slot value.
- Boss missions are named by place, not by boss, and the beaten bits are unit-tested only (not yet seen set live). The jewels and orbs the bosses guard are not tracked.

## Verification

- Verified live via `verify/q64-new-game.json` (passed 4 consecutive runs), live RetroArch position samples walking out of Melrode Monastery, and all 17 `gSaveSpawnLocationTbl` inn spawns (`test/q64-map.test.ts`).

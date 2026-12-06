---
gameId: paper-mario-64
title: Paper Mario
builds:
  - id: NMQE.0
    label: US N64 ROM (sha1 3837f44c…)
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
    pointsOfInterest: false
panels:
  vitals: [hp, fp, bp, coins, starPoints, starPower]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: none
  missions:
    main: true
    side: true
    collectibles: true
  reference: [partners, areas]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Paper Mario

## Builds & Asset Extraction

- **Supported Build (`NMQE.0`)**: US N64 ROM (`sha1 3837f44c…`), built byte-identically by `pmret/papermario` (`tools/pm64-addresses.json`, `tools/gen-pm64-items.mjs`).
- **Asset Extraction (`gameslate extract-assets paper-mario-64`)**: Reads `gAreas` (`0x6E8F0`) and `ASSET_TABLE_FIRST_ENTRY` (`0x1E40020`), decompressing each room's Yay0 `<map>_hit` collision mesh (including all 19 `wMapHitName` overlay overrides) across all 25 playable areas (403 unique rooms).

## Map

- **Geometry & Layers**: Per-room collision floorplans (`per_room`, keyed by `gGameStatus.mapID`): walkable triangles shaded in three elevation bands, wall spans, pan/zoom, and 2D rotation.
- **Live Entities**: Mario's live field position (`gPlayerStatus.pos`), world yaw (`curYaw`, `add_vec2D_polar`), and `mapID` room, plus live field NPCs and overworld enemy encounters from `gWorldNpcList` + `gCurrentEncounter` (`ENEMY_FLAG_PASSIVE` separates friendly NPCs from battle-triggering enemies, named by sprite from `npc_sprite_names.yaml`, excluding partners, invisible/hidden helpers, and `NPC_DISPOSE_LOCATION` `y = -1000`, and suppressed during battles and non-playable cards).
- **Pins**: Room doorway/pipe entrances (`MapSettings.entryList`) and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Vitals**: HP/maxHP, FP/maxFP, BP + BP used by equipped badges, level, Star Points, coins, Star Pieces, Star Spirits, and Star Power.
- **Inventory**: Joined partners (with active partner `equipped`), consumable items, key items, all owned/equipped badges (`item_table.yaml`), and Boots/Hammer tiers.
- **Missions & Collectibles**: Split **Main Quests** (Prologue + Chapters 1–8 from `GB_StoryProgress`) and **Side Quests** (Toad Town Dojo, Koopa Koot's Playroom Credits, Ultra Stone, Boots & Hammer upgrades), plus a **Badges** checklist across all 80 obtainable badges in `src/world`.
- **Reference & AI**: Partner roster, area list, chapter/gear state facts, and situational prompt chips.

## Limitations

- **Not shown:** nothing to collect is pinned on the map (items, badges, Star Pieces): its pins are room entrances and your own notes.
- **Not shown:** Star Pieces have a counter but no checklist: the only collectibles list is the 80 badges.
- **Can be wrong:** water, lava and spikes that a room's scripts switch on at runtime (`ModifyColliderFlags` in Evt scripts) are shaded as regular floor height bands.
- **Not supported:** builds other than the US ROM (`NMQE.0`).

## Verification

- Verified live in Gopher64 via `verify/pm64-peachs-castle.json` and against all 25 playable areas / 403 rooms in the US ROM (`map.test.ts`).

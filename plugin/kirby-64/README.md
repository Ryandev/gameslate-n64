---
gameId: kirby-64
title: "Kirby 64: The Crystal Shards"
builds:
  - id: NK4E.0
    label: US N64 ROM (sha1 6cea2d46…)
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
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: false
    customNotes: true
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [hp, lives, stars, ability, completionPct]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: false
  reference: [combos, worlds]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Kirby 64: The Crystal Shards

## Builds & Asset Extraction

- **Supported Build (`NK4E.0`)**: US N64 ROM (`sha1 6cea2d46…`), built byte-identically by `farisawan-2000/kirby64` (`tools/k64-addresses.json` + SOA track globals cited in `plugin/kirby-64/source.ts`).
- **Asset Extraction (`local_rom`)**: `k64Extractor` (`plugin/kirby-64/assets.ts`) reads all 29 playable stages and bosses (`174` rooms total) directly from Bank 7's uncompressed `LevelHeader` blocks via `D_800D1F98[9][12]` and `gFileTable[7]`.

## Map

- **Multi-Room 2.5D & Arena Floorplans (`done`)**: Unwraps each room's 2.5D `NodeHeader` spline `(s, -Y)` onto a slate-blue chamber mat (`#1a2736`, with top-down `(X, Z)` for flat 3D arenas like `0²`), rendering filled wall cross-sections, walkable floor ledges, amber jump-through platforms, ability-coded breakable walls, water pools, red spike/lava hazards, doorway warps, and Crystal Shard / Stage Goal pins.
- **Crystal Shard pins show as collected**: each placed shard pin is collected by its bit in the file's shard array `D_800D6BC8` (byte `world * 4 + level`, bit `saveToEeprom % 3` of the shard's spawn; `plugin/kirby-64/shards.ts`). Picking a shard up sets that bit at once (`func_800B9CB4`, called from the item's pickup routine `func_801BE79C_ovl7`), so a pin turns collected mid-visit, and stays so in other stages. Before a file is loaded (title, attract demos, file select, options) and in the Boss Rush the bits aren't streamed and the pins read unknown, never missing.
- **Live Kirby, Enemies, Helpers & Shards**: Reads active room `D_800BE508` (`roomId`), pause state `D_800BE544`, relocated `NodeHeader *` `D_80129114`, and the 112-slot SOA entity arrays (`gEntitiesNextPosXArray/Y/Z`, `D_800DD710`, `D_800E5F90`, `D_800E6A10`) to project Kirby's arrow, live enemies/minibosses/bosses, friendly helpers (Waddle Dee, Adeleine, King Dedede), and uncollected live Crystal Shards onto the current room's map.

## Vitals, Inventory, Missions & Reference

- **Vitals, Abilities & Counters**: Kirby's HP (`max 6`), lives, stars, active Copy Ability / Power Combo (`D_800D6E54`, all 7 base abilities + 28 Power Combos highlighted in the ability grids), save-file completion %, total Crystal Shards (`0..66`), and per-stage shard bitsets.
- **Missions**: One Crystal Shard mission per world (Pop Star through Ripple Star), with a step per stage. Shard bits and % update the moment a shard is picked up (the game saves the file then).
- **Reference & AI**: Complete 28 Power Combo recipe guide, World directory, live ability/shard facts, and stage shard & combo prompt chips.

## Known Gaps

- 17 of the 66 shards aren't placed Crystal Shard spawns in their rooms' entity lists, so they have no map pin (a live uncollected shard in the current room still shows as a dot). The 49 placed ones are all pinned (census in `map.test.ts`).
- Shard pins' collected state is checked against TASVideos 7288M's snapshots (below) but not yet in a live run on the PC.

## Verification

- Verified live via `verify/kirby64-pop-star-1.json` and across all 29 stages (174 rooms) against the US ROM in `map.test.ts`.
- Crystal Shards: the bit numbering is the game's own (`func_800B9CB4` and the spawn check `func_800B9DF8` both use bit `saveToEeprom % 3` of byte `D_800BE500 * 4 + D_800BE504`, read from the US ROM's code; the decomp leaves both as unmatched asm), and the ROM census in `map.test.ts` checks every placed spawn's index falls in its own stage's three. In 7288M's snapshots (BizHawk, `gameslate drive tas`) a spawn with save index 15 (Rock Star 3, frame 44289) was gone with byte 6's bit 0 set by frame 44803, 54 (Shiver Star 4, 184262 → 188316) set byte 19's bit 0, and 64 (Ripple Star 3, 213386 → 213492, the shard on screen beside Kirby, then gone) set byte 22's bit 1. Across the run every byte gained its bits mid-stage, in the room whose pickup count (`D_800D6E30[room]`) went up.
- Copy abilities: the numbering (0 none, 1–7 base, 8–35 combos) is the ROM's combo matrix (`D_80126EF8`, pinned in `source.test.ts`). The base order (Burning, Stone, Ice, Needle, Bomb, Spark, Cutter) was read off the HUD's ability box in 0xwas' all-shards TAS (TASVideos 7288M) replayed in BizHawk with `gameslate drive tas --watch 0x800d6e54:4`, which saw six of the seven bases (1 to 6, each on the HUD) and 15 combos; Cutter is 7 by elimination.

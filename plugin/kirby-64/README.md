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
    collectibles: true
  reference: [combos, worlds, backstory, story_so_far, people, how_to_play, bosses, enemies]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Kirby 64: The Crystal Shards

## Builds & Asset Extraction

- **Supported Build (`NK4E.0`)**: US N64 ROM (`sha1 6cea2d46b929a3bb347b060a77fccc83526fb855`, from `gameslate drive sha1` on the local ROM, 2026-12-13), built byte-identically by `farisawan-2000/kirby64` (`tools/k64-addresses.json` + SOA track globals cited in `plugin/kirby-64/source.ts`).
- **Asset Extraction (`local_rom`)**: `k64Extractor` (`plugin/kirby-64/assets.ts`) reads all 29 playable stages and bosses (`174` rooms total) directly from Bank 7's uncompressed `LevelHeader` blocks via `D_800D1F98[9][12]` and `gFileTable[7]`.

## Map

- **Multi-Room 2.5D & Arena Floorplans (`done`)**: Unwraps each room's 2.5D `NodeHeader` spline `(s, -Y)` onto a slate-blue chamber mat (`#1a2736`, with top-down `(X, Z)` for flat 3D arenas like `0²`), rendering filled wall cross-sections, walkable floor ledges, amber jump-through platforms, ability-coded breakable walls, water pools, red spike/lava hazards, doorway warps, and Crystal Shard / Stage Goal pins.
- **Crystal Shard pins show as collected**: each placed shard pin is collected by its bit in the file's shard array `D_800D6BC8` (byte `world * 4 + level`, bit `saveToEeprom % 3` of the shard's spawn; `plugin/kirby-64/shards.ts`). Picking a shard up sets that bit at once (`func_800B9CB4`, called from the item's pickup routine `func_801BE79C_ovl7`), so a pin turns collected mid-visit, and stays so in other stages. Before a file is loaded (title, attract demos, file select, options) and in the Boss Rush the bits aren't streamed and the pins read unknown, never missing.
- **All 66 Crystal Shards are pinned**: 49 are placed spawns in their rooms' entity lists; the game's code spawns the other 17 (`plugin/kirby-64/given-shards.ts`, read from the player's ROM), and their pins say how they're got. 11 come from **enemy-wave rooms** ("beat the enemy waves": a room entity locks the room, and once its waves are beaten spawns the shard of its row in an ovl18 table, along the path and above the entity by the row's offsets): Pop Star 2, Rock Star 1, Rock Star 4, Aqua Star 3, Shiver Star 1-4, Ripple Star 1 and two in Ripple Star 3. 3 drop from the **minibosses** of Pop Star 1-3 (pinned where the miniboss is placed; the shard appears where it falls). 3 come **from Adeleine** in her second room of Rock Star 4 (at the path point the code names), Neo Star 3 and Shiver Star 3 (where she stands). Each has the same save-bit `collectedBy` as a placed shard.
- **Live Kirby, Enemies, Helpers & Shards**: Reads active room `D_800BE508` (`roomId`), pause state `D_800BE544`, relocated `NodeHeader *` `D_80129114`, and the 112-slot SOA entity arrays (`gEntitiesNextPosXArray/Y/Z`, `D_800DD710`, `D_800E5F90`, `D_800E6A10`) to project Kirby's arrow, live enemies/minibosses/bosses, friendly helpers (Waddle Dee, Adeleine, King Dedede), and uncollected live Crystal Shards onto the current room's map.

## Vitals, Inventory, Missions & Reference

- **Vitals, Abilities & Counters**: Kirby's HP (`max 6`), lives, stars, active Copy Ability / Power Combo (`D_800D6E54`, all 7 base abilities + 28 Power Combos highlighted in the ability grids), save-file completion %, total Crystal Shards (`0..66`), and per-stage shard bitsets.
- **Missions**: One Crystal Shard mission per world (Pop Star through Ripple Star), with a step per stage. Shard bits and % update the moment a shard is picked up (the game saves the file then).
- **Enemies' health** (`foe-health.ts`): an enemy's hit points (`D_800E7B20`) of its kind's full amount (at `+0x88` of its setup record, `D_800E1B50`), or, for a mini-boss's monster, out of the boss gauge, as a bar under it once it's hurt; most have one hit point, so few ever show one. A planet's boss or a rival has a bar at the top of the Map ("Boss", "Rival Boss") from the game's own boss gauge (`D_800D6E58` of `D_800D6E5C`), on its body only.
- **Checklists** (`checklists.ts`): Crystal Shards opens all 66 by stage, and each planet's count its own, each row with its room and what gives it (`shard-places.ts`) and ticked by the bit its map pin reads. File complete opens what the game adds up for it: every shard, each planet's boss (`D_800D6BC0`, a byte a world, the bytes `saveVerify` weighs) and the opening story, which plays first on every file and so has no row. A later planet's rows wait for a shard found there or further on, as its Ref parts do. Live check: Items → Crystal Shards, against the shards the level select shows for a stage.
- **Reference & AI**: Complete 28 Power Combo recipe guide, World directory, live ability/shard facts, and stage shard & combo prompt chips.
- **Reference, the manual** (`manual.ts`, its text `manual-text.ts`, in our own words from three agreeing sources; K64-01 to K64-05): after the Power Combos and Worlds, Backstory (Ripple Star's fairies, their crystal and the Dark Matter that came for it; always shown); The Story So Far, Pop Star from the start, then one part per planet once a Crystal Shard is found on it or on a later planet (stages and planets open one after another, so a later shard proves the earlier ones reached), and Dark Star only with every shard, never how it ends; Characters, Kirby, Ribbon and Dark Matter from the start, and Waddle Dee, Adeleine and King Dedede each once freed (the shard each holds at the end of their Pop Star stage, save indexes 2, 5 and 8, or a shard in any later stage); How to Play, the controller, copy abilities, how to make a Power Combo, the shards and what to pick up; Bosses and Enemies, each once its planet opens, the true final boss only with every shard. All of it opens on the shard bits the pack already reads (checked against TASVideos 7288M's snapshots, Verification). `manual.test.ts` walks a playthrough a shard at a time and checks no shown entry names anyone still held back.

## Limitations

- **Not tracked:** all 66 Crystal Shard pins read unknown before a file is loaded (title, attract demos, file select, options) and in the Boss Rush: the shard bits aren't streamed there.
- **Not shown:** the map is flat (no 3D tilt), and abilities and items have no icons.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Not shown:** Pop Star's rows on the checklists read "?" until Spoilers is raised, though nothing gates them: they have no rule for when to show (gameslate#256).
- **Not shown:** a fight against a wave or swarm (Neo Star's stage 2, Ripple Star's stage 3) has no bar: the game's gauge counts the foes left, not one foe's health.
- **Can be wrong:** the 17 given shards' pins are placed from the code that spawns them, not seen on screen: a miniboss's shard appears where it's beaten (pinned at its placement), and an Adeleine who walks gives hers where she then stands.
- **Can be wrong:** the shard pins' collected state is checked against TASVideos 7288M's snapshots (Verification) but not yet in a live run on the PC.
- **Can be wrong:** Cutter's ability number (7) is by elimination: the TAS replay saw six of the seven base abilities and 15 of the 28 Power Combos on the HUD (Verification).
- **Can be wrong:** a planet's boss reads as beaten from the byte the decomp and the ROM's code name, not yet compared with a played file.
- **Can be wrong:** a boss's bar matched the gauge on the game's own screen in TASVideos 7288M's frames, not yet in a live run. Where a boss is fought in phases the bar empties and fills again, as the game's gauge does.
- **Not supported:** any build but the US ROM (`NK4E.0`).

## Verification

- Verified live via `verify/kirby64-pop-star-1.json` and across all 29 stages (174 rooms) against the US ROM in `map.test.ts`.
- Crystal Shards: the bit numbering is the game's own (`func_800B9CB4` and the spawn check `func_800B9DF8` both use bit `saveToEeprom % 3` of byte `D_800BE500 * 4 + D_800BE504`, read from the US ROM's code; the decomp leaves both as unmatched asm), and the ROM census in `map.test.ts` checks every placed spawn's index falls in its own stage's three. In 7288M's snapshots (BizHawk, `gameslate drive tas`) a spawn with save index 15 (Rock Star 3, frame 44289) was gone with byte 6's bit 0 set by frame 44803, 54 (Shiver Star 4, 184262 → 188316) set byte 19's bit 0, and 64 (Ripple Star 3, 213386 → 213492, the shard on screen beside Kirby, then gone) set byte 22's bit 1. Across the run every byte gained its bits mid-stage, in the room whose pickup count (`D_800D6E30[room]`) went up.
- `checklists.test.ts`: each count opens a list as long as it goes to, each row ticks on its own bit and no other, later planets' rows wait, and every row is not tracked before a file is loaded. With `K64_ROM` set, `map.test.ts` checks every row's room and giver against the ROM's rooms, and that the shards, the bosses' points and the opening's make File complete's 100 (`saveVerify`, read from the ROM's code: the decomp leaves it as asm).
- Given shards: the 17 save indexes the entity lists lack (2, 4, 5, 8, 10, 19, 20, 28, 40, 46, 50, 52, 53, 55, 58, 63, 65) are the arguments of the US ROM's only callers of the shard spawn routine (`func_800FCD14`, 11 `jal`s) and of the bank 3 entity 8 pickup's `func_800B9CB4` calls: the ovl18 enemy-wave table's save byte (11), Adeleine's three constants in ovl19, and the minibosses' 2, 5 and 8 in ovl7. The ROM census in `map.test.ts` finds all 66 indexes once each, every one in its own stage's three. In 7288M's snapshots the enemy-wave table's row is the room entity's id (`D_8022BC90` read 2, 6, 8, 12, 14 and 18 beside entities 2, 6, 8, 12, 14 and 18), Rock Star 1's bit 1 (index 10) went up between two snapshots in its enemy-wave room (frames 26740 and 27040), and Shiver Star 2's bit 2 (index 50) between the room before (171352) and its enemy-wave room (171801). The other given bits went up between snapshots that bracket their rooms without catching the moment, and no snapshot shows a given shard on screen.
- Copy abilities: the numbering (0 none, 1–7 base, 8–35 combos) is the ROM's combo matrix (`D_80126EF8`, pinned in `source.test.ts`). A value past 35 (only a hacked game holds one) is shown raw ("power #36") and left out of the ability grids, with the rest of the state kept. The base order (Burning, Stone, Ice, Needle, Bomb, Spark, Cutter) was read off the HUD's ability box in 0xwas' all-shards TAS (TASVideos 7288M) replayed in BizHawk with `gameslate drive tas --watch 0x800d6e54:4`, which saw six of the seven bases (1 to 6, each on the HUD) and 15 combos; Cutter is 7 by elimination.

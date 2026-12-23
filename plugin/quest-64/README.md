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
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: true
    customNotes: true
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [hp, mp, defense, agility, elements, day]
  inventory:
    items: full
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: false
  reference: [places, backstory, story_so_far, people, how_to_play]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Quest 64

## Builds & Asset Extraction

- **Supported Build (`NETE.0`)**: US N64 ROM (`sha1 91b96e938c6d91699057fad91d726ee5a23ce33a`, from `gameslate drive sha1` on the local ROM, 2026-12-13), matched by `Rainchus/Quest64-Decomp` (`tools/q64-addresses.json`, `PlayerMainData` `0x4C`).
- **Asset Extraction (`gameslate extract-assets quest-64`)**: Walks `MapData` (`0x80054F10`), `MapData.unk2C` (`func_8000FCBC`), and `unkSubmapData.unk4`/`unk8` (`func_8000FDE0`) to build collision wall polylines and doorway pins across all 36 maps (258 submaps).

## Map

- **Geometry & Layers**: Per-submap walkable floor surfaces + collision wall floorplans (`vector_surfaces`, `per_room` keyed by `0x80084EE8`), stitching room boundaries across open doorway/road mouths and carving out interior buildings/pillars via `evenodd`, with pan/zoom and 2D rotation.
- **Live Entities**: Brian's position, heading (`180° - rot.y`), and active submap, plus villagers in the current submap (`gNPCData`, `D_8007BCE4`) as `npcs` and active battle monsters (`D_8007C998`, `D_8007C990`) as `enemies`.
- **Pins**: Submap/town/field doorway warps (excluding self-looping sandstorm warps), custom player map notes, and what there is to find (`things.ts`), read from the ROM as the game's own code reads it. The decomp has those functions as assembly only, so the addresses come from the US ROM's code, which the extractor checks before reading:
  - All 98 spirits (`func_80012220`, table `0x8004C510`), each ticked by its bit at `0x80086AE8` (`func_80012700`, `func_80012740`).
  - All 88 chests (`func_80011B70`, table `0x8004C470`), each ticked by its bit at `0x800869D8` (`func_80012170`, `func_800121B0`).
  - The people who offer a rest and a save (17), and those who give an item while the pouch has none of it (16), from `MapData.unk38`, by what the game does when Brian speaks to them (`func_800086E4`).

  A new game clears both sets of bits and the Controller Pak save carries them (`found.ts`).

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: HP/maxHP, MP/maxMP, defense, agility, experience, combined spirit element levels, in-game day, and dialogue/message-box state.
- **Pouch**: `gInventory` (`0x8008CF78`, 150 slots) holds an item code per slot, `0xFF` where empty (`func_80021170` fills it so for a new game). The code indexes the inventory menu's name table (the draw at `0x80022064` reads `names[code]` at `0x803A9954`), so `items.ts` names codes 0–25 from Spirit light to the Dark gaol key; 26–31 point at empty names and anything else names nothing, so a hacked save's code there is sent raw as `item-<code>` (the AI told "item #<code>"; no grid cell), the rest of the state kept (decided 2026-12-17). The pack shows a grid of all 26 items, lit when held, and lists the held items for the AI. Each item's count is the number of slots holding it (potions stack a slot each), a `held_<item>` counter that the grid shows as ×N (×1 too, on a key item) and the AI's list as "Healing potion ×3" (sdk 0.3.13 item counts). Only held items have a count, so the AI isn't told 26 zeros. The names are checked against the US ROM's table in `source.test.ts` when `Q64_ROM` is set.
- **Boss Missions**: The eight bosses in `gBossData` order (`src/C120.c`), each a main mission named by its map (Connor Fortress, Windward Forest, Bed of Loch Kilderey, Baragoon Tunnel, Boil Hole, Brannoch Castle's first and second, Uncharted Realm: the decomp names two maps by their bosses, which `tools/gen-q64-maps.mjs` names by place instead, as every spoiler level draws place names) and done once its bit in `D_8007D19C` is set (the bit `func_8000B530` checks before loading the boss; `D_8004D740` makes boss *i* bit `1 << i`). The map/submap table is checked against the US ROM in `source.test.ts` when `Q64_ROM` is set.
- **Reference & AI**: Celtland locations directory, then the Ref read like the game's manual (`manual.ts`, Q64REF-01 to Q64REF-05): Backstory; The Story So Far, a first part from the start and then the road to each boss, opening once that boss and every boss before it in the play order is beaten (the bits above), with one more on the second Brannoch boss for what follows; no part opens on the last boss, which is the ending; People, the booklet's cast from the start and the rest with the part they first turn up in; How to Play. Live stat/location facts, and next-step / low-HP prompt chips.

## Limitations

- **Not shown:** the Fire, Earth, Water and Wind levels one by one: they're shown summed as one total. The decomp leaves `PlayerMainData.elements[4]` unnamed, and two cheat-code lists disagree on the byte order (`8107BAA4..7` Fire, Earth, Water, Wind; the start table `80053D28..B` Fire, Water, Wind, Earth). Settling it needs a run that sets the four bytes to distinct values and reads the status screen.
- **Not shown:** spells aren't listed: they come from the element levels, whose byte order isn't settled (above).
- **Not shown:** the bosses' names in Missions: the boss missions are named by place, not by boss. The Ref's story and People name each boss once its part opens.
- **Not shown:** the boss missions don't track the jewels and orbs the bosses guard: a mission is done by the boss's beaten bit alone.
- **Not shown:** what a chest or a person gives isn't said, and the bosses have no pins. The game has no shops.
- **Can be wrong:** the spirit and chest ticks haven't been seen going in a running game: they rest on the code that sets the bits, and on every number from 0 up being found exactly once in the ROM's tables. Live check: take a spirit and see its pin tick.
- **Can be wrong:** a person who walks about is pinned where they start (the live dots show where they are).
- **Can be wrong:** the pouch hasn't been seen live: it's unit-tested and its names checked against the ROM, but no movie of this ROM exists to replay. Live check: open the pouch on a save and compare which items the grid lights.
- **Can be wrong:** the boss missions' beaten bits are unit-tested only, not yet seen set live, and the Ref's story parts and People open on them: each part waits for every boss before it too, so a misread bit can only hold a part back.
- **Not supported:** builds other than the US ROM (`NETE.0`).

## Verification

- `things.test.ts`: the chest, spirit and people lists on hand-made bytes, each save bit by itself, and each pin's state. With `Q64_ROM` set: every chest and spirit number is found once across the 36 maps, every pin stands on the drawn floor or within the 20 units Brian takes a spirit from (chests, tables and counters are cut out of the floor), and every room a save starts from, but one, has someone to rest with.
- Verified live via `verify/q64-new-game.json` (passed 4 consecutive runs), live RetroArch position samples walking out of Melrode Monastery, and all 17 `gSaveSpawnLocationTbl` inn spawns (`map.test.ts`).

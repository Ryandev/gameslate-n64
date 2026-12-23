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
    pointsOfInterest: true
panels:
  vitals: [gold, stamina, year, day, hour, weather]
  inventory:
    items: full
    equipment: false
    counters: true
    icons: rom
  missions:
    main: true
    side: true
    collectibles: false
  reference: [backstory, story_so_far, people, how_to_play]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Harvest Moon 64

## Builds & Asset Extraction

- **Supported Build (`NYWE.0`)**: US N64 ROM (`sha1 90631460f1876a14849df0541d534012b410a34c`, from `gameslate drive sha1` on the local ROM, 2026-12-13), matched by `harvestwhisperer/hm64-decomp` (`tools/hm64-addresses.json`, `Player` `0x78`, `Entity` `0x6C`, `npcInfo` `0x28`).
- **Asset Extraction (`gameslate extract-assets harvest-moon-64`)**: Decodes `loadMapAddresses` (`0x8002CFD4`) and reads uncompressed `MapGrid`, mesh `yOffset`/`fallbackHeight`, `TerrainQuad` heights, and `gridToLevelInteractionIndex` across all 47 playable locations.

## Map

- **Geometry & Camera**: Tile-grid floorplans (`vector_surfaces`) shaded by modal ground baseline into water/barrier, ground, terrace, and structure bands, stroked with `entity.c`'s 24-unit collision-step walls, supporting pan/zoom and 2D rotation.
- **Live Entities**: Pete's per-frame position from `entities[0].coordinates` (`ENTITY_PLAYER`), world-compass heading (`gPlayer.direction`, independent of L/R farm camera rotation), and all active loaded villagers (`npcs` + `entities` on `gBaseMapIndex`) with names and headings. Background cutscene watchers (`mine-2`, Winter Cave, 5 PM Farm) keep live map tracking active unless `ENTITY_MAP_SPACE_INDEPENDENT` is set.
- **Pins**: Doorways/area exits (`levelInteractions.c`), Shipping Bins, and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Icons**: every tool and key item slot shows the pause screen's own picture of it, built from the player's US ROM (`item-icons.ts`): the item's animation's first frame, as the pause screen draws it (a tool at level 0). The game's own data gives the Ball and the Miracle Potion one picture, and the horse and dog race tickets another. The watering can heads the Items tab.

- **Vitals & Counters**: Season (`variant`), year, day, 24h clock, weather, gold, stamina vs `gMaximumStamina`, upgrades of all 5 upgradable tools (`sickle`..`watering_can`), item carried in hands, and affection (`0..255`) for Maria, Popuri, Elli, Ann, and Karen.
- **Inventory**: the tools Pete owns, from the rucksack's `toolSlots` plus `currentTool` (the game's loops run `MAX_TOOL_SLOTS_RUCKSACK` = 9 over the 8-byte array, so the ninth is the tool in hand) and the house's `gToolboxSlots` (32), as `checkHaveTool` counts them; the 21 key items in `keyItemSlots` (24); and the rucksack's goods in the 8 `belongingsSlots`. `addItemToRucksack`'s ninth slot is `heldItem`, whatever is in Pete's hands (a baby, an animal, a tavern drink, ids `items.h` leaves unnamed), so it stays the Carrying counter; the goods slots hold only `ITEM_RUCKSACK_STORABLE` items (`items.c` `itemFlags`), all named. Every slot is an `items.h` id, 0 where empty (`acquireKeyItem`, `storeTool` and `addItemToRucksack` fill the first 0); an id `items.h` doesn't name (a hacked save) is streamed raw (`tool-code-23`: no slot lights, and the tool in hand isn't marked) and the AI is told it by its number ("tool #23"), and the rest of the state shows (HACKED-02). Tools and key items are slot grids, each slot the pause screen's picture; the tool in hand (`currentTool`) is marked in Tools owned as the one in use (`equipped`), not named in a counter. The AI gets all three lists. Names are `items.h`'s identifiers (`tools/gen-hm64-items.mjs`).
- **Milestones as missions**: 16 bits of `lifeEventBits` (`gameStatus.h`'s life event bits, read as `checkLifeEventBit` does: bit *i* in word *i*/32): house extensions (kitchen, bathroom, stairs, log terrace, baby bed), the horse, marriage and a baby, wins at the Horse Race, Dog Race, Sea Festival and Cow Festival (set by `SET_SPECIAL_BIT` in each festival's cutscene bytecode), the stable (a Horse Race medal prize, `handleGetHorseRacePrize`), the mountain bridge, the hot springs and the mountain boulder. Each is set once and cleared only by a new game; `HAVE_GREENHOUSE` is left out because a typhoon clears it.
- **Reference**: the Ref reads like the game's manual (`manual.ts`, HM64REF-01 to HM64REF-04): Backstory (the inherited farm, the first day, the father's visit in year 3, a new game's choices); The Story So Far, the player's own life, its wedding part once the save holds the Get married milestone's bit and its child part once it holds Have a baby's (each read in the game only, so at the title they read unknown); People, the five bachelorettes and then the village, by the names the map's dots give them; How to Play (the buttons, stamina and falling ill, seasons and weather, crops by season, animals, tools and upgrades, shipping, marriage, festivals by season, saving). It replaces the Bachelorettes section, which listed the five by name alone.
- **AI**: calendar/stamina/affection facts, and daily priority / low-stamina prompt chips.

## Limitations

- **Not shown:** livestock counts and the photo album are not yet read.
- **Not shown:** heart events aren't missions: the decomp has no bit per event (Karen's yellow heart has a daily bit only), so they'd need the dialogue bits mapped first.
- **Not shown:** festivals with no win (Flower, Egg, Firefly…) aren't missions.
- **Not shown:** the greenhouse isn't a milestone: a typhoon clears `HAVE_GREENHOUSE`, so it is left out.
- **Not shown:** the rucksack's goods have no grid in Inventory (only the AI is told them), and how many of a good the rucksack holds isn't shown (the sdk has no item count yet).
- **Not shown:** the map is flat, seen from above (no 3D tilt), and items have no icons; item names are `items.h`'s identifiers.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Not shown:** the Ref's story so far names no wife and no child: the pack doesn't read whom the player married (`gWife`) or the child's name. It tells nothing of a festival's, a race's or the father's visit's outcome, of the rivals' weddings, or of the hills' secrets; the festivals are listed by season without their days.
- **Can be wrong:** naming a horse, baby, or animal mid-game uses `NAMING_SCREEN` and reads as a menu (`phase: 'menu'`).
- **Can be wrong:** in Winter, Mountain 1's frozen lake (`map 20`) is drawn from the 3-season Spring base slice (`map 17`).
- **Can be wrong:** the milestones are unit-tested at the decomp's address and bit layout but not yet seen live.
- **Can be wrong:** the Ref's story so far opens on two of those milestones' bits, so it is unseen live too.
    - Live check: load a save after the wedding; Ref → The Story So Far should show `Wedded life`, and `A child at home` once the baby is born.
- **Can be wrong:** the inventory is unit-tested at the decomp's addresses but not yet seen live.
    - Live check: open the rucksack and the toolbox on a save and compare the Tools and Key items grids.
- **Not supported:** any build but the US ROM (`NYWE.0`).

## Verification

- Verified live via `verify/hm64-new-game.json` (passed 3 consecutive runs) and against all 47 playable maps + all 113 ROM `spawnPointToPlayerCoordinates` (`map.test.ts`).

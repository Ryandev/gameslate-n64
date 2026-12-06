---
gameId: conkers-bad-fur-day
title: Conker's Bad Fur Day
builds:
  - id: NFUE.0
    label: US N64 ROM (sha1 4cbadd3c…)
    verification: live_route
map:
  status: partial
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
    enemies: dots
    npcs: dots
    rivalsOrPlayers: none
  pins:
    exits: true
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
panels:
  vitals: [health, tails, cash]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: []
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Conker's Bad Fur Day

## Builds & Asset Extraction

- **Supported Build (`NFUE.0`)**: US N64 ROM (`sha1 4cbadd3c…`), the ROM the sholdee/conker-decomp decompilation rebuilds byte for byte.
  - **Addresses** come from its `symbol_addrs.us.txt`.
  - **Offsets, sizes and the 69 level ids** come from a clang probe of its headers with `-DVERSION=VERSION_US` (`tools/conker-addresses.json`). The US `Actor` is 0x32C bytes: it gained `ceilingY` over the debug build.
  - **Level names** are Rare's own (`enum LevelId`, taken from the debug build's level table), written as a player would say them.
- **Asset Extraction**: maps, built on the player's PC from their US ROM (`assets.ts`). Another region's ROM gets a note, not a map. Nothing from the ROM is committed.
  - **The asset table** (`rom-table.ts`): the tree of offset tables `rom_loadPathTable` walks from the US root at 0xAB1950, each file packed as rzip (a size word, then DEFLATE). An entry of size 0 is a missing file: its offset is the next entry's, so it's never followed.

## Map

- **Partial**: one map for each of the 53 levels the ROM has level models for (the story's, the multiplayer and the test levels), drawn from above (x right, z down). Conker's position (`movement_obj[0]`) and facing (`Actor.langle`) are placed on it.
  - **Geometry** (`collision.ts`): the triangles Conker collides with, as `level_buildCollisionTris` builds them: every triangle of level display list 0 (with its material word) and of list 3 (invisible collision), walked as `collision_addDlTris` reads `G_VTX`, `G_TRI1`, `G_TRI2` and Conker's `G_TRI4`. Unknown layouts throw rather than draw.
  - **Floors**: faces up (`collision_isHitFacingUp`), in four height bands by rank, low to high. Ceilings are left out.
  - **Hazards**: floors of surface type 0xE (`collision_getSurfaceType`) are red: standing on one hits Conker (`actor_hitScripted`) and he dies there.
  - **Water** (`water.ts`, `under-water.ts`): blue, under the ground and hazards of its height band. The floor probe gives Conker a water height (`collision_findFloorCore`), and he swims more than 60 units under it. A floor is drawn as water where standing on it gives a water height at or over it:
    - **Water props**: objects whose `object_status & 0x60` is 0x40 or 0x60 (bank 0x0B's list, and bank 0x0C entry 2's). Their highest surface under the nearest ceiling counts. Their own surfaces are drawn too, at their heights, scaled and placed as the game places them.
    - **Water zones**: `ZONE_TYPE_CHAR_FLAGS` zones with subTypeData 2 (bank 0x0C entry 5) hold the water at the top of their shape (y + ySize) for whoever is inside, tested as `zone_isOutside` tests it (cylinder, sphere or box, turned and tilted); where zones overlap, the last in the file wins. A zone is a volume, not a surface, so only the floors inside it are drawn as water.
    - **The mesh's surface type 8**: a type 8 ceiling as the nearest ceiling over a floor puts it under water. A type 8 floor with no water prop over it holds the water at the floor itself.
    - Each floor is probed from its middle.
  - **Objects** (`objects.ts`): the solid objects' triangles, collision map 2 of `level_buildCollisionTris`: doors, lifts, bridges and the level's other props, drawn with the mesh as floors, hazards and walls.
    - **Which**: objects of both lists whose `object_status & 0x60` is 0 and that aren't `inactive` (the probe skips those until a script turns them on). Status 0x20 isn't in map 2; 0x40 and 0x60 are the water props above.
    - **Model**: display list 1 or 2 is level model `modelId` of bank 0x04's file; 0 is object model `modelId` of bank 0x03. A grouped object with display list 0 takes its status from `gGroupedObjectDefaults`, read from the game's data segment in the player's ROM (the rzip at `game_us_rzip_ROM_START` + its first word, unpacked to `gLevelAssetLists`; its size is checked against the segment's).
    - **Material**: the model's material word for each triangle from the first (no header skipped, as `collision_findFloorCore` indexes it), or the object's own; object model 0x71 is a hazard (0xE).
    - **Place**: scaled, turned by its x, y and z angles (`collision_transformPropTris`, hand-written: the pitch and roll, then the yaw), then moved. Objects with per-frame vertices are placed by `gfx_getObjectModelMtx`, which multiplies out to the same matrix.
  - **Walls**: wall pushes are hand-written assembly this doesn't read, so which faces are drawn as wall lines is a drawing choice: faces within 60° of upright.
  - **One layer a level**: the game tells no rooms apart inside a level.
  - **Heading**: Conker moves along (cos θ, −sin θ) in x/z for his angle θ (`actor_splitVelocity`), so the arrow points 90° − θ from up.
  - **Enemies and NPCs** (`actors.ts`): dots for the other actors, read live from `movement_obj`, the game's fixed array of 26 `Actor`s (`extern Actor movement_obj[26]`; the linker puts `gActorFrameCount` and `gCurrentActor` right after it), in one 21 KB read while Conker is placed in a level, never in menus, loading or cutscene levels. Only the first 25 slots count: every game loop stops there, and the last slot is `actor_alloc`'s overflow, written when the array is full and never updated or removed.
    - **Which**: used slots (`type` not `ACTOR_TYPE_NONE`) whose model (`character_type`, `enum CharacterType`) is in the pack's tables: 42 enemy models (wasps, Tediz, weasels, Uga Buga cavemen, imps, bats, raptors, zombies, dung beetles, the fish bomb and the bosses) and 30 NPC models (the bees, the cogs, the rock people, Franky, Marvin, Berri, Gregg, the squirrel soldiers, the villagers and others), split by their part in the story. Where the code shows it, the split follows the code: dung beetles are attackers in `actor_applyHit`, the fish bomb aims at Conker when it spots him (`actor_updateChaseAi`), and the villagers are what the flying Conker hunts (`player_updateFlying`). Props, crates, cash, weapons and vehicles are left out.
    - **Left out as well**: players (`playernumber` set; Conker is the position); actors dying or on their way out (fading out, held for a death effect, removed at an animation's end, frozen until removal, spinning down, gone over an edge, sinking away), so an enemy cut in two (`effect_killAndSplitActor`) shows as no dot; attached actors (`attach_char` set: a parent's parts, weapon props, carried actors, and actors a level script links to an object); and a mount while ridden (`ACTOR_TYPE_MOUNT` with `lifting` of 100 or more, which `actor_seatRider` sets to the rider's slot + 100), so the bull Conker rides shows no dot under him. An unridden bull is an enemy.
    - **Ids**: the slot and the spawn record (`listpos`). An actor keeps its slot for life (`actor_alloc` takes a free slot, `actor_remove` clears it in place; only `actor_swapSlots` moves one, and only players), and the record tells apart a slot's later occupants.
    - **Torn reads**: `collision_spawnObject` clears the slot, then sets `type` and the position, and only then the model; `collision_createChildObject` sets `attach_char` before the model; a split's copy has a dying type from the start; a removal clears from `type` up. So a poll caught in those sees no model, a left-out slot or a free slot rather than a named dot where the actor never was; code that writes an actor in another order could still show one for a poll. A sample with an impossible value (a model past the 187 of `gModelDefs`, a position that is no number) is read again, up to 3 times; then the actors are unknown for that poll (logged, lists left out), and after 3 such polls in a row the read throws. A poll that reads no actors (a menu, a load) ends the run.
    - **Facing**: `Actor.langle`, as Conker's.
  - **Entrances**: a pin for each spawn point (bank 0x0C, entry 6), where `player_getSpawnPoint` puts Conker as he arrives. Every mapped level has the file. Without one the game would use the first record of a spawn block every level shares, which says nothing about the level, so such a level is refused rather than drawn without entrances.

## Vitals, Inventory, Missions & Reference

- **Phase & location**: by `level`.
  - **`gFrontEndState`**, the front end's mode: only 0 is play.
    - The credits (8, 9) read `cutscene`.
    - The startup scene (11) reads `title`.
    - Every other mode reads `menu`: the demo, the menu pages, the end screen, a mode's intro, the results and the fades.
    - A mode past the 12 handlers throws.
  - **The front-end levels**: `menu`.
  - **The cutscene levels**, and any level while `gCutsceneStates[0]` plays a cutscene: `cutscene`.
  - **A level change** (`gLevelChangeRequest`, set from the request until `game_loadLevel` has run): `loading`.
  - **`gPaused`**: `paused`.
  - **Multiplayer maps**: variant `multiplayer`.
  - **Before boot's first match**: no state. BSS reads level 0 (the bull paddock), so `gMatchState.playerMask`, which `player_initMatch` sets, gates the read. A later level change also clears the mask (`player_clearMatch`) before the next match sets it. While a request other than boot's (5) is pending, that reads `loading`.
- **Conker**: in play (`gFrontEndState` 0):
  - **Chocolate**: `Actor.energy`, as the HUD's `playeroverlay` draws it.
  - **Tails**: as the HUD draws them, up to 99. On the single-player HUD that's the stored lives less the one in use. The multiplayer overlay (`gIsMultiplayer`) draws them as stored.
  - **Cash**: the stored score, with 0x7D00 as 1000000 as the HUD draws it. Multiplayer has none: there the score is kills and points.
- **AI**: chips for a hint in this level and for low chocolate.

## Known Gaps

- **The map hasn't been seen live**: the heading's zero and the entrances are checked against the ROM only.
- **Water a script turns on later** isn't drawn: a water prop or zone that is inactive when the level loads is left out, as the game leaves it out until then. Water props that move or wave are drawn where the level places them. Ceilings come from the mesh only: the game also takes them from props and objects, which can cancel a type 8 ceiling's water.
- **Water props the US ROM doesn't have are refused**, not guessed at: one with an object model (bank 0x03), one turned, one that reaches past its cull radius, and water in a gate zone.
- **Objects are drawn where the level places them**: a door that swings, a platform that moves or an object the game removes is drawn as the level starts, and one a script turns on later isn't drawn. Their ceilings don't shut water props out (the mesh's do). One US object reaches past the cull radius its record presets, so the game may not find its far parts; it's drawn whole.
- **Places without a map**: the multiplayer Arena (level 42) and the cut or test levels the ROM has no models for (the molehole, the war zone, the missile silo and others).
- Chapters reached, the save's progress and the context-sensitive pad are not read.
- In multiplayer only P1 is read: no rivals, scores or teams. Other players and bots (actors with `playernumber` set) aren't sent as dots.
- **Characters the tables don't place** aren't shown, so the lists can miss them: the monk goblin, the scarecrow, the dinosaur baby, Jugga, the Clang goblin, the earthworm and the bone worm, the brontosaurus, Reagan, Poppet, Carl and Quentin, the Grotesque, the red-loincloth leopard and the wasp larva. Neither their names nor the hit, chase and targeting code read so far settle whether they're hostile. Unnamed models, vehicles and turrets aren't shown either. The rest of the split is by the character's part in the story; the code has no enemy flag. A carried character (`attach_char` set) shows no dot while carried, Heinrich included while Conker holds him. An enemy a level script links to an object (`script_attachToObject`, the actor commands that set `attach_char`) would also show no dot while linked; which models the scripts link isn't censused yet. Actors haven't been seen live.
- **Cash during cutscenes and the Heist**: the HUD's other cash figures aren't followed. During a cutscene it counts from `gCutsceneCashOffset`, and while the Heist's tasks 82 and 83 run it scales by their progress. The HUD also hides tails until task CA when a save slot is in use. In those windows the phone shows the stored score and tails.
- The chocolate cap (the HUD's six) isn't checked against the code, so health has no max.

## Verification

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- `actors.test.ts` pins the actor tables (sizes, one entry per model), which slots become dots (players, free slots, the overflow slot, unnamed models, each dying type, attached actors and ridden mounts left out), their ids and facing, the size of every read (one read of the whole array, and none outside play or before the first match), actors while paused and in multiplayer, the retries, the unknown poll and the throw after 3 (a poll without actors breaking the run), on synthetic memory. **With `CONKER_ROM` set**, a census of every read level's spawn table (bank 0x0E): every read level has one but five (the animation, hits, Ed's test levels, the cut present cutscene and the flooded raptor nest), every table model is placed somewhere except three the code turns another model into (the extinguished fire imp and two Tediz models), every placed model is under 187, and the 927 records hold 459 enemies and 129 NPCs.
- `map.test.ts` pins the asset table, the display-list walker, the spawn points and the drawing on hand-made bytes, and the extractor's refusals.
- `objects.test.ts` pins where an object's vertex lands (each angle, the order they turn, scale before turn), which objects are solid (status, `inactive`, the grouped defaults), their models and materials, and the game data segment's read, on hand-made bytes.
- `water.test.ts` pins the object and zone records, which objects and zones hold water, whether each zone shape holds a point (turns, tilts and the s16 truncation), and the water height (props, ceilings, surface type 8, zones) on hand-made bytes.
  - **With `CONKER_ROM` set** to a US dump, it builds every place from the ROM: 53 maps in about a second. Water is drawn in the harbour, outside the molehole and in the training area, each wet by two of the decomp's sources (the harbour's camera hook for Conker in water, `prop_animateWaveMesh`'s harbour and molehole modes, `actor_applyWaterCurrent`'s current, Rare's task name `TRAINING_WATERFALL_CASH`), and none inside the volcano or in the flame tunnel. All 411 spawn points lie over a drawn floor, and 378 stand on one (no more than 60 units above it), as the projection check. The objects lift that from 367 on the mesh alone: the barn's entrance 3, over no mesh floor, stands 8 units over an object, and both object lists add some.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - **The menus**: the front-end table (level 33) and the front end (level 29) read `menu`. Starting a game read `loading` while `gLevelChangeRequest` was set.
  - **The opening**: the throne room's opening cutscene (level 24) read `cutscene` there.
  - **Play**: the new game's start in the training area (level 41) read `in_stage`, with 3 chocolate, 2 tails and $0.
    - Walking moved the position and turned the heading.
    - Start read `paused`, and Start again read `in_stage`.

---
gameId: donkey-kong-64
title: Donkey Kong 64
builds:
  - id: NDOE.0
    label: US N64 ROM (sha1 cf806ff2…)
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
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: true
    customNotes: false
    wayfinding: false
    pointsOfInterest: false
panels:
  vitals: [health, coins, goldenBananas]
  inventory:
    items: partial
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: false
  reference: [levels]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Donkey Kong 64

## Builds & Asset Extraction

- **Supported Build (`NDOE.0`)**: US N64 ROM (`sha1 cf806ff2…`), the ROM the Unstripped/decomp_dk64 decompilation rebuilds byte for byte.
  - **Addresses** come from its `symbol_addrs.us.txt`.
  - **Offsets, sizes, the map ids and the kong ids** come from a clang probe of `common.h` and `actor.h` (`tools/dk64-addresses.json`), with `expectSizes` pinning `Actor` (0x178), `PlayerInventory` (0x306) and `KongInventory` (0x5E).
  - **`MENU_MODE_DEMO`** (3) is declared in `src/global/117190_menu_transition.c`, which the header probe can't reach, so `source.ts` names it with that citation.
  - **The map's formats**: `MapFileHeader` (`map.h`, 0x74), `WaterSurfaceDef` (`water.h`, 0x6C) and `SpawnPoint` (`actor.h`, 0xA) come from the same probe. The floor and wall triangles (`CollisionStaticTri`, `CollisionStaticTriIn`, 0x18 each) and `enum SurfaceKind` are declared in `.c` files (`6AD90_collision.c`, `70FD0_collision_geometry.c`), so the probe lifts them by name (sdk 0.3.24's `sourceTypes`) and `collision.ts` reads their offsets, sizes and `SURFACE_KIND_*` values from `addresses.ts`, with `expectSizes` pinning `CollisionStaticTri` (0x18); a census of every map file in the ROM (every cell whole 24-byte records, every list's count equal to its cells' triangles, every list ending at its last cell) backs them.
  - **The actors**: `gActorTable` and `gActorTableCount` come from the symbol file, and `Actor.instanceId` (0x54), `Actor.actorType` (0x58) and the position and yaw the kong already uses from the probe. ScriptHawk's MIT DK64 module, a lead, names the same table (`actor_pointer_array`, `actor_count`), the type (the low half of 0x58) and the position. For the census, `gSpawnEntryTable`, the spawn-node records (`SpawnNodeRecord`, `SpawnPathStep`, lifted from `1295B0_spawn_nodes.c`), `ZoneVertex`, `ZoneEntry`, `SpawnEntry` and the setup's `ActorListRecord` (lifted from `8D3E0_actor_list.c`) come from the probe too, and the global segment's bounds (`global_ROM_START`, `global_VRAM`, `global_BSS_START`) from `undefined_syms.us.txt`.
  - **The placed objects**: `ModelAssetEntry` (0x30) and `ModelAssetHeader` (`model.h`) come from the probe too, and `ModelAssetTri` (0x18), declared in `36880_model_slot.c`, is lifted by name the same way, with `expectSizes` pinning both records. A census of every map's setup and every model it places (every setup's records and the count after them inside it, every model a model or a sprite, every still triangle inside its model's box) backs the layouts and the guards in `objects.ts`.
  - **The collectibles and loading zones**: the global segment's flag tables (`gMapObjectFlags`, `gSpawnFlagConditions`, `gRewardDropFlags`, `gVolumeTriggerHooks`, `gWorldLobbyMaps`), the trigger records (`VolumeTriggerDef`, `VolumeTriggerAction`, `VolumeTriggerHook`, lifted from `1332B0_volume_trigger.c`), the bonus barrel's `TagBarrelSpawnParams` (`80150_barrels.c`) and `FlagTableEntry4` (`135D30_flags.c`) come from the probe too, with `expectSizes` pinning each, and `KongInventory.coloredBananas` and `bananasDelivered` beside the golden bananas. The data member of the global segment is found as the one gzip magic inside it, and refused unless the two members' sizes add up to the bss (`global-data.ts`).
- **Asset Extraction**: `assets.ts` builds a map per place the kong walks on from the player's US ROM (`NDOE.0`) in the cog's sandbox: 206 of the 216 maps the game loads, in about 60 seconds for all of them on the dev machine (`gameslate extract-assets`, 2026-12-06; 13 before the pins, which read every map's setup, spawn nodes and triggers once in each builder thread, since their save bits count across maps). The run's pins: 149 golden bananas, 40 blueprints, 20 fairies, 5 medals, 590 coins and dirt piles, 1230 coloured bananas and balloons; 150 exits named "To", 38 "From". Other regions get a note saying only the US ROM is read.

## Map

- **Assets**: the asset segment (ROM 0x101C50, `seg11` in the decomp's `undefined_syms.us.txt`) holds 32 tables; a map's file is table 1 (gzipped, its size in table 0x1A), its walls table 2, its floors table 3 (each gzipped when the header's `gzipFlags` says), its spawn points table 0x17 and its setup table 9 (gzipped, sized in table 0x1A), all indexed by map id; the models a setup places are table 4 (gzipped, sized the same way), indexed by model type. An entry with bit 31 set shares another entry's data (`assetResolveRomRange`). Minigame maps that share an arena (Kremling Kosh, Stash Snatch and the rest) draw the same arena.
- **Geometry & Layers**: each map's collision, drawn from above (world x right, z down) in `Actor.x`/`z`'s own units. Floors are sorted as `collisionTestStaticMeshFloor` treats them: stored × 6; flag 1 is water; flags 0x4850 are never stood on (0x4000 void planes and 0x800 markers are left out, 0x10 and 0x40 hazards are drawn red); the rest are floors when wound to face up, undersides otherwise. The map file's water surfaces (`WaterSurfaceDef`, the rectangles `collisionTestGridMeshHeight` reads: solid, water, lethal or damaging) are drawn too. Floors, water and hazards are shaded in eight bands of height rank, drawn low to high; walls as lines. The game tracks no room within a map, so each map is one layer (`single`).
- **Object floors**: the floors of the models a map's setup places (`modelSlotsLoadMap`), drawn as ground in the same height bands. Each model's collision triangles are moved into the map as `modelSlotBuildTriangleBuffer` does (scaled, turned about x, y then z, then placed), and kept as the kong's floor test for them keeps them (`collisionTestDynamicActorFloor`): a footprint, wound to face up. Sprites (bananas, coins) have no floor. A model a script moves is drawn where the setup places it.
- **Live Entities**: the kong's position (`*gPrimaryPlayerActor`) and heading (`Actor.yaw`, 12-bit): `actorApplyVelocity` moves along (`mathSinF`(yaw), `mathCosF`(yaw)), and `mathSinF` is a quarter-wave sine table over 4096 steps a turn, so `headingSign` −1, offset 180.
- **Enemies & NPCs**: in play (and paused), multiplayer arenas included, every allocated actor (`gActorTable`, `7CA80_actor_manager.c`: a sorted table of up to 256 actor pointers, `gActorTableCount` an s16 after it) as a dot, named by actor type from a table in `actors.ts`: 54 enemy types (Kremlings, Klaptraps, Zingers, Klumps, the five Kasplats by the kong whose blueprint they hold, the bosses and K. Rool's five rounds…) and 28 NPC types (the four kongs to free and DK's cutscene double, Cranky, Funky, Candy, Snide, Troff and Scoff, K. Lumsy, Squawks, the Banana Fairies, the race rivals…). Every other type the table holds (barrels, collectibles, projectiles, controllers, scenery) is left out, and so is the kong himself. Each dot is keyed by `Actor.instanceId`, which `actorAllocate` takes from a counter that `actorInit` resets at each map load, so no two actors on a map share it, and faces by its 12-bit yaw, as the kong does. The table is read like a seqlock: the count, the counted words and the word after them (below 256, the -1 that `actorTableClear` fills the table with and `actorTableSort` counts up to), each actor once (0x94 bytes, `instanceId` through `yaw`), then the count and the words again. A sample is read again, up to three times, when the count or a word changed under it (an allocation or a free: `actorTableInsert` and `actorTableRemove` both re-sort the table), or when it holds a value no live table can: a count past 256 (`actorTableInsert` faults there) or below 0, a word after the count that isn't -1 (`actorTableSort` zeroes the count and counts back up, so a read inside that loop sees a short count before a live pointer), a word outside RDRAM (the -1 a free leaves until the sort moves it out) or out of order (the insertion sort caught mid-shift), a position that isn't a number, a type past the 345 entries of `gActorUpdateFuncs` (the update loop indexes it by type), a negative instance id or two actors sharing one. If the table kept changing, enemies and NPCs are left out of that poll (unknown, not none) and a line goes to the plugin log, naming the last sample's problem when it had one; if at least two samples since it last changed were all impossible, the poll fails. `gCurrentMap` is read again after the table: if a map loaded meanwhile, the table is the new map's (`actorInit` clears and refills it), so the actors are unknown that poll. Before boot loads the first map (`gCurrentMap` still 0) the table isn't read. In play with no character on the map, both lists are sent empty. `gActiveActors`, the 64-entry update list, is not read: it leaves out actors taken off the update list (`actorDeregisterActive`).
- **The actor names** come from ScriptHawk's MIT DK64 module (`games/dk64.lua`), a lead, checked against the US ROM: every named type but five is placed by a map's spawn nodes or setup (the census in `actors.test.ts`), and the five are spawned by code (the minigames' Kremlings, Klaptraps and bugs, the Skeleton Klaptrap). Where the decomp names a type the two agree (the kongs to free are `ACTOR_NPC_*`, the shops `ACTOR_*_SHOP`, Army Dillo, the Kasplats `ACTOR_KONG_ITEM_ENEMY_*`), but for the bosses, where the boss maps settle it: type 236 is placed only on both Dogadon maps and 294, the decomp's `ACTOR_DOGADON`, only on K. Rool's Tiny round; Puftoss (216) only on Gloomy Galleon's boss map, Mad Jack (204) only on Frantic Factory's.
- **Exit pins**: every spawn point of the map (`playerLoadSpawnerAsset`). All three kinds start the kong at the point (`playerWarpToSpawnPoint`); a waypoint-path one then walks him 50 units in along its yaw (`playerWaypointPathStartLineFromPoint`), so its point can sit in a doorway past the floor's edge. Each is named by the loading zones that send the kong to it (`exits.ts`): a loading zone is a volume trigger (table 0x12) whose action goes to `actorCutsceneDispatchEvents` with a map transition, its payload the map and exit. A spawn point is "To *map*" when the nearest of its own map's zones, within 150 units, leads back to a map that leads to it (a doorway), "From *map*" otherwise (a drop or a warp), and keeps "Entrance *n*" when no zone leads to it. The pin ids stay `exit-n`. In the US ROM, 224 zones name 188 spawn points: 150 doorways, 38 arrivals.
- **Collectible pins** (`collectibles.ts`), each with the save bit the game itself tests, so a collected one is hidden while a file is played (unknown off a file):
  - **Golden bananas** (shown): placed ones by their `gMapObjectFlags` row, whose value is the kong who can take it, and the bonus barrels' by their reward row (`gRewardDropFlags`); 149 in all.
  - **Blueprints** (shown): each Kasplat placed by a spawn node, carrying its kong's blueprint of its level (flag 0x1D5 + world × 5 + kong, `kongItemEnemyUpdate`); 40, one a level and kong.
  - **Banana medals** (shown): Helm's five, placed as models.
  - **Banana Fairies** (hidden by default; the card shows the first sentence): the spawn nodes `gSpawnFlagConditions` gives a fairy flag; 20.
  - **Coins and rainbow coins** (hidden by default): each kong's banana coins as placed models, and the dirt piles (`ACTOR_MOUND`) a rainbow coin is buried in.
  - **Coloured bananas** (hidden by default): single bananas and bunches as placed models, and the banana balloons.
  - **How the bits are numbered**: a counted model's (bananas, bunches, coins) is 0x320 plus every counted model of the worlds before its own, of the maps before its own in its world and of its setup before it, the lobbies counting as DK Isles (`eepromCalculateTotalModelCount`), read as bits of big-endian words (`eepromReadBitfield`); 1700, `gModelCountTotal`. The balloons' and dirt piles' run from 0x26B across every map's actor list (`actorListBuildLookupTable`); 121. Both counts across maps, so the extractor reads every map's setup once.
- **Places**: every map the game loads is a place of its own (`maps.ts`), and 206 of the 216 are drawn. The 10 left out are the ones the kong is never placed on, so a drawing would never show him:
  - **Title and menus** (3): the startup screens, the main menu and map 0x51, where the kong is parked as on the startup screens (`playerSpawnMapHelpers`).
  - **Cutscene maps** (4): the intro story, 0x98 (its scripted kongs are set up as on the level intros, `actorScriptedUpdate`, and a new game played it as a cutscene live), the DK Rap and the level intros.
  - **Flat screens and the test map** (3): the arcade game and Jetpac, drawn flat over the test map's file, and the test map itself, which no play reaches.
  - Other maps the survey's notes call cutscenes (0xAC, 0xC6, 0xD0, 0xD5) are drawn: no second source says the kong is never placed there, and the survey shows a kong standing on 0xAC's ground. The bonus stages are drawn too.
  - `gMapLevelSettings` has 221 entries, but the last five (0xD8-0xDC) have no place: the decomp's emulator survey finds the game crashes on them, so a read of one is refused as a wrong read.

## Vitals, Inventory, Missions & Reference

- **Place**: `gCurrentMap`.
  - **Every map has its own place**: `locationId` is the map's own slug.
  - **The 126 maps `enum MapId` names** keep the slugs they always had (`jungle-japes`, `big-bug-bash-1`), written as a player would say them.
  - **Named maps** keep their place through cutscenes and menus too (the DK Rap, the level intros, which also hold the game-over screen, the main menu); only the attract demo, on a borrowed map, reads "the menus".
  - **The other 90** are slugged by id alone (`map-0c`), so a slug never changes when a name improves. 11 of them are named, and only as far as two written sources agree (the decomp's code or tables, its emulator survey's note on a screenshot of each map, `tools/emu/maps.tsv`, and a recorded live run), with both sources beside each in `maps.ts`: ten bonus stages (in `bonusControllerUpdate`'s list or drawn with the maze minigames' background, and called minigames by the survey) and a cutscene (0x98). The rest read as their id, "map 0x38". The test map has a name too, but is never sent.
  - **The world, read live**: for a map known only by its id, the AI's facts add the world the game reports for it (`gMapHubWorldIndex`, the `world` counter): "map 0x38, in Fungi Forest". The counter is sent only at those 78 maps: the core also passes every counter to the AI's live state, where "World: a shop" on the main menu would mislead it. The named maps, the bonus stages and 0x98 included, carry their place in their name.
- **Phase**:
  - **Loading**: a screen transition (`gGameMode` 6), and the frames a map loads behind a held black screen (`gScreenRenderFlags` bit 0 with `gScreenFadeProgress` at 31.0, the test the main loop makes before it draws nothing and counts `gMapLoadCountdown` down). The kong isn't placed yet on those frames.
  - **Title**: the startup screens (`MAP_STARTUP`).
  - **Menu**: the main menu, and the attract demo (`gMenuCurrentMode` 3), which plays a recorded run through a real map.
  - **Cutscene**: the cutscene maps (world 11: the intro story, the DK Rap, the level intros), a camera path (`gGameMode` 1), or the cutscene render bit (`gScreenRenderFlags` 0x10), as `camIsCutsceneActive` tests.
  - **Paused**: `gGlobalPauseFlags` bit 1.
  - **Multiplayer**: variant `multiplayer` when `gPlayerCount` is 2 or more.
  - **Before the first map**: no state. `gCurrentMap` is BSS and reads 0, the test map, until boot loads `MAP_STARTUP`.
- **The kong**, in play (`gGameMode` 0, with a player actor), from P1's `gPlayerInventoryTable[0]`:
  - **Kong**: `gPlayerCharacterId[0]`, including Krusha, Rambi and Enguarde.
  - **Health**: the melon pips. The most is melons × 4, or × 10 in multiplayer (`healthGetPerMelon`).
  - **Coins**: the kong's own coin row. As Rambi or Enguarde the row isn't the kong's, so coins are left out.
  - **Ammo, oranges, film**: as stored.
  - **Crystal coconuts**: the ability energy ÷ 150, rounded up, as the HUD shows it.
  - **Golden bananas**: kongs 0–4 over all 14 world slots, the pause menu's total.
- **The save file**, once a file is chosen (through its loads and cutscenes too, not on the startup screens, main menu or demo), counted as the pause menu counts it (`save.ts`, `hudPauseMenuRefreshTotals`):
  - **Where**: file flag *n* is bit *n* & 7 of byte *n* >> 3 (`flagGet`) of the file's slot in `sEepromSlotBuffer`. The slot is the sector `gEepromSectorSlot` maps `gEepromCurrentSlot` to, each `EEPROM_SLOT_BITS` / 8 bytes long (0x1AC from `gModelCountTotal`). A save swaps sectors (`eepromCopySlot`), so the sector is looked up on every poll.
  - **Keys 1–8** (`gWorldClearedFlags`), **kongs freed** (`sPauseKongTables`: Diddy, Lanky, Tiny, Chunky; DK is never caged), and the **Nintendo and Rareware Coins** (the pause menu's two single flags) are items, shown in slot grids.
  - **Counts** against the pause menu's totals: battle crowns (`sPauseCrownFlags`, of 10), banana medals (40 from flag 0x225), Banana Fairies (20 from 0x24D) and blueprints turned in at Snide's (40 from 0x1FD, one bonus-barrel second each in `menuCalculateBonusDuration`).
  - **Not in multiplayer**: the game plays it on a scratch slot (`eepromGetSectionBuffer`).
  - **Flag ids** are the decomp's own tables. ScriptHawk's MIT `dk64_flags.lua` names the same ids (keys, kongs, crowns, medals, fairies, blueprints turned, coins), a cross-check only: no names are copied.
  - **Per level and kong**: golden bananas (`goldenBananas[world]`, the seven levels and DK Isles, five a kong, Tiny six in DK Isles: 201) and coloured bananas held plus fed to Scoff (`coloredBananas` + `bananasDelivered`, the seven levels), as counters in a layout a level; blueprints held and turned in, and medals, as slot grids (`flagGridIndex`: base + row × 5 + kong, DK Isles' blueprints and Helm's medals the last row).
  - **The file's slot** is streamed whole as flag set `file`: the pins and the missions read their bits from it.
- **Missions**: a level a mission (the seven levels and DK Isles): each kong's golden bananas, each blueprint turned in, each medal and the boss key, with the level's golden bananas as progress; Hideout Helm (its medals and the last key); and freeing the four kongs. Their steps read the file's flags, so off a file they're unknown, not to do.
- **Reference** (`levels.ts`, in our own words, every fact from two sources): per level, its golden bananas, the kongs freed there, and the boss and the kong it's fought as (the kong ids are `gWorldRequiredKongs`', which `map.test.ts` checks against the ROM, as it does the lobbies). A level shows once one of its golden bananas is found (Hideout Helm once Creepy Castle's key is won); Jungle Japes and DK Isles from the start. The game's costs (what B. Locker and Scoff ask, the shops' prices) aren't in it: they're gameplay values, which stay off the repo (core `data-licensing.md`, 2026-12-06).
- **AI**: chips for a hint in this place and for low health, and one a level, shown while the kong is in it (the `level` counter, sent in a file at a level's maps; a lobby is DK Isles', as its pins count there, and Hideout Helm has none): each kong's golden bananas there and the level's coloured bananas. `describeState` names the place, with its live world when the place is known only by its id.

## Limitations

- **Not tracked:** off a file (the startup screens, the main menu, the attract demo) the pins' collected state and the missions' steps read unknown, not to do: they read the file's flags. The item grids read "Not tracked" there too: the file's items are left out, not "none held".
- **Not shown:** 52 of the 201 golden bananas have no pin.
    - 12 a script hands out (races, minecarts, instrument pads, the Aztec vulture, the Japes boulder and the like): they register their flag at run time (`flagTempRegister`), which isn't followed.
    - Snide's 40: they're the blueprints' turn-ins.
- **Not shown:** the 10 battle crowns and the 8 boss keys aren't pinned: a crown's arena pad is placed by a script, and no loading zone leads to the arenas; a key drops in the boss's map, which every level shares. Both are counted and listed.
- **Not shown:** the kongs to free, and the Nintendo and Rareware Coins, have no pins: they're items in slot grids.
- **Not shown:** 78 maps have no name but their id ("map 0x38"): the decomp's enum doesn't name them, and no two written sources agree on what they are (the emulator survey's notes often name the wrong world: they call Frantic Factory's main map a Creepy Castle tower). The phone shows "map 0x38"; the AI hears the live world too. The game's map → world table is the game's own data, so it isn't copied into a name or slug; whether it may be committed is the maintainer's call. Their drawings are right, as they are read by id; a live run that visits them can name them without changing a slug.
- **Not shown:** 10 maps aren't drawn (Map, Places): the title, menus, four cutscene maps, the arcade game, Jetpac and the test map. A cutscene map shows no kong, so it shows no map either.
- **Not shown:** some object floors aren't drawn.
    - Triangles that move with a bone of their model's animation: the game poses them each frame from the animation (`modelBuildBoneChainMatrix`), so where they are depends on the frame. Many placed models have some.
    - Actors' floors (`collisionTestActorBoxFloor`): an actor's collision is built at run time from its animated node matrices, and the actor is spawned by its own behaviour code.
    - Models the game adds at run time (`modelSlotAppend`), which no setup places.
- **Not shown:** 246 of the 434 spawn points keep "Entrance *n*": no zone leads to them; they're reached by cutscenes, deaths, warps or code. A first visit the game redirects through a cutscene (`menuCheckCutsceneTransition`) isn't followed, and three zones name an exit their map doesn't have.
- **Not shown:** B. Locker's and Scoff's counts and the shops' prices: they're gameplay values, read on the PC or left out (core `data-licensing.md`); the game holds them in `gWorldGoldenBananaGoals`, `gWorldBananaDeliveryGoals` and `gShop*Offers`, which a later change can read live.
- **Not shown:** what the shops sell from each level isn't in the reference: the moves are ids (which move from which level, `gShop*Offers`), but those tables sit in the menu overlay, which the ROM check doesn't unpack yet, and an id table is committed only with that check.
- **Not shown:** coloured bananas have no most: the pause menu shows none, and a level's census isn't exactly 100 a kong.
- **Not shown:** some characters aren't named, so have no dot: the table names the types a player meets as enemies or characters. A type it doesn't name is left out, among them Wrinkly (whose spawn the decomp's cutscene code makes with the same model argument as a minigame's bug, so the name isn't settled), the Spotlight and Mechanical Fish, the Skeleton Head, the race cars, the Snake and Turtle of Teetering Turtle Trouble, and K. Rool's glove and toes. Types the same name covers (two Zinger types, two Mr. Dice types with different models) aren't told apart.
- **Not shown:** a boss built from several actors (King Kut Out's parts, K. Rool's foot and toes) shows only the actors the table names.
- **Not shown:** the arcade game and Jetpac read `in_stage` at their place, with no counters.
- **Not shown:** blueprints picked up but not yet turned in aren't in the pause menu's count, but each one held is an item.
- **Not shown:** homing ammo: the pause menu shows plain ammo.
- **Not shown:** in multiplayer only P1 is read.
- **Not shown:** coins are left out while the kong is Rambi or Enguarde: the coin row isn't the kong's.
- **Not shown:** the map is flat, seen from above (no 3D tilt), and items have no icons.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Can be wrong:** the map has not been seen live: the drawings and spawn points are checked against the ROM only.
- **Can be wrong:** object floors that move are drawn where the setup places them: a model a script moves or turns (`modelSlotTransformBoundsAndNodes`) isn't followed.
- **Can be wrong:** object floors can be drawn that the game no longer has: a model a save flag removes (`flagGetForMapObject`, such as a gate already opened) is drawn; a script can switch a model's floor off (`CsState.floorEnabled`) or disable some of its parts; a model can let a shrunk Tiny pass through (`playerSlotMatchesSizeMask`).
- **Can be wrong:** a few walk-in spawn points sit in a doorway past the floor's edge, with nothing drawn under them. Each walks the kong onto a drawn floor, which `map.test.ts` checks; the object floors didn't change how many there are, since none of them is on an object.
- **Can be wrong:** water surfaces are drawn as the game's rectangles at their resting height: they can overrun the walls round a pool, and Gloomy Galleon's moving water level isn't followed.
- **Can be wrong:** 7 coloured bananas and coins have no drawn floor under them (`map.test.ts` caps them at 10): they float over a gap or sit on a floor that isn't drawn.
- **Can be wrong:** actors have been checked against the decomp, a synthetic table and the ROM's placements only, not live: no dot has been seen beside its enemy in a running game.
- **Can be wrong:** a just-allocated actor can show where it isn't yet: `actorAllocate` clears the actor and puts it in the table before its spawner sets the position (`actorSpawnFromInfo`), so for one poll a new enemy can show at the map's origin. An actor read while its spawner writes it, or a freed actor's memory reused under a table that reads the same twice, isn't caught either.
- **Can be wrong:** two polls in a row with the actors unknown clear the dots: when `enemies` or `npcs` is left out for one poll (the table kept changing, or a map loaded under its read), the daemon keeps the previous list for that sample (core 2caa29e) and removes it only on the second absent poll in a row, until a poll reads the table again. An empty table's `[]` is sent at once.
- **Can be wrong:** no save flag past the Training Grounds has been seen set in a run (the one TAS desyncs there): the collectibles' ids rest on the decomp's tables, not a replay.
- **Can be wrong:** a poll that lands inside a save's sector swap (`eepromCopySlot`'s three XORs, a few instructions) sees a sector repeated and throws for that poll.
- **Not supported:** any build but the US ROM (`NDOE.0`); other regions get a note saying only the US ROM is read.

## Verification

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`, the file's slot streamed only in a file. `save.test.ts`: the grids' items at each run's edges, the bit positions of a file flag and a model bit, and the per-level counts. `levels.test.ts`: 201 golden bananas, a level's mission done, to do and unknown off a file, a level's chip only in its level with the live counts, and the reference shown once the level is begun, with none of the game's costs in it.
- `global-data.ts`, `setup.ts`, `collectibles.ts` and `exits.ts` each have a test on hand-made bytes or tables: the bits across worlds, maps and setup order with a lobby as DK Isles, the barrels with no banana, the Kasplats by world and kong and none in a bonus stage, the fairies by their spawn flag, the doorways and drops, and every malformed input refused. With `DK64_ROM` set, the census in `map.test.ts`: 149 golden bananas with distinct flags, at most four a level and kong beside Snide's, adding up to 201 with the 12 a script gives; the 40 blueprints, 20 fairies and Helm's 5 medals each on its own flag; the 1700 counted models each on its own bit from 0x320 and the 121 balloons and dirt piles from 0x26B; every pin on its drawing and all but 7 coloured bananas and coins over a drawn floor or water; and more than 140 doorways and 30 arrivals named.
- `actors.test.ts`: the tables (54 enemy and 28 NPC types, each once, in one table, all below `gActorUpdateFuncs`' 345), the table's capacity against the symbols (`gActorTableCount` sits 256 words after `gActorTable`), and the decoder on synthetic tables: none, enemies and NPCs keyed by instance id with their heading, the kong and other types left out, a stale word past the count not read, the yaw wrapped to 12 bits, the reads' sizes (the count, the counted words and the -1 after them, one 0x94-byte read per actor, then the count and words again; only the count and the -1 twice for an empty table); a memory that changes between reads (an allocation, an insert whose word is in before its count, a count caught in `actorTableSort`'s recount with a pointer after it, a free, an actor then written, a table caught mid-sort under an unchanged count, a table that keeps changing, which leaves the actors out as unknown and logs the churn while the rest of the poll stands, one impossible sample after the last change, which does the same and logs its problem, even after impossible samples before it, and impossible samples after it, which throw); a steady count past 256 or below 0 (with no table read), a steady pointer past the count, a -1 word, a word below or past RDRAM, words out of order or repeated, a position that isn't a number, a type of 345 or one with the high half of its 32 bits set, a negative instance id, and two actors sharing one, all refused, as are a count, table or actor that doesn't read; 256 actors and type 344 read. In a poll: actors in play and paused (schema-valid), empty lists in play with no character, and no table read on the title, the main menu, the attract demo, a cutscene map, a camera path and a map change (a bad count there is never read), nor on zeroed memory before the first map (the poll is null); a map load under the table's read leaves the actors out and keeps the rest; multiplayer on the battle arena sends them; the decoder sends them only in play whatever the raw read holds. With `DK64_ROM` set to the US ROM, a census of every map's spawn nodes (table 0x10, each entry's type from `gSpawnEntryTable` in the unpacked global segment, whose size must equal its code and data up to the bss) and setup actor lists finds every named type placed but the five only code spawns, and places each boss only on its own map (Army Dillo on the Japes and Caves boss maps, Dogadon on the Aztec and Fungi ones, Puftoss, Mad Jack, and K. Rool's five rounds and foot on theirs).
- `map.test.ts`: the asset tables (redirects, empty entries, loops), gzip streams (RFC 1952's optional header fields and the byte before the magic), map headers, collision lists, water surfaces and spawn points on hand-made bytes, each malformed one refused; a table of every floor-flag branch of `collisionTestStaticMeshFloor`; the drawing's single layer for any room, the heading walked through the affine, and the draw order. The placed models (`objects.ts`): setups and models on hand-made bytes, each malformed one refused (a short setup, a count past it, a value that isn't a number, an unknown model kind, triangles outside the model, a corner past each bound of its box); the placement as goldens with distinct values (scale, a quarter turn about each axis, the order of the turns) and against the chained matrices for odd angles; the floor test's footprint limit and winding; object floors drawn among the map's own and framed on; and the walk-in of a waypoint spawn for five yaws. Before the flags were trusted, a census of every map file settled which floor flags occur (and that the void, hazard and marker bits never combine), the water surfaces' kinds, and the three spawn kinds. With `DK64_ROM` set to the US ROM, it reads every map file, builds all 206 drawn places schema-valid (every map that has a file reads, and the ones without a file are one run at the end, past every place), checks DK Isles, Gloomy Galleon and the Training Grounds have water, and checks every spawn point: each lands inside its drawing, all but at most ten on the maps the enum names, five on the maps slugged by id and 3% over all, over a drawn floor or water, and more than 80% within 20 units of it; every one with nothing under it is a walk-in, and every walk-in ends over a drawn floor or water. It reads every map's setup and the models it places, and checks some spawn points stand on an object floor nearer than on any of the map's own: only a model placed, turned and scaled where the game puts it lands under them.
- **Sandbox run on 2026-12-06**: `gameslate extract-assets donkey-kong-64` built all 206 places from the US ROM in the core's sandbox, object floors included, and again with the pins and exit names (the counts above). Before `topdown.ts` framed a map with a loop, Frantic Factory and Fungi Forest failed there: their corners passed QuickJS's limit of 65535 arguments a call (`plugin/topdown.test.ts`).
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - **Attract and menus**: the DK Rap read `cutscene`, the main menu read `menu`, and the attract demo in Jungle Japes read `menu` once `gMenuCurrentMode` was read. Before that the demo read `in_stage`, which is why the source reads it.
  - **Demo movement**: during the attract demo, DK's actor (`actorType` 2) moved from x 1788 to 1635 and its yaw changed, read through `gPrimaryPlayerActor`.
  - **A new game**: the intro story (maps 0x99, 0xAC, 0x98) read `cutscene`. The opening map, 0xAB (world 7), read `in_stage` at what was then `dk-isles-elsewhere` (now its own place, `map-ab`) with DK's actor, 4/4 health, 1 melon and no coins or bananas. Start read `paused`, and Start again read `in_stage`.
  - **Not seen**: the stick didn't move DK on the opening map, with the stick mask open and the screen black in RetroArch's capture. Walking in real play is still to check.
- **TAS replay on 2026-12-03** (theballaam96's "no levels early", TASVideos 7165S, made on BizHawk 1.12.1, replayed by `gameslate drive tas --emulator bizhawk` on 2.9.1 with the interpreter: its own dynarec setting sat at frame 0). The copy stayed in sync through the Training Grounds, Cranky's Lab and the dive and vine barrels, then lost a life and reached the game over at frame 10031. Of its 55 snapshots:
  - **In play**: frame 8600 read `in_stage` in the Training Grounds, with DK walking there in BizHawk's screenshot.
  - **Cutscenes**: the entry cutscenes (Cranky's Lab's title card, the vine barrel's letterboxed camera) read `cutscene`.
  - **The menus**: the startup screens, the DK Rap, the demo and the main menu read as such. So did the game over on the level-intro map.
  - **The save** (the 22 snapshots of a later replay of the same movie, 2026-12-05): in each, `gModelCountTotal` read 1700 (0x1AC-byte slots), and file 0 was in sector 0 or, after a save, sector 3 (`gEepromSectorSlot` 3,1,2,0). The file's set flags (0x17A, 0x17F, 0x182, 0x183, 0x309, 0x314) grew as the run went and stayed the same whichever sector held the file. No collectible flag was set, so every count read 0, as it should for a run that ends in the Training Grounds.
  - **Map loads**: for the first 30 or more frames of every map, the screen was black and the kong sat at a placeholder (700, 0, 70) while the pack read `in_stage`. Those frames now read `loading`, which is the held-black test above.

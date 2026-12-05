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
    enemies: none
    npcs: none
    rivalsOrPlayers: none
  pins:
    exits: true
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
panels:
  vitals: [health, coins, goldenBananas]
  inventory:
    items: partial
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

# Donkey Kong 64

## Builds & Asset Extraction

- **Supported Build (`NDOE.0`)**: US N64 ROM (`sha1 cf806ff2…`), the ROM the Unstripped/decomp_dk64 decompilation rebuilds byte for byte.
  - **Addresses** come from its `symbol_addrs.us.txt`.
  - **Offsets, sizes, the map ids and the kong ids** come from a clang probe of `common.h` and `actor.h` (`tools/dk64-addresses.json`), with `expectSizes` pinning `Actor` (0x178), `PlayerInventory` (0x306) and `KongInventory` (0x5E).
  - **`MENU_MODE_DEMO`** (3) is declared in `src/global/117190_menu_transition.c`, which the header probe can't reach, so `source.ts` names it with that citation.
  - **The map's formats**: `MapFileHeader` (`map.h`, 0x74), `WaterSurfaceDef` (`water.h`, 0x6C) and `SpawnPoint` (`actor.h`, 0xA) come from the same probe. The floor and wall triangles (`CollisionStaticTri`, `CollisionStaticTriIn`, 0x18 each) and `enum SurfaceKind` are declared in `.c` files (`6AD90_collision.c`, `70FD0_collision_geometry.c`), so the probe lifts them by name (sdk 0.3.24's `sourceTypes`) and `collision.ts` reads their offsets, sizes and `SURFACE_KIND_*` values from `addresses.ts`, with `expectSizes` pinning `CollisionStaticTri` (0x18); a census of every map file in the ROM (every cell whole 24-byte records, every list's count equal to its cells' triangles, every list ending at its last cell) backs them.
- **Asset Extraction**: `assets.ts` builds a map per place the kong walks on from the player's US ROM (`NDOE.0`) in the cog's sandbox: 206 of the 216 maps the game loads, in a few seconds on the dev machine. Other regions get a note saying only the US ROM is read.

## Map

- **Assets**: the asset segment (ROM 0x101C50, `seg11` in the decomp's `undefined_syms.us.txt`) holds 32 tables; a map's file is table 1 (gzipped, its size in table 0x1A), its walls table 2, its floors table 3 (each gzipped when the header's `gzipFlags` says) and its spawn points table 0x17, all indexed by map id, an entry with bit 31 set sharing another map's data (`assetResolveRomRange`). Minigame maps that share an arena (Kremling Kosh, Stash Snatch and the rest) draw the same arena.
- **Geometry & Layers**: each map's collision, drawn from above (world x right, z down) in `Actor.x`/`z`'s own units. Floors are sorted as `collisionTestStaticMeshFloor` treats them: stored × 6; flag 1 is water; flags 0x4850 are never stood on (0x4000 void planes and 0x800 markers are left out, 0x10 and 0x40 hazards are drawn red); the rest are floors when wound to face up, undersides otherwise. The map file's water surfaces (`WaterSurfaceDef`, the rectangles `collisionTestGridMeshHeight` reads: solid, water, lethal or damaging) are drawn too. Floors, water and hazards are shaded in eight bands of height rank, drawn low to high; walls as lines. The game tracks no room within a map, so each map is one layer (`single`).
- **Live Entities**: the kong's position (`*gPrimaryPlayerActor`) and heading (`Actor.yaw`, 12-bit): `actorApplyVelocity` moves along (`mathSinF`(yaw), `mathCosF`(yaw)), and `mathSinF` is a quarter-wave sine table over 4096 steps a turn, so `headingSign` −1, offset 180.
- **Pins**: every spawn point of the map (`playerLoadSpawnerAsset`), labelled "Entrance *n*" by the exit number other maps send the kong to. All three kinds start the kong at the point (`playerWarpToSpawnPoint`; a waypoint-path one then walks him in).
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
- **AI**: chips for a hint in this place and for low health. `describeState` names the place, with its live world when the place is known only by its id.

## Known Gaps

- **78 maps have no name but their id** ("map 0x38"): the decomp's enum doesn't name them, and no two written sources agree on what they are (the emulator survey's notes often name the wrong world: they call Frantic Factory's main map a Creepy Castle tower). The phone shows "map 0x38"; the AI hears the live world too. The game's map → world table is the game's own data, so it isn't copied into a name or slug; whether it may be committed is the maintainer's call. Their drawings are right, as they are read by id; a live run that visits them can name them without changing a slug.
- **The 10 maps left undrawn** (Map, Places): the title, menus, four cutscene maps, the arcade game, Jetpac and the test map. A cutscene map shows no kong, so it shows no map either.
- The map has not been seen live: the drawings and spawn points are checked against the ROM only.
- Objects the kong stands on (model and actor floors: platforms, boats, lifts, doors) aren't in the map's collision and aren't drawn. A few spawn points have nothing drawn under them for that reason; `map.test.ts` bounds how many.
- Water surfaces are drawn as the game's rectangles at their resting height: they can overrun the walls round a pool, and Gloomy Galleon's moving water level isn't followed.
- Entrance pins are labelled by number, not by where they lead: the loading zones that send the kong to each aren't read.
- No other actor is shown.
- Colored bananas aren't read. The HUD's world for them resolves a shop or bonus map through the previous saved map (`mapGetHubWorldIndex`), which isn't followed yet.
- The arcade game and Jetpac read `in_stage` at their place, with no counters.
- No save flag past the Training Grounds has been seen set in a run (the one TAS desyncs there): the collectibles' ids rest on the decomp's tables, not a replay.
- Blueprints picked up but not yet turned in aren't counted: the pause menu doesn't count them either.
- A poll that lands inside a save's sector swap (`eepromCopySlot`'s three XORs, a few instructions) sees a sector repeated and throws for that poll.
- Homing ammo isn't shown: the pause menu shows plain ammo.
- In multiplayer only P1 is read.

## Verification

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- `map.test.ts`: the asset tables (redirects, empty entries, loops), gzip streams (RFC 1952's optional header fields and the byte before the magic), map headers, collision lists, water surfaces and spawn points on hand-made bytes, each malformed one refused; a table of every floor-flag branch of `collisionTestStaticMeshFloor`; the drawing's single layer for any room, the heading walked through the affine, and the draw order. Before the flags were trusted, a census of every map file settled which floor flags occur (and that the void, hazard and marker bits never combine), the water surfaces' kinds, and the three spawn kinds. With `DK64_ROM` set to the US ROM, it reads every map file, builds all 206 drawn places schema-valid (every map that has a file reads, and the ones without a file are one run at the end, past every place), checks DK Isles, Gloomy Galleon and the Training Grounds have water, and checks every spawn point: each lands inside its drawing, all but at most ten on the maps the enum names, five on the maps slugged by id and 3% over all, over a drawn floor or water, and more than 80% within 20 units of it.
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

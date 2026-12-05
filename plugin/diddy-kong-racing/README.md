---
gameId: diddy-kong-racing
title: Diddy Kong Racing
builds:
  - id: NDYE.1
    label: US N64 ROM 1.1 (sha1 6d96743d…)
    verification: live_route
map:
  status: partial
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
    enemies: none
    npcs: none
    rivalsOrPlayers: dots
  pins:
    exits: false
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
panels:
  vitals: [position, lap, bananas, balloons, worldBalloons, ttAmulet, wizpigAmulet]
  inventory:
    items: full
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: true
    collectibles: false
  reference: [balloon-doors]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Diddy Kong Racing

## Builds & Asset Extraction

- **Supported Build (`NDYE.1`)**: US N64 ROM 1.1 (`sha1 6d96743d…`), the ROM the triage `Diddy-Kong-Racing` decomp rebuilds byte for byte (`make REGION=us VERSION=v80`). Every address comes from that build's linker map (`build/dkr.us.v80.map`), and every offset, size and constant from a clang probe of the decomp's headers (`tools/dkr-addresses.json`, with the build's own `-D` flags; `Settings` is checked at 0x118). The map ids are the decomp's committed `ASSET_LEVEL_*` enum (`include/asset_enums.h`), so no level table is read from the ROM.
- **Asset Extraction**: `diddy-kong-racing/assets.ts` builds the maps from the player's US 1.1 ROM (`.z64`, `.v64` or `.n64`) on their PC: 41 places (every level but the cutscene ones), with a mirrored floorplan for each race. Nothing derived from the ROM is committed. The levels are read the way the game loads them: the asset lookup table (found by its shape, since no symbol names it), each level header (by map id) naming its model (`geometry`) and its first object map (`unkBA`), both DEFLATE-packed. The decomp (DavidSM64/Diddy-Kong-Racing) is CC0; the readers follow its `asset_loading.c`, `tracks.c` and `objects.c` (`THIRD_PARTY_NOTICES.md`).

## Map

- **Geometry & Layers**: Each level's model (`level-model.ts`), drawn from above (world x right, z down) from what a racer touches: ground from batches without `RENDER_NO_COLLISION` and triangles without `TRI_FLAG_80` (what `track_init_collision` builds collision from), and water from `RENDER_WATER` batches or calm/wavy water textures, which are often flagged no-collision. Faces are sorted by the game's own normal: floor and water (unit normal y above 0.5) are shaded in four height bands by rank (water blue) and drawn low to high, walls drawn as lines, ceilings left out. Each race (`race_type` plain or boss, the levels with `gIsInRace`) has a second, mirrored layer (`per_room`): mirroring flips only the screen, so the reader reports `roomId` 1 when `get_filtered_cheats` would mirror the race (Adventure Two, or the mirror magic code in a Tracks race that isn't a time trial), and that layer draws the world with x negated.
- **Live Entities**: The racer's position and heading (`gRacersByPort[0]`'s transform; a racer moves along −(sin θ, cos θ), so `headingSign` −1, offset 0, and +1 on the mirrored layer), and every rival as a dot.
- **Pins**: Player 1's start for each entrance (the level's setup points, `BHV_SETUP_POINT` objects with racer index 0).

## Vitals, Inventory, Missions & Reference

- **Phase & location**: `gGameMode` gives the boot logos (`title`), the menus (`menu`, which includes the title's attract races, loaded by `load_level_for_menu`) and a level. Two menus are films: the new adventure's opening (`MENU_NEWGAME_CINEMATIC`) and the credits (`MENU_CREDITS`) read as `cutscene`, told apart by `gCurrentMenuId`. In a level, `gMapId` names the place (all 65 level headers: hubs, races, arenas, boss races, and the cutscene levels, which read as `cutscene`, loading or not). `gIsLoading` gives `loading` and `gIsPaused` gives `paused`. Right after boot allocates the settings, `gGameMode` still reads `GAMEMODE_INGAME` on map 0 (BSS zeros) until `thread3_main` sets the intro, so a level that isn't a scene and has no player racer reads as no state.
- **Race**: The lap (`Object_Racer.lap + 1`, as the HUD shows it) and place (`racePosition`) in races and boss races, and bananas everywhere. The rivals are `gRacersByPort[1..gNumRacers)`, labelled by character, by the boss in a boss race, or as Taj on his carpet (he races as the player's character). The list is read only in a loaded level: `spawn_racers` sets the count before it fills the list, so a half-filled list is no state yet.
- **Adventure**: From `gSettingsPtr`, only in an adventure's level: Tracks mode merges every save into the settings (`menu.c`), and on the menus no file is chosen yet, so the save is left out (untracked, not "none") there, and Tracks mode shows as a flag. It reads the balloons (`balloonsPtr[0]` in all, and this world's), the keys, the amulet pieces, each world's trophy place, and whether the adventure is Adventure Two.
- **Missions**: Each of the 20 tracks' win and silver-coin challenge (`courseFlagsPtr` by map id); each door world's boss, rematch and key; the trophy race in all five worlds past Central Area (Future Fun Land's included); both Wizpig races; and Taj's three challenges.
- **Reference & AI**: The balloon doors, and chips for a tip on the track being raced and for the balloons left in this world.

## Known Gaps

- The map and the mirror read have not been seen live: `gIsInRace`, `gIsInAdventureTwo`, `gActiveMagicCodes` and `gTimeTrialEnabled` come from the build's linker map, like the rest, but no run has shown the mirrored layer.
- Object-made scenery (doors, bridges and platforms spawned from the object maps) isn't drawn, only the level model.
- Bluey's two races and Darkwater Beach have no setup points for player 1 in their first object map, so no start pin. Smokey's two races start him in the air, above nothing drawn.
- Central Area's map takes in the sea around the island, so the hub itself is small in the frame.
- On the menus and in Tracks mode the key slots show empty: the save's keys are unknown there, but an inventory has no "unknown" (the `keys` counter is left out, so it does read as unknown).
- Lap and race times, the vehicle, and T.T.'s time trial ghosts are not read.
- Missions don't tell Adventure One from Adventure Two (the second run's silver coins and harder rivals); the flag is read but not used.
- The adventure's save bits (balloons, keys, trophies, bosses) have been checked against the decomp's code, not yet against a played file.

## Verification

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`, including each branch of the mirror rule (`isMirrored`) and the room it reports.
- `map.test.ts`: the asset table, level model and object map readers on hand-made bytes (a synthetic ROM with a full lookup table, 65 level headers and DEFLATE-packed items, and each malformed table it refuses), the drawing's affine, heading on both layers, draw order, and the layer each room picks. With `DKR_ROM` set to the US 1.1 ROM, it builds all 41 places schema-valid with a mirrored layer for every race, and checks every player-1 start the ROM's object maps give: each lands inside the drawing on the layer each room picks, and just above a drawn floor or water triangle (Smokey's two airborne starts named as the exceptions).
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US 1.1 ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - The title, its attract race on Greenwood Village, character, game and file select all read `menu`.
  - A new adventure's opening film read `menu` before `gCurrentMenuId` was read (now `cutscene`).
  - The new file's Central Area read `in_stage` with the racer's position and heading, every save counter 0. Driving moved the position, and Start read `paused`.
  - A Tracks race on Ancient Lake read `in_stage`, lap 1, place 8 (still on the grid), seven rivals by character (Pipsy, Banjo, Bumper, Krunch, Conker, Timber, Tiptup) moving round the track, `tracksMode`, and bananas going from 0 to 1.

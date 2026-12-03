---
gameId: diddy-kong-racing
title: Diddy Kong Racing
builds:
  - id: NDYE.1
    label: US N64 ROM 1.1 (sha1 6d96743d…)
    verification: live_route
map:
  status: open
  assetSource: none
  geometry: none
  layers: none
  controls:
    panZoom: false
    rotate2d: false
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: false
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
- **Asset Extraction**: None yet.

## Map

- **Open**: The racer's position and heading (`gRacersByPort[0]`'s transform) and every rival's are read, but no track map is drawn yet. A map from each level's collision data in the player's ROM is the next step (`docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Phase & location**: `gGameMode` gives the boot logos (`title`), the menus (`menu`, which includes the title's attract races, loaded by `load_level_for_menu`) and a level. Two menus are films: the new adventure's opening (`MENU_NEWGAME_CINEMATIC`) and the credits (`MENU_CREDITS`) read as `cutscene`, told apart by `gCurrentMenuId`. In a level, `gMapId` names the place (all 65 level headers: hubs, races, arenas, boss races, and the cutscene levels, which read as `cutscene`, loading or not). `gIsLoading` gives `loading` and `gIsPaused` gives `paused`. Right after boot allocates the settings, `gGameMode` still reads `GAMEMODE_INGAME` on map 0 (BSS zeros) until `thread3_main` sets the intro, so a level that isn't a scene and has no player racer reads as no state.
- **Race**: The lap (`Object_Racer.lap + 1`, as the HUD shows it) and place (`racePosition`) in races and boss races, and bananas everywhere. The rivals are `gRacersByPort[1..gNumRacers)`, labelled by character, by the boss in a boss race, or as Taj on his carpet (he races as the player's character). The list is read only in a loaded level: `spawn_racers` sets the count before it fills the list, so a half-filled list is no state yet.
- **Adventure**: From `gSettingsPtr`, only in an adventure's level: Tracks mode merges every save into the settings (`menu.c`), and on the menus no file is chosen yet, so the save is left out (untracked, not "none") there, and Tracks mode shows as a flag. It reads the balloons (`balloonsPtr[0]` in all, and this world's), the keys, the amulet pieces, each world's trophy place, and whether the adventure is Adventure Two.
- **Missions**: Each of the 20 tracks' win and silver-coin challenge (`courseFlagsPtr` by map id); each door world's boss, rematch and key; the trophy race in all five worlds past Central Area (Future Fun Land's included); both Wizpig races; and Taj's three challenges.
- **Reference & AI**: The balloon doors, and chips for a tip on the track being raced and for the balloons left in this world.

## Known Gaps

- No map yet (see above).
- On the menus and in Tracks mode the key slots show empty: the save's keys are unknown there, but an inventory has no "unknown" (the `keys` counter is left out, so it does read as unknown).
- Lap and race times, the vehicle, and T.T.'s time trial ghosts are not read.
- Missions don't tell Adventure One from Adventure Two (the second run's silver coins and harder rivals); the flag is read but not used.
- The adventure's save bits (balloons, keys, trophies, bosses) have been checked against the decomp's code, not yet against a played file.

## Verification

- `test/dkr.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US 1.1 ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - The title, its attract race on Greenwood Village, character, game and file select all read `menu`.
  - A new adventure's opening film read `menu` before `gCurrentMenuId` was read (now `cutscene`).
  - The new file's Central Area read `in_stage` with the racer's position and heading, every save counter 0. Driving moved the position, and Start read `paused`.
  - A Tracks race on Ancient Lake read `in_stage`, lap 1, place 8 (still on the grid), seven rivals by character (Pipsy, Banjo, Bumper, Krunch, Conker, Timber, Tiptup) moving round the track, `tracksMode`, and bananas going from 0 to 1.

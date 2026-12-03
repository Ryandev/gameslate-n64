---
gameId: conkers-bad-fur-day
title: Conker's Bad Fur Day
builds:
  - id: NFUE.0
    label: US N64 ROM (sha1 4cbadd3c…)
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
    rivalsOrPlayers: none
  pins:
    exits: false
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
- **Asset Extraction**: None yet.

## Map

- **Open**: Conker's position (`movement_obj[0]`) and facing (`Actor.langle`, a binary angle shown in degrees) are read, but no map is drawn yet. A map from each level's collision data in the player's ROM is the next step (`docs/maps-backlog.md`).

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

- No map yet (see above).
- Chapters reached, the save's progress and the context-sensitive pad are not read.
- In multiplayer only P1 is read: no rivals, scores or teams.
- The heading is Conker's facing angle as the game keeps it. Its zero hasn't been matched to a map's north, since there is no map yet.
- **Cash during cutscenes and the Heist**: the HUD's other cash figures aren't followed. During a cutscene it counts from `gCutsceneCashOffset`, and while the Heist's tasks 82 and 83 run it scales by their progress. The HUD also hides tails until task CA when a save slot is in use. In those windows the phone shows the stored score and tails.
- The chocolate cap (the HUD's six) isn't checked against the code, so health has no max.

## Verification

- `test/conker.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - **The menus**: the front-end table (level 33) and the front end (level 29) read `menu`. Starting a game read `loading` while `gLevelChangeRequest` was set.
  - **The opening**: the throne room's opening cutscene (level 24) read `cutscene` there.
  - **Play**: the new game's start in the training area (level 41) read `in_stage`, with 3 chocolate, 2 tails and $0.
    - Walking moved the position and turned the heading.
    - Start read `paused`, and Start again read `in_stage`.

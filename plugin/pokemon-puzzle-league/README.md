---
gameId: pokemon-puzzle-league
title: Pokémon Puzzle League
builds:
  - id: NPNE.0
    label: US N64 ROM (md5 e722576a…)
    verification: live_route
map:
  status: puzzle_panel
  assetSource: none
  geometry: none
  layers: none
  controls:
    panZoom: false
    rotate2d: false
    tilt3d: false
  player:
    position: false
    heading: false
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
    pointsOfInterest: false
panels:
  vitals: [score, speedLevel, timeSec]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [rules]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Pokémon Puzzle League

## Builds & Asset Extraction

- **Supported Build (`NPNE.0`)**: US N64 ROM (`md5 e722576a…`), the ROM the puzzleleague64 decompilation rebuilds byte for byte.
  - **Addresses** come from its `config/usa/symbol_addrs/symbol_addrs_main.txt`.
  - **Offsets, sizes and constants** come from a clang probe of `the_game.h`, `main_variables.h`, `unknown_structs.h`, `game_status.h` and `dimension.h` (`tools/ppl-addresses.json`), with `expectSizes` pinning `Game` (0xDA28), `tetWell` (0x4430) and `menu_t` (0x10).
  - **The modes' `enum_TypeMenu`** is declared in `src/main/menu.c`, which the header probe can't reach, so `places.ts` names its ranges with that citation.
- **Asset Extraction**: None. Play happens in a fixed panel stack, with no world to map.

## Map

- **Puzzle game (`puzzle_panel`)**: a round is a 6-wide panel stack (a cylinder in 3D), not a place to move through, so there is no map. As with Dr. Mario, the pack declares `panels: { map: false }` (the maintainer's call, 2026-12-04), so the app leaves the map panel out and shows the round's counters, the rules and the chips instead.

## Vitals, Inventory, Missions & Reference

- **Place**: the mode being played, from `geTypeMenu`, which keeps the mode's own range of `enum_TypeMenu` through the round: Endless, 1P VS, Time Attack, Line Clear, Puzzle, 2-player, 4-player, How to Play and Practice. Outside a round, "Menus".
- **Phase**, from `gMain`, the state `pon_main` switches on:
  - **Title**: the title (`GMAIN_TITLE`), and the attract demos, marked by `GAME_STATUS_FLAG_80` (the rules demos run as `GMAIN_TUTORIAL`, the endless ones as a round).
  - **Menu**: the menu loops (`GMAIN_258`, `28A`, `2BC`) and the puzzle editor.
  - **Cutscene**: story scenes, a Line Clear stage's intro, and How to Play (at its own place whenever `geTypeMenu` says How to Play, as its screens pass through round values while they draw).
  - **In play**: the countdown (`GMAIN_384`), the round (`GMAIN_387`), mimic rounds and bonus stages. The round's end (`GMAIN_38E`) and the results screens after it (to 0x396, which `end.c` sets one past the enum) stay in play with the round's numbers and `roundOver` set.
  - **Paused**: `GMAIN_388`.
  - **Before boot**: no state, while `gMain` is still 0.
- **The round**, from player 1's well (`gTheGame.tetrisWell[0]`) and the game, as the HUD draws them (`text.c`):
  - **Score**: `tetWell.score`.
  - **Speed level**: `state.currLevel`.
  - **Time**: the game clock, `gTheGame.hour`, `minute` and `second`.
  - **Players**: `gTheGame.totalPlayer`.
  - **Line Clear's stage**: the well's own `menu.stage` and `menu.speed`, shown "Stage 1-1", left out when its `menu.game` is 5, as the HUD does.
  - **2D or 3D**: `gTheGame.dimension`, as the variant.
- **AI**: a chip for chain tips at the speed level.

## Limitations

- **Not shown:** the difficulty (Easy, Normal, Hard): in Endless it sits in `menu[0].game` (1 on Easy, 3 on Hard, seen live), but that field means something else in each mode.
- **Not shown:** in VS rounds, the opponent's score and the wins: only player 1 is read.
- **Not shown:** Story mode (the 1P Stadium's trainers) and its progress aren't read.
- **Can be wrong:** modes other than Endless (2D and 3D) and Line Clear haven't been seen: they were played live only in those, and the other modes are named from the enum's ranges. A round whose `geTypeMenu` falls outside them is refused.
- **Can be wrong:** in Practice, the round can briefly read as over: Practice mostly runs as `GMAIN_MIMIC`, and the mimic screens set `GMAIN_38E` for a moment while they draw (`mimic.c`), so a poll there can briefly read `roundOver`.
- **Not supported:** builds other than the US ROM (`NPNE.0`).

## Verification

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next with the angrylion renderer on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`, screens drawn from save states' RDRAM):
  - **Attract**: the title read `GMAIN_TITLE`, then the rules demo (Professor Oak) `GMAIN_TUTORIAL` with `gGameStatus` 0x03800080. The title kept the 0x80 bit after the demo.
  - **Menus**: the Puzzle Village map (`GMAIN_258`, `geTypeMenu` 3), the name select and game settings.
  - **Endless, 2D on Easy**: the countdown read `GMAIN_384`, the round `GMAIN_387` with `geTypeMenu` 5. The HUD's time (0:46, 2:11), score (610) and speed level (2) matched the reads. Start read `GMAIN_388` and stopped the clock. The round's end read `0x391`, then `0x396`, then the settings menu (`GMAIN_2BC`).
  - **Endless, 3D**: `dimension` read 2; the HUD's score (150) and speed level (2) matched.
  - **Line Clear (Spa Service)**: `geTypeMenu` 13 in play. The HUD's "Stage 1-1" matched the stage (seen only at 1-1, where `gTheGame.menu[0]` and the well's copy agree), and its speed level (3) matched `currLevel`.
  - **While "STOP" shows**, the HUD draws the stop timer where the speed level goes (`text.c`), so a HUD "01" there isn't the level.

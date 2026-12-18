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

- **Supported Build (`NPNE.0`)**: US N64 ROM (`sha1 8173866fc8c7652abd44c48efcab85441c6806a1`, from `gameslate drive sha1` on the local ROM, 2026-12-13; `md5 e722576a…`), the ROM the puzzleleague64 decompilation rebuilds byte for byte.
  - **Addresses** come from its `config/usa/symbol_addrs/symbol_addrs_main.txt`.
  - **Offsets, sizes and constants** come from a clang probe of `the_game.h`, `main_variables.h`, `unknown_structs.h`, `game_status.h` and `dimension.h` (`tools/ppl-addresses.json`), with `expectSizes` pinning `Game` (0xDA28), `tetWell` (0x4430) and `menu_t` (0x10).
  - **The modes** come from `gSelection` (`selection.h`), the mode the round code switches on. Which menu sets which value is read from the menu's game launcher, `func_80017E18_usa`, which the decomp has only as asm (split from the ROM with the decomp's own splat config), and from the menu table `gaMenuData`, which names each menu type's screen. The decomp's `enum_TypeMenu` names in `menu.c` don't match that table (its type 9 is Time Attack's level screen, 37 is the options page, and there is no 4-player menu), so the pack no longer reads `geTypeMenu`.
- **Asset Extraction**: None. Play happens in a fixed panel stack, with no world to map.

## Map

- **Puzzle game (`puzzle_panel`)**: a round is a 6-wide panel stack (a cylinder in 3D), not a place to move through, so there is no map. As with Dr. Mario, the pack declares `panels: { map: false }` (the maintainer's call, 2026-12-04), so the app leaves the map panel out and shows the round's counters, the rules and the chips instead.

## Vitals, Inventory, Missions & Reference

- **Place**: the mode being played, from `gSelection`: Endless (0x8C), Time Attack (0xBE), 1P VS against the computer (0x96), Line Clear (0xAA), Puzzle (0x82, which is also how the editor plays a custom puzzle, with `menu.game` 0, `DrawEditor` in `editor.c`; and 0x78, which the launcher sets as it opens the puzzle editor at `GMAIN_EDITOR`), 2-player VS (0xA0), Time Attack (0xC8) and Line Clear (0xB4), How to Play (0x64) and Practice (0x6E for its demo and mimic pages, and 0x8C with no difficulty for its endless page). Outside a round, "Menus".
- **Phase**, from `gMain`, the state `pon_main` switches on:
  - **Title**: the title (`GMAIN_TITLE`), and the attract demos, marked by `GAME_STATUS_FLAG_80` (the rules demos run as `GMAIN_TUTORIAL`, the endless ones as a round).
  - **Menu**: the menu loops (`GMAIN_258`, `28A`, `2BC`) and the puzzle editor.
  - **Cutscene**: story scenes, a Line Clear stage's intro, and How to Play (at its own place whenever `gSelection` is 0x64, as its screens pass through round values while they draw).
  - **In play**: the countdown (`GMAIN_384`), the round (`GMAIN_387`), mimic rounds and bonus stages. The round's end (`GMAIN_38E`) and the results screens after it (to 0x396, which `end.c` sets one past the enum) stay in play with the round's numbers and `roundOver` set.
  - **Paused**: `GMAIN_388`.
  - **Before boot**: no state, while `gMain` is still 0.
- **The round**, from player 1's well (`gTheGame.tetrisWell[0]`) and the game, as the HUD draws them (`text.c`), with the round's own copy of the menu choices (`tetWell.menu`, which `InitGameStateVar` copies from `gTheGame.menu`):
  - **Score**: `tetWell.score`.
  - **Speed level**: `state.currLevel`.
  - **Time**: the game clock, `gTheGame.hour`, `minute` and `second`.
  - **Players**: `gTheGame.totalPlayer`.
  - **Line Clear's stage**: the well's own `menu.stage` and `menu.speed`, shown "Stage 1-1", left out when its `menu.game` is 5, as the HUD does.
  - **2D or 3D**: `gTheGame.dimension`, as the variant.
  - **Difficulty**, from `menu.game`: in Endless and Time Attack 1 Easy, 2 Normal, 3 Hard (the launcher sets 1-3 from the level screen's three difficulty cursors, and `InitGameStateVar` picks the round's start values by it; 0 is Practice); in 1P VS 1-5, Easy, Normal, Hard, Super Hard and Ultra, named from the five save bytes the launcher reads the next trainer from (`player_t.h`: `kPLAYER1V_kEASY`, `kNORMAL`, `kHARD`, `kSHARD`, `kULTRA`). A value past the mode's names (a hacked round's) is shown by its number, as `rawDifficulty` ("Difficulty" in the Round panel; the AI hears "difficulty #4"), never under another mode's name, and the round is kept (HACKED-02). The other round numbers (score, clock, speed level, opponent, rounds and matches won, levels) are shown as the game holds them, past what play reaches too (a hacked save, decided 2026-12-17).
  - **1P VS's opponent**: `menu.stage`, the trainer being fought (1-16; `story.c` caps it at 11, 14, 15 and 16 by difficulty, and `end.c` moves it on after a win).
- **The match**, in 1P VS and the 2-player modes, from both wells:
  - **Rounds won**: each well's `extra.win`; a match is won when one reaches the win record in `gGameStatus` (`GAME_STATUS_GET_WIN_RECORD`, `end.c`), shown as "Rounds to win".
  - **Matches won**: each well's `menu.game` in 2-player VS and Line Clear, which `end.c` adds one to per match won (to 99) and the HUD draws as each side's points.
  - **Each player's level**: each well's `menu.speed` in the 2-player modes, as the HUD draws it.
  - **Player 2's score**: in 2-player Time Attack, where the HUD draws both scores.
- **AI**: a chip for chain tips at the speed level.

## Limitations

- **Not shown:** Puzzle's level and stage (the HUD draws them from `menu`, but they weren't checked).
- **Not shown:** a speed level against an opponent: there the well's `currLevel` isn't what the HUD draws (the VS demo read 18 under a HUD level of 5), so 1P VS shows none and the 2-player modes show each player's level instead.
- **Not shown:** the saved Story progress per difficulty (`kPLAYER1V_k*` in the loaded player record, which the launcher starts the next trainer from): only the trainer being fought is read.
- **Can be wrong:** Time Attack, 1P VS, Puzzle, Practice and the 2-player Time Attack and Line Clear, the difficulty's Normal, and the rounds won past 0 are named from code only: no round of them has been seen (2-player VS was seen only as the attract demo, with every count at 0). `gSelection` itself hasn't been read live (Endless and Line Clear were seen by `geTypeMenu` 5 and 13, the values the launcher turns into 0x8C and 0xAA). A round whose `gSelection` is none the launcher sets is refused.
- **Can be wrong:** the names of 1P VS's two hardest difficulties come from the save fields' identifiers, not from the screen.
- **Can be wrong:** after player 1 wins a 3D 1P VS match, `DoGameOver3D` (`end.c`, `GMAIN_392`) adds one to their `menu.game`, the difficulty, with no mode check (the 2D results skip 1P VS). The results screens leave the difficulty out, but if the game carries the raised value into the next match, that match reads a level too hard, and after Ultra (difficulty 6, past the names) the difficulty is left out.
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
- **Attract demos on 2026-12-08** (an idle movie, `gameslate drive attract`'s, replayed with `drive tas` in RetroArch 1.22.2 + mupen64plus-next with angrylion on the dev machine; snapshots under `~/.cache/gameslate/snapshots/<rom sha1>/`):
  - **BizHawk 2.9.1 can't run this ROM's boot**: with the HLE RSP and with the Z64 RSP it sat 30000 frames on the title's eyecatch step (the title data's mode 4, waiting to play `EYECATCH.HVQM`), black screen, before any demo. RetroArch goes past it.
  - **`gSelection`** read 0x64 through the rules demos and 0x8C in the 2D Endless demo, as `title.c` sets them, with `geDemoTitle` 1 and 2.
  - **Endless, 2D, on Easy** (the demo, frame 15600): the HUD's time 0'23, score 264, speed level 3 and the level "Easy" matched the reads (`menu.game` 1, the well's copy too).
  - **2-player VS, 2D** (the demo, frame 45600): `gSelection` 0xA0, `totalPlayer` 2. The HUD's points 0-0 (`menu.game`), levels 5-5 (`menu.speed`, as `title.c` sets for this demo), time 0'28 and three empty round slots a side (the win record, 3) matched the reads; player 2's well, one `tetWell` on, was live (score 2353). Its `currLevel` read 18 on both sides, which the HUD doesn't show.
  - **Endless, 3D** (`geDemoTitle` 4) read `gSelection` 0x8C and `dimension` 2.

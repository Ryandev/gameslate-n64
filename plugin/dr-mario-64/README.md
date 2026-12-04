---
gameId: dr-mario-64
title: Dr. Mario 64
builds:
  - id: NN6E.0
    label: US N64 ROM (md5 1a793636…)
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
panels:
  vitals: [viruses, virusLevel, score, speed]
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

# Dr. Mario 64

## Builds & Asset Extraction

- **Supported Build (`NN6E.0`)**: US N64 ROM (`md5 1a793636…`), matched by `AngheloAlf/drmario64` (`tools/dm64-addresses.json`, C89 probe verified against `0x3C4` player struct stride).
- **Asset Extraction**: None required — Dr. Mario 64 is a single-screen falling-capsule puzzle game with no spatial world to extract.

## Map

- **Puzzle Game (`puzzle_panel`)**: Play takes place inside fixed 8×16 virus bottles rather than a navigable map, so `map_2d` is intentionally omitted, the pack declares `panels: { map: false }` so the app leaves the map panel out, and the companion focuses on live bottle telemetry, rules, and strategy.

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Remaining viruses in Player 1's bottle, virus level, capsule speed (Low / Med / Hi), score, player mode (1P, 2P VS, 4P, VS COM, Story), rule set (Classic, Flash, Marathon, Score Attack), and win/loss flags.
- **Other bottles**: in 2P, VS COM, 4P and story, each other bottle in play (`game_state_data[1..evs_playcnt-1]`): viruses left, virus level, whether it's the computer, and how its bottle ended ("Other bottles" in the inventory panel).
- **How a bottle ended**: `cnd_static` mapped for every value the game sets it to: cleared (a VS win, a Score Attack clear), out (a loss, a game over, a Score Attack time-up or top-out) or a 2P draw. Any other value throws. Attract demos and the How-to-Play manual report as `title` and `cutscene`.
- **Reference & AI**: Game mode & combo rules, live bottle state facts, and strategy prompt chips.

## Known Gaps

- **No bottle grid**: the 8×16 cells (`blk`) aren't drawn.
- **Wins per match aren't read**: `win_count` and `vs_win_count` live in `struct_watchGame`, which the decomp defines in `dm_game_main.c` rather than a header, so the address probe can't reach it, and `watchGame` is a heap pointer.
- **Empty cards outside VS**: the "Other bottles" group always lists P2–P4, so a 1-player game shows three "—" cards and VS COM two. The sdk's counters layout has no way to hide a counter the state doesn't have (the main repo's plan).
- **4P teams aren't shown**: each bottle's `team_no` decides who plays with whom in 4P; it isn't read.
- **The other bottles are unit-tested only**: their offsets are `offsetof` on the decomp's struct, one `0x3C4` stride apart, but no VS game has been checked live yet.

## Verification

- Verified live on ChimeraOS (RetroArch) and via `verify/dm64-1p-level10.json` (passed 3 consecutive runs, matching HUD 44 viruses, level 10, Med speed, score 0).

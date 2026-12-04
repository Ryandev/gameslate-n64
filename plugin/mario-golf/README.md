---
gameId: mario-golf
title: Mario Golf
builds:
  - id: NMFE.0
    label: US N64 ROM (sha1 c7b9e24f…, the decomp's e2c4e7a9… once padded)
    verification: unit_only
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
  vitals: [hole, par, strokes]
  inventory:
    items: partial
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [courses]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Mario Golf

A first cut from the matching decomp: the course, the hole and its par, the golfer whose turn it
is and their strokes on the hole, and the game mode.

## Builds & Asset Extraction

- **Supported Build (`NMFE.0`)**: the US N64 ROM. Cart dumps are 24 MB (`sha1 c7b9e24f…`); the `monde-lointain/mariogolf64` decomp builds a 32 MB image (`sha1 e2c4e7a9…`), which is the dump padded with 0xFF, checked on 2026-12-04.
  - **Addresses** come from the decomp's link map (`build/mariogolf64.map`, built matching on 2026-12-04) and a clang probe of its headers (`tools/mg64-addresses.json`). `g_Scene`, `g_GameState`, `g_Players` and `g_CourseRecords` all sit in the main segment, so they never move. `Player`'s size (0xB8) matches the map's spacing: `g_Players` is followed 4 × 0xB8 later by the next symbol.
  - **Par** is read from the course records the game keeps in RAM (`g_CourseRecords`), and the course names are written from the decomp's enum identifiers, so no game data is copied.
- **Asset Extraction**: none yet.

## Map

- **Status (`open`)**: no map yet. A ball has a position (`Player.ballPosition`, course units of 1/1024) but no heading, which the sdk's position needs, and there is no course extractor yet. The course geometry is in the decomp (`course/hole_loader.h`, `hole_triangles.h`), so a top-down hole map is the next step (`docs/maps-backlog.md` in the main repo).

## Vitals, Inventory, Missions & Reference

- **Place**: the course (`GameState.courseIndex`): the six main courses, the three rounds each of Luigi's Garden and Peach's Castle mini golf, and the driving range. Outside a round, "the menus".
- **Phase**: `g_Scene`. The round scenes are play, except the title's own hole (`GAME_MODE_TITLE_HOLE`, which `SetUpTitleHole` sets during the Camelot logo) and replays, which read as the title and a cutscene. The boot logos, the opening and the title screen read as the title; the menus and the Game Boy transfer as menus. The editor's debug scenes throw.
- **Vitals & counters**: hole (from 1), its par, the strokes on this hole of the golfer whose turn it is (`GameState.currentPlayerIndex`), and the number of golfers.
- **Inventory**: the golfer on the tee (`Player.characterIndex`), and whether the computer plays them.
- **Variants**: the game mode (stroke play, match game, training, get character, tournament, speed golf, ring shot, skins, club slots, replay).
- **Reference & AI**: the courses; the round's facts; a "How do I play this hole?" chip.

## Known Gaps

- No map (above).
- The score card (strokes per hole, `Player.holes`), wind, lie, club and power shots aren't read yet; all are named in the decomp (`round/player.h`, `round/scorecard.h`).
- Ring Shot's rings and stars, tournament standings and the save's unlocked golfers aren't read.
- **No round was played on a real game**: no Mario Golf movie exists (TASVideos 5998 is a ROM hack), and a blank movie only reaches the title. Everything a round shows is tested against synthetic memory only. Morning check: start a stroke-play round and compare course, hole, par and strokes with the HUD.

## Verification

- **Blank-movie boot, 2026-12-04** (BizHawk 2.9.1, Mupen64Plus; Start at frame 600): every snapshot from the logos through the title screen and back to the opening read as the title. The title's own hole read as Toad Highlands' 10th, par 4, with one golfer. On every snapshot the course records read par 72 for each of the six main courses and par 3 for all 18 holes of each mini-golf record, which pins `CourseRecord` and `HoleRecord`'s layout and stride. Run the check with `MG64_SNAPSHOTS=<snapshot dir> yarn test`.

---
gameId: smash-bros-64
title: Super Smash Bros.
builds:
  - id: NALE.0
    label: US N64 ROM (sha1 e2929e10…)
    verification: live_route
map:
  status: partial
  assetSource: local_rom
  geometry: vector_surfaces
  layers: per_room
  controls:
    panZoom: true
    rotate2d: false
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: true
  actors:
    enemies: dots
    npcs: dots
    rivalsOrPlayers: none
  pins:
    exits: false
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [p1Damage, p1Stocks, timeRemaining]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: true
    collectibles: false
  reference: [backstory, fighters, how_to_play]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Super Smash Bros.

## Builds & Asset Extraction

- **Supported Build (`NALE.0`)**: US N64 ROM (`sha1 e2929e10fccc0aa84e5776227e798abc07cedabf`, from `gameslate drive sha1` on the local ROM, 2026-12-13), matched by `VetriTheRetri/ssb-decomp-re` (`tools/ssb64-addresses.json`, C89 probe verified against symbol table spacing).
- **Asset Extraction**: `plugin/smash-bros-64/assets.ts` builds all 41 `GRKind` stages from the player's US ROM (19 locations: 17 stages, plus Break the Targets and Board the Platforms with a map per fighter). It reads the ROM's `lbreloc` file table (decompressing `vpk0`), `MPGroundData` and `MPGeometryData`, as `src/mp/mpcollision.c` does.
- **Clean-room decoder** (`vpk0.ts`): a prose spec of the format was written from the decomp's `syDmaDecodeVpk0`, and a separate agent that never saw the source implemented it from that spec. On 2026-12-05 it matched the original routine, run as a black box on the dev machine and never committed, byte for byte on every compressed file the plugin reads from the ROM (the 83 stage files), and agreed with it on fuzzed (corrupted, cut short) input too. Its tests use synthetic streams from a test-only encoder written from the same spec (`vpk0.encode.ts`); no ROM bytes are committed.

## Map

- **Status (`partial`)**: Each stage is a 2D side view: solid floors, walls and ceilings, pass-through platforms (amber), hazards, warp pipes, grab ledges, the camera area and the blast zone (red), spawn points, Break the Targets targets and Board the Platforms bumpers.
- **Live**: the followed fighter (the 1P game's port, otherwise the first human port) is the player marker, facing left or right; the other fighters are dots labelled by port and fighter; items on the stage are dots labelled by name. Positions are each fighter's `DObj` translate (`GObj.obj`, `DObj.translate.vec.f` = 0x1C); items come from the item link list (`gGCCommonLinks[nGCCommonLinkIDItem]`).

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Active battle mode (VS, 1P Game, Bonus Stage, Training), current stage, match timer (when timed), and for all 4 ports: fighter (including 1P-only Polygon/Master Hand/Giant DK fighters), damage %, stocks (in stock modes), falls, KOs, and Human vs CPU status.
- **Missions**: the save's seven unlocks (`LBBackupData.unlock_mask`, `LBBackupUnlock` in `src/lb/lbdef.h`): Luigi, Ness, Captain Falcon, Jigglypuff, Mushroom Kingdom, Sound Test and Item Switch, each with its condition as the game checks it (`sc1pmanager.c`, `sc1pbonusstage.c`, `mnvsresults.c`). Untracked until the save has loaded (its signature reads 666).
- **1P records (side missions)**: per fighter, from `LBBackupData.spgame_records` (`LBBackup1PRecord`, 0x20 bytes each, in `FTKind` order): the 1P Game cleared (`is_spgame_complete`), and the targets broken and platforms boarded (`bonus1_task_count`, `bonus2_task_count`, out of `SCBATTLE_BONUSGAME_TASK_MAX` = 10, shown as progress). 36 missions in three sections. A count past 10 (a hacked save) is shown as the save holds it.
- **Ref**: reads like the game's manual: Backstory (the toys on the desk), Fighters (each "Name, the description", the games they come from, how they fight and their three special moves) and How to Play (the controller, damage and knock-offs, attacks, shield and rolls, grabs, items, stock and time, the 1P Game, Bonus Practice and Training, VS Mode, saving). The eight starters show from the start; Luigi, Ness, Captain Falcon and Jigglypuff each open on their own unlock bit (`LBBackupData.unlock_mask`), and so do their 1P records. The unlock missions say what to do, not who joins, and the 1P Game's polygon of a secret fighter is a plain "Fighting Polygon".
- **AI**: live matchup/stock/damage facts, and matchup prompt chips.

## Limitations

- **Not tracked:** the unlocks and the 1P records until the save has loaded (its signature reads 666).
- **Can be wrong:** a secret fighter can be named early: the Map's floor list on Break the Targets and Board the Platforms (built from your ROM) names every fighter's stage, the four secret ones too: a map's floors take no reveal.
- **Can be wrong:** a secret fighter can be named early: the chat is given every fighter's targets and platforms counters by label once the save loads, the secret four's too, though Missions holds their records back (the app's prompt doesn't read a counter's reveal).
- **Can be wrong:** fighter markers haven't been seen in a match a person plays: they were compared with the screen on the TAS replay's snapshots and the PC's attract demos (below), and the demos read as `title` and `cutscene`, so the app showed no markers there.
- **Can be wrong:** item dots have been seen live only as Break the Targets' targets and Board the Platforms' "Stage Bumper" items in the replay; whether those five items in Kirby's Board the Platforms are bumpers hasn't been checked against the screen.
- **Can be wrong:** moving platforms (Peach's Castle bumper, Hyrule's tornado, the Saffron doors) are drawn where the stage file places them, not where they are in play.
- **Can be wrong:** a moving target is drawn at its start: Kirby's Break the Targets target 5 is drawn at x -1650 and was live at x 375, at the same height.
- **Can be wrong:** some stages draw solid bodies as outlines, and long walls below a deck run past the drawing's edge.
- **Not supported:** builds other than the US ROM (`NALE.0`).

## Verification

- Verified live via `verify/ssb64-1p-link.json` (Donkey Kong vs Link on Hyrule Castle in 1P mode, passed 3 consecutive runs matching HUD fighters, damage %, stocks, and timer).
- **Markers against the screen, 2026-12-06.**
  - **The 1P replay's snapshots** (below): each fighter's position from the reader was drawn onto the stage the PC's `extract-assets` built and set beside the snapshot's `screen.png`. On Final Destination (frame 17100) Kirby stood on the deck right of centre with Master Hand above and to his left, as on screen; on Planet Zebes at "GO" (10800) Samus stood on the centre hump and Kirby in the dip to her left. Of the fighter readings in all 14 stages' snapshots, 64 stood exactly (within 15 units) on a drawn floor or pass-through platform, 43 were above one (in the air), and the rest were off the stage or falling (Break the Targets' "FAILURE" at 4800 has Kirby below the stage). Kirby's Break the Targets read 10 live targets, 9 exactly on the drawn target pins.
  - **The attract demos on the gaming PC** (ChimeraOS, RetroArch 1.20.0 + mupen64plus-next, launched through the Steam shortcut, no input sent; positions read with `READ_CORE_RAM` from `gSCManagerBattleState`'s players, and a RetroArch screenshot every 6 s): the daemon read the title as `title` and the demos as `cutscene` or `menu`. In How to Play (Mario and Luigi) and the two four-fighter demos (Dream Land, Planet Zebes), 363 fighter readings stood exactly on a drawn floor or pass-through platform, 171 were in the air above one, and the rest were jumping up through a pass-through platform or falling off. Against the screenshots, the markers kept the screen's left and right and above and below: Luigi above and right of Mario in How to Play, Samus on Dream Land's right platform (right of Whispy), and Yoshi on Planet Zebes's sloped platform.
- **TAS replay on 2026-12-03** (gibran and km's 1P Mode run as Kirby, TASVideos 6069M, BizHawk 2.9.1 with its own settings, replayed by `gameslate drive tas --emulator bizhawk` to the movie's end, frame 18739). 110 snapshots, taken every 300 frames and at each scene change (`--watch 0x800a4ad0:1`). Nothing threw.
  - **Every 1P stage** read `in_stage` at its place, in order: Hyrule Castle, Yoshi's Island, Sector Z, Break the Targets, Peach's Castle, Saffron City, Congo Jungle, Board the Platforms, Dream Land, Planet Zebes, Meta Crystal, Race to the Finish, Duel Zone and Final Destination.
  - **The HUD**: at frame 11100 (Planet Zebes, "GAME SET") the pack read Kirby at 21% with 2 stocks and Samus out, and the screen showed the same. At 13200 (Race to the Finish) it read 98%, 2 stocks and 49 seconds left, with the opponents at 0%, matching the HUD's 98% and 00:49.
  - **1P records**: every fighter's record read clear and 0 targets / 0 platforms, with the default times of 216000 tics (one hour), until the movie's last frame (18739, the "GAME CLEAR" screen), where Kirby's (index 8) `is_spgame_complete` read 1. The bonus counts stayed 0 throughout, though the run plays both bonus stages, so a non-zero count is tested against synthetic memory only (needs a check: Bonus Practice from the 1P menu).
  - **The menus**: the scenes between stages read `cutscene` or `menu` in "the menus".

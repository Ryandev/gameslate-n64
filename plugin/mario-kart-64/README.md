---
gameId: mario-kart-64
title: Mario Kart 64
builds:
  - id: NKTE.0
    label: US N64 ROM (sha1 579c48e2…)
    verification: live_route
map:
  status: done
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
    rivalsOrPlayers: dots
  pins:
    exits: false
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: false
    customNotes: true
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [place, lap, raceTime]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: rom
  missions:
    main: true
    side: false
    collectibles: true
  reference: [how_to_play, drivers, cups, modes, items]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Mario Kart 64

## Builds & Asset Extraction

- **Supported Build (`NKTE.0`)**: US N64 ROM (`sha1 579c48e211ae952530ffc8738709f078d5dd215e`, from `gameslate drive sha1` on the local ROM, 2026-12-13), matched byte-for-byte by `n64decomp/mk64` (`tools/probe-mk64.c`).
- **Asset Extraction (`gameslate extract-assets mario-kart-64`)**: Unpacks `gCourseTable` MIO0 segments and packed display lists (`displaylist_unpack`) to extract the exact collision mesh (`course_generate_collision_mesh`) for all 20 courses (16 Grand Prix + 4 Battle).

## Icons

The item window's pictures (all 15 items) and the drivers' portraits, decoded from the player's
US ROM by the `hud-icons` asset (`hud-icons.ts`): they fill the Item and Driver slots and head
the Items and Missions tabs. Each is a CI8 picture with its own palette in the common-textures
MIO0 block at 0x132B50, at the offsets `n64decomp/mk64`'s `assets/item_window.json` and
`assets/character_portraits.json` give (commit 58cfcb0); all 23 were decoded from a real dump and
checked against their names.

## Map

- **Geometry & Camera**: Top-down collision surfaces (`vector_surfaces`) filled by surface material (road, dirt, sand, grass, snow) and shaded lighter by elevation, with wall lines, racing splines, pan/zoom, and 2D rotation. Extra-mode mirrored courses render unmirrored with player/rival coordinates unmirrored to match.
- **Live Entities**: Player 1's kart position and heading, plus all rival/player karts on the track.
- **Pins**: Start/finish line, each row of item boxes, and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Vitals**: Current place, lap, race time, lap splits, CC class, and mode. A class past the four (a hacked game) is held raw (`class-4`, the AI hears "class #4"), and a rival's driver past the eight reads "driver #9" on the map (HACKED-02).
- **Inventory**: Active driver, currently held item (`equipped`), and best 3-lap Time Trial records per course (`gSaveData`). A driver or item id past its table (a hacked or modded game) is streamed raw (`driver-8`, `item-16`: no slot lights) and the AI is told it by its number ("driving as driver #8"), the rest of the state kept (HACKED-02, decided 2026-12-17). The AI is told the driver and the held item.
- **Missions**: 16 Grand Prix cup missions across 50cc, 100cc, 150cc, and Extra (bronze/silver/gold steps; Extra unlocks once every 150cc cup has gold).
- **Checklists**: Items' "GP trophies" and "Gold trophies" each open the 16 cups, grouped by class ("50cc Grand Prix" to "Extra (Mirror) Grand Prix"), each row naming its four races and ticked by the save's trophy for it (any trophy, or gold); the Extra rows say they need a gold trophy in every 150cc cup. Checked against decoded saves (`source.test.ts`), and one cup of a finished save against the game's screen (Verification).
- **AI**: live race facts, and course/item prompt chips.
- **Reference, the manual** (`manual.ts`, its text `manual-text.ts`, in our own words from sources that agree; MK64REF-01 to MK64REF-05): How to Play (the controller, the rocket start and Lakitu, sliding and the mini-turbo's smoke colours, item boxes and towing an item as a shield, the banana brake, the spin turn and reversing); Drivers, each with the ROM's portrait, their weight and what it means; Cups and courses, each cup's four races in order with a line on what to watch for on each course, and the battle arenas; Classes and modes, the classes, Grand Prix scoring and the four modes; then Items. A racer has no story to hold back and Extra is listed from the start (decided 2026-12-01), so nothing in Ref is gated.

## Limitations

- **Not shown:** at the default spoiler level, the GP trophies and Gold trophies checklists show a cup not yet won as a "?", though Missions names every cup: the core has no way yet for a set to say its names are safe (GameSlate #256).
- **Not shown:** in 2P–4P splitscreen, only Player 1's HUD and held item are read; the other players' karts appear only as map markers.
- **Not supported:** a mirrored map in Extra: its courses are drawn unmirrored, with the karts' positions unmirrored to match, so the map is the mirror image of the screen.
- **Not supported:** builds other than the US ROM (`NKTE.0`).

## Verification

- **Trophies, 2026-12-23**: a finished save someone shared, opened in BizHawk 2.9.1 by a list of timed presses: Map Select shows the gold trophy on 50cc's Mushroom Cup, and the pack reads gold in all 16 cups. The other 15 weren't opened on screen, and no run has watched a trophy being won.
- Verified live in Gopher64 and via `verify/mk64-gp-start.json` (passed unattended, matching HUD place, lap, race time, held Red Shell, and Luigi Raceway track positions).

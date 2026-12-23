---
gameId: f-zero-x
title: F-Zero X
builds:
  - id: CFZE.0
    label: US N64 ROM (md5 753437d0…)
    verification: live_played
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
  vitals: [place, lap, energy, raceTime]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: rom
  missions:
    main: true
    side: false
    collectibles: true
  reference: [cups, classes]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# F-Zero X

## Builds & Asset Extraction

- **Supported Build (`CFZE.0`)**: US N64 ROM (`sha1 5f658e88ffa9de23cba6986a8fd3d3a90d7b4340`, from `gameslate drive sha1` on the local ROM, 2026-12-13; `md5 753437d0…`), built byte-identically by the `fzerox` decomp (`tools/fzx-addresses.json`, `Racer` `0x3A8`).
- **Asset Extraction (`gameslate extract-assets f-zero-x`)**: Evaluates each course's cardinal spline control points, per-point tensions, left/right track radii, banking, and shape (`course.c`, `plugin/f-zero-x/course.ts`) across all 24 cup courses + Death Race.
- **Icons (`hud-icons.ts`)**: the 30 pilots' portraits and the race HUD's "1st" marker, RGBA16 pictures at the offsets `fzerox`'s `assets/yaml/us/rev0/hud_gfx.yaml` gives in the uncompressed HUD block at `0x1B8550`. They show on the Pilot slots and the Items and Missions tabs (the "1st" marker is kept off the Place counter, where it would read as a place beside the one read); the app's own icons stand in until the player's assets are built. Checked on 2026-12-10 by decoding all 31 from the US ROM and comparing them by eye, then running the real sandboxed job (26 built, none failed). Each portrait is drawn in the ROM with a 1-px white frame, which read as a box round every pilot on the slots: the extractor cuts it off (`cropFrame`, `PORTRAIT_FRAME_PX`), so a portrait is 30 game pixels square, not 32 (ICONS-13, the maintainer, 2026-12-12). Checked on 2026-12-12 by building all 30 from the US ROM again and looking at them side by side on a dark background: no white edge left.

## Map

- **Geometry & Camera**: Top-down track ribbon (`vector_surfaces`) shaded by track cross-section (road, pipe/tunnel, cylinder/half-pipe, jump/air) and elevation, with rough dirt strips, ice slip zones, guardrail vs guardrail-less drop-off edges, green pit-zone edges, jump ramp plates, directional boost-pad chevrons (including on pipe/cylinder/half-pipe walls), and 6-mine landmine clusters (`course_gadgets.c`), recentered and started after the start-line segment exactly as the race engine lays it out. Supports pan/zoom and 2D rotation.
- **Live Entities**: Player 1's machine (`segmentPositionInfo.pos`, heading from `trueBasis.x`) and all active rival/player machines (`gRacers`, named by pilot with `(P2)`..`(P4)` in VS; retired/destroyed machines omitted).
- **Pins**: Start/finish line, pit recharge zones, and custom player map notes.

## Vitals, Inventory, Missions & Reference

- **Vitals**: Place, lap (`1/3`, omitted in Death Race), energy vs max energy, race timer, mode (GP, Practice, Time Attack, Death Race, VS), and difficulty class. A class past the four (a hacked game) is held raw (`class-4`, the AI hears "class #4"), and a rival's pilot past the 30 reads "pilot #30" on the map (HACKED-02).
- **Inventory**: Pilot and machine (`equipped`, including Super Falcon / Super Stingray / Super Cat). A character past the 30 pilots (a hacked save) is streamed raw (`pilot-30`: no slot lights, and no machine, which the same value keys) and the AI is told "piloting as pilot #30"; the rest of the state shows (HACKED-02).
- **Missions**: Jack, Queen, King, and Joker Cup missions with Novice / Standard / Expert / Master steps (`gCupNumDifficultiesCleared`).
- **Time Attack records**: each cup course's best race time and best lap (`gCourseInfos[course].timeRecord[0]` and `.bestTime`, ms, copied from the save by `Save_LoadCourseRecord` at boot), as counters, and how many courses have one. The AI gets them written as the records screen does (`1'23"456`): the count everywhere, and the course's own record while racing it. A "Beat my record here" chip shows in Time Attack on a course with a record. Any other time is shown as the save holds it, a hacked one too. Untracked until the save has loaded (the bss reads 0 before), and while `Save_Load` is part way through copying the courses in order. A course counts as not loaded only when its race time and its best lap both read 0: a real save can hold a best lap of 0 beside a set race time. A never-loaded course with loaded ones after it throws.
  - **Its list** (`checklists.ts`, FZX-01): the count opens the 24 courses under their cups, ticked once the save holds a race record (a best lap alone doesn't count), with what opens the Joker Cup.
- **Reference & AI**: Cups/courses and difficulty classes, live race telemetry facts, and course tips and record chips.

## Limitations

- **Not tracked:** the Time Attack records read untracked until the save has loaded at boot (the bss reads 0 before), and while `Save_Load` is part way through copying the courses in order.
- **Not shown:** the X Cup's courses (`x-cup-1`..`6`) and the 64DD edit courses have no map: the X Cup's are generated per run and the edit courses live on a 64DD disk, so neither has a static ROM track to extract.
- **Not shown:** the X Cup isn't a mission: its completion is not stored in `gCupNumDifficultiesCleared`.
- **Not shown:** which pilots have won each cup (the machine select's cup marks): it lives only in the save (`CupSave.cupCompletion`) and in menu object buffers while a menu is open (`Save_UpdateCupSave`), never in fixed RAM, so it isn't read.
- **Not shown:** the map is flat, seen from above (no 3D tilt), and the machines have no icons: they're 3D models, not pictures.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Not shown:** at the default spoiler level a course with no record reads "?" in the list, and Ask tells more (gameslate#256).
- **Can be wrong:** no run has watched a Time Attack record being set; records already in a save match the game's Records screen (Verification). Live check: set a record in Time Attack, then see it in Inventory's "Time Attack records".
- **Not supported:** any build but the US ROM (`CFZE.0`).

## Verification

- **Records, 2026-12-04**: a blank movie booted in BizHawk 2.9.1 (Mupen64Plus) with an empty save: from frame 60 through the attract race at 1799, all 24 courses read `MAX_TIMER` (3599999) for all five race times and the best lap, at the generated stride (`CourseInfo` 0xF0, the next symbol `gSegmentChunks` sitting 56 × 0xF0 on). A record being set is tested against synthetic memory only.
- **Records and cups on a finished save, 2026-12-23**: a save someone shared, opened in BizHawk 2.9.1 by a list of timed presses. The game's Records screen gives Mute City's 1st as 00'15"066 and its Best Lap as 00'00"000, as the pack reads them, and Select Course shows Jack, Queen, King and Joker each cleared in all four classes, as Missions do. Every best lap in that save is 0, which the pack took for "not loaded" beside loaded race times: it threw on every read and showed nothing. Fixed; `records.test.ts` holds it.

- Verified live in RetroArch on Mute City GP (472/472 sampled machine positions across all 30 racers landed inside the drawn ribbon, headings within 1° median; `map.test.ts`) and in Gopher64 attract races.

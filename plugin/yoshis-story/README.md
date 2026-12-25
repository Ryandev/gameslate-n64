---
gameId: yoshis-story
title: "Yoshi's Story"
builds:
  - id: NYSE.0
    label: US N64 ROM (sha1 b13072fe…)
    verification: tas_verified
map:
  status: done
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
    enemies: dots
    npcs: dots
    rivalsOrPlayers: none
  pins:
    exits: true
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: false
    customNotes: true
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [petals, fruit, melons, specialHearts, score, levelsCleared]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [yoshis, basics]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Yoshi's Story

## Builds & Asset Extraction

- **Supported Build (`NYSE.0`)**: US N64 ROM (`sha1 b13072fef6c6df48c07d8822c01e5bc59036f6da`, from `gameslate drive sha1` on the local ROM, 2026-12-13), built byte-identically by `triage-yoshis-story`; RAM addresses verified against an in-sync 100% TAS replay in BizHawk and cross-checked in disassembly (`plugin/yoshis-story/addresses.ts`).
- **Asset Extraction (`local_rom`)**: `ysExtractor` (`plugin/yoshis-story/assets.ts`) decompresses `CMPR` LZSS segmented assets (the format `func_8006F560` unpacks) via `D_800A6DD4`, `D_800A78A0`, and `D_800A1090` (`castDB`) across all 24 storybook courses (`p1-1` … `p6-4`, `120` playable area rooms).
- **Clean-room decoder** (`cmpr.ts`): a prose spec of the format was written from the decomp's `func_8006F560`, and a separate agent that never saw the source implemented it from that spec. On 2026-12-05 it matched the original routine, run as a black box on the dev machine and never committed, byte for byte on every compressed file the plugin reads from the ROM (its 116 files), and agreed with it on fuzzed (corrupted, cut short) input too. Its tests use synthetic streams from a test-only encoder written from the same spec (`cmpr.encode.ts`); no ROM bytes are committed.

## Map

- **Multi-Room Side-Scrolling Course Maps (`done`)**: Renders every course area's 16×16 super-block terrain collision grid (`UnitHeader` + `superBlockMap` + `collisionTilePool`) over a warm slate storybook mat (`#1b2938`), merging contiguous solid ground, angled slopes, bright walkable grass/ledge caps (`#86efac`), gold jump-through platforms (`#facc15`), and water volumes, with landmarks for Stage Start, Miss Warps 1–4, Warp Vases, Warp Pipes, Doors, and Melons.
- **Melon pins show as eaten**: each pin placed from a melon (`castId` `0x4034`, `0x45BC`, `0x45BF`, `0x45F3`, the ones `func_8002B088` counts as melons; 168 across the 24 courses) carries `collectedBy`, a bit of the `gone-<areaId>` flag set: its entry in the area's placement list. The game copies that list in ROM order into the area's slot (`AreaSlot + 0x134`, 16 bytes an entry, `func_8006D85C`), writes `-1` over an entry's first word while its actor is out (`func_8006D340`), and writes the word back when the actor leaves the screen or falls into a hazard (`func_80048CA4`; the fruit overlay at ROM `0xCAFDD0`, which the decomp leaves unsplit, was read from the ROM and has no other way out). Leaving the area writes every live actor's word back too: the teardown (`func_80043F00`, run by the area change in `nxgotoManager` and by `func_8004404C`) calls the write-back (`func_80048CF8`) for each actor not already killed. Eating it kills the actor without a write-back (`func_80032984`), so an entry reading `-1` with no live actor on it (`Actor + 0x1D8`) is an eaten melon. The reader streams the set for the active area only, from the slot `D_800F843C` points at, checked against the shape `func_8006D508` gives it; the pins of every other area, the level-clear tally and the menus read unknown.
- **Melons another placement holds**: 311 more pins, from the objects whose code spawns a melon (`castId` `0x4034`; table in `courses.ts`, `MELON_HOLDERS`), each pinned where its holder is placed: `Melon (bubble)` (`0x41D5` 81, on screen a melon in a bubble), `Melon (held)` (`0x452E` 51 and `0x46AC` 21, through an item actor `0x41CE`), `Melon (carried)` (`0x419C` 10, `0x4186` 19, `0x4581` 4), `Melon (from object)` (`0x4728` 8, `0x40B5` 4, `0x4603` 12) and `Hidden Melon` (`0x414F` 101, nothing on screen until found). Only `0x4728` and `0x40B5` (12 pins) read eaten, by the same bit as a placed melon: they share their entry with the melon they spawn (`func_80048BE8`) and kill themselves without putting it back, the melon outliving them, and every other way their overlays end them puts the entry back. The other 299 pins carry no collected state. `0x452E`, `0x46AC`, `0x4581`, `0x4603` and `0x414F` spawn their melon with no entry, so nothing in RAM says it was eaten. `0x41D5`, `0x419C` and `0x4186` give the melon their entry (`0x41D5` shares it at once, the two carriers hand it over with `func_80048C00` when the melon leaves them), but the melon is their child until then, and a holder killed by `func_800447C8` (which puts no entry back) kills its children with it: the entry would be out with no actor on it, read as eaten for a melon nobody ate. `0x41D5`'s own overlay kills it that way and never lets the melon go; for the carriers, main has 28 such kill calls, not all traced. A melon spawned by another object lives in one of the actor manager's other pools (`D_800D9800`, `addresses.ts` `SUB_POOLS`), not in `D_800C88E0`; the reader counts an actor there as holding its entry too, and streams no list when one of those pools can't be read, logging which and where (`memory.log`). A pool holds at most 254 elements: an actor keeps its element's index + 1 in a byte, which freeing reads (`func_800468E8`).
- **Live Yoshi, Enemies & Collectibles**: Tracks the active `areaId` (`D_800F843C` -> `AreaSlot + 0x01`), Yoshi's live `(x, y)` coordinates and facing arrow (`D_800F8828`), and active Shy Guys, other stage enemies, uncollected Melons, Heart Fruits, Special Hearts, and Miss Warps from the 100-slot `Actor` pool (`D_800C88E0`).

## Vitals, Inventory, Missions & Reference

- **Vitals, Team & Counters**: Active Yoshi colour (`Green`, `Red`, `Yellow`, `Blue`, `Light Blue`, `Pink`, `White`, `Black`, highlighted in the Yoshi Team grid), Smile Meter petals (`0..8`), fruit eaten (`0..30`), melons among them, Special Hearts (`0..3`), active Lucky Fruit (`Apple`, `Banana`, `Watermelon`, `Grapes`, `Melon`), stage/run score, and number of levels cleared. A hacked save's counts past those ranges are shown as the game holds them (decided 2026-12-17); a Yoshi colour past the eight is sent raw with no Yoshi or petals, and a Lucky Fruit past the five is left out. Boot memory is told from play by the scene byte.
- **Reference & AI**: Yoshi colour favorite-fruit bonuses, Melon & Special Heart rules, live fruit/melon/petal/heart facts, and Melon & Special Heart prompt chips.

## Limitations

- **Not tracked:** 299 of the 311 pins for melons another object holds: `Melon (bubble)` (81), `Melon (held)` (72), `Melon (carried)` (33), `Hidden Melon` (101) and the 12 `Melon (from object)` pins of `0x4603`. Only `0x4728` and `0x40B5` (12 pins) read eaten. For `0x452E`, `0x46AC`, `0x4581`, `0x4603` and `0x414F` the game keeps no record of the melon (it spawns with no entry); for `0x41D5`, `0x419C` and `0x4186` a holder killed with its melon still on it leaves the same mark as an eaten melon. The carriers could be tracked if every way a carrier is defeated is shown to let the melon go first (the main code's `func_800447C8` callers).
- **Not tracked:** melon pins outside the area Yoshi is in, the level-clear tally and the menus read unknown (shown not collected, never claimed eaten) until Yoshi goes back: the game keeps up to 11 areas' lists, but the reader follows only the active one. A list the game drops and reloads from the ROM (an area evicted, a level restarted) brings its melons back, and so do the pins.
- **Not shown:** 257 of the 720 melons have no pin (463 pinned, 30 a course; area 25, a second 1-1 list, not counted). Traced but not pinned: the Lucky Fruit holders (`0x46A8` 49, `0x4696` 6, `0x4698` 2) give the Lucky Fruit, a melon only if that is one; `0x4524` (6) gives one only after it has been hit enough in time; `0x45BB` (3) on a condition not yet read; `0x414A`, `0x4147` and `0x414B` (27) turn each of a varying number of parts into a melon. Not yet traced to a cast and a count: the other overlays whose code spawns a melon (ufns `0xE97D70`, `0xD9FA60`, `0xDE7EA0`, `0xDC5F40`, `0xD08F80`, `0xC79980`, `0xB7D930`, `0xB782C0`), and the Special Heart's own (`0xC24270`, cast `0x4074`), which no placement list holds.
- **Not shown:** Special Hearts and Heart Fruit have no pins where they're hidden: no course's placement lists hold either (a census of all 120 rooms, `map.test.ts`), so another object's code spawns them, not yet traced. One shows live on the Map once it's out.
- **Not shown:** Fruit eaten, Melons and Special Hearts open no checklist: they're this level's amounts. Any 30 fruit end a level, so none is "left"; the Map's pins are the melons' list, and 257 of the 720 have none, so a list would pass for complete; the game keeps the hearts as a count of 3, not which.
- **Not shown:** enemies' health: neither the decomp nor the actor fields the Map reads name one.
- **Can be wrong:** a `0x4728` or `0x40B5` melon would read eaten if the main code killed its holder before it spawned the melon: they're tracked from their overlays' own code. None is known; their main kill calls are not traced.
- **Can be wrong:** the pause menu reads as stage play (`in_stage`).
- **Can be wrong:** the Red and Pink Yoshis, and the White and Black ones, could be swapped. Green (0), Blue (3) and Light Blue (4) are checked against TAS snapshots (the Yoshi on screen against `currentYoshi`), and every Yoshi's favourite fruit against the fruit table (ROM `0xCB0C4C`: a 4-bit taste per Yoshi, read by `func_8002B470`). Red (1) and Pink (5) both favour apples, and White (6) and Black (7) every fruit; which of each pair is which is not yet seen on screen.
- **Not supported:** builds other than the US ROM (`NYSE.0`).

## Verification

- Verified offline against Bobmario511's 100% BizHawk TAS (`drive tas`) and across all 24 courses (`120` rooms) against the US ROM in `map.test.ts`.
- Held melons: the census in `map.test.ts` counts each kind on the ROM. The reader over the same TAS snapshots: in 1-1 at frame 4000 (area 43, 10 melons eaten) the entries of the five `0x419C` and both `0x41D5` holders Yoshi had passed were out with no actor, beside the placed `0x45BC` melon's (8), and the two `0x414F` holders he had found were gone (the other 2); in 2-1's first area both `0x41D5` entries were out. The melons `0x41D5` and `0x419C` spawn were seen in the other pool, each its holder's child (`Actor + 0x188`), the `0x41D5` one holding its holder's entry. No `0x4728` or `0x40B5` melon was eaten in the snapshots. On screen in 1-1 a `0x41D5` is a melon in a bubble, and the `0x419C` holder is a Shy Guy carrying a melon over its head. Still to check live: in 1-2 (`0x40B5`, area 51, 4 of them) or 4-1 (`0x4728`), eat the melon one gives and watch its `Melon (from object)` pin turn collected, and let one go off screen and check it doesn't; in 1-1, defeat a Shy Guy carrying a melon (an egg or a ground pound) before eating the melon, and note whether the melon drops to the ground or vanishes with it (its `Melon (carried)` pin shows no collected state either way).
- Melon pins: the reader run over the TAS's BizHawk snapshots (RDRAM) marks 1-2's first melon (area 51, entry 117) uneaten while its actor is out and eaten once the melon counter goes 0 to 1 with Yoshi past it, 1-1's (area 43, entry 98) and 2-1's second (area 120, entry 73) eaten as the counter rises, and every other placed melon uneaten; in every snapshot the slot's entry count matched the ROM list's, and after 1-1 moved from area 43 to 81 the entries whose actors had been on screen in 43 read back in the list, not eaten. The screenshots don't show the moment of eating, so the pin against the screen is still to check live: in 1-2, eat the first melon and watch its pin on the map turn collected, then walk through a door and back and check that the melons you didn't eat still show not collected and the eaten one collected.

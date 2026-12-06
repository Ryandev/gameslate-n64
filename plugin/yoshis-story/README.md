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

- **Supported Build (`NYSE.0`)**: US N64 ROM (`sha1 b13072fe…`), built byte-identically by `triage-yoshis-story`; RAM addresses verified against an in-sync 100% TAS replay in BizHawk and cross-checked in disassembly (`plugin/yoshis-story/addresses.ts`).
- **Asset Extraction (`local_rom`)**: `ysExtractor` (`plugin/yoshis-story/assets.ts`) decompresses `CMPR` LZSS segmented assets (the format `func_8006F560` unpacks) via `D_800A6DD4`, `D_800A78A0`, and `D_800A1090` (`castDB`) across all 24 storybook courses (`p1-1` … `p6-4`, `120` playable area rooms).
- **Clean-room decoder** (`cmpr.ts`): a prose spec of the format was written from the decomp's `func_8006F560`, and a separate agent that never saw the source implemented it from that spec. On 2026-12-05 it matched the original routine, run as a black box on the dev machine and never committed, byte for byte on every compressed file the plugin reads from the ROM (its 116 files), and agreed with it on fuzzed (corrupted, cut short) input too. Its tests use synthetic streams from a test-only encoder written from the same spec (`cmpr.encode.ts`); no ROM bytes are committed.

## Map

- **Multi-Room Side-Scrolling Course Maps (`done`)**: Renders every course area's 16×16 super-block terrain collision grid (`UnitHeader` + `superBlockMap` + `collisionTilePool`) over a warm slate storybook mat (`#1b2938`), merging contiguous solid ground, angled slopes, bright walkable grass/ledge caps (`#86efac`), gold jump-through platforms (`#facc15`), and water volumes, with landmarks for Stage Start, Miss Warps 1–4, Warp Vases, Warp Pipes, Doors, Special Hearts, Heart Fruits, and Melons.
- **Melon pins show as eaten**: each pin placed from a melon (`castId` `0x4034`, `0x45BC`, `0x45BF`, `0x45F3`, the ones `func_8002B088` counts as melons; 168 across the 24 courses) carries `collectedBy`, a bit of the `gone-<areaId>` flag set: its entry in the area's placement list. The game copies that list in ROM order into the area's slot (`AreaSlot + 0x134`, 16 bytes an entry, `func_8006D85C`), writes `-1` over an entry's first word while its actor is out (`func_8006D340`), and writes the word back when the actor leaves the screen or falls into a hazard (`func_80048CA4`; the fruit overlay at ROM `0xCAFDD0`, which the decomp leaves unsplit, was read from the ROM and has no other way out). Leaving the area writes every live actor's word back too: the teardown (`func_80043F00`, run by the area change in `nxgotoManager` and by `func_8004404C`) calls the write-back (`func_80048CF8`) for each actor not already killed. Eating it kills the actor without a write-back (`func_80032984`), so an entry reading `-1` with no live actor on it (`Actor + 0x1D8`) is an eaten melon. The reader streams the set for the active area only, from the slot `D_800F843C` points at, checked against the shape `func_8006D508` gives it; the pins of every other area, the level-clear tally and the menus read unknown.
- **Melons another placement holds**: 311 more pins, from the objects whose code spawns a melon (`castId` `0x4034`; table in `courses.ts`, `MELON_HOLDERS`), each pinned where its holder is placed: `Melon (bubble)` (`0x41D5` 81, on screen a melon in a bubble), `Melon (held)` (`0x452E` 51 and `0x46AC` 21, through an item actor `0x41CE`), `Melon (carried)` (`0x419C` 10, `0x4186` 19, `0x4581` 4), `Melon (from object)` (`0x4728` 8, `0x40B5` 4, `0x4603` 12) and `Hidden Melon` (`0x414F` 101, nothing on screen until found). Where the melon takes the holder's own entry, its pin reads eaten by the same bit as a placed melon: `0x41D5`, `0x4728` and `0x40B5` share it with the melon they spawn (`func_80048BE8`), `0x419C` and `0x4186` hand it over when the melon is taken (`func_80048C00`), 122 pins. The others spawn their melon with no entry, so nothing in RAM says it was eaten and their 189 pins carry no collected state. A melon spawned by another object lives in one of the actor manager's other pools (`D_800D9800`, `addresses.ts` `SUB_POOLS`), not in `D_800C88E0`; the reader counts an actor there as holding its entry too, and streams no list when one of those pools can't be read.
- **Live Yoshi, Enemies & Collectibles**: Tracks the active `areaId` (`D_800F843C` -> `AreaSlot + 0x01`), Yoshi's live `(x, y)` coordinates and facing arrow (`D_800F8828`), and active Shy Guys, other stage enemies, uncollected Melons, Heart Fruits, Special Hearts, and Miss Warps from the 100-slot `Actor` pool (`D_800C88E0`).

## Vitals, Inventory, Missions & Reference

- **Vitals, Team & Counters**: Active Yoshi colour (`Green`, `Red`, `Yellow`, `Blue`, `Light Blue`, `Pink`, `White`, `Black`, highlighted in the Yoshi Team grid), Smile Meter petals (`0..8`), fruit eaten (`0..30`), melons among them, Special Hearts (`0..3`), active Lucky Fruit (`Apple`, `Banana`, `Watermelon`, `Grapes`, `Melon`), stage/run score, and number of levels cleared.
- **Reference & AI**: Yoshi colour favorite-fruit bonuses, Melon & Special Heart rules, live fruit/melon/petal/heart facts, and Melon & Special Heart prompt chips.

## Known Gaps

- Melon pins read only the area Yoshi is in: the game keeps up to 11 areas' lists, but the reader follows only the active one, so another area's melon pins read unknown (shown not collected, never claimed eaten) until Yoshi goes back. A list the game drops and reloads from the ROM (an area evicted, a level restarted) brings its melons back, and so do the pins.
- Melon pins cover 463 of the 720 melons (30 a course; area 25, a second 1-1 list, not counted): 257 still have no pin. Traced but not pinned: the Lucky Fruit holders (`0x46A8` 49, `0x4696` 6, `0x4698` 2) give the Lucky Fruit, a melon only if that is one; `0x4524` (6) gives one only after it has been hit enough in time; `0x45BB` (3) on a condition not yet read; `0x414A`, `0x4147` and `0x414B` (27) turn each of a varying number of parts into a melon. Not yet traced to a cast and a count: the other overlays whose code spawns a melon (ufns `0xE97D70`, `0xD9FA60`, `0xDE7EA0`, `0xDC5F40`, `0xD08F80`, `0xC79980`, `0xB7D930`, `0xB782C0`, `0xC24270`).
- Held melons with no entry (`record: 'none'`, 189 pins) carry no collected state: the game keeps no record of them once spawned.
- A melon eaten from a `0x41D5` bubble may read eaten only once the bubble is gone too: they share the entry, and a holder leaving the screen writes the entry back. Not yet seen on screen.

- Pause-menu detection is not yet distinguished from active stage play (`in_stage`).
- Yoshi colours: Green (0), Blue (3) and Light Blue (4) are checked against TAS snapshots (the Yoshi on screen against `currentYoshi`), and every Yoshi's favourite fruit against the fruit table (ROM `0xCB0C4C`: a 4-bit taste per Yoshi, read by `func_8002B470`). Red (1) and Pink (5) both favour apples, and White (6) and Black (7) every fruit; which of each pair is which is not yet seen on screen, so only those labels could be swapped.

## Verification

- Verified offline against Bobmario511's 100% BizHawk TAS (`drive tas`) and across all 24 courses (`120` rooms) against the US ROM in `map.test.ts`.
- Held melons: the census in `map.test.ts` counts each kind on the ROM. The reader over the same TAS snapshots: in 1-1 at frame 4000 (area 43, 10 melons eaten) the five `0x419C` and both `0x41D5` pins Yoshi had passed read eaten with the placed `0x45BC` melon (8), and the two `0x414F` holders he had found were gone (the other 2, no collected state); in 1-1 a `0x419C` pin turned eaten as the melon counter went 0 to 1; in 2-1's first area both `0x41D5` pins read eaten. The melon a `0x41D5` spawns was seen in the other pool, holding its holder's entry. On screen in 1-1 a `0x41D5` is a melon in a bubble. On screen, the `0x419C` holder in 1-1 is a Shy Guy carrying a melon over its head. Still to check live: in 1-1, eat the melon a Shy Guy carries and watch its `Melon (carried)` pin turn collected; let one fall off screen and check it doesn't; eat a melon from a bubble and check when its `Melon (bubble)` pin turns collected (at once, or only once the bubble is gone).
- Melon pins: the reader run over the TAS's BizHawk snapshots (RDRAM) marks 1-2's first melon (area 51, entry 117) uneaten while its actor is out and eaten once the melon counter goes 0 to 1 with Yoshi past it, 1-1's (area 43, entry 98) and 2-1's second (area 120, entry 73) eaten as the counter rises, and every other placed melon uneaten; in every snapshot the slot's entry count matched the ROM list's, and after 1-1 moved from area 43 to 81 the entries whose actors had been on screen in 43 read back in the list, not eaten. The screenshots don't show the moment of eating, so the pin against the screen is still to check live: in 1-2, eat the first melon and watch its pin on the map turn collected, then walk through a door and back and check that the melons you didn't eat still show not collected and the eaten one collected.

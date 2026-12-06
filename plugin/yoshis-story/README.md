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
- **Live Yoshi, Enemies & Collectibles**: Tracks the active `areaId` (`D_800F843C` -> `AreaSlot + 0x01`), Yoshi's live `(x, y)` coordinates and facing arrow (`D_800F8828`), and active Shy Guys, other stage enemies, uncollected Melons, Heart Fruits, Special Hearts, and Miss Warps from the 100-slot `Actor` pool (`D_800C88E0`).

## Vitals, Inventory, Missions & Reference

- **Vitals, Team & Counters**: Active Yoshi colour (`Green`, `Red`, `Yellow`, `Blue`, `Light Blue`, `Pink`, `White`, `Black`, highlighted in the Yoshi Team grid), Smile Meter petals (`0..8`), fruit eaten (`0..30`), melons among them, Special Hearts (`0..3`), active Lucky Fruit (`Apple`, `Banana`, `Watermelon`, `Grapes`, `Melon`), stage/run score, and number of levels cleared.
- **Reference & AI**: Yoshi colour favorite-fruit bonuses, Melon & Special Heart rules, live fruit/melon/petal/heart facts, and Melon & Special Heart prompt chips.

## Known Gaps

- Pause-menu detection is not yet distinguished from active stage play (`in_stage`).
- Yoshi colours: Green (0), Blue (3) and Light Blue (4) are checked against TAS snapshots (the Yoshi on screen against `currentYoshi`), and every Yoshi's favourite fruit against the fruit table (ROM `0xCB0C4C`: a 4-bit taste per Yoshi, read by `func_8002B470`). Red (1) and Pink (5) both favour apples, and White (6) and Black (7) every fruit; which of each pair is which is not yet seen on screen, so only those labels could be swapped.

## Verification

- Verified offline against Bobmario511's 100% BizHawk TAS (`drive tas`) and across all 24 courses (`120` rooms) against the US ROM in `map.test.ts`.

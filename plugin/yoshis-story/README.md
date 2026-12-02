---
gameId: yoshis-story
title: "Yoshi's Story"
builds:
  - id: NYSE.0
    label: US N64 ROM (sha1 b13072fe…)
    verification: tas_verified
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
  vitals: [petals, fruit, melons, score, levelsCleared]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [basics]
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
- **Asset Extraction**: None yet (`manifest.json` lists ROM input folders for future extraction; side-scrolling stage strip extraction is open on the maps backlog).

## Map

- **Status (`open`)**: Current storybook page and course (`p1-1` … `p6-4`, or `storybook`) are reported live, while side-scrolling stage layouts and Yoshi's `(x, y)` coordinates are not yet extracted (the decomp currently leaves everything past ROM `0xB58B0` as unsplit `unkbin`).

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Current Yoshi's Smile Meter petals (`0..8`), fruit eaten (`0..30`), melons among them, stage/run score, and number of levels cleared in the run.
- **Reference & AI**: Melon/Scoring basics, live fruit/melon/petal facts, and course tips chips.

## Known Gaps

- Side-scrolling stage maps, Yoshi's position, active Yoshi colour, Lucky Fruit type, and pause-menu detection are not yet named in the decomp.
- Under RetroArch `mupen64plus-next`, attach previously hit a duplicate-RAM check against the cartridge image unless live-copy disambiguation succeeds.

## Verification

- Verified offline against Bobmario511's 100% BizHawk TAS (`drive tas`, pages 1–3 screenshots matched `p1-1`, `p2-1`, `p3-1`, `p3-2`, 30 melons, 8 petals, and level clears).

---
gameId: super-mario-64
title: Super Mario 64
builds:
  - id: NSME.0
    label: US N64 ROM (sha1 9bef1128…)
    verification: live_route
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
    position: true
    heading: true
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
  vitals: [wedges, lives, coins, stars, savedStars, act, coinScore]
  inventory:
    items: full
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: true
    collectibles: false
  reference: [star-doors, caps]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Super Mario 64

## Builds & Asset Extraction

- **Supported Build (`NSME.0`)**: US N64 ROM (`sha1 9bef1128…`), the ROM `n64decomp/sm64` rebuilds byte for byte (`make VERSION=us COMPARE=1`). Every address comes from that build's linker map (`build/us/sm64.us.map`) and every offset, size and constant from a clang probe of the decomp's headers (`tools/sm64-addresses.json`; the MarioState offsets agree with the decomp's own `/*0xA8*/` comments). The probe needs `NON_MATCHING` and `AVOID_UB` defined to get past the IDO-only guard; they change macros, not struct layouts.
- **Asset Extraction**: None yet.

## Map

- **Open**: Mario's position and heading are read (`gMarioStates[0].pos`, `faceAngle[1]`), but no course map is drawn yet. A map from each level's collision data in the player's ROM is the next step (`docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Vitals**: Power meter wedges (`health >> 8`, 0..8), lives, coins and stars as Mario holds them, the act being played on a main course, and the file's best coin score there. Stars saved counts the save file's star bits.
- **Location & phase**: The course (`gCurrCourseNum`, 1..24), or inside the castle, the grounds or the courtyard (`gCurrLevelNum`), and the cake ending (`LEVEL_ENDING`, a `cutscene`, checked first because it spawns no Mario). `gMarioObject` is null on the title and file select (every level load runs `clear_objects()` and only levels spawn Mario), which reads as `menu`, as do the title's attract demos (`gCurrDemoInput` set: they play real levels on file 1). The credits flythrough (`gCurrCreditsEntry` set) is a `cutscene`. `sCurrPlayMode` gives `paused`. On the menus no file has been chosen yet, so the stars, save flags and `savedStars` are left out there (untracked, not "none").
- **Missions**: All 120 Power Stars, one mission each under its course, from the save being played (`gSaveBuffer.files[gCurrSaveFileNum - 1][0]`: `courseStars` per course, the castle's five secret stars in bits 24..28 of `flags`). The star names are the game's act names; the bonus courses' stars are named for how they're earned.
- **Inventory**: The Wing, Metal and Vanish Cap switches and the two castle keys (a key counts once its door is unlocked, since the game clears the key flag then). The cap Mario is wearing shows as a flag.
- **Reference & AI**: The star doors and what they open (star counts and flags from `interaction.c`), what each cap does once its switch is pressed, and chips for a hint in the current course and for healing when power is low.

## Known Gaps

- No map yet (see above).
- Collecting a star in play, and the cap timer, the act select and the courses' own states, are not yet checked against a run (the stars were checked through the save, below).
- Cannons (the top bit of each course's star byte) and the lost cap's whereabouts are not read.

## Verification

- `test/sm64.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`): the title and file select read `menu`; file A's start in the castle grounds read `in_stage` at (-1328, 260, 4664), the level script's `MARIO_POS` exactly, with 8 wedges, 4 lives and 0 coins; Start read `paused`. With known bits written into file A's save buffer at file select (BOB all 7, WF 1, CCM 1 and 2, Toad's first star, the Wing Cap switch), the game's own count on entering the file (`numStars`, and the HUD) was 11, and the decoder read the same 11 stars by name, 11 saved, and the Wing Cap switch.
- No TAS covers it yet: TASVideos' only BizHawk `.bk2` (4490M) is for the Japanese ROM, and the US movies are Mupen `.m64`.

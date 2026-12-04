---
gameId: castlevania-legacy-of-darkness
title: 'Castlevania: Legacy of Darkness'
builds:
  - id: ND4E.0
    label: US N64 ROM (sha1 879ead98…)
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
  vitals: [health, jewels]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [stages]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Castlevania: Legacy of Darkness

A first cut, built from GameShark leads checked across a TAS replay: the stage, health and red
jewels.

## Builds & Asset Extraction

- **Supported Build (`ND4E.0`)**: the US N64 ROM (`sha1 879ead98…`), the one TASVideos 10360S was made on.
  - **No decompilation** covers this game, so the addresses were found from a TAS replay (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replay's snapshots with `gameslate drive codes`.
- **Asset Extraction**: none yet.

## Map

- **Not drawn yet (`open`)**: no position is read, and no stage geometry is extracted. Both are the next step (the main repo's `docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Title**: from the Konami logo through the title and player select, the phase is the title at "Menus", with no vitals (a byte that holds 0x2C there and 0 in play).
- **Place**: the stage, from the map id, named where the replay showed the stage's title card or walked into the id from a named stage (`places.ts`). An id the replay never visited (another character's stage) reads as "an area not named yet", with its id, never as a guessed name. The opening and ending scenes (ids 0x2C, 0x2D) read as a cutscene.
- **Health**: the health bar's value, full at 10000, shown as a percentage.
- **Red jewels**: the HUD's count.
- **Reference**: the stages GameSlate names.
- **AI**: the stage and vitals as facts, and a chip asking where to heal when health is under a third.

## Known Gaps

- **The title after a game over** isn't confirmed: the replay reaches the title once, at boot. The first frames of boot (before frame 26) read as play at Forest of Silence with health 0.
- **One character.** The replay plays Cornell, so only his stages are named, and the character isn't read: the GameShark list's character byte (0x8031B22B) moved with the heap.
- **Not read yet**: gold, items and keys (the run never changed them), the time of day (it reads 0-23 and 0-59 at 0x801CAB21 and 0x801CAB22, but the HUD's clock face is too small to read in a snapshot), the status (poison, vampirism) and the sub-weapon.
- **Not confirmed live**: confirmed against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.

## Verification

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`.
- **TAS replay, 2026-12-04**: TASVideos 10360S ("Cornell", zggzdydp, BizHawk 2.9.1, the same ROM), replayed to its end (frame 155092) in BizHawk 2.9.1 by `gameslate drive tas --emulator bizhawk`. Snapshots every 3000 frames, at each change of the map id, and 240 frames after each change.
  - **Screens**: `screen.png` (drawn from RDRAM) came out blank for this game, so frames were judged by BizHawk's own screenshot (`bizhawk.png`).
  - **Jewels** matched the HUD at 0, 5, 48, 50, 53, 59 and 77. **Health** matched the bar: full, 44%, two thirds, and empty at 1. **Fourteen stage ids** matched their title cards (`addresses.ts`). The title byte, watched through the whole movie, changed only at boot and at the game's start.

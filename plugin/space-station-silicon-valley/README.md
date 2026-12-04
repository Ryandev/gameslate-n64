---
gameId: space-station-silicon-valley
title: Space Station Silicon Valley
builds:
  - id: NSVE.0
    label: US N64 ROM (sha1 e5e09205…)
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
  vitals: [score, levelsOpen]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [levels]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Space Station Silicon Valley

A first cut, built from GameShark leads checked across a TAS replay: the level, the score and how
many levels are open.

## Builds & Asset Extraction

- **Supported Build (`NSVE.0`)**: the US N64 ROM (`sha1 e5e09205…`), the one TASVideos 4012M was made on.
  - **No decompilation** covers this game, so the addresses were checked on a TAS replay (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
- **Asset Extraction**: none yet.

## Map

- **Not drawn yet (`open`)**: the player's position (Evo, or the animal he's in) isn't found yet, nor each level's geometry (the main repo's `docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Phase**: the intro reads as the title, the bank select screen as a menu, and every level as play (including its loading screen and Zone Select once the level is picked).
- **Place**: the level, by name (Smashing Start … Big Celebration Parade).
- **Progress**: the score (Big Celebration Parade keeps its own, from 0), and how many of the 31 levels are open.
- **Reference**: the levels in order.
- **AI**: the level, score and levels open as facts; a chip asking for the level's objectives and the animal it needs.

## Known Gaps

- **The credits aren't read**: the replay ended at the parade, before them. The leads give them level byte 0x23, so until a run shows it, 0x23 throws rather than read as a guess.
- **Zone Select** reads as play in the level picked, and before one is picked as the level before.
- **Boot**, before the intro sets its level byte (frame 455), may read as bank select: no snapshot shows those frames.
- **Evo's energy and the animals' energies** aren't read: the leads put them in each actor's struct, which moves per level (ScriptHawk's `sssv.lua` shows the chain, for a later cut with the player's position).
- **Each level's objectives and power cells** aren't read: the leads' "power cells" byte (803F2D3D) was 1 in one early snapshot and 0 in the rest, so its meaning is unknown.
- **The bank select screen's totals** (secure zones, species encountered) aren't found.
- **The score has no bound**: it's an unsigned word, so a wrong address would read as some score rather than throw. The HUD showed up to five digits (37500).
- **Not confirmed live**: confirmed against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.

## Verification

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`.
- **TAS replay, 2026-12-04**: TASVideos 4012M (submission 6256S, BizHawk 1.11.3, the same ROM), replayed in BizHawk 2.2.1 by `gameslate drive tas --emulator bizhawk` to its end (frame 204987, in sync), with a snapshot every 2500 frames and at each change of the level byte: 116 snapshots. Every one decodes through the pack, through the intro, bank select and all 31 levels.
  - **Score**: matched the HUD at 400, 1350, 1550, 2950, 4750 and 30150, and in the parade at 0, 2800 and 7950.
  - **Level**: the environment byte grouped the 31 levels into the zones their names suggest, and the screens matched (snow, jungle, desert). Zone Select spelled three names as the table does.
  - **Levels open**: every level entered had its byte on; Snow Joke's turned on 16700 frames before the run went there; all 31 were on by the parade.

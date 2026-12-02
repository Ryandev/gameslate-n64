---
gameId: smash-bros-64
title: Super Smash Bros.
builds:
  - id: NALE.0
    label: US N64 ROM (sha1 e2929e10…)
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
  vitals: [p1Damage, p1Stocks, timeRemaining]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [fighters]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Super Smash Bros.

## Builds & Asset Extraction

- **Supported Build (`NALE.0`)**: US N64 ROM (`sha1 e2929e10…`), matched by `VetriTheRetri/ssb-decomp-re` (`tools/ssb64-addresses.json`, C89 probe verified against symbol table spacing).
- **Asset Extraction**: Not yet implemented (stage platform/blast-zone extraction is open on the maps backlog).

## Map

- **Status (`open`)**: Stage identification (`peaches-castle`, `hyrule-castle`, `sector-z`, etc.) is reported, but 2D stage platform/blast-zone diagrams and live 4-fighter positions are not yet extracted.

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Active battle mode (VS, 1P Game, Bonus Stage, Training), current stage, match timer (when timed), and for all 4 ports: fighter (including 1P-only Polygon/Master Hand/Giant DK fighters), damage %, stocks (in stock modes), falls, KOs, and Human vs CPU status.
- **Reference & AI**: Playable fighter roster, live matchup/stock/damage facts, and matchup prompt chips.

## Known Gaps

- 2D stage platform/blast-zone layouts and live fighter `(x, y)` positions are not yet implemented.
- Unlockable character/stage save-file checklists are not yet read.

## Verification

- Verified live via `verify/ssb64-1p-link.json` (Donkey Kong vs Link on Hyrule Castle in 1P mode, passed 3 consecutive runs matching HUD fighters, damage %, stocks, and timer).

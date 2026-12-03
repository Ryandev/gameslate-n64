---
gameId: smash-bros-64
title: Super Smash Bros.
builds:
  - id: NALE.0
    label: US N64 ROM (sha1 e2929e10…)
    verification: live_route
map:
  status: partial
  assetSource: local_rom
  geometry: vector_surfaces
  layers: per_room
  controls:
    panZoom: true
    rotate2d: false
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
    main: true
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
- **Asset Extraction**: `plugin/smash-bros-64/assets.ts` builds all 41 `GRKind` stages from the player's US ROM (19 locations: 17 stages, plus Break the Targets and Board the Platforms with a map per fighter). It reads the ROM's `lbreloc` file table (decompressing `vpk0`), `MPGroundData` and `MPGeometryData`, as `src/mp/mpcollision.c` does.

## Map

- **Status (`partial`)**: Each stage is a 2D side view: solid floors, walls and ceilings, pass-through platforms (amber), hazards, warp pipes, grab ledges, the camera area and the blast zone (red), spawn points, Break the Targets targets and Board the Platforms bumpers.
- **Live**: the followed fighter (the 1P game's port, otherwise the first human port) is the player marker, facing left or right; the other fighters are dots labelled by port and fighter; items on the stage are dots labelled by name. Positions are each fighter's `DObj` translate (`GObj.obj`, `DObj.translate.vec.f` = 0x1C); items come from the item link list (`gGCCommonLinks[nGCCommonLinkIDItem]`).

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Active battle mode (VS, 1P Game, Bonus Stage, Training), current stage, match timer (when timed), and for all 4 ports: fighter (including 1P-only Polygon/Master Hand/Giant DK fighters), damage %, stocks (in stock modes), falls, KOs, and Human vs CPU status.
- **Missions**: the save's seven unlocks (`LBBackupData.unlock_mask`, `LBBackupUnlock` in `src/lb/lbdef.h`): Luigi, Ness, Captain Falcon, Jigglypuff, Mushroom Kingdom, Sound Test and Item Switch, each with its condition as the game checks it (`sc1pmanager.c`, `sc1pbonusstage.c`, `mnvsresults.c`). Untracked until the save has loaded (its signature reads 666).
- **Reference & AI**: Playable fighter roster, live matchup/stock/damage facts, and matchup prompt chips.

## Known Gaps

- Live fighter and item positions are tested against synthetic memory only: they still need a live check on the PC (a VS match on Dream Land, comparing the markers with the screen).
- Moving platforms (Peach's Castle bumper, Hyrule's tornado, the Saffron doors) are drawn where the stage file places them, not where they are in play.
- Some stages draw solid bodies as outlines, and long walls below a deck run past the drawing's edge.

## Verification

- Verified live via `verify/ssb64-1p-link.json` (Donkey Kong vs Link on Hyrule Castle in 1P mode, passed 3 consecutive runs matching HUD fighters, damage %, stocks, and timer).

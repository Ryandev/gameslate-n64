---
gameId: goldeneye-007
title: GoldenEye 007
builds:
  - id: NGEE.0
    label: US N64 ROM (sha1 abe01e4a…)
    verification: live_route
map:
  status: done
  assetSource: local_rom
  geometry: vector_surfaces
  layers: multi_floor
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
    exits: false
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: true
    wayfinding: false
panels:
  vitals: [health, armor, magazine, ammoReserve]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: false
  reference: [missions, difficulties]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# GoldenEye 007

## Builds & Asset Extraction

- **Supported Build (`NGEE.0`)**: US N64 ROM (`sha1 abe01e4a…`), built byte-identically by `n64decomp/007` (`tools/ge-addresses.json`, `struct player` `0x2A80`, `saves` verified by the game's own checksum).
- **Asset Extraction (`gameslate extract-assets goldeneye-007`)**: Inflates `0x1172` DEFLATE data (`plugin/inflate.ts`), reads `levelinfotable` and `file_resource_table`, and extracts walkable stand-tile (`stan`) meshes scaled to world units (`plugin/goldeneye-007/stan.ts`) for all 20 solo missions.

## Map

- **Geometry & Layers**: Multi-floor stand-tile surfaces (`multi_floor`: rooms overlapping vertically by > 2 m split into separate floors, e.g. Dam 4, Facility 3, Frigate 5, Silo 5, with faint cross-floor ghosting), pan/zoom, and 2D rotation.
- **Live Entities**: Bond's `prop->pos`, `vv_theta` heading (`bondview2.c` `theta_transform`), and `prop->stan->room` for automatic floor selection; live guards/soldiers (`g_ChrSlots`) as `enemies` and scientists/civilians/Natalya/Valentin as `npcs` (filtered to the active floor via `roomId`).
- **Pins**: Custom player map notes (setup-file objective prop coordinates are not yet extracted).

## Vitals, Inventory, Missions & Reference

- **Vitals**: Health, body armour, magazine rounds, reserve ammo, mission, and difficulty (`Agent`, `Secret Agent`, `00 Agent`, `007`).
- **Inventory**: Right-hand equipped weapon/gadget (`equipped`).
- **Missions**: All 20 solo missions with Agent / Secret Agent / 00 Agent save-folder completion steps, plus live in-stage watch objectives (`a`..`e`) at the active difficulty.
- **Reference & AI**: Mission dossiers & difficulty rules, live Bond/objective facts, and stage prompt chips.

## Known Gaps

- Stage setup files (`Usetup*`) are not yet parsed for static objective/key/armour map pins.
- Left-hand weapon of a dual-wield pair, best cheat-target times, and 2P–4P multiplayer arenas (`multiplayer` location) are not read/mapped.

## Verification

- Verified live in RetroArch (`mupen64plus-next`) via `verify/ge-dam-start-retroarch.json` (passed twice unattended) and live Dam guard/Bond room samples across 3 of Dam's 4 floors (`test/ge-map.test.ts`).

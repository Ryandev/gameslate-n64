---
gameId: star-fox-64
title: Star Fox 64
builds:
  - id: NFXE.0
    label: US 1.0 N64 ROM (md5 caf9a78d…)
    verification: live_route
  - id: NFXE.1
    label: US 1.1 N64 ROM (sha1 09f0d105…, md5 741a94ee…, the decomp's build)
    verification: unit_only
map:
  status: done
  assetSource: local_rom
  geometry: vector_surfaces
  layers: mode_switched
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
    collectiblesOrItems: true
    objectives: true
    autoHideCollected: true
    customNotes: true
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [shield, lives, hits, bombs, goldRings]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: rom
  missions:
    main: true
    side: true
    collectibles: false
  reference: [medals, routes]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Star Fox 64

## Builds & Asset Extraction

- **Supported Build (`NFXE.0`)**: US 1.0 N64 ROM (`md5 caf9a78d…`), verified from `sonicdcer/sf64` US 1.1 symbols shifted by `-0xA190` (`tools/probe-sf64.c`) and corroborated by `Save_Checksum` live.
- **Supported Build (`NFXE.1`)**: US 1.1 N64 ROM (`sha1 09f0d105f476b00efa5303a3ebc42e60a7753b7a`, from `gameslate drive sha1` on a maintainer-supplied ROM, 2026-12-13; its `md5 741a94ee…` matches the decomp's build), the build `sonicdcer/sf64` matches: the same fields at the decomp's own rev1 symbols (`linker_scripts/us/rev1`), a source of its own (`sf64Rev1Source`). Each 1.0 lead plus `0xA190` is checked against its rev1 symbol in `map.test.ts`.
- **Asset Extraction (`gameslate extract-assets star-fox-64`)**: Reads the ROM DMA table (US 1.0 at `0xD9A90`, US 1.1 at `0xDE480`, from `tools/comptool.py`) and MIO0 blocks (`gLevelObjectInits`, `plugin/star-fox-64/level.ts`) to build every planet's on-rails strip, all-range arena, warp zone, and the Lylat system route chart.

## Icons

The HUD's own pictures, decoded from the player's ROM by the `hud-icons` asset (`hud-icons.ts`):
the Arwing life icon, the bomb, the gold ring, and Fox, Falco, Peppy and Slippy's radio
portraits. They head the Items and Missions tabs and go on the Lives, Bombs and Gold rings
counters and each wingman's. Each is a texture `src/engine/fox_hud.c` draws, read at the offset
the decomp's yaml gives within its file (`ast_common`, `ast_arwing`, decompressed as the game
loads them). The offsets are US 1.1's (the decomp's build); all seven were decoded from a US 1.0
dump and checked by eye.

## Map

- **Geometry & Layers**: Mode-switched vector maps (`mode_switched`): bottom-to-top on-rails flight corridors (`trueZpos` with `Object_Load`'s +3000 offset, filled corridor deck + central flight lane + range grid compressed to `1000 × 2200`), filled all-range combat arenas (Corneria, Sector Y, Training, Katina, Sector Z, Bolse, Venom, Andross), Meteo/Sector X warp zones, and the Lylat route map on the map screen.
- **Live Entities**: Fox's Arwing/Landmaster/Blue Marine position and heading (`gLevelMode` / `gLevelPhase` layer selection), friendly wingmen/allies (Slippy, Peppy, Falco, Katt, Bill, James, Great Fox, Katina Cornerian fighters/base) as `npcs`, and Star Wolf, all-range enemies, stage enemies (`OBJ_ACTOR_*`), active on-rails scripted enemies (`OBJ_ACTOR_EVENT`), homing missiles, and bosses (`gActors`, `gBosses`) as `enemies`.
- **Pins**: Gold and silver rings, supply drops, checkpoints, and Lylat planets (auto-marked collected when their medal bit is saved).

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Fox's shield vs max (255, or 383 with 3 Gold Rings), lives, hit count, Smart Bombs, Gold Rings, laser tier, and each wingman's shield bar.
- **Missions**: Planet clear + medal missions for Normal (`main`) and Expert (`side`, revealed once unlocked) from verified `gSaveFile` checksum data, plus live in-mission medal tracking (required hits + wingmen alive).
- **Reference & AI**: Medal hit thresholds per planet, colour-coded Lylat route branching rules (`sPaths`), live mission facts, and prompt chips.

## Limitations

- **Not tracked:** the ring, power-up and checkpoint pins (gold and silver rings, silver stars, laser upgrades, bombs, 1UPs, wing repairs, checkpoints) never show as collected: only the Lylat planets' pins are marked.
- **Not tracked:** Expert medals on the Lylat chart: a planet's pin is marked collected by its Normal medal only (the Expert medals are tracked as missions).
- **Can be wrong:** in the on-rails boss chases (Area 6's Gorgon, Andross), Fox flies on past the last placed level object, off the top of the strip.
- **Can be wrong:** US 1.1 (`NFXE.1`) is unit-tested only: no 1.1 ROM has been run live or through its extractor yet. A different table there fails loud (the DMA table's self-entry and the strict ObjectInit parse).
- **Not supported:** builds other than the US 1.0 (`NFXE.0`) and 1.1 (`NFXE.1`) ROMs.

## Verification

- Verified live via `verify/sf64-corneria-start.json` and 15 mid-level TAS 7190 frames across Corneria (rails & all-range), Meteo, Katina, Sector X + warp, Sector Z, Area 6, and Venom (`map.test.ts`).

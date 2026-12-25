---
gameId: star-fox-64
title: Star Fox 64
builds:
  - id: NFXE.0
    label: US 1.0 N64 ROM (md5 caf9a78d…)
    verification: live_route
  - id: NFXE.1
    label: US 1.1 N64 ROM (sha1 09f0d105…, md5 741a94ee…, the decomp's build)
    verification: attract_only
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
    collectibles: true
  reference: [medals, routes, backstory, story_so_far, people, how_to_play]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Star Fox 64

## Builds & Asset Extraction

- **Supported Build (`NFXE.0`)**: US 1.0 N64 ROM (`sha1 d8b1088520f7c5f81433292a9258c1184afa1457`, from `gameslate drive sha1` on the local ROM, 2026-12-13; `md5 caf9a78d…`), verified from `sonicdcer/sf64` US 1.1 symbols shifted by `-0xA190` (`tools/probe-sf64.c`) and corroborated by `Save_Checksum` live.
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
- **A boss's bar**: the game's own boss gauge (`gBossHealthBar` over 255, while `gShowBossHealth` shows it), on the boss it belongs to. In TASVideos 7190M's Corneria fight it was full at frame 22200 and 20 of 255 at 22800, as the gauge on the screen was, and gone at 29400. The game hides its gauge while Slippy is out of the fight; the Map keeps the bar, but for Golemech and Goras, whose gauge only Slippy brings up. In Sector Y the gauge is the two escorts' together, then the lead Shogun's, and the bar moves with it. Fortuna's, Bolse's and Venom's bases, the Saucerer and Andross have no gauge in the game, so no bar.
- **Pins**: Gold and silver rings, supply drops, checkpoints, and Lylat planets (auto-marked collected when their medal bit is saved).

## Vitals, Inventory, Missions & Reference

- **Vitals & Counters**: Fox's shield vs max (255, or 383 with 3 Gold Rings), lives, hit count, Smart Bombs, Gold Rings, laser tier, and each wingman's shield bar.
- **Missions**: Planet clear + medal missions for Normal (`main`) and Expert (`side`, revealed once unlocked) from verified `gSaveFile` checksum data, plus live in-mission medal tracking (required hits + wingmen alive).
- **Checklists**: Items' "Medals" and "Expert medals" each open the 15 planets (as Missions orders them), each row giving its hits and ticked by the save's medal bit for it; the Expert rows say what opens Expert. Venom is one planet with one medal, whichever way Fox came: the save's two Venom slots hold a finish without the medal and one with it (`Option_Setup`), and either clears it. Medals is checked against a shared save's own Lylat map (Verification); the Expert ones rest on the save's bits.
- **Reference & AI**: Medal hit thresholds per planet, colour-coded Lylat route branching rules (`sPaths`), live mission facts, and prompt chips.
- **Ref manual** (`manual.ts`, `manual-text.ts`): after Medals and Routes, a Backstory, The Story So Far, Characters and How to Play (the controller, the somersault and U-turn, Corridor and All-Range Mode, the Arwing, Landmaster and Blue-Marine, the rings and pick-ups, the wingmen, the routes, saving, Training and Vs.), in our own words. The story's first part shows from the start; each of the fourteen planets before Venom then has a part that opens once the save shows it cleared (Normal or Expert) with a chain of cleared planets back to Corneria along the map's paths, so only the worlds a save has flown open, and a misread bit can only hold a part back. "Venom ahead" opens with Bolse or Area 6 reached; Venom's own clear opens nothing, and no part tells how a planet's fight came out or how the game ends. The team, General Pepper, James, Pigma and Andross are named from the start; Bill Grey once Katina is reached, Katt Monroe once Zoness is, and Star Wolf once Fortuna or Bolse is reached or Venom from Area 6 cleared.

## Limitations

- **Not tracked:** the ring, power-up and checkpoint pins (gold and silver rings, silver stars, laser upgrades, bombs, 1UPs, wing repairs, checkpoints) never show as collected: only the Lylat planets' pins are marked.
- **Not tracked:** Expert medals on the Lylat chart: a planet's pin is marked collected by its Normal medal only (the Expert medals are tracked as missions).
- **Not shown:** at the default spoiler level, the Medals and Expert medals checklists show a planet not yet won as a "?", though Missions names every planet: the core has no way yet for a set to say its names are safe (GameSlate #256).
- **Not shown:** Medals this run on Items opens no checklist of what's left (design rule 12): the run's planets depend on its route, and the pack reads the run's medals by stage number only, so a list would name no planet (`plugin/live.test.ts` names it; the list only shrinks).
- **Not shown:** the Ref's story stops at Venom's door: what happens there is told nowhere.
- **Not shown:** ordinary enemies' health: the game keeps no full amount to measure it against.
- **Can be wrong:** in the on-rails boss chases (Area 6's Gorgon, Andross), Fox flies on past the last placed level object, off the top of the strip.
- **Can be wrong:** a boss's bar was seen against the screen for Granga, and followed down in memory for the Gorgon (235, 215, 4 of 255); the others' go by the same gauge.
- **Can be wrong:** US 1.1 (`NFXE.1`) is checked against its ROM's maps and attract loop only (Verification): nothing in flight (level, Fox's position, the HUD's hits, lives and bombs, wingmen, actors, the save's medals) has been read from a 1.1 ROM in play, since the attract loop has no gameplay demo and the TAS movies here are 1.0's. Those reads are the 1.0 ones at the decomp's rev1 symbols (`map.test.ts`). A different DMA table or object list fails loud (the table's self-entry and the strict ObjectInit parse).
- **Can be wrong:** the Ref's story follows every planet the save has ever cleared, not this run's route: a world flown on an earlier run stays open on a later one that took another way.
- **Not supported:** builds other than the US 1.0 (`NFXE.0`) and 1.1 (`NFXE.1`) ROMs.

## Verification

- **Medals, 2026-12-23**: a save someone shared, opened in BizHawk 2.9.1 by a list of timed presses. The Lylat map draws a medal on all 15 planets, Venom's partly behind the lives count, and the pack reads 15 Medals. That save was one short of the 16 the pack used to count: the pack took the save's two Venom slots for the two ways in, and the first, a finish without the medal, never holds one, so no file could finish the list. The Expert medals aren't drawn on that map; no run has watched a medal being won.
- Verified live via `verify/sf64-corneria-start.json` and 15 mid-level TAS 7190 frames across Corneria (rails & all-range), Meteo, Katina, Sector X + warp, Sector Z, Area 6, and Venom (`map.test.ts`).
- **US 1.1 (`NFXE.1`), 2026-12-13, on a maintainer-supplied ROM (sha1 `09f0d105…`), beside the US 1.0 ROM:**
  - **Maps:** the extractor builds the same 20 assets from both (chart, every level, icons), each schema-valid. Every object list is the same but Venom 1's, where the revision itself moved three objects (ObjectInit ids 1097-1099, zPos1 about 145620 in 1.0 and 144210.5 in 1.1; both lists 1664 long). `map.test.ts` holds both with `SF64_ROM` and `SF64_REV1_ROM` set.
  - **Attract loop** (`gameslate drive attract`, BizHawk 2.9.1, no input), frames 300-12000 every 300 on each build: the boot logo, the opening cutscene, the title and the ranking, twice round; no gameplay demo. Both builds' screens and reads match at all 40 frames: phase title, no position. `gGameState` at 1.1's own address (`0x80177834`, 1.0's plus `0xA190`) changes with the screen in a second run that snapshots each change: 100-105 (the decomp's boot states) behind "1997 Nintendo presents" at frames 29-150, 1 at 151, 2 (title) from 175, frame for frame as 1.0's at its address; 1.0's address reads 0 in a 1.1 run. `map.test.ts` holds it with `SF64_ATTRACT_SNAPSHOTS` / `SF64_REV1_ATTRACT_SNAPSHOTS` set.
  - **Not verified on 1.1:** everything read in flight (Limitations).

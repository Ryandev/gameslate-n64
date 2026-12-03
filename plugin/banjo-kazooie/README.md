---
gameId: banjo-kazooie
title: Banjo-Kazooie
builds:
  - id: NBKE.0
    label: US N64 ROM 1.0 (sha1 1fe16320…)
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
  vitals: [health, lives, eggs, redFeathers, goldFeathers, levelNotes, jinjos, jiggies, notes]
  inventory:
    items: full
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: true
    collectibles: false
  reference: [honeycombs]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Banjo-Kazooie

## Builds & Asset Extraction

- **Supported Build (`NBKE.0`)**: US N64 ROM 1.0 (`sha1 1fe16320…`), the ROM the banjo-kazooie decomp rebuilds byte for byte (`make`, `banjo.us.v10.z64: OK`). Addresses come from that build's linker map (`build/us.v10/banjo.us.v10.map`), constants from a clang probe of `enums.h` and `abilityprogress.h` (`tools/bk-addresses.json`). Two kinds of value the map can't give were taken from the build's compiled objects (`objdump -dr`):
  - `sPlayerPosition` is a file-static, which IDO leaves out of the map and the object's symbols: `playerPosition_get` reads it at `playerposition.c`'s `.bss` + 0, given to `addresses` as a `statics` entry. Regenerating `addresses.ts` needs an sdk with `statics` (after 0.3.11, see the sdk README); an older one drops the key and with it `sPlayerPosition`.
  - The game-state structs are declared inside `.c` files, so clang can't `offsetof` them: each field is the one its accessor reads (`getGameMode`: `lw 4(sGameState)`; `gsworld_getMap`: `lw 4(sGsWorldData)`; `item_getCount`: a ×4 stride over `D_80385F30`).
- **Asset Extraction**: None yet.

## Map

- **Open**: Banjo's position (`sPlayerPosition`) and heading (`yaw_deg`, in degrees) are read, but no map is drawn yet. A map from each level's collision data in the player's ROM is the next step (`docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Phase & location**: `sGameState.game_mode`: normal and paused play, the map change (mode 2, and 1, the Start that precedes it) as `loading`, the attract demo and file playback as `menu`, and Bottles' bonus and the picture screens as `cutscene`. In play, `sGsWorldData.map` names the place: every map the decomp's map table lists, with its level (`map_getLevel`), less the test maps the game never loads. The title maps read as `title`, file select as `menu`, and the cutscene level's maps as `cutscene`.
- **Carried**: The HUD's counts (`item_getCount`): notes this visit, eggs, red and gold feathers, Jinjos (the item is a mask with a bit per colour, so it is counted, not read), health and its total, lives, air and Mumbo tokens.
- **Save**: The jiggies (`jiggyscore`), empty honeycomb pieces (`sHoneycombScore`) and Mumbo tokens found (`sMumboTokenScore`), each a bit in byte `(id - 1) / 8` at bit `id & 7`, the game's own indexing; each world's best notes (`sItemscoreNoteScores`, the nine note worlds only); and the moves learned (`learnedAbilities`, less camera control and the first note door). File select loads each file's scores as the cursor passes it (`gameSelect.c`), and the demos play their own, so the save is read only in play.
- **Missions**: All 100 jiggies and 24 honeycomb pieces, one mission each under its level (from the enums' names), and each world's 100 notes.
- **Reference & AI**: How honeycomb pieces add health (5 units plus one per six pieces, up to 8: `func_8034789C`), and chips for the jiggies in this world and for low health.

## Known Gaps

- No map yet (see above).
- The save bits are read with the decomp's own indexing but haven't been checked against a played file (only a new file's zeros were seen live).
- Jinjos per world, the note doors and puzzles opened (`fileProgressFlag`), Cheato's codes and the Mumbo transformations are not read.
- On the title, file select and in the demos the moves show none learned: the save is unknown there, but an inventory has no "unknown" (the save counters are left out, so they do read as unknown).
- Moves read from a new file were none; the moves Bottles teaches in Spiral Mountain haven't been seen set live.

## Verification

- `test/bk.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US 1.0 ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - The Nintendo/Rareware title read `title`, the attract demo (mode 7 on Mumbo's Mountain) `menu`, and file select `menu`.
  - A new file's intro (Gruntilda's lair, Banjo's house, Spiral Mountain flybys) read `cutscene` through every map.
  - Spiral Mountain read `in_stage` at (3955, -490, 6484), heading 183°, with the new file's 5 of 5 health, 3 lives, full air and every save count 0.
  - Walking took Banjo into his house (map 0x8C, `sm-banjos-house`), and Start read `paused`.

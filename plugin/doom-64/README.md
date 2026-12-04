---
gameId: doom-64
title: Doom 64
builds:
  - id: NDME.0
    label: US N64 ROM (sha1 799a588d…)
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
  vitals: [health, armor, bullets, shells, cells, rockets, kills, items, secrets]
  inventory:
    items: full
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

# Doom 64

A first cut: the level and skill, the status bar, the weapons, keys and artifacts held, and the
level's kills, items and secrets.

## Builds & Asset Extraction

- **Supported Build (`NDME.0`)**: the US N64 ROM, version 1.0 (`sha1 799a588d…`).
  - **Addresses** come from Erick194's DOOM64-RE, the reverse-engineered source for this ROM, which notes each global's address (`gameskill`, `gamemap`, `players[]`, `demoplayback`). The RE is GPL-3.0: only facts come from it (addresses, struct offsets, level names, the four base ammo limits), no code. The `player_t` offsets are `offsetof` on its struct. The ROM's own code agrees: `P_Start` reads `gamemap` and `players[0].cheats` at those addresses and sets `DrawerStatus` (0x8005A470, which the RE leaves unaddressed). The GameShark leads name the low byte of each word (`addresses.ts`).
  - **Version 1.1** (`NDME.1`) moves the player block by +0xB0 (the leads' V1.1 list); it isn't supported yet.
- **Asset Extraction**: none yet.

## Map

- **Not drawn yet (`open`)**: the levels are in the ROM's WAD, and the player's position is in `players[0].mo`; both are the next step (the main repo's `docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Phase**: the title screen and the attract demos (both play as demos, `demoplayback`) read as the title; `DrawerStatus` tells a level (1) from the menus (0) and the story text or finale (2, 3). The pause and options menus inside a level keep it at 1, so they read as the level.
- **Place**: the level, by the game's own name and number (Staging Area (MAP01) … Hectic (MAP32)).
- **Skill**: Be Gentle!, Bring it on!, I own Doom!, Watch me die!
- **Status bar**: health and armor (0–200), and the four ammo types with what can be carried (doubled by the backpack). A value outside the game's limits throws.
- **Inventory**: the weapons, the six keys, the three artifacts and the backpack.
- **This level**: kills, items and secrets found.
- **Reference**: the levels by number.
- **AI**: the level, skill, status bar and keys as facts; a chip at 25 health or less, one medikit's worth, while alive, and one asking where the level's secrets are.

## Known Gaps

- **The level totals** (how many kills, items and secrets a level has) aren't read, so the counts have no percentage. The RE's addresses for `totalkills`, `totalitems` and `totalsecret` (0x80077D4C, 0x80077D58, 0x80077E18) read 0 in every MAP01 snapshot, so they're wrong for this ROM. The totals can't bound the counts anyway: monsters a level spawns count as kills but not in the total.
- **The counts have no upper bound**, so a wrong offset there would read as a large count rather than throw. Their offsets rest on `offsetof`; the HUD never shows them, and on MAP01 the replay read only 0–3.
- **Between levels the inventory is empty**: the stats screen, the story text and the menus don't read `players[0]` (after Quit Game it still holds the last game's player), so the weapon and key grids show nothing held there.
- **The stats screen after a level** reads as the menus (`DrawerStatus` is 0 there).
- **Checked on MAP01 only**: the replay desynced (below), so the other levels' numbers rest on the source, not the screen.
- **The title and attract demos are unchecked on screen**: no snapshot caught `demoplayback` at 1 (frame 501 was still loading the title), so the title phase rests on the RE's address.
- **Not confirmed live**: confirmed against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.

## Verification

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`.
- **TAS replay, 2026-12-04**: TASVideos 3799M (submission 6051S; Headshot, made on BizHawk 1.11.5, the same ROM), replayed to its end (frame 86094) in BizHawk 2.2.1 by `gameslate drive tas --emulator bizhawk`, with a snapshot every 2500 frames and at each change of `gamemap`.
  - **Desynced**: on the newer BizHawk the inputs fell into the menus (pause, Control Pad, Quit Game), so the run stayed on MAP01. It still showed the title loading (`gamemap` 33 at frame 501), MAP01 (`gamemap` 1), and the status bar.
  - **Screens** (BizHawk's `bizhawk.png`): health matched the HUD at 63, 64, 100, 75, 48, 26, 12, 2 and 0 (dead); bullets at 43, 105 and 135; shells at 7; the shotgun's pickup message turned its `weaponowned` on. The pause and options menus read `DrawerStatus` 1.

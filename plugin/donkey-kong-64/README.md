---
gameId: donkey-kong-64
title: Donkey Kong 64
builds:
  - id: NDOE.0
    label: US N64 ROM (sha1 cf806ff2…)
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
  vitals: [health, coins, goldenBananas]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: []
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Donkey Kong 64

## Builds & Asset Extraction

- **Supported Build (`NDOE.0`)**: US N64 ROM (`sha1 cf806ff2…`), the ROM the Unstripped/decomp_dk64 decompilation rebuilds byte for byte.
  - **Addresses** come from its `symbol_addrs.us.txt`.
  - **Offsets, sizes, the map ids and the kong ids** come from a clang probe of `common.h` and `actor.h` (`tools/dk64-addresses.json`), with `expectSizes` pinning `Actor` (0x178), `PlayerInventory` (0x306) and `KongInventory` (0x5E).
  - **`MENU_MODE_DEMO`** (3) is declared in `src/global/117190_menu_transition.c`, which the header probe can't reach, so `source.ts` names it with that citation.
- **Asset Extraction**: None yet.

## Map

- **Open**: the kong's position (`*gPrimaryPlayerActor`) and facing (`Actor.yaw`, a 12-bit angle shown in degrees) are read, but no map is drawn yet (`docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Place**: `gCurrentMap`.
  - **Named maps**: the 126 maps `enum MapId` names keep their own location.
  - **Named maps** keep their place through cutscenes and menus too (the DK Rap, the level intros, which also hold the game-over screen, the main menu); only the attract demo, on a borrowed map, reads "the menus".
  - **Unnamed maps**: the other 95 of the 221 are placed in their world, "somewhere in Jungle Japes". The world comes from the game's own map → world table (`gMapHubWorldIndex`), read live from RAM so no game data is copied here.
- **Phase**:
  - **Loading**: a screen transition (`gGameMode` 6), and the frames a map loads behind a held black screen (`gScreenRenderFlags` bit 0 with `gScreenFadeProgress` at 31.0, the test the main loop makes before it draws nothing and counts `gMapLoadCountdown` down). The kong isn't placed yet on those frames.
  - **Title**: the startup screens (`MAP_STARTUP`).
  - **Menu**: the main menu, and the attract demo (`gMenuCurrentMode` 3), which plays a recorded run through a real map.
  - **Cutscene**: the cutscene maps (world 11: the intro story, the DK Rap, the level intros), a camera path (`gGameMode` 1), or the cutscene render bit (`gScreenRenderFlags` 0x10), as `camIsCutsceneActive` tests.
  - **Paused**: `gGlobalPauseFlags` bit 1.
  - **Multiplayer**: variant `multiplayer` when `gPlayerCount` is 2 or more.
  - **Before the first map**: no state. `gCurrentMap` is BSS and reads 0, the test map, until boot loads `MAP_STARTUP`.
- **The kong**, in play (`gGameMode` 0, with a player actor), from P1's `gPlayerInventoryTable[0]`:
  - **Kong**: `gPlayerCharacterId[0]`, including Krusha, Rambi and Enguarde.
  - **Health**: the melon pips. The most is melons × 4, or × 10 in multiplayer (`healthGetPerMelon`).
  - **Coins**: the kong's own coin row. As Rambi or Enguarde the row isn't the kong's, so coins are left out.
  - **Ammo, oranges, film**: as stored.
  - **Crystal coconuts**: the ability energy ÷ 150, rounded up, as the HUD shows it.
  - **Golden bananas**: kongs 0–4 over all 14 world slots, the pause menu's total.
- **AI**: chips for a hint in this place and for low health.

## Known Gaps

- No map yet (see above).
- Colored bananas aren't read. The HUD's world for them resolves a shop or bonus map through the previous saved map (`mapGetHubWorldIndex`), which isn't followed yet.
- The arcade game and Jetpac read `in_stage` at their place, with no counters.
- The save's flags (blueprints, crowns, keys, medals, Banana Fairies) and the kongs freed aren't read.
- Homing ammo isn't shown: the pause menu shows plain ammo.
- In multiplayer only P1 is read.

## Verification

- `test/dk64.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - **Attract and menus**: the DK Rap read `cutscene`, the main menu read `menu`, and the attract demo in Jungle Japes read `menu` once `gMenuCurrentMode` was read. Before that the demo read `in_stage`, which is why the source reads it.
  - **Demo movement**: during the attract demo, DK's actor (`actorType` 2) moved from x 1788 to 1635 and its yaw changed, read through `gPrimaryPlayerActor`.
  - **A new game**: the intro story (maps 0x99, 0xAC, 0x98) read `cutscene`. The opening map, 0xAB (world 7), read `in_stage` at `dk-isles-elsewhere` with DK's actor, 4/4 health, 1 melon and no coins or bananas. Start read `paused`, and Start again read `in_stage`.
  - **Not seen**: the stick didn't move DK on the opening map, with the stick mask open and the screen black in RetroArch's capture. Walking in real play is still to check.
- **TAS replay on 2026-12-03** (theballaam96's "no levels early", TASVideos 7165S, made on BizHawk 1.12.1, replayed by `gameslate drive tas --emulator bizhawk` on 2.9.1 with the interpreter: its own dynarec setting sat at frame 0). The copy stayed in sync through the Training Grounds, Cranky's Lab and the dive and vine barrels, then lost a life and reached the game over at frame 10031. Of its 55 snapshots:
  - **In play**: frame 8600 read `in_stage` in the Training Grounds, with DK walking there in BizHawk's screenshot.
  - **Cutscenes**: the entry cutscenes (Cranky's Lab's title card, the vine barrel's letterboxed camera) read `cutscene`.
  - **The menus**: the startup screens, the DK Rap, the demo and the main menu read as such. So did the game over on the level-intro map.
  - **Map loads**: for the first 30 or more frames of every map, the screen was black and the kong sat at a placeholder (700, 0, 70) while the pack read `in_stage`. Those frames now read `loading`, which is the held-black test above.

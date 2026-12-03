---
gameId: mario-party
title: Mario Party
builds:
  - id: CLBE.0
    label: US N64 ROM (sha1 1159bd56…)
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
    rivalsOrPlayers: dots
  pins:
    exits: false
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
panels:
  vitals: [turn, maxTurns, currentPlayer]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [boards, bonus-stars]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Mario Party

## Builds & Asset Extraction

- **Supported Build (`CLBE.0`)**: US N64 ROM (`sha1 1159bd56…`), the ROM the mariopartyrd/marioparty decomp matches (`marioparty.sha1`). Symbols come from its `symbol_addrs.txt`, and offsets and sizes from a clang probe of `common.h` (`tools/mp1-addresses.json`; `GW_PLAYER` 0x30 and `GW_SYSTEM` 0x26, as the headers say). The decomp doesn't name two of the values, so they come from the ROM's code:
  - **The current overlay**: `omOvlGotoEx` (0x8005E044, still asm) stores its overlay id at 0x800F09F4 on every change, whether a call, a return or a plain goto.
  - **The boards' overlays**: `D_800C56D0[curBoardIndex]` holds 0x36..0x3E and 0x7F.
- **Asset Extraction**: None yet.

## Map

- **Open**: Each player's position is read on a board (`GwPlayer[i].player_obj->coords`, placed on its space by `func_8004CC8C`), with P1's heading taken from the facing vector (`Object.unk_18`). No board map is drawn yet. The boards' space data, read from the player's ROM, is the next step (`docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Phase & location**: Phase and location come from the overlay id (`src/overlays/ovl_<id>_<Name>`).
  - **The eight boards, Mini-Game Stadium and the tutorial board**: `in_stage`, placed by `GwSystem.curBoardIndex`.
  - **Their calls** (Chance Time, `ovl_35`'s hand-back after a mini-game, Bowser's and each board's visits, the last five turns, results, the board intro): `cutscene`, on the board.
  - **The mini-games**: `in_stage`, by name. The two unused overlays and 0x2A, which the decomp hasn't named yet, are placed by id.
  - **The logos and Press Start**: `title`.
  - **The opening and the credits**: `cutscene`.
  - **Mushroom Village, its houses, the setup screens and Mini-Game Island's screens**: `menu`.
  - **Before boot copies the main segment, or starts its first overlay**: no state (`D_800C56D0[0]` must read 0x36, the first board's overlay). The current overlay is BSS and reads 0 (Memory Match) until then, so `omovlhisidx`, which is -1 in `.data` until the first `omOvlCallEx`, gates the read.
- **Party**: On a board and in its calls:
  - the turn, the number of turns and whose turn it is;
  - each player's character, coins, stars and whether they're a CPU (`PlayerIsCPU`: `flags & 1`);
  - the three bonus-star tallies: mini-game coins (`coins_total`), the most coins held (`coins_max`) and Happening spaces.
- **Reference & AI**:
  - **Reference**: the boards and the bonus stars.
  - **Chips**: a strategy chip on a board and a how-to chip in a mini-game.

## Known Gaps

- No map yet (see above).
- Mini-games were seen only in the TAS replay below, not on the PC. Overlay 0x2A has no name: the decomp leaves it as assembly, and the replay showed only a dungeon room with a Bob-omb, a 60-second countdown and a cord across the floor.
- The players' items don't exist in this game. The Koopa and Boo events, the hidden blocks and Mini-Game Island's progress aren't read.
- `player_obj` is cleared only by a board's init (`func_80053020`), so in the first frames of a board overlay, before that runs, the slots may still point at the last board's freed objects. Positions are read only in the board overlays themselves (not in `ovl_35` or the calls), which leaves that window of a frame or two.
- The mini-game instructions (`ovl_6F`) read `menu`: the same overlay serves the Mini-Game House outside a party, and the coming mini-game's id isn't read yet.
- At rest, the game resets each player's facing toward the camera (`func_8004CDA0`), so P1's heading reads 180° except while walking.

## Verification

- `test/mp1.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - **Menus and setup**:
    - The opening (0x61) read `cutscene`.
    - Press Start (0x81) read `title`.
    - Mushroom Village (0x69), the adventure setup (0x6A) and the Options House (0x6E) read `menu`.
  - **The tutorial board** (board 8, the new file's how-to-play with four CPUs):
    - Its intro (0x62) read `cutscene` on `tutorial-board`.
    - Play (0x3E) read `in_stage`.
    - All four players were placed and moved from space to space, with P4's turn marked.
    - Coins changed as they landed: P1 13, P2 7 with a most-held of 9.
- **TAS replay on 2026-12-03** (Senshin_Ichii's "Mini-Game Island", TASVideos 6114S, made on BizHawk 2.2.2, replayed by `gameslate drive tas --emulator bizhawk` on 2.9.1 with the interpreter). It ran to the movie's end (frame 125885). Of 268 snapshots:
  - **Mini-games**: 40 overlays read `in_stage` at their own place, including 0x2A. The screenshots checked agree: Paddle Battle's raft at frame 10500, and 0x2A's dungeon at 63348 and 63648.
  - **Everything else**: Mini-Game Island and the instructions read `menu`, the opening `cutscene` and Press Start `title`. Frame 23, before boot sets an overlay, read no state. Nothing threw.

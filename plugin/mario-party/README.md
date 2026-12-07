---
gameId: mario-party
title: Mario Party
builds:
  - id: CLBE.0
    label: US N64 ROM (sha1 1159bd56…)
    verification: live_route
map:
  status: partial
  assetSource: local_rom
  geometry: vector_surfaces
  layers: single
  controls:
    panZoom: true
    rotate2d: true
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
    exits: true
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
    pointsOfInterest: true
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
- **Asset Extraction (`local_rom`)**: `mp1Extractor` (`plugin/mario-party/assets.ts`) builds a map of each of the eight boards, the tutorial board and Mini-Game Stadium from the player's own US ROM, on their PC. It reads `mainfs` (`DataInit(0x31C7E0)`, 73 directories; the reader in `plugin/hudson-mainfs.ts` is shared with Mario Party 3) and each board's spaces file in directory `0xA` (`0x45`..`0x4D`, and `0x53` for Mini-Game Stadium: the file each board overlay passes to `func_80056A08`, which calls `LoadBoardSpaces(0xA, file)`). Codec-1 files are unpacked by Mario Party 3's clean-room decoder (`plugin/hudson-lz.ts`): Mario Party's own routine (`func_800171EC`, still asm) is Mario Party 3's `HuDecodeLZ` instruction for instruction, but for the addresses of its globals and the ROM-reading helper it calls. That match was checked by comparing the two routines' instructions in the two ROMs, then by every compressed file in the board directory unpacking to its declared size and by the board census below; the original routine wasn't run as a black box (no emulator runs tonight). The decomp has no licence, so only facts were taken from it (the file layout, `enum SpaceTypes`, the ×5 scale, addresses); no code was ported.

## Map

- **Board maps (`partial`)**: one layer a board, drawn from above in the players' own coordinates: `LoadBoardSpaces` multiplies each space record by 5, and `func_8004CB70` copies that into `player_obj->coords`, so the map's world is the one the source reads. Each chain the game walks (`D_800D8110`, the table `GetAbsSpaceIndexFromChainSpaceIndex` reads) is a path with chevrons the way players go. Every space players see is a token coloured by kind (`enum SpaceTypes`: Blue, Red, Mini-Game, Happening, Star, Chance Time, Start, Mushroom, Bowser); invisible spaces are path corners and aren't drawn. Pins: the Start and each space the star can stand on (`starSpaces` in `data.ts`), each shown only while that space is a Star space now (see Star below), with a yellow ring on the drawing. The drawing's bounds take in every space, invisible event spots too, plus the 60 units a waiting player stands off a space, so every place the board puts a player lands on it.
- **Star**: on a board the source streams each space's type as the game holds it now (`BoardSpaceTypeSet` writes `D_800D8108[i].spaceType`, `spaceCnt` records, loaded while `D_800F3290` is 1), and a star pin hides while its space isn't a Star space (`hiddenWhen`). The boards that move the star do it by those types: DK's Jungle Adventure (`func_800F6830`, C) and Wario's, Luigi's and Bowser's boards (the same routine, still asm) set all seven star spaces to Blue, those the star has already visited to type 6 and the current one (`table[GwSystem.starSpaces[chosenStarSpaceIndex]]`) to Star; Eternal Star (`func_800F671C`, C) sets each to Star until it is taken; Yoshi's Tropical Island sets one of spaces 74 and 76 to Star and the other invisible, by `GwCommon.boardWork[5]`. Peach's Birthday Cake and the tutorial board never change a type: their one Star space always shows. The star spaces are ids (`data-licensing.md`), checked against the ROM by `map.test.ts`. DK's board has two star spaces (128, 132) the file doesn't call Star, and Yoshi's two are invisible in the file: the pins before 2026-12-07, taken from the file's types, missed all four.
- **Players**: on a board, P1 from `GwPlayer[0].player_obj->coords` with the heading of its facing vector (`Object.unk_18`), and P2–P4 as dots from their own `player_obj`.
- **Chains that are lists**: three chains in the US ROM aren't paths (DK's Jungle Adventure's boulder spots and Bowser's Magma Mountain's two lists of spaces). Each board names its list chains (`listChains` in `data.ts`), and the build refuses a board where the step rule disagrees: a list's steps jump 1010 units or more, a walked chain's longest is 610, and the line is 750.
- **Where chains lead on** is set by each board's code (forks, merges, the loop's end, and jumps such as Wario's Battle Canyon's cannons), spread over event functions that are still asm, so it isn't read and nothing is guessed: a chain whose last space lies on another walked chain (or earlier on its own) needs nothing more, and every other chain's last space gets a pink ring meaning "the path continues here; where to isn't read". Of the ten boards' chain ends, 13 lie on another chain and 83 are ringed.

## Vitals, Inventory, Missions & Reference

- **Phase & location**: Phase and location come from the overlay id (`src/overlays/ovl_<id>_<Name>`).
  - **The eight boards, Mini-Game Stadium and the tutorial board**: `in_stage`, placed by `GwSystem.curBoardIndex`.
  - **Their calls** (Chance Time, `ovl_35`'s hand-back after a mini-game, Bowser's and each board's visits, the last five turns, results, the board intro): `cutscene`, on the board.
  - **Which call it is**: a `boardEvent` counter, shown in a "Board event" panel (left out when no named call runs) and told to the AI, names the calls the decomp names by their overlay (`ovl_5F_KoopaVisitEternalStar` "Koopa's visit", `ovl_65_UnknownBooStealScene` "Boo's steal", Chance Time, the Bowser visits, Thwomp's toll and so on: `BOARD_EVENT_NAMES` in `data.ts`). Whose turn it is (`curPlayerIndex`, which both Koopa's and Boo's overlays copy for the player they serve) was already read.
  - **The mini-games**: `in_stage`, by name. The two unused overlays and 0x2A, which the decomp hasn't named yet, are placed by id.
  - **The logos and Press Start**: `title`.
  - **The opening and the credits**: `cutscene`.
  - **Mushroom Village, its houses, the setup screens and Mini-Game Island's screens**: `menu`.
  - **Before boot copies the main segment, or starts its first overlay**: no state (`D_800C56D0[0]` must read 0x36, the first board's overlay). The current overlay is BSS and reads 0 (Memory Match) until then, so `omovlhisidx`, which is -1 in `.data` until the first `omOvlCallEx`, gates the read.
- **Mini-Game Island**: on the island's own screens (ovl_71, 72, 77, 78, 7D), the lives and coins its HUD draws (`GwQuest.lifeNum` and `coinNum`, which `func_80055D28` and `func_80055E08` print), as "Mini-Game Island" counters and an AI line.
- **Party**: On a board and in its calls:
  - the turn, the number of turns and whose turn it is;
  - each player's character, coins, stars and whether they're a CPU (`PlayerIsCPU`: `flags & 1`);
  - the three bonus-star tallies: mini-game coins (`coins_total`), the most coins held (`coins_max`) and Happening spaces.
- **Reference & AI**:
  - **Reference**: the boards and the bonus stars.
  - **Chips**: a strategy chip on a board and a how-to chip in a mini-game.

## Limitations

- **Not tracked:** in a board's calls (and the first frames after a mini-game, before the board loads its spaces) the space types aren't streamed, so every star pin shows until the board is back. And between `LoadBoardSpaces` setting its loaded flag and the board's star routine rewriting the types (the rest of the board's init), the types streamed are the file's: DK's board then pins its five file Star spaces, Yoshi's none. Nothing named marks the routine as done.
- **Not shown:** where the star is on Mario's Rainbow Castle: no space there is ever a Star space (the file has none and the board's code sets none); Toad and Bowser swap at the castle top (`ovl_56`, `GwCommon.boardWork[0]`), which isn't read.
- **Not shown:** where a ringed chain end leads (the map's pink rings, see Map): reading it means following each board's event functions, which the decomp still leaves as asm.
- **Not shown:** changes board events make during play aren't drawn (the tokens keep the file's kinds; only the star pins follow the live types). The space record's first word (0x8000 on some of Luigi's Engine Room's spaces) isn't read by anything the decomp names, and isn't used.
- **Not shown:** the hidden blocks aren't read: nothing in the decomp names them (searched 2026-12-07).
- **Not shown:** what Koopa gives and what Boo steals: only the call is named. Koopa's overlay on Eternal Star picks its gift from `GwCommon.boardWork[31]`, which only a decomp comment explains, and Boo's steal is asm. `ovl_60`, a coin gift, has no name. (Players hold no items in this game, so there is nothing to read there.)
- **Not shown:** Mini-Game Island's place on the island and which stages are cleared: `GwQuest.mapNo`, `mgFlag[8]`, `masuPathNo` and `masuNo` are named, but nothing named says what their values mean (`mapNo` read 0 on World 1-1's CLEAR screen; `masuNo` read 0 at all three island frames).
- **Not shown:** one mini-game, overlay 0x2A, has no name and is placed by its id: the decomp leaves it as assembly (still so at its latest commit, 26dca4f, checked 2026-12-07), and the replay showed only a dungeon room with a Bob-omb, a 60-second countdown and a cord across the floor.
- **Not shown:** the coming mini-game on the instructions screen (`ovl_6F`), which reads `menu`: the same overlay serves the Mini-Game House outside a party, and the mini-game's id isn't read yet: the overlay's C names no global for it (26dca4f, 2026-12-07).
- **Can be wrong:** the star read (see Map) is established from the decomp and the ROM's code, not seen: no snapshot or live run has shown a board with a star.
- **Can be wrong:** the mini-games and the island's lives and coins were seen only in the TAS replay below, not on the PC.
- **Can be wrong:** in the first frame or two of a board, the players' positions may come from the last board's freed objects: `player_obj` is cleared only by a board's init (`func_80053020`). Positions are read only in the board overlays themselves (not in `ovl_35` or the calls), which leaves that window.
- **Can be wrong:** P1's arrow points 180° whenever P1 isn't walking: at rest, the game resets each player's facing toward the camera (`func_8004CDA0`).
- **Not supported:** builds other than the US ROM (`CLBE.0`).

## Verification

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- **Maps**: `spaces.test.ts`, `map.test.ts` and `plugin/hudson-mainfs.test.ts` read hand-made files (`spaces.encode.ts`) and a hand-made archive. With `MP1_ROM` set to the player's US ROM (`sha1 1159bd56…`), `map.test.ts` also checks, on 2026-12-05:
  - each board's spaces file is the one its overlay's own call to `func_80056A08` passes;
  - every codec-1 file in directory `0xA` within the decoder's 64 KiB limit unpacks to its declared size with the shared decoder (over the whole archive, all 2253 such files unpack without error; the 26 larger ones, none of them board files, weren't tried);
  - a census over all ten boards: the spare chain table is always empty, the flags word only ever holds 0 or 0x8000, every visible space lies on a walked chain, each board's `listChains` are exactly the chains the step rule drops, and each board's count of chain ends on another chain and of ringed ends is pinned;
  - all ten boards build schema-valid maps, each with its Start (the tutorial board and Mini-Game Stadium have none);
  - **star spaces**: each board's `starSpaces` are the seven-entry table its code sets to Star (DK's `D_800F9900` and Eternal Star's `D_800F8BD0`, named; Wario's 0x800F9820, Luigi's 0x800F9540 and Bowser's 0x800F8878, read by the same asm routine), Yoshi's the two constants its code passes to `BoardSpaceTypeSet` with 0 or 5, and the rest the file's own Star spaces, where the overlay never calls `BoardSpaceTypeSet` (on 2026-12-07);
  - **board spaces**: `LoadBoardSpaces` stores the count to `spaceCnt`, then the records' pointer to 0x800D8108, and stores 0x800F3290 last; `FreeBoardSpaces` clears 0x800F3290 before it loads that pointer to free it (the addresses the source reads, by the two functions' own `lui`-based accesses, on 2026-12-07);
  - **projection**: every stance `func_8004CB70` can give a player, on every space, with the ROM's own `D_800C51C0` offsets for the players waiting, lands on the drawing.
- **Not yet checked live**: a board run on the PC or in RetroArch, to see P1's arrow and the dots on their tokens.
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
  - **Mini-Game Island** (2026-12-07, the five frames still kept, checked by `source.test.ts` with `MP1_SNAPSHOTS` set to their folder): at frame 4600 (ovl_7D, World 1-1's CLEAR screen) the island's lives and coins read 3 and 0, as the screen's ×03 and ×00 show. Paddle Battle (10500) and 0x2A (63348) send no island counters.

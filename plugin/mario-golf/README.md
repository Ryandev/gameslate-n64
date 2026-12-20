---
gameId: mario-golf
title: Mario Golf
builds:
  - id: NMFE.0
    label: US N64 ROM (sha1 c7b9e24f…, the decomp's e2c4e7a9… once padded)
    verification: tas_verified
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
    pointsOfInterest: true
panels:
  vitals: [hole, par, strokes, wind, lie, club, score card]
  inventory:
    items: partial
    equipment: false
    counters: true
    icons: rom
  missions:
    main: false
    side: false
    collectibles: false
  reference: [courses]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Mario Golf

From the matching decomp: the course, the hole, its par and wind, the golfer whose turn it is with
their strokes, lie and club, their score card for the round, and the game mode.

## Builds & Asset Extraction

- **Supported Build (`NMFE.0`)**: the US N64 ROM. Cart dumps are 24 MB (`sha1 c7b9e24f214386c40bf97e924f88055fe6ef8404`, from `gameslate drive sha1` on the local ROM, 2026-12-13); the `monde-lointain/mariogolf64` decomp builds a 32 MB image (`sha1 e2c4e7a9…`), which is the dump padded with 0xFF, checked on 2026-12-04.
  - **Addresses** come from the decomp's link map (`build/mariogolf64.map`, built matching on 2026-12-04) and a clang probe of its headers (`tools/mg64-addresses.json`). `g_Scene`, `g_GameState`, `g_Players`, `g_CourseRecords` and the file-static `f_RingShotHoles` all sit in the main segment, so they never move. `f_RingShotHoles` isn't in the link map: it is `course.c.o`'s .data base plus 0x7B8, straight after `g_CourseRecords`. The GCC-built ELF's symbol table gives the same 0x800C1B28, and the boot snapshots hold the decomp's table there byte for byte. `Player`'s size (0xB8) matches the map's spacing: `g_Players` is followed 4 × 0xB8 later by the next symbol.
  - **Par** is read from the course records the game keeps in RAM (`g_CourseRecords`), and so is Ring Shot's stage-to-hole table (`f_RingShotHoles`). The course names are written from the decomp's enum identifiers, so no game data is copied.
  - **Live map state** (decomp commit e67090f2, rebuilt matching on 2026-12-05): `g_CurrentShot` (0x800FBE48: `heading`, `playerIndex`) and `g_HoleSetup` (0x800BA9D8: `cupPosition`, `nextCupIndex` at 0x2D) are main-segment globals from the link map, their fields from the clang probe (`HoleSetup` is checked at 0x34 bytes). `ChooseHoleConditions` copies the chosen cup slot into `cupPosition`, steps on (wrapping at four) until `AreCupAndTeeSet`, and leaves `nextCupIndex` on the slot after the one it took, so the round's cup is slot `nextCupIndex - 1`. On every title-hole snapshot of both boot runs, `g_HoleSetup.cupPosition` reads (2107392, -270336, 1463296), equals that slot of the title hole's own points file (`ASSET_TITLE_HOLE_POINTS`; `nextCupIndex` reads 1, so slot 0) and lands on the green of the hole's drawn code map, and golfer 1's `ballPosition` sits on its tee ground at the hole's tee (`map.test.ts`, with `MG64_ROM` and `MG64_SNAPSHOTS`).
- **Asset Extraction** (`assets.ts`, the cog's build button, US ROM only): one location per course (`GameState.courseIndex`), one floorplan per hole, built on the player's PC; nothing from the ROM is committed. Each hole is seven consecutive assets in the archive (0xE473F0 to 0x151CD40, `assets.txt`), named by the hole builder's static table `f_HoleAssetIds[9][18]`. That table is in overlay ovl_02, which the ROM holds unpacked, so it is read at its RAM address (`hole_builder.c.o`'s .data + 0x10C = 0x802543AC) less the overlay's RAM start (0x8024D800) plus its ROM start (0x128580), from `build/mariogolf64.map`. All 145 used entries match the decomp's `HOLE_ASSET_IDS`, and the reader refuses an entry whose seven ids aren't in a row. The extractor reads the terrain codes (LZ-packed, `lz_decoder.c`), the triangles (`ReadHoleTriangles`) and the tee and cup points. A cup slot counts as set as the game tests it (x and z both nonzero), and a hole whose set cup follows an unset slot is refused, so "Cup position N" is always slot N; no hole in the ROM has such a gap. Mini-golf holes are shrunk as the loader does it (1/4 in x and y, 1/8 in z, truncated). All 13 courses (217 holes) build in about 3 s on the dev machine.

## Map

- **Status (`partial`)**: each hole is drawn from above from its 256 × 512 terrain-code map (the grid `GetSurface` reads for the lie). That gives fairway, rough, deep and semi rough, green, green edge, tee ground, bunkers, waste areas, bare ground, cart ways and rock, with out of bounds as the lowest layer. On top go the water's flat triangles, waterfalls and mini-golf walls. Pins mark the tee and every cup position the hole has. All of a course's holes share one frame, and each hole is a layer chosen by the hole as the room (`position.roomId`).
- **Orientation**: course x is mirrored on the drawing (+x on the left, z down the page). The mini-golf holes are built in the shapes of their numbers, and only read the right way round so. A main-course texel is `GROUND_TEXEL_SIZE` (16384) course units square. Mini golf spreads the same grid over `MINI_GOLF_GROUND_SIZE`, so its texels are twice as wide as they are long and are read half a texel back (`GetMiniGolfSurface`). The drawing follows both, so the affine stays a plain scale.
- **You**: the ball of the golfer whose turn it is, once the shot is theirs (`g_CurrentShot.playerIndex == currentPlayerIndex`). The heading is the shot's aim: binary angle θ heads along (cos θ, sin θ) in x and z (`StartPlayerShot`), drawn with sign -1 and offset 270°. Until the shot is set up, that golfer shows as a ball dot like the rest.
- **Others**: the other golfers' balls until they're done with the hole (holed out, or put out: `HOLE_STATUS_HOLED_OUT`, `NEWLY_OUT`, `OUT`; any other `Player.holeStatus` throws), labelled "Mario's ball" and so on.
- **Cup**: a hole with more than one cup position pins each as "Cup position N". The `cupPosition` counter names the one the round plays, and the pack's pin rules hide the others. Without the counter (the driving range, outside a round) every pin shows.

## Vitals, Inventory, Missions & Reference

- **Place**: the course (`GameState.courseIndex`): the six main courses, the three rounds each of Luigi's Garden and Peach's Castle mini golf, and the driving range. Outside a round, "the menus".
- **Phase**: `g_Scene`. The round scenes are play, except the title's own hole (`GAME_MODE_TITLE_HOLE`, which `SetUpTitleHole` sets during the Camelot logo) and replays, which read as the title and a cutscene. The boot logos, the opening and the title screen read as the title; the menus and the Game Boy transfer as menus. The editor's debug scenes throw.
- **Vitals & counters**: hole (from 1), its par, the strokes on this hole of the golfer whose turn it is (`GameState.currentPlayerIndex`), the number of golfers, and the cup position the round plays (`cupPosition`, from 1; it drives the map's cup pins and isn't in a panel). The hole is the one the game looks up (`GetCourseRecordIndex`/`GetHoleRecordIndex`). In Ring Shot, `holeIndex` is the stage, so it goes through `f_RingShotHoles` to the course's own hole: stage 2 on Toad Highlands reads as hole 17. The driving range has no hole or par. The round's fields are only read once a round scene is up, because the course select steps `holeIndex` past either end before it wraps it. In a round, a hole or course the tables can't hold (a `holeIndex` before the round's first hole or more than one past its last, a Ring Shot stage or course past its table, or a hole or course record Ring Shot's table maps a stage to past the course records: a hacked save) leaves out the hole, its par, the card, the cup and the map's room, shows the key that is past its table raw in "This hole" ("Hole index" `rawHoleIndex` or "Course index" `rawCourseIndex`; the AI hears "on a hole past the course's tables (hole index #19)"), and keeps the rest (strokes, wind, lie, club) (HACKED-02, decided 2026-12-17). "This hole" lists only the values the state holds, so the driving range shows no hole or par.
- **This hole** (Inventory): hole, par, strokes and "Wind (m)", in metres as the HUD shows it (`g_HoleSetup.conditions.windSpeed` × 3600 / 104857600, `round_hud.c`, worked as it works it: the speed as a u32, the product wrapping at 2^32, so a hacked speed past 2^32 / 3600 or below 0 reads as the HUD draws it, HACKED-01). The loader's wind is a step of 10000 up to 630000 (`hole_loader.c`); Training's pause menu moves it in other steps but clamps it to the same 630000 (`PAUSE_WIND_SPEED_MAX`, `pause_menu.c`), but a hacked wind outside 0 to 630000 is shown as the game holds it (decided 2026-12-17).
- **This shot** (Inventory): the lie (`Player.ballSurface`, named from `enum Surface`: "Rough (deep in the grass)" is `SURFACE_ROUGH_POOR_LIE`, "Teed up" `SURFACE_TEE_UP`) and the club (`g_CurrentShot.clubSlot` → `Player.clubs` → `g_Clubs[].type`, named from `enum ClubType`), the club only once the shot is the golfer's, as the map's heading is. A type past `enum ClubType` is shown by its number ("club #14"); a bag slot or club index past the game's tables is shown raw in its place ("Club slot" `rawClubSlot`, "Club index" `rawClubIndex`; the AI hears "club slot #16 in hand") (HACKED-02). An empty bag slot (`NO_CLUB`, -1) leaves the club out; so does a `nextCupIndex` past the four cup slots, for `cupPosition`.
- **Score card** (Inventory): the golfer's strokes on each hole the round has played (`Player.holes[].strokeCount`, labelled "Hole 1" and so on), "Total strokes" and "To par", over the holes `DrawScoresPage` shows: from the round's first (the 10th on the back nine, `GetFirstHoleIndex`) to the one before this, and this one once the golfer is done with it. Only stroke play, tournaments and speed golf keep one: a match's holes carry handicaps and the skins modes keep skins there. Play keeps a hole on the card to 1 to par × 3 strokes (the stroke limit, `turn.c`) on a par 3 to 5 (mini golf's all 3s), and the strokes to 0 to 99; a hacked card, par or stroke count past those is shown as the game holds it (decided 2026-12-17). At the round's end `HOLE_END` steps the hole past the last (the 19th, or the 10th after a nine) while the round's scene is still up: that reads as the last hole with every hole on the card. The AI is told that a match's, skins', club slots' or Ring Shot's card isn't tracked.
- **Inventory**: the golfer on the tee (`Player.characterIndex`, the "On the tee" grid; it isn't a roster of unlocked golfers), and whether the computer plays them. A character past the golfers (a hacked game) is held raw (`golfer-18`, no slot lights; the AI hears "golfer #18", and a ball reads "golfer #18's ball"), and a `ballSurface` past `enum Surface` is shown as its number for the lie (the AI hears "surface #27"), the rest of the round kept (HACKED-02).
- **Icons**: each golfer's face as the round's HUD shows it, on the "On the tee" grid and the Items tab, built from your US ROM with the hole maps ("Icons (the golfers' faces)").
- **Variants**: the game mode (stroke play, match game, training, get character, tournament, speed golf, ring shot, skins, club slots, replay).
- **Reference & AI**: the courses; the round's facts; a "How do I play this hole?" chip.

## Limitations

- **Not shown:** power shots, putts and the wind's direction aren't read; neither are match play's, skins' and club slots' cards (holes won, skins) or the tournament's leaderboard.
- **Not shown:** the score card is the golfer's whose turn it is, so with several golfers it changes with the turn.
- **Not shown:** Ring Shot's rings and stars, tournament standings and the save's unlocked golfers aren't read. The "On the tee" grid is the golfer on the tee, not a roster of unlocked golfers.
- **Not shown:** Ring Shot's rings, trees, slopes and the hole's height aren't drawn on the map.
- **Not shown:** the map can't be rotated or tilted.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the "How do I play this hole?" chip.
- **Can be wrong:** no Mario Golf movie exists (TASVideos 5998 is a ROM hack), so the only round played is a tournament's first two holes on Toad Highlands, from a blind boot recipe (below). Other modes and courses are tested against synthetic memory only.
    - Morning check: in a stroke-play round, after a hole, the "Score card" box should list that hole's strokes as the game's scorecard does, and "To par" should match the number under the stroke count beside the golfer's face.
- **Can be wrong:** as a golfer finishes a hole, the card counts it (and "To par" moves) a moment before the HUD's own to-par, which waits for the next hole.
- **Can be wrong:** the map was checked in a round only on Toad Highlands' first two holes (below), and the arrow's direction not against the screen.
    - Morning check: on a stroke-play hole, the arrow should point where the aim line goes, the ball should sit where the HUD's overhead map shows it, the map should change when the hole does, and of a hole's cup positions only the one the green's flag stands at should keep its pin.
- **Can be wrong:** water is drawn as the hole's flat triangles over the terrain, not clipped to the ground.
- **Can be wrong:** between turns, until the next golfer's shot is set up, the map has no position (the sdk's position needs a heading, and the game holds none for that golfer yet), so it stays on the layer it last showed: on a new hole, the old hole's layer until the first shot is set up.
- **Not supported:** the editor's debug scenes: they throw.
- **Not supported:** any build but the US ROM (`NMFE.0`).

## Verification

- **A tournament's first two holes, 2026-12-07** (BizHawk 2.9.1, `gameslate drive attract <rom> 16500 --every 120 --steps-file verify/mario-golf-tournament.steps` from an empty save: Plum, Toad Highlands, blind swings every 13 s). Plum hit 12 strokes on the 1st (par 4: the stroke limit put her out at frame 12513) and 3 on the 2nd. Checked against `screen.png` (`source.test.ts`, with `MG64_ROUND_SNAPSHOTS=<snapshot dir>`): at 2760 the tee, 1W, 8 m, no strokes, an empty card; at 5040 3 strokes, 2I, 8 m, rough (the HUD's poorer rough lie); at 10920 10 strokes, deep rough; at 12513 12 strokes, the DEEP ROUGH banner, and the card's 1st reading 12; at 14400 the 2nd, par 3, 9 m, 1 stroke and "+8" under it, the card's total 12 and +8 to par. The clubs' `Club.distance` read 208 and 165, which the HUD shows as 208Y and 165Y (the test commits those two screen readings, not the clubs table). With `MG64_ROM` too (`map.test.ts`), the ball lands on the drawn code its lie names in each of those frames (tee ground, rough, deep rough, and rough on the 2nd), and the round's cup on a drawn green.

- **Blank-movie boot, 2026-12-04** (BizHawk 2.9.1, Mupen64Plus; Start at frame 600): every snapshot from the logos through the title screen and back to the opening read as the title. The title's own hole read as Toad Highlands' 10th, par 4, with one golfer. On every snapshot the course records read par 72 for each of the six main courses and par 3 for all 18 holes of each mini-golf record, which pins `CourseRecord` and `HoleRecord`'s layout and stride. Run the check with `MG64_SNAPSHOTS=<snapshot dir> yarn test`.
- **Hole maps, 2026-12-05**: with the US ROM (`MG64_ROM=<.z64> yarn test`), all 13 courses build, schema-valid. Seen rendered: Toad Highlands' 4th has its pond, Koopa Park its river, and Mario's Star its islands in water. The driving range draws, and the mini-golf holes read as their digits. The projection check runs with both `MG64_ROM` and `MG64_SNAPSHOTS`. The title hole's terrain codes are the 10th's byte for byte. On every title-hole snapshot of both boot runs, the RAM's cup projects onto a drawn green texel and golfer 1's ball onto a drawn tee-ground texel, at the hole's tee. The arrow's direction and the even-odd outlines are pinned by synthetic tests (`map.test.ts`), and the hole reader by a synthetic ROM (`hole.test.ts`).

---
gameId: banjo-kazooie
title: Banjo-Kazooie
builds:
  - id: NBKE.0
    label: US N64 ROM 1.0 (sha1 1fe16320…)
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
    enemies: dots
    npcs: dots
    rivalsOrPlayers: none
  pins:
    exits: true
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
- **Asset Extraction**: `banjo-kazooie/assets.ts` builds the maps from the player's US 1.0 ROM (`.z64`, `.v64` or `.n64`; a file named `.v64` may hold either byte order, and the first word decides) on their PC: 104 places (every map but the cutscene ones and file select), one floorplan each. Nothing derived from the ROM is committed. The maps are read the way the game loads them: the assets segment (its place in the ROM from the build's linker map, `.assets` at 0x5E90, checked as it is read), each map's opaque and translucent models (`sMapModelDescriptions`, copied into `map-models.ts`) and its setup file (asset 0x71C + map id). The probe also takes the model, collision, node-prop and model-prop structs and their sizes (`tools/bk-addresses.json`). The decomp (banjo.decomp/banjo-kazooie) is CC0; the readers follow its `code_B3A80.c`, `mapModel.c`, `gsworld.c`, `gccube.c`, `code_A5BC0.c` and `mlmtx.c` (`THIRD_PARTY_NOTICES.md`).

## Map

- **Geometry & Layers**: Each map's collision (`collision.ts`), from both its models, drawn from above (world x right, z down) in `sPlayerPosition`'s own units. A triangle spanning collision cells is stored once per cell and read once; triangles flagged 0x400000 are left out, since every one of the player's collision filters skips them (`baMarker_8028D694`). Water is the 0x1E0000 flags (`mapModel_getWaterSurfaceY`), drawn only where it faces up: the player's wall and ceiling queries pass through water, so its other faces are left out; two-sided triangles (0x10000) face whichever way is up. A face is floor when its unit normal's y is at least 0.432 (the slope Banjo is snapped to the floor on, `func_8029350C`), a ceiling as far the other way, and a wall between. Floors and water are shaded in four height bands by rank (water blue, under ground at the same height) and drawn low to high, walls drawn as lines, ceilings left out.
- **Model props**: The solid props each map's setup file places are drawn with the map's models, in the same styling. A prop collides when it is a model prop (bit 1 of its flags; actor props are made at run time, so a file holding one is refused, and no US 1.0 setup file holds one: a census of all 104 places' setup files) whose model (prop model `modelId`, asset 0x2D1 + id) has a collision list: the floor, wall and ceiling queries ask each cube's props after the map model (`func_803311D4`, `func_80331638`, `func_803319C0`, through the sources `func_80320B98` asks). Its model is placed as `collisionList_intersectLineGlobal` places it: scaled by `scale`/100, rolled by `roll` × 2°, turned by `yaw` × 2°, then moved to its position (`func_80252C08`); each triangle is then sorted into floor, wall or ceiling as the map's are. On the US 1.0 ROM, 306 of the 414 model props have collision (40 of 46 models). The game tracks no room within a map, so each map is one layer (`single`).
- **Live Entities**: Banjo's position and heading (`yaw_deg`; Banjo walks along (sin θ, cos θ), `__baphysics_update_normal` through `func_80256D0C`, so `headingSign` −1, offset 180).
- **Enemies & NPCs**: In play, the live actor array (`suBaddieActorArray`, `code_9E370.c`: a heap `ActorArray` of `cnt` actors packed from slot 0) as dots, named by actor id (`modelCacheIndex`) from a table in `actors.ts`: 47 enemies (Grublins, Snippets, Tee-hees, Gruntlings, Grille Chompas, Gruntilda in the final fight…) and 39 NPCs (Bottles, Mumbo, the five Jinjos, Brentilda, Gobi, Boggy, Wozza…). Actors marked to despawn (`despawn_flag`, set by `marker_despawn` and freed at the end of the frame) are left out, and so is every id the table doesn't name (collectibles, switches, doors, effects, controllers). Each dot is keyed by the actor's marker (`Actor.marker`, from a pool), which stays with it when `__actor_free` moves the last actor into a freed slot. The array is read only in play, like a seqlock, in five reads: the pointer and header, the `cnt` used slots (0x180 bytes each), then the pointer and header again. A sample is read again, up to three times, when the pointer or header changed under it (`bk_realloc` moving the array, `actorArray_free` at a map exit, a spawn or free changing `cnt`), or when it holds a value no live array can: a count past `max_cnt` or the 0xE0 markers an actor needs (`func_803329AC`), a position that isn't a number, an id past `actor_e`'s last (0x3CB), a marker outside RDRAM, or two slots sharing a marker. The last catches a slot changing under an unchanged header: `__actor_free` copies the last actor into the freed slot before lowering `cnt` and never clears the old slot, which `actor_new` counts before writing it. A slot being written that still looks valid (a stale actor's own id and position with a fresh marker) is not caught. If the array kept moving, enemies and NPCs are left out of that poll (unknown, not none) and a line goes to the plugin log; if at least two samples since the array last moved were all impossible, the poll fails. A pointer outside RDRAM or a header that doesn't read always fails. The array's layout is `offsetof`/`sizeof` from the probe; the id and the despawn flag are bitfields of the word at +0x44, read as `actorArray_findActorFromActorId`'s compiled code reads them (`(w << 8) >> 22`, and `w << 28` tested for sign).
- **Entrance pins**: Every exit the map's setup file places (exits 0x01–0x62) (node props of category 6 whose actor is the exit's, `nodeprop_getExitActorId`), where Banjo arrives, labelled by exit number ("Entrance 1"). Exit 0x65's markers are left out: `player_spawnAtMapExit` returns for it before placing Banjo. An exit marked more than once (exit 91 in Mumbo's Mountain and Gobi's Valley) gets a pin per marker.
- **Way-out pins**: Every warp Banjo can set off, labelled with where it leads ("To Mumbo's Skull"). A warp is a node prop of category 3; when Banjo's marker is inside its box (position ± radius on each axis), `func_80307CA0` (`gccube.c`) calls `sWarpFunctions[actor id]` (`code_AD110.c`). Only nodes for Banjo's marker bit (0) without bit0 are tested (`__codeA5BC0_initPropPointerForCube` parks the others past the ones it tests). `warps.ts` holds the table entry by entry, from what each function does: the map it sends Banjo to (most through `_func_8031CC8C`, `code_956B0.c`), the spot for a warp within one map ("To Treasure Trove Cove (lighthouse top)"), and the state it waits for: a transformation ("as the pumpkin", "as the crocodile", "as the bee"), Nipper beaten, Tanktup's puzzle solved, Sandybutt's pyramid risen. Two warps choose between two maps, and say both: Spiral Mountain's way into the lair (Mumbo's Mountain Lobby, or the lair cutscene the first time) and Dingpot's (the Battlements, or the ending once Gruntilda is beaten with all 100 jiggies). Entries that move nobody (pads, signs, empty functions) get no pin; a node naming a warp past the table or one to the cut test maps is refused. Overlapping boxes of one warp are one doorway, pinned at their nodes' mean; the drawing is framed on these pins too, since a small room's way out often sits just past its walls.

## Vitals, Inventory, Missions & Reference

- **Phase & location**: `sGameState.game_mode`: normal and paused play, the map change (mode 2, and 1, the Start that precedes it) as `loading`, the attract demo and file playback as `menu`, and Bottles' bonus and the picture screens as `cutscene`. In play, `sGsWorldData.map` names the place: every map the decomp's map table lists, with its level (`map_getLevel`), less the test maps the game never loads. The title maps read as `title`, file select as `menu`, and the cutscene level's maps as `cutscene`.
- **Carried**: The HUD's counts (`item_getCount`): notes this visit, eggs, red and gold feathers, Jinjos (the item is a mask with a bit per colour, so it is counted, not read), health and its total, lives, air and Mumbo tokens.
- **Save**: The jiggies (`jiggyscore`), empty honeycomb pieces (`sHoneycombScore`) and Mumbo tokens found (`sMumboTokenScore`), each a bit in byte `(id - 1) / 8` at bit `id & 7`, the game's own indexing; each world's best notes (`sItemscoreNoteScores`, the nine note worlds only); and the moves learned (`learnedAbilities`, less camera control and the first note door). File select loads each file's scores as the cursor passes it (`gameSelect.c`), and the demos play their own, so the save is read only in play.
- **Missions**: All 100 jiggies and 24 honeycomb pieces, one mission each under its level (from the enums' names), and each world's 100 notes.
- **Reference & AI**: How honeycomb pieces add health (5 units plus one per six pieces, up to 8: `func_8034789C`), and chips for the jiggies in this world and for low health.

## Known Gaps

- The map has not been seen live: the drawing and the exits are checked against the ROM and the one live position below only.
- Moving props are drawn where the setup file places them. When a map loads, `func_803515EC` (`code_C9F00.c`) hands the model prop nearest each marker of the actors its table names (`D_803725C0`: one in Tumblar's shed, eight inside Clanker, two in any map, actor 0x13 among them) to moving objects, which collide with the same model wherever they have moved or turned to, and not at all while hidden.
- Actors that collide with their own model (the actor branch of `func_803311D4`) aren't drawn: their model and rotation come from each actor's code and live marker, not the setup file. Sprite props (notes, eggs, feathers) have no collision.
- Actors have been checked against the decomp, a synthetic array and the ROM's setup files only, not live: the actor ids, positions and despawn flag have not been seen in a running game. They show no heading (the actors' yaw convention hasn't been checked against the map). A marker freed by one actor can be taken by the next one spawned, so a dot's id can pass from a dead enemy to a new actor. Only the characters the table names are shown, not collectibles, switches or scenery actors.
- Entrance pins (where Banjo arrives) are still labelled by number; the way-out pins beside them name where each door leads. Exit 0x80, where Sharkfood Island's warp lands in Treasure Trove Cove, is at a position written in the code (`sGameHardcodedExits`, `code_5C870.c`, through `game_getHardcodedExitX`) rather than the setup file, so it has no entrance pin: exit positions are local tier, and that table sits in the compressed game code, which the extractor doesn't unpack. No other warp lands at an exit of 0x80 or above.
- The ways back from a world to the lair (Mumbo's Mountain's to its lobby, `warp_lairEnterMMLobbyFromMMLevel`, and the like) aren't category-3 nodes in any setup file, and Clanker's Cavern has none at all, so those have no way-out pin; how the game sets them off hasn't been traced.
- Inside Clanker, exit 7 has no drawn floor or water under it; where Banjo lands from it hasn't been looked at.
- The save counts (jiggies, honeycomb pieces, Mumbo tokens, notes) were checked against a TAS's played file, below, through seven worlds to Freezeezy Peak: Rusty Bucket Bay and Click Clock Wood weren't reached in sync.
- Jinjos per world, the note doors and puzzles opened (`fileProgressFlag`), Cheato's codes and the Mumbo transformations are not read.
- On the title, file select and in the demos the moves show none learned: the save is unknown there, but an inventory has no "unknown" (the save counters are left out, so they do read as unknown).
- Moves read from a new file were none; the moves Bottles teaches in Spiral Mountain haven't been seen set live.

## Verification

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- `actors.test.ts`: the actor table (each id named once, in one table), and the actor decoder on synthetic arrays: none (a NULL pointer and a count of 0), enemies and NPCs by id and keyed by marker, despawning slots and ids the table doesn't name left out, stale slots past `cnt` not read, the id and despawn bits read with the neighbouring bitfields set, the five reads' sizes; a memory that changes between reads (a spawn; a NaN slot then written; a realloc moving the array; the array freed at a map exit, read as none; a stale copy sharing a marker inside `cnt` under an unchanged header; a header that keeps changing, which leaves the actors out as unknown and logs it while the rest of the poll stands; impossible samples after a move, which throw when two or more follow it); a steady count past `max_cnt` or the marker pool, NaN position, id past `actor_e` or marker of 0 refused, and a pointer outside RDRAM (both ends) or whose header doesn't read; no actors outside play (file select, the title, a cutscene map and a map change read no array, so a bad pointer there is harmless), and actors while paused. Against the US 1.0 ROM, a census of every map's setup file (node props of the actor category) found 79 of the table's 86 ids placed (each Jinjo colour 8 or 9 times); of the other seven, six are spawned by code (the Snacker, the Zubbas, Boggy's second actor, the attack tutorial's three vegetables), and the small bull is declared in `bigbutt.c` but nothing places or spawns it by name.
- `map.test.ts`: the model props: where a vertex lands, row by row (90° yaw, 90° roll, roll before yaw, scale before turning, then the move, and two rows at other angles, all checked against the game's own matrix steps run one by one), which props count (model props, not sprites, whatever the other flag bits; an actor prop refused), each model read once from asset 0x2D1 + id, floor, wall and ceiling decided after turning (a floor rolled 180° is a ceiling, 90° a wall), the model's water and pass-through flags kept, a model without collision passed over, a model past the game's table or a scale of 0 refused, and a synthetic ROM's prop drawn above its map. With `BK_ROM` set, every actor marker the setup files place is checked against the drawn floors: 1957 of them stand on a floor or water (within 2 units) with the map's models alone and 1978 with the props, among them the three markers inside Clanker that set its moving props going, two in Clanker's Cavern and three Mumbo tokens on Click Clock Wood's autumn leaves; a yaw turned the other way stands 1977, angles not doubled 1975, the scale left out 1964. Every change to the transform and to which props count was made once by hand and failed these tests.
- `warps.test.ts`: the warp table's 311 entries, one row per kind (a plain warp, one within a map, each kind of condition, the two that choose, and entries that move nobody), the map and exit of a few by their enums, every destination a place the pack knows, and refusals of an index past the table (and 0x8000, which parked nodes carry) and of the 27 warps to the cut test maps. `map.test.ts`: the warp nodes read from hand-made bytes (another marker's and a parked node left out, the radius kept), and the pins: one per doorway, boxes chained by a third merged, boxes that only touch kept apart, at the nodes' mean, sorted by warp, with the table's labels. With `BK_ROM` set, the 361 warp nodes Banjo sets off in the drawn places make 229 doorway pins in 102 places, each count held per place, each inside its drawing and labelled "To …". Breaking the bit0 or marker filter, the box test (touching counted as overlap), the chained merge, one destination, the pumpkin condition, the table's bounds check or the framing each failed these tests.
- `map.test.ts`: the assets segment, model collision and setup-file readers on hand-made bytes (a synthetic ROM with a full asset table and a DEFLATE-packed model, and each malformed table, model and setup file it refuses), which triangles are kept and what kind each is (the 0.432 floor slope on both sides), the setup stream's held-back byte and its empty lists without an indicator, the drawing's single layer for any room, heading and draw order. Before the flags were trusted, a census of every map's triangles and exits against the ROM settled which flag bits occur, that the cubes section comes first, and the exit actors. With `BK_ROM` set to the US 1.0 ROM, it builds all 104 places schema-valid, checks that Spiral Mountain, Treasure Trove Cove and Clanker's Cavern have water, puts the live Spiral Mountain read below on a drawn floor, and checks every exit the setup files give: each lands inside the drawing over a drawn floor or water (Clanker's insides' exit 7 the named exception), and most stand on it (the rest stand well above or below the nearest drawn surface, mostly drop-ins from above like Mad Monster Mansion's rooms).
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US 1.0 ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - The Nintendo/Rareware title read `title`, the attract demo (mode 7 on Mumbo's Mountain) `menu`, and file select `menu`.
  - A new file's intro (Gruntilda's lair, Banjo's house, Spiral Mountain flybys) read `cutscene` through every map.
  - Spiral Mountain read `in_stage` at (3955, -490, 6484), heading 183°, with the new file's 5 of 5 health, 3 lives, full air and every save count 0.
  - Walking took Banjo into his house (map 0x8C, `sm-banjos-house`), and Start read `paused`.
- **TAS replay on 2026-12-03** (the 100% movie, TASVideos 3260M, made on BizHawk with the Jabo video plugin, replayed by `gameslate drive tas --emulator bizhawk` on 2.9.1 with the interpreter and GLideN64, since 2.x has no Jabo). The copy stayed in sync for about 312,000 of its 431,515 frames, through seven worlds. Of its 339 snapshots, none threw:
  - **Progress**: the counts rose as the run collected them, world by world: 100 notes at 45000 (Mumbo's Mountain), 200 at 75000, 300 at 120000, and so on to 700 at 300000 with Freezeezy Peak's last note and the 75th jiggy. Honeycomb pieces reached 19 and Mumbo tokens 53.
  - **The HUD**: at 54000 the screen showed 24 red feathers and 28 notes, and at 57000 45 notes and 4 lives, as read. At 51000 the HUD showed 14 feathers against 25 read; the count fell 25 → 24 → 12 over the next frames, so the HUD was most likely still rolling.
  - **Loading**: 204 snapshots fell in a map change (`gameMode` 2, `game_changeMap`), where the screen still holds the last frame; they read `loading`, with no place.
  - **Resets**: two snapshots fell on a console reset, with RDRAM all zeros, and read no state.
  - **Where sync was lost**: around frame 312000 Banjo went in and out of Wozza's Cave, his health fell to 1 and he lost a life, then spent the rest of the movie wandering Freezeezy Peak. The counts there stayed at the last synced values.

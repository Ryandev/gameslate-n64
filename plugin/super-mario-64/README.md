---
gameId: super-mario-64
title: Super Mario 64
builds:
  - id: NSME.0
    label: US N64 ROM (sha1 9bef1128…)
    verification: live_route
map:
  status: partial
  assetSource: local_rom
  geometry: vector_surfaces
  layers: per_room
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
    customNotes: false
    wayfinding: false
panels:
  vitals: [wedges, lives, coins, stars, savedStars, act, coinScore]
  inventory:
    items: full
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: true
    collectibles: false
  reference: [star-doors, caps]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Super Mario 64

## Builds & Asset Extraction

- **Supported Build (`NSME.0`)**: US N64 ROM (`sha1 9bef1128…`), the ROM `n64decomp/sm64` rebuilds byte for byte (`make VERSION=us COMPARE=1`). Every address comes from that build's linker map (`build/us/sm64.us.map`) and every offset, size and constant from a clang probe of the decomp's headers (`tools/sm64-addresses.json`; the MarioState offsets agree with the decomp's own `/*0xA8*/` comments). The probe needs `NON_MATCHING` and `AVOID_UB` defined to get past the IDO-only guard; they change macros, not struct layouts.
- **Asset Extraction**: `super-mario-64/assets.ts` builds the maps from the player's US ROM (`.z64`, `.v64` or `.n64`) on their PC: 27 places, one floorplan per area (45 in all). Nothing derived from the ROM is committed. The level table is found the way the game loads it (`level-script.ts`): the intro's `EXIT_AND_EXECUTE` into the scripts segment (0x15), `level_main_scripts_entry`'s jump to `script_exec_level_table`, each level's `EXECUTE` into segment 0x0E, then the level script's `LOAD_MIO0`/`LOAD_RAW` segments and each `AREA`'s `TERRAIN`. The collision data's special objects take a length by their preset's type, from the game's own preset table (`sSpecialObjectPresets`), found in the ROM by its shape (`special-presets.ts`: null start, entries with behaviours in segment 0x13, null end; exactly one match). The decomp (n64decomp/sm64) is CC0; the readers follow its `level_script.c`, `surface_load.c`, `macro_special_objects.c` and `surface_collision.c` (`THIRD_PARTY_NOTICES.md`).

## Map

- **Geometry & Layers**: Each area's static collision (`collision.ts`, as `load_area_terrain` reads it), drawn from above (world x right, z down): floors (unit normal y above 0.01) shaded in four height bands by rank and drawn low to high, so a raised floor is never painted over by lower lava (`SURFACE_BURNING`) or quicksand, which have their own colours, and wall footprints as lines. Water and poison gas come from each area's environment regions (the collision data's `TERRAIN_LOAD_ENVIRONMENT` boxes, read on past the special objects to `TERRAIN_LOAD_END`): a ground floor whose centre is under the water's surface, as the game's own `find_water_level` finds it there (the first water box holding the point, bounds excluded), is drawn as water, and one under the gas's top (`find_poison_gas_level`, Hazy Maze Cave's toxic maze) as gas, in its place in the height order, so islands, bridges and raised paths stay ground. Lava and quicksand keep their own colours under water. Regions no query reads (ids 51 and 52 in Jolly Roger Bay, Hazy Maze Cave and Shifting Sand Land) aren't drawn. The death plane, intangible and camera-boundary surfaces and ceilings are left out. Solid objects are drawn with the area's own surfaces, in the same styles (`objects.ts`): every object the area spawns as it loads (the collision data's special objects, the macro objects, and the level script's `OBJECT`s placed in any act and not marked already killed) whose behaviour script loads a collision model (`LOAD_COLLISION_DATA`) before its loop. Each model is placed as `load_object_collision_model` places it: the object's matrix (`mtxf_rotate_zxy_and_translate`: pitch, yaw and roll, then its position), scaled by the script's `SCALE`, after the script's own moves and turns, its `DROP_TO_FLOOR` (onto the floor `find_floor` finds 200 above it, among the area's own surfaces), and the native inits that move a solid object (Whomp's Fortress's small bomps and sliding platforms turn a quarter back, the platforms 2 units along x; Shifting Sand Land's pyramid walls start 0, 256 or 512 down by their parameter; the rolling logs lie level), each vertex kept as an s16 as the game keeps it. Every other native init a solid object's script calls before its loop is listed as leaving the pose alone (`POSE_NEUTRAL_NATIVES`); an unlisted one, or a pose change inside a repeat, is refused. The macro and special preset tables are the game's own, read from the ROM (the macro table is the 366 entries just before the special one), and every behaviour, collision model and segment is resolved through the segments the level scripts load. One layer per area of each level (`per_room`): the reader reports `roomId` = level × 8 + `gCurrAreaIndex` (`levels.ts`), and each layer lists its one room. The Bowser arenas are layers of their Bowser course's place; the castle's areas are named Ground floor, Upper floors and Basement.
- **Live Entities**: Mario's position (`gMarioStates[0].pos`) and heading (`faceAngle[1]`: Mario moves along (sin θ, cos θ) in x/z, so `headingSign` −1 and offset 180°). Other actors come from `gObjectPool` (240 objects of 0x260 bytes, one read per poll, only in play): each slot with `ACTIVE_FLAG_ACTIVE` set, named by its behaviour script (`actors.ts`: the script's offset in segment 0x13, against the address `sSegmentTable[0x13]` says the segment was loaded at), at `oPosX/Y/Z`, facing `oFaceAngleYaw`, in the room of its own area (`header.gfx.areaIndex`). Enemies (Goombas, Bob-ombs, Koopas, Boos, Bullies, Thwomps, Whomps, Chain Chomp, the bosses and more) and NPCs (Toads, Bob-omb Buddies, MIPS, Hoot, Ukiki, the penguins, Yoshi, Dorrie, the manta ray, and Koopa the Quick, told from a Koopa by `oBhvParams2ndByte`) are listed by name; objects with any other script (coins, stars, platforms, spawners, particles) are left out. The segment base is checked each poll: the object `gMarioObject` points at (a pool slot, or the read throws) must resolve to `bhvMario`. A poll during an in-level area change can miss it (`warp_area` frees Mario's slot, and the new area's objects can take it, before `gMarioObject` moves), so a miss leaves the actors untracked; three misses in a row throw, so a wrong base still fails loud instead of reading as no actors. When the pool can't be read, the state leaves `enemies` and `npcs` out (untracked) and keeps Mario and the save.
- **Pins**: Mario's start in the level (`MARIO_POS` in its script), on the area it names.

## Vitals, Inventory, Missions & Reference

- **Vitals**: Power meter wedges (`health >> 8`, 0..8), lives, coins and stars as Mario holds them, the act being played on a main course, and the file's best coin score there. Stars saved counts the save file's star bits.
- **Location & phase**: The course (`gCurrCourseNum`, 1..24), or inside the castle, the grounds or the courtyard (`gCurrLevelNum`), and the cake ending (`LEVEL_ENDING`, a `cutscene`, checked first because it spawns no Mario). `gMarioObject` is null on the title and file select (every level load runs `clear_objects()` and only levels spawn Mario), which reads as `menu`, as do the title's attract demos (`gCurrDemoInput` set: they play real levels on file 1). The credits flythrough (`gCurrCreditsEntry` set) is a `cutscene`. `sCurrPlayMode` gives `paused`. On the menus no file has been chosen yet, so the stars, save flags and `savedStars` are left out there (untracked, not "none").
- **Missions**: All 120 Power Stars, one mission each under its course, from the save being played (`gSaveBuffer.files[gCurrSaveFileNum - 1][0]`: `courseStars` per course, the castle's five secret stars in bits 24..28 of `flags`). The star names are the game's act names; the bonus courses' stars are named for how they're earned.
- **Inventory**: The Wing, Metal and Vanish Cap switches and the two castle keys (a key counts once its door is unlocked, since the game clears the key flag then). The cap Mario is wearing shows as a flag.
- **Reference & AI**: The star doors and what they open (star counts and flags from `interaction.c`), what each cap does once its switch is pressed, and chips for a hint in the current course and for healing when power is low.

## Known Gaps

- **Map**: water is drawn at the heights the area loads with: Wet-Dry World's switches, the drained moat, Tiny-Huge Island's top and Jolly Roger Bay's chest puzzle move some surfaces later (`gEnvironmentRegions` writes in their behaviours), which the drawing doesn't follow. A floor counts as under water by its centre, so a triangle across a box's edge is all one or the other. Water with no floor under it inside the drawing (open water past the last floor) isn't drawn. Solid objects are drawn where they spawn: moving platforms, Whomps, Thwomps, elevators, the rotating and tilting platforms (Bowser in the Fire Sea's tilting arena floor too) are drawn in their spawn pose, not where they are now. Objects of every act are drawn together (Jolly Roger Bay's act 1 ship and the rest of its acts' objects in one drawing), as are objects a save removes later (the cannon lids once opened, the castle grounds' cannon grate at 120 stars, boxes once broken), and doors are drawn shut, as walls across their doorways. Objects whose behaviour picks its collision model in C (`obj_set_collision_data`: Tick Tock Clock's cogs and treadmills, the seesaws, the octagonal and rotating platforms, the falling Bowser platforms) and objects other objects spawn (the tumbling bridges' planks, Whomp's Fortress's tower platforms, the checkerboard platforms' pairs, the arrow plates on Hazy Maze Cave's controllable platform) aren't drawn. An object that drops to the floor as it spawns (`DROP_TO_FLOOR`: the signposts, Thwomps, Grindels and wooden posts) lands on the area's own floors only: a solid object spawned under it isn't searched, as the game's dynamic floors are. The castle's upper floors (area 2) lie one over another, shaded by height. A poll that lands while the game is spawning into a reused slot (`allocate_object` marks it active before `create_object` writes its script, and the caller places it after) shows the slot's old occupant at the origin for that one poll. Coins, stars and items aren't shown as actors, and an actor whose script isn't in `actors.ts` (Eyerok's body, Bowser's bombs, fish, birds, the camera Lakitu) is left out. Only the castle grounds' start has been checked against a live position; courses still need a live run.
- Collecting a star in play, and the cap timer, the act select and the courses' own states, are not yet checked against a run (the stars were checked through the save, below).
- Cannons (the top bit of each course's star byte) and the lost cap's whereabouts are not read.

## Verification

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`, the object pool included: an empty pool, a freed slot skipped, the last slot read and the one past the pool not, an unknown script left out, Koopa the Quick by its parameter, and the pool read once, in play only. The object offsets (`activeFlags` 0x74, `behavior` 0x20C, `oPosX` 0xA0, `oFaceAngleYaw` 0xD4, `oBhvParams2ndByte` 0x144) and `sizeof(struct Object)` 0x260 come from the probe and match the decomp's own comments; `gObjectPool`'s size in the map (up to `gMacroObjectDefaultParent`) is exactly 240 objects.
- `map.test.ts`: the collision reader (special objects of each preset type, water, gas and an unread region, surfaces after them) and the level-script walk on hand-made bytes, the preset table's shape (one table, the first entry for an id, each malformed table refused), the water and gas queries and each floor's style (in, on the edge of and beside a box, islands, lava under water, the first box winning) (a synthetic ROM laid out as the game loads levels: the level table read by `OP_EQ` only, area 1's collision in a literal-only MIO0 block, area 2 in a sub-script with raw collision, and each malformed script it refuses), the drawing's affine, heading, draw order and each area's layer picked by its room (the castle's areas, Bowser in the Dark World and its arena). `source.test.ts` checks that each mapped level's place is the one the reader reports. With `SM64_ROM` set to the US ROM, it finds the one preset table and reads every area's collision data to its end (a wrong record length would land mid-record), draws water in the castle grounds, Jolly Roger Bay, Dire, Dire Docks and Wet-Dry World and gas in Hazy Maze Cave, builds all 27 places (45 areas, each level's rooms on its own place only), and checks the castle grounds start, which the live run below read exactly: read from the ROM's `MARIO_POS`, it lands on the drawing of the layer its room picks, over a floor triangle at Mario's height.
- `objects.test.ts`: the object transform's rows and vertices at quarter turns and at 45° and 22.5° (each axis truncated toward zero, kept as an s16), pitch, roll, pitch with yaw (the z-x-y order), scale and the f32 sine table's exact zeros; an object collision model read up to `TERRAIN_LOAD_CONTINUE` and each malformed model refused; which behaviour scripts carry collision (a model before the loop, through `CALL`, `RETURN` and a `GOTO` into another script; none for a script that ends or despawns first) and the pose their commands and native inits give; `DROP_TO_FLOOR` probed from 200 above; a pose write the reader can't follow, an unread native, a native or a drop inside a repeat and an unknown pyramid wall position refused once a model is loaded; macro objects (rotation, preset parameter, the respawn flag, the list's ends) and special objects (null presets). `map.test.ts` adds the level script's `OBJECT_WITH_ACTS` (degrees to angle units truncated toward zero; objects outside an area, in no act, with only act bits 6 and 7, or already killed left out), `MACRO_OBJECTS` (one before the first area dropped), the shared segments loaded before the level table (and a load after it refused), the macro preset table before the special one (its behaviour, model and parameter; a table that would start before the ROM or a behaviour outside segment 0x13 refused), `find_floor` over static floors (partition order by first corner, the 78-unit buffer, the intangible re-search and its BBH-crash fallback, camera floors skipped, the level boundary), and a synthetic area whose drawing gains a special, a macro and a placed object's floors. With `SM64_ROM` set, the sine table's 5120 f32s are found in the ROM, and every area's spawned objects without collision (coins, stars, enemies) are counted standing on a drawn floor (one from 100 below to 10 above): 1062 on the areas' own collision, 1090 with the solid objects, pinned exactly (Whomp's Fortress 39 to 40, Lethal Lava Land 85 to 93, Jolly Roger Bay 32 to 38, the Fire Sea's arena 0 to 1); a yaw of the wrong sign, a lost native init or a lost macro rotation each moves the count.
- **Checked on 2026-12-06** against the US ROM (not committed): the environment regions read from every area are exactly the decomp's `COL_WATER_BOX` lists (ids, boxes, heights and order, 21 areas), and `gameslate extract-assets super-mario-64` built all 27 places through the core's sandbox in about 4 s, preset-table scan included.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`): the title and file select read `menu`; file A's start in the castle grounds read `in_stage` at the level script's `MARIO_POS` exactly, with 8 wedges, 4 lives and 0 coins; Start read `paused`. With known bits written into file A's save buffer at file select (BOB all 7, WF 1, CCM 1 and 2, Toad's first star, the Wing Cap switch), the game's own count on entering the file (`numStars`, and the HUD) was 11, and the decoder read the same 11 stars by name, 11 saved, and the Wing Cap switch.
- No TAS covers it yet: TASVideos' only BizHawk `.bk2` (4490M) is for the Japanese ROM, and the US movies are Mupen `.m64`.

---
gameId: diddy-kong-racing
title: Diddy Kong Racing
builds:
  - id: NDYE.1
    label: US N64 ROM 1.1 (sha1 6d96743d…)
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
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: true
    customNotes: false
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [position, lap, bananas, balloons, worldBalloons, ttAmulet, wizpigAmulet]
  inventory:
    items: full
    equipment: false
    counters: true
    icons: rom
  missions:
    main: true
    side: true
    collectibles: true
  reference: [balloon-doors, backstory, story_so_far, people, how_to_play]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Diddy Kong Racing

## Builds & Asset Extraction

- **Supported Build (`NDYE.1`)**: US N64 ROM 1.1 (`sha1 6d96743d46f8c0cd0edb0ec5600b003c89b93755`, from `gameslate drive sha1` on the local ROM, 2026-12-13), the ROM the triage `Diddy-Kong-Racing` decomp rebuilds byte for byte (`make REGION=us VERSION=v80`). Every address comes from that build's linker map (`build/dkr.us.v80.map`), and every offset, size and constant from a clang probe of the decomp's headers (`tools/dkr-addresses.json`, with the build's own `-D` flags; `Settings` is checked at 0x118). The map ids are the decomp's committed `ASSET_LEVEL_*` enum (`include/asset_enums.h`), so no level table is read from the ROM.
- **Asset Extraction**: `diddy-kong-racing/assets.ts` builds the maps from the player's US 1.1 ROM (`.z64`, `.v64` or `.n64`) on their PC: 41 places (every level but the cutscene ones), one floorplan each. Nothing derived from the ROM is committed. The levels are read the way the game loads them: the asset lookup table (found by its shape, since no symbol names it), each level header (by map id) naming its model (`geometry`) and its two object maps (`unkBA` and `collectables`), all DEFLATE-packed, and the object headers and object models the maps' objects name. The decomp (DavidSM64/Diddy-Kong-Racing) is CC0; the readers follow its `asset_loading.c`, `tracks.c`, `objects.c`, `object_models.c` and `object_functions.c` (`THIRD_PARTY_NOTICES.md`).

## Icons

The HUD's and menus' own pictures, decoded from the player's US 1.1 ROM by the `hud-icons` asset
(`hud-icons.ts`): the gold and silver balloons, the banana, the trophy, the key and both amulets.
They head the Items and Missions tabs and go on the balloon, banana, key, trophy and amulet
counters and the key slots. Each is a 2D texture (section 4, table 5); its index is where the
texture the decomp's `tools/dkr_assets_tool_extract.json` names sits, found on a real dump by the
sha1 the config gives for it (commit a5eb080). Textures marked RENDER_LINE_SWAP are stored with
their odd rows' word pairs swapped and are put back as the decomp's tool does.

## Map

- **Geometry & Layers**: Each level's model (`level-model.ts`), drawn from above (world x right, z down) from what a racer touches: ground from batches without `RENDER_NO_COLLISION` and triangles without `TRI_FLAG_80` (what `track_init_collision` builds collision from), and water as `get_wave_properties` counts it (calm or wavy water textures, and `RENDER_WATER` batches, which draw each segment's wave level). Calm water and `RENDER_WATER` batches are kept though most are flagged no-collision, as `get_level_segment_waves` finds them; `SURFACE_WATER_UNK_F` batches are left out, since racer.c only uses them to lower the height racers are held under (`gCurrentCourseHeight`). Faces are sorted by the game's own normal: floor and water (unit normal y above 0.5) are shaded in four height bands by rank (water blue, under ground at the same height) and drawn low to high, walls drawn as lines, ceilings left out. One layer per level (`single`).
- **Solid objects**: The scenery a level builds from objects is drawn with its model, alike (`solid-objects.ts`, `object-model.ts`): the objects a racer collides with (`collision_objectmodel` tests the behaviours `obj_init_property_flags` makes collidable, whose init sets `unk11` to 2): doors and gates, T.T.'s doors, the Boulder Canyon bridge and Whale Bay's whale, logs, trophy cabinets, the lighthouse and rocket signposts, the Wizpig head (`pigheadcolours`), and the hit testers and snowballs (boulders, haystacks, windmill sails, asteroids, pillars, by their headers' names). Each model's collision is every triangle of its batches without `RENDER_NO_COLLISION` (`model_init_collision`), placed by `mtxf_from_transform` from the object's position, size and turn as its init function sets them; an animation node's object (`func_8001F23C`, channel 20) takes the node's position, turn and size (`obj_init_animobject`). Both object maps are read. Faces are sorted by their turned normal, as the level's are.
- **Live Entities**: The racer's position and heading (`gRacersByPort[0]`'s transform; a racer moves along −(sin θ, cos θ), so `headingSign` −1, offset 0), and every rival as a dot.
- **Pins** (`level-things.ts`, `pins.ts`), read from the level's two object maps by each object's behaviour:
  - Player 1's start (the level's setup points, `BHV_SETUP_POINT` objects with racer index 0; a hub's other entrances are its doors, pinned as such).
  - Golden balloons in Central Area: the four lying about, and the one Taj leaves for each challenge once it is won, each gone once its own save bit is set. Two of the four were seen going, their rows on Items ticking with them, as the car took them (Verification). A balloon wanders round the spot its pin marks, by up to about 150 units, and one Taj has just left stands where he stood, not at its pin, until the player comes back.
  - Each world's key, on the track that hides it, by its bit of `Settings.keys`.
  - Eight silver coins on each of the 20 tracks for the first adventure and eight others for Adventure Two, the set being played shown, all ticked by the track's `RACE_CLEARED_SILVER_COINS`.
  - Doors to the tracks (ticked by the win and the silver coins), T.T.'s arenas and the bosses (the amulet pieces, ticked by the arena's win and the boss's second), trophy cabinets (ticked by gold), and the ways between the hubs. What opens a door is the balloon count of the door object in front of it. The lighthouse's way works once `CUTSCENE_LIGHTHOUSE_ROCKET` is set, and shows then.
  - Taj where he starts; and bananas, in a category that starts off.

## Vitals, Inventory, Missions & Reference

- **Phase & location**: `gGameMode` gives the boot logos (`title`), the menus (`menu`, which includes the title's attract races, loaded by `load_level_for_menu`) and a level. Two menus are films: the new adventure's opening (`MENU_NEWGAME_CINEMATIC`) and the credits (`MENU_CREDITS`) read as `cutscene`, told apart by `gCurrentMenuId`. In a level, `gMapId` names the place (all 65 level headers: hubs, races, arenas, boss races, and the cutscene levels, which read as `cutscene`, loading or not). `gIsLoading` gives `loading` and `gIsPaused` gives `paused`. Right after boot allocates the settings, `gGameMode` still reads `GAMEMODE_INGAME` on map 0 (BSS zeros) until `thread3_main` sets the intro, so a level that isn't a scene and has no player racer reads as no state.
- **Race**: The lap (`Object_Racer.lap + 1`, as the HUD shows it) and place (`racePosition`) in races and boss races, and bananas everywhere. The rivals are `gRacersByPort[1..gNumRacers)`, labelled by character, by the boss in a boss race, or as Taj on his carpet (he races as the player's character). The list is read only in a loaded level: `spawn_racers` sets the count before it fills the list, so a half-filled list is no state yet.
- **Adventure**: From `gSettingsPtr`, only in an adventure's level: Tracks mode merges every save into the settings (`menu.c`), and on the menus no file is chosen yet, so the save is left out (untracked, not "none") there, and Tracks mode shows as a flag. It reads the balloons (`balloonsPtr[0]` in all, and this world's), the keys, the amulet pieces, each world's trophy place, and whether the adventure is Adventure Two.
- **Missions**: Each of the 20 tracks' win and silver-coin challenge (`courseFlagsPtr` by map id); each door world's boss, rematch and key; the trophy race in all five worlds past Central Area (Future Fun Land's included); both Wizpig races; and Taj's three challenges.
- **Checklists** (`checklists.ts`): Balloons opens all 47 (Central Area's four and the one Taj leaves for each challenge, then each track's win and silver coins); Balloons here, the eight of the world being driven in; T.T. amulet, the four arenas; Wizpig amulet, the four bosses' second races. A row reads the bit the game sets as it adds to the count: `courseFlagsPtr`'s `RACE_CLEARED` and `RACE_CLEARED_SILVER_COINS`, bit 16 + `balloonID` of Central Area's flags, the arenas' `RACE_CLEARED`, and the bosses' rematch bits. A finished file's 47 balloons tick all 47 rows (Verification).
- **Reference & AI**: The balloon doors, each titled by the race it opens with what it takes on the Needs line, and chips for a tip on the track being raced and for the balloons left in this world.
- **Ref manual** (`manual.ts`, `manual-text.ts`): after the balloon doors, a Backstory, The Story So Far, Characters and How to Play (the controller, the three vehicles, the balloon colours, bananas, zippers, the adventure's doors, bosses, silver coins and trophy races, the keys and T.T.'s four arenas, saving), in our own words. The story's first part shows from the start; each world with a key then has a part once its boss has lost the first race and one once it has lost the rematch, then Wizpig's door, Wizpig's first race and Future Fun Land. Each part opens on the whole chain the game asks for before it, from the save bits the pack already reads (the world's four wins and boss bit; its silver coins and rematch bit; every rematch and the four Wizpig amulet pieces; Wizpig's first race; gold in the four trophy races and a Future Fun Land race won), so a misread bit can only hold a part back. The four worlds' parts stand alone, as the worlds can be played in any order, and nothing tells how the game ends. The characters are the booklet's cast, all named from the start.

## Limitations

- **Not tracked:** on the menus and in Tracks mode the save (balloons, keys, amulet pieces, trophies, missions) isn't read: Tracks mode merges every save into the settings (`menu.c`) and on the menus no file is chosen yet, so it is left out (untracked, not "none") there, and the key slots read "Not tracked".
- **Not shown:** objectives have no pins (the frontmatter's `objectives: false`), and nothing marks a door's lock as open or shut: its pin says how many balloons it takes.
- **Not shown:** the silver coins and bananas picked up in the current race: a track's eight coin pins tick together, once its silver coin challenge is won, and stand on the Map before the challenge is open (each says when the coins are out).
- **Not shown:** lap and race times, the vehicle, and T.T.'s time trial ghosts aren't read.
- **Not shown:** Adventure One and Adventure Two aren't told apart in Missions (the second run's silver coins and harder rivals): the flag is read but not used.
- **Not shown:** Bluey's two races and Darkwater Beach have no start pin: they have no setup points for player 1 in their first object map.
- **Not shown:** the map is flat, seen from above (no 3D tilt), and items have no icons.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Not shown:** Smokey's two races' object maps hold a golden balloon each, which no pin or checklist row shows: the game's 47 don't count them. Taking one, if it can be reached, would raise the count with no row to tick.
- **Not shown:** the checklists' rows read "?" until Spoilers is raised: they have no rule for when to show (gameslate#256).
- **Not shown:** the Ref's story stops before the last race: what happens there and after is told nowhere. The T.T. amulet, Taj's challenges and the keys open no part of the story.
- **Can be wrong:** the map has been seen live only in the title's attract races, which read as `menu`, so the app showed no position there, and in Central Area, where the car stood by two balloons' pins (Verification). The solid objects (Boulder Canyon's bridge and logs, Dino Domain's doors) haven't been crossed live: the attract races never drove over them.
- **Can be wrong:** a mirrored race (Adventure Two, the mirror code) is shown on the course as built, as Mario Kart 64 does: the screen is mirrored, the map isn't.
- **Can be wrong:** objects that move are drawn where they spawn: doors closed (they swing or rise once their balloons are in), the bridge down, the whale and logs at rest, and the rolling and flying hazards (snowballs, boulders, haystacks, asteroids, pillars, windmill sails) at the start of their path.
- **Can be wrong:** objects whose model follows the save are drawn as on a new file: the Wizpig head with no amulet pieces, the rocket signpost with no gold trophies, Adventure One's level doors, each door's model as placed (a door's model changes as its races are won). The lighthouse signpost is drawn though it goes once its cutscene has played.
- **Can be wrong:** a coin or banana in the air, for the plane, is pinned over the ground below it with no height given.
- **Can be wrong:** of the pins, only two of Central Area's balloons have been met in a running game. The rest are placed from the ROM and checked to stand on drawn ground, and tick by the save bits the decomp names.
- **Can be wrong:** Smokey's two races start him in the air, above nothing drawn.
- **Can be wrong:** Central Area's map takes in the sea around the island, so the hub itself is small in the frame.
- **Can be wrong:** of the adventure's save bits, a finished file and two of Central Area's balloons being taken have been checked in a running game (Verification). On a file part way through, which race, key, trophy or boss sets which bit rests on the decomp's code.
- **Can be wrong:** the Ref's story parts open on those same save bits, so until a file part way through proves them a part may stay back after its race is won (never open early: each waits for the whole chain before it).
- **Can be wrong:** the code that gives a free balloon (`menu.c`) adds to the count with no balloon behind it, so the count can then stand above the ticked rows.
- **Not supported:** any build but the US 1.1 ROM (`NDYE.1`).

## Verification

- **Golden balloons taken, 2026-12-23** (`balloon-runs.test.ts` with `DKR_ROM` and `DKR_BALLOON_SNAPSHOTS`; BizHawk 2.9.1, the US 1.1 ROM). A finished file a player shared online, loaded by `verify/diddy-kong-racing-load-save.steps`, read 47 balloons as the game's counter showed, with all 47 rows ticked, four keys, five gold trophies and both amulets whole (read by hand; the test holds the run that follows). Central Area's four balloon bits were then cleared before it loaded, so its balloons stood there again at 43, and the car was put beside two of them by writing its position. The game did the rest: each ticked its one row and turned its one pin, and the counter on screen went to 44, then 45. In every snapshot the rows ticked are as many as the count.
- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- `objects.test.ts`: the object matrix (a quarter turn about each axis, an eighth of yaw with scale, and three non-quarter turns about all three axes against the elementary rotations multiplied out), object model collision (batches kept and refused), each collidable behaviour's model, turn and size from its entry, an animation node's spawn, and the refusals (a log's model past its list, a sprite that collides, more than the 20 collision slots, a node that waits on a cutscene or other nodes). With `DKR_ROM` set: exact triangle counts drawn without objects (56442) and with them (60428), the objects and their floor, wall and ceiling triangles in each of the 21 places that have any, and the halves of all 19 double doors meeting when closed (a turn the wrong way, the wrong angle unit or the wrong size opens gaps of up to 600 units).
- `pins.test.ts`: every kind of object read from hand-made entries, which door an exit takes its count from, and each pin's state on a save that has it, hasn't it, or can't say. With `DKR_ROM` set, every pin found in all 41 places stands over a drawn floor or water triangle with an id of its own, each track holds eight coins for each adventure, each key is on a track of its own world, and each hub leads to all its tracks and its arena.
- `checklists.test.ts`: each count opens a list as long as it goes to, a row ticks on its own bit and no other, Balloons here lists only the world being driven in, and every row is not tracked where the save isn't read. With `DKR_ROM` set, `map.test.ts` checks Central Area's balloon ids, and which are Taj's, against the ROM's object maps.
- `map.test.ts`: the asset table, level model and object map readers on hand-made bytes (a synthetic ROM with a full lookup table, 65 level headers and DEFLATE-packed items, and each malformed table it refuses), which batches are kept and which are water, the drawing's affine, heading, and draw order (low to high, water under ground at the same height, runs of one colour merged). With `DKR_ROM` set to the US 1.1 ROM, it builds all 41 places schema-valid, checks that the lakes have water, and checks every player-1 start the ROM's object maps give: each lands inside the drawing, and just above a drawn floor or water triangle (Smokey's two airborne starts named as the exceptions).
- **Attract races on the gaming PC, 2026-12-06** (ChimeraOS, RetroArch 1.20.0 + mupen64plus-next, the US 1.1 ROM, launched through the Steam shortcut, no input sent): the daemon read the title and all six attract races as `menu`. Every racer in `gRacersByPort` (the transform's position at +0xC, read with `READ_CORE_RAM` every 0.4 to 1.2 s, with `gMapId` for the place) was projected onto the map `extract-assets` built on the PC. On Greenwood Village, Frosty Village, Hot Top Volcano, Jungle Falls, Boulder Canyon and Ancient Lake, racer 0's first position on the grid was the drawn player-1 start pin to within 9 units (0 on four tracks), with the other five racers lined up 90 to 460 units behind it. 136 of racer 0's 138 samples and 678 of the rivals' 684 landed inside a drawn ground or water triangle (one more 9 units outside an edge on Hot Top Volcano). The rest were the first sample after a track change, when `gMapId` already named the new track but the racers were still the old track's objects, or one just spawned at the origin: a moment of the attract mode's change of track.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US 1.1 ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - The title, its attract race on Greenwood Village, character, game and file select all read `menu`.
  - A new adventure's opening film read `menu` before `gCurrentMenuId` was read (now `cutscene`).
  - The new file's Central Area read `in_stage` with the racer's position and heading, every save counter 0. Driving moved the position, and Start read `paused`.
  - A Tracks race on Ancient Lake read `in_stage`, lap 1, place 8 (still on the grid), seven rivals by character (Pipsy, Banjo, Bumper, Krunch, Conker, Timber, Tiptup) moving round the track, `tracksMode`, and bananas going from 0 to 1.

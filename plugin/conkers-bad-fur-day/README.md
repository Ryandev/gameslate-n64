---
gameId: conkers-bad-fur-day
title: Conker's Bad Fur Day
builds:
  - id: NFUE.0
    label: US N64 ROM (sha1 4cbadd3c…)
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
    collectiblesOrItems: true
    objectives: true
    autoHideCollected: false
    customNotes: false
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [health, tails, cash, chaptersReached, scenesReached]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: true
  reference: [chapters, backstory, story_so_far, people, how_to_play]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Conker's Bad Fur Day

## Builds & Asset Extraction

- **Supported Build (`NFUE.0`)**: US N64 ROM (`sha1 4cbadd3c4e0729dec46af64ad018050eada4f47a`, from `gameslate drive sha1` on the local ROM, 2026-12-13), the ROM the sholdee/conker-decomp decompilation rebuilds byte for byte.
  - **Addresses** come from its `symbol_addrs.us.txt`.
  - **Offsets, sizes and the 69 level ids** come from a clang probe of its headers with `-DVERSION=VERSION_US` (`tools/conker-addresses.json`). The US `Actor` is 0x32C bytes: it gained `ceilingY` over the debug build.
  - **Level names** are Rare's own (`enum LevelId`, taken from the debug build's level table), written as a player would say them.
- **Asset Extraction**: maps, built on the player's PC from their US ROM (`assets.ts`). Another region's ROM gets a note, not a map. Nothing from the ROM is committed.
  - **The asset table** (`rom-table.ts`): the tree of offset tables `rom_loadPathTable` walks from the US root at 0xAB1950, each file packed as rzip (a size word, then DEFLATE). An entry of size 0 is a missing file: its offset is the next entry's, so it's never followed.

## Map

- **Partial**: one map for each of the 53 levels the ROM has level models for (the story's, the multiplayer and the test levels), drawn from above (x right, z down). Conker's position (`movement_obj[0]`) and facing (`Actor.langle`) are placed on it.
  - **Geometry** (`collision.ts`): the triangles Conker collides with, as `level_buildCollisionTris` builds them: every triangle of level display list 0 (with its material word) and of list 3 (invisible collision), walked as `collision_addDlTris` reads `G_VTX`, `G_TRI1`, `G_TRI2` and Conker's `G_TRI4`. Unknown layouts throw rather than draw.
  - **Floors**: faces up (`collision_isHitFacingUp`), in four height bands by rank, low to high. Ceilings are left out.
  - **Hazards**: floors of surface type 0xE (`collision_getSurfaceType`) are red: standing on one hits Conker (`actor_hitScripted`) and he dies there.
  - **Water** (`water.ts`, `under-water.ts`): blue, under the ground and hazards of its height band. The floor probe gives Conker a water height (`collision_findFloorCore`), and he swims more than 60 units under it. A floor is drawn as water where standing on it gives a water height at or over it:
    - **Water props**: objects whose `object_status & 0x60` is 0x40 or 0x60 (bank 0x0B's list, and bank 0x0C entry 2's). Their highest surface under the nearest ceiling counts. Their own surfaces are drawn too, at their heights, scaled and placed as the game places them.
    - **Water zones**: `ZONE_TYPE_CHAR_FLAGS` zones with subTypeData 2 (bank 0x0C entry 5) hold the water at the top of their shape (y + ySize) for whoever is inside, tested as `zone_isOutside` tests it (cylinder, sphere or box, turned and tilted); where zones overlap, the last in the file wins. A zone is a volume, not a surface, so only the floors inside it are drawn as water.
    - **The mesh's surface type 8**: a type 8 ceiling as the nearest ceiling over a floor puts it under water. A type 8 floor with no water prop over it holds the water at the floor itself.
    - Each floor is probed from its middle.
    - **Later water** (`later-water.ts`, category `later-water`): a water prop or zone that is off when the level loads (`inactive`) is drawn paler, in its lasting on state, where the floor isn't water already. A level load runs the DONE entry of each task already done (`script_getTask` loads it without START, `script_runTasks` runs only DONE, on a zeroed BSS); the extractor runs each task's scripts abstractly (`task-scripts.ts`) and takes the task whose DONE entry turns the water on (`OBJECT_CMD_ACTIVATE` by the object's `unique_id`, `ZONE_CMD_ENABLE` by the zone's index) on every path, at the place that entry moves it to (`OBJECT_CMD_SET_POSITION`, keeping a coordinate of `0x7FFFFFFF`; `ZONE_CMD_SET_POSITION`). A `Water, later` pin stands at the middle of each task's water, at its top; it reads done once the task is, when the water is on as the level loads. US census: the bull paddock (task 0x84), the barn arena's flood (0x44, moved up), the tank tunnel (0x9C, moved up) and the poo cabin (0x78, 4 props and 7 zones).
  - **Objects** (`objects.ts`): the solid objects' triangles, collision map 2 of `level_buildCollisionTris`: doors, lifts, bridges and the level's other props, drawn with the mesh as floors, hazards and walls.
    - **Which**: objects of both lists whose `object_status & 0x60` is 0 and that aren't `inactive` (the probe skips those until a script turns them on). Status 0x20 isn't in map 2; 0x40 and 0x60 are the water props above.
    - **Model**: display list 1 or 2 is level model `modelId` of bank 0x04's file; 0 is object model `modelId` of bank 0x03. A grouped object with display list 0 takes its status from `gGroupedObjectDefaults`, read from the game's data segment in the player's ROM (the rzip at `game_us_rzip_ROM_START` + its first word, unpacked to `gLevelAssetLists`; its size is checked against the segment's).
    - **Material**: the model's material word for each triangle from the first (no header skipped, as `collision_findFloorCore` indexes it), or the object's own; object model 0x71 is a hazard (0xE).
    - **Place**: scaled, turned by its x, y and z angles (`collision_transformPropTris`, hand-written: the pitch and roll, then the yaw), then moved. Objects with per-frame vertices are placed by `gfx_getObjectModelMtx`, which multiplies out to the same matrix.
  - **Walls**: wall pushes are hand-written assembly this doesn't read, so which faces are drawn as wall lines is a drawing choice: faces within 60° of upright.
  - **One layer a level**: the game tells no rooms apart inside a level.
  - **Heading**: Conker moves along (cos θ, −sin θ) in x/z for his angle θ (`actor_splitVelocity`), so the arrow points 90° − θ from up.
  - **Enemies and NPCs** (`actors.ts`): dots for the other actors, read live from `movement_obj`, the game's fixed array of 26 `Actor`s (`extern Actor movement_obj[26]`; the linker puts `gActorFrameCount` and `gCurrentActor` right after it), in one 21 KB read while Conker is placed in a level, never in menus, loading or cutscene levels. Only the first 25 slots count: every game loop stops there, and the last slot is `actor_alloc`'s overflow, written when the array is full and never updated or removed.
    - **Which**: used slots (`type` not `ACTOR_TYPE_NONE`) whose model (`character_type`, `enum CharacterType`) is in the pack's tables: 42 enemy models (wasps, Tediz, weasels, Uga Buga cavemen, imps, bats, raptors, zombies, dung beetles, the fish bomb and the bosses) and 30 NPC models (the bees, the cogs, the rock people, Franky, Marvin, Berri, Gregg, the squirrel soldiers, the villagers and others), split by their part in the story. Where the code shows it, the split follows the code: dung beetles are attackers in `actor_applyHit`, the fish bomb aims at Conker when it spots him (`actor_updateChaseAi`), and the villagers are what the flying Conker hunts (`player_updateFlying`). Props, crates, cash, weapons and vehicles are left out.
    - **Left out as well**: players (`playernumber` set; Conker is the position); actors dying or on their way out (fading out, held for a death effect, removed at an animation's end, frozen until removal, spinning down, gone over an edge, sinking away), so an enemy cut in two (`effect_killAndSplitActor`) shows as no dot; attached actors (`attach_char` set: a parent's parts, weapon props, carried actors, and actors a level script links to an object); and a mount while ridden (`ACTOR_TYPE_MOUNT` with `lifting` of 100 or more, which `actor_seatRider` sets to the rider's slot + 100), so the bull Conker rides shows no dot under him. An unridden bull is an enemy.
    - **Ids**: the slot and the spawn record (`listpos`). An actor keeps its slot for life (`actor_alloc` takes a free slot, `actor_remove` clears it in place; only `actor_swapSlots` moves one, and only players), and the record tells apart a slot's later occupants.
    - **Torn reads**: `collision_spawnObject` clears the slot, then sets `type` and the position, and only then the model; `collision_createChildObject` sets `attach_char` before the model; a split's copy has a dying type from the start; a removal clears from `type` up. So a poll caught in those sees no model, a left-out slot or a free slot rather than a named dot where the actor never was; code that writes an actor in another order could still show one for a poll. A sample with an impossible value (a model past the 187 of `gModelDefs`, a position that is no number) is read again, up to 3 times; then the actors are unknown for that poll (logged, lists left out), and after 3 such polls in a row the read throws. A poll that reads no actors (a menu, a load) ends the run.
    - **Facing**: `Actor.langle`, as Conker's.
  - **Cash** (category `cash`): a pin for each spot where the level's spawn table (bank 0x0E, `level_loadSpawnTable`) stands a cash record (`MODEL_MONEY` or `MODEL_MONEY_ALTERNATE`), labelled with how many stand there (`Cash ×3`). The pin says whether the record is out from the start: one whose `removed` is 1 the game doesn't spawn as the level loads (`collision_trySpawnRecord`) until a task's script brings it out. Every US record is (the census). The multiplayer Heist's money bag isn't cash and isn't pinned.
    - **Taken** (`cash.ts`): a spot is taken once every task whose script brings out its records is done (the save's task bits, `gTaskDoneBits`). A task runs its START, INIT and RUN entries only while its bit is clear (`script_getTask`, `script_runTasks`), so the game never brings those wads out again. The bit proves the pickup only where the task pays the cash itself (`ACTOR_CMD_ADD_SCORE`, the end arena's `SET_SCORE`) and sets its own bit (`TASK_CMD_SET_DONE`) in its running entries: a spot one of whose tasks doesn't has no taken state. The bit is the save's, so it lasts, not just one visit; a wad taken this visit reads taken once its task sets the bit. Without a save slot in play the bits aren't sent, so the pins read not tracked.
    - **Which task** (the ROM-gated test, `task-scripts.ts`): the tasks each level loads (`gLevelTaskIds`, its settings in bank 0x15) and the records their scripts bring out with `start` (`script_spawnActor`, by the record's `unique_id`), found by running each script abstractly in that level. The table of ids is committed (levels, record indexes, task ids) and checked against the ROM. 36 of the 55 records are brought out by a task; no task script of its level names any of the other 19 (a cutscene or a character's animation brings them out: `event_respawnObject`, the cutscene tracks). Two of the 36 come from tasks that don't pay (the barn's 0x40-0x42, the lava race's 0x82/0x83). That leaves 34 records at 32 of the 49 spots with a taken state; the other spots say they have none. A task whose run the trace couldn't follow all of is refused (`spawnedRecords`), not read; the US ROM's cut entries are four multiplayer RUN entries past the step cap.
  - **Context pads** (category `context-pads`): a pin for each `ZONE_TYPE_CONTEXT` zone, at its base: standing in one gives Conker's B button its context (`zone_updateActor`, `text_queueObjectText`). Most are off when the level loads (`inactive` 1, which `zone_isOutside` skips) until a task's script turns them on; the pin says which.
  - **Scene starts** (category `scene-starts`, off by default): an objective pin at each spawn point where the Chapters menu starts a scene (`gTaskManifest`'s packed spawn point, `save_startListSelection`), labelled with the chapter and scene numbers that start there (`Scene start: The training area, scenes 1, 2`). It reads reached once the menu lists every scene there: the bit of the task each scene's resource entry names, as the Missions steps read. A scene whose index is past the level's points is refused (the game would start it at the first, `player_getSpawnPoint`; no US scene does).
  - **Entrances**: a pin for each spawn point (bank 0x0C, entry 6), where `player_getSpawnPoint` puts Conker as he arrives. Every mapped level has the file. Without one the game would use the first record of a spawn block every level shares, which says nothing about the level, so such a level is refused rather than drawn without entrances.
- **Ground by height** (`map.ts`, `plugin/shaded-surfaces.ts`): the app shades the floors by their height relative to Conker, whose own height is always the same mid grey: higher ground lighter, lower darker, no further change past 2000 units. His height is taken as the feet's: 305 of the 411 spawn points the game puts him at stand within a unit of a drawn floor. Where grounds lie over each other, the one nearer his height shows. Slopes too steep to stand on are shaded as ground, upright walls are lines where they stand at his height, and water blue and hazards red covers the ground under it, cut along the waterline where a water prop's surface makes it, whole triangles in a water zone (a hazard shows over water). A device that can't shade draws the height bands, as before.

## Vitals, Inventory, Missions & Reference

- **Phase & location**: by `level`.
  - **`gFrontEndState`**, the front end's mode: only 0 is play.
    - The credits (8, 9) read `cutscene`.
    - The startup scene (11) reads `title`.
    - Every other mode reads `menu`: the demo, the menu pages, the end screen, a mode's intro, the results and the fades.
    - A mode past the 12 handlers throws.
  - **The front-end levels**: `menu`.
  - **The cutscene levels**, and any level while `gCutsceneStates[0]` plays a cutscene: `cutscene`.
  - **A level change** (`gLevelChangeRequest`, set from the request until `game_loadLevel` has run): `loading`.
  - **`gPaused`**: `paused`.
  - **Multiplayer maps**: variant `multiplayer`.
  - **Before boot's first match**: no state. BSS reads level 0 (the bull paddock), so `gMatchState.playerMask`, which `player_initMatch` sets, gates the read. A later level change also clears the mask (`player_clearMatch`) before the next match sets it. While a request other than boot's (5) is pending, that reads `loading`.
- **Conker**: in play (`gFrontEndState` 0):
  - **Chocolate**: `Actor.energy`, as the HUD's `playeroverlay` draws it.
  - **Tails**: as the HUD draws them, up to 99. On the single-player HUD that's the stored lives less the one in use. The multiplayer overlay (`gIsMultiplayer`) draws them as stored.
  - **Cash**: as `hud_drawSinglePlayerHud` draws it on the pause screen. It draws cash only above 0 (`hasValue`): at 0 or below no cash is sent, as in multiplayer, where the score is kills and points.
    - The stored score, with 0x7D00 as 1000000.
    - **The lava race**: while task 0x82 is done and 0x83 isn't, the score scaled by task 0x83's thirds (its BSS's `unk64`, found in the task working set as `script_getTaskBss` finds it), and none while that task isn't loaded or its scale is 0 (a scale of 3 or more leaves it whole).
    - **A cutscene** (`gCutsceneStates[0]` 1) with `gCutsceneCashOffset` set: none for an offset of 0, 1000000 for 0x7D00, otherwise the cash less the offset.
- **The save's progress** (`progress.ts`, `chapters.ts`): the task bits, `gTaskDoneBits`' 0x1B bytes, streamed as the `tasks` flag set.
  - **Whose**: only with a save slot in use (`gCurrentSaveSlot` 0-2) and in play (`gFrontEndState` 0), loads and cutscenes included. A game from the Chapters menu has no slot and marks its scene's tasks done (`save_startListSelection`), and in the menus the bits are the best file the EEPROM scan found (`save_readFile`): neither is sent, so the missions read as unknown there.
  - **The pointer moves**: `script_reallocTaskDoneBits` copies the array to a new heap block now and then, so the pointer is read on each side of the bytes and a moved array is read again (3 tries, then a throw).
  - **Missions**: a main mission per chapter, in the Chapters menu's order, its Where line the levels its scenes start in (the chapter's own level first), with a step per scene (62 in all), "Reach scene N". A scene is done when the menu would list it: the bit of the one task its resource entry names (`script_areResourceDepsLoaded`). The bank job's last scene is also listed by a seen text (`gSeenTextBits[8] & 0x20`, which `save_readFile` turns into `D_800BE3DE`), streamed as the `seenText` flag set: a finished file has that bit and not the task's. A chapter is done when all its scenes are listed. Where a scene starts is its level in `gTaskManifest`; the map's Scene starts pins say which scenes start where. The menu's own scene names are game text and stay out. A chapter's mission is held back as its Reference entries are (below), so its title doesn't name a chapter the save hasn't reached.
  - **Counters**: chapters reached (the menu lists a chapter with a listed scene, and always the first) and scenes reached.
  - **Checklists** (`checklists.ts`): Chapters reached opens the nine chapters, and Scenes reached the 62 scenes under their chapters' titles, each with the level it starts in, ticked as the counters count them. A chapter's rows wait for it as its mission does. Live check: Items → Scenes reached with a save slot in play, against the pub's Chapters menu.
  - **The table** (`chapters.ts`): which task lists each scene, its level and the scenes per chapter, checked against the player's ROM by the ROM-gated test. Gameplay values in the same tables (a scene's start cash) are the player's data and aren't copied. Chapter titles are ours, from places, and the ROM-gated test checks none is the menu's own.
- **Reference**: a Chapters section, an entry per chapter in our own words: what happens there and its places. Then the manual (`manual.ts`, text in `manual-text.ts`): Backstory; The Story So Far, a part per chapter in the order the story is played (the barn before the river and the tower, as both guides have it, not the menu's order), each telling why Conker is there and how the chapter before it ended, never its own; Characters, the booklet's cast from the start and the others with their chapter; How to Play: the controller on foot, climbing and swimming, B pads, chocolate and tails, cash, the pub's save slots and Chapters menu.
  - **When each opens** (`chapterOpen`, `chapters.ts`): a chapter's mission, its Chapters entry, its story part and the characters first met in it open together, once the menu would list a scene of that chapter and a scene of every chapter before it in the play order; the first chapter always. Asking for the whole chain, not the chapter alone, means a misread task bit can only hold an entry back. With no save slot in play every gated entry reads unknown.
- **AI**: chips for a hint in this level, for what's left in the save's chapters (with its progress counts), for what the B pads here do, and for low chocolate. The state facts carry the save's progress.

## Caveats

What ships with a known gap, in a line or two each. [Limitations](#limitations) has the detail,
and [Verification](#verification) what each was checked by.

- **Missions and the Save slot panel (untested):** a scene step ticks, and Chapters reached and
  Scenes reached count and tick their lists, from the save's task bits (`gTaskDoneBits`, the bit the scene's resource
  entry names, as `script_areResourceDepsLoaded` tests it). The table is checked against the ROM,
  and a finished file agrees with the nine chapters and the first page of scenes the game's Chapters
  menu lists for each (Verification). No run has compared
  a file part way through, or watched a scene tick as Conker reaches it. The Chapters section's
  note says so in the app.
- **The Ref's story so far and characters (untested):** they open on the same task bits, so the
  same gap holds: no run has seen a part open as its chapter is reached.
- **Chocolate and Squirrel tails (untested):** read as the HUD's code draws them (`Actor.energy`,
  the stored lives less the one in use). Only a new game's opening has shown them, in a driven run
  that counts as no check. Cash matches a finished file's, on the slot screen (Verification).
- **Map and map pins:** checked against the game's own positions in four levels' openings only;
  the other drawings and every pin kind are checked against the ROM only.

## Limitations

- **Not tracked:** 17 of the 49 cash pins show no taken state. At 15, the 19 records are brought out by a cutscene or a character's animation, not by a task's script, so nothing in the save marks them (at a spot where one record has no task, the whole spot is untracked). At the barn's and the lava race's two, the tasks that bring the cash out don't pay it (the barn's 0x40-0x42, the lava race's 0x82/0x83), so their done bits don't prove a pickup. The other 32 read taken from the save's task bits. What each wad pays isn't shown: payouts are gameplay values in the task scripts, which stay on the player's PC.
- **Not shown:** the ground shaded by height, for maps built before it was added, until the player builds them again.
- **Not shown:** ground under water, the bottom of a lake or a sunken room: the water's colour covers it even while the player is down there, as on the flat map.
- **Not shown:** what B does at a context pad: each pin is a `Context pad`; its context id isn't named.
- **Not shown:** places without a map: the multiplayer Arena (level 42) and the cut or test levels the ROM has no models for (the molehole, the war zone, the missile silo and others).
- **Not shown:** characters the tables don't place have no dot, so the lists can miss them: the monk goblin, the scarecrow, the dinosaur baby, Jugga, the Clang goblin, the earthworm and the bone worm, the brontosaurus, Reagan, Poppet, Carl and Quentin, the Grotesque, the red-loincloth leopard and the wasp larva. Neither their names nor the hit, chase and targeting code read so far settle whether they're hostile. Unnamed models, vehicles and turrets aren't shown either.
- **Not shown:** a carried or linked character has no dot: a carried character (`attach_char` set) shows no dot while carried, Heinrich included while Conker holds him. An enemy a level script links to an object (`script_attachToObject`, the actor commands that set `attach_char`) would also show no dot while linked; which models the scripts link isn't censused yet.
- **Not shown:** chocolate (health) has no max: the HUD's six isn't checked against the code.
- **Not shown:** How to Play leaves out the camera's C buttons and the special controls for the rides and weapons (the pitchfork, the jet board, the raptor, the guns, the tank, the bat): the booklet's page for the camera is missing from its scan, and only the booklet gives the rest. The Professor is left out of Characters: the sources don't agree on his name or part.
- **Not shown:** the map is flat, seen from above (no 3D tilt), and its objective pins are the scene starts: the goals inside a scene (what each task tests for) aren't placed; there are no side missions, and items have no icons.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Not shown:** the first chapter's scenes not reached yet read "?" in Items' Scenes list until Spoilers is raised, though nothing gates them: they have no rule for when to show (gameslate#256).
- **Can be wrong:** the map has been checked against the game's own positions in four levels only, all from a new game's opening in an emulator (Verification), where Conker stands where the level or a cutscene puts him: no walking route has crossed a map, and nothing has been checked on the gaming PC. The heading's zero is checked against the ROM only.
- **Can be wrong:** where a cutscene seats Conker off the collision, the dot stands off the drawn floor: the throne room's opening puts him on the throne, past the hall's drawn end.
- **Can be wrong:** enemies and NPCs haven't been seen live. The split between them is by the character's part in the story; the code has no enemy flag.
- **Can be wrong:** water props that move or wave are drawn where the level places them. Ceilings come from the mesh only: the game also takes them from props and objects, which can cancel a type 8 ceiling's water.
- **Can be wrong:** objects are drawn where the level places them: a door that swings, a platform that moves or an object the game removes is drawn as the level starts, and one a script turns on later isn't drawn. Their ceilings don't shut water props out (the mesh's do). One US object reaches past the cull radius its record presets, so the game may not find its far parts; it's drawn whole.
- **Can be wrong:** one context pad, the raptor nest's zone 5, stands over the nest's open middle, where no floor is drawn as the level loads.
- **Can be wrong:** the game's Chapters menu merges files, the phone doesn't: the game lists the scenes of the best save the EEPROM scan found, and unlocks some with cheats (`D_800E9D00`); the phone shows the loaded slot's own bits.
- **Can be wrong:** a slot's progress can show a few frames early: `gCurrentSaveSlot` is set when a slot is chosen, before its EEPROM read lands; the fade to play takes longer than the read, so this hasn't been seen to matter.
- **Can be wrong:** tails show before the game shows them: the HUD hides tails until task 0xCA (the first death) when a save slot is in use; the phone shows them anyway.
- **Can be wrong:** later water is drawn where it lies once its task is done. While the task runs, its other entries turn the water on, move it and turn it off again (the barn arena's flood rises and falls); that isn't drawn.
- **Not supported:** in multiplayer only P1 is read: no rivals, scores or teams. Other players and bots (actors with `playernumber` set) aren't sent as dots.
- **Not supported:** water props the US ROM doesn't have are refused, not guessed at: one with an object model (bank 0x03), one turned, one that reaches past its cull radius, and water in a gate zone. So is water off at load that no task's DONE entry surely turns on, that two tasks turn on, that has no id a script can name, or that a task places where the run can't read.
- **Not supported:** any build but the US ROM (`NFUE.0`); another region's ROM gets a note, not a map.

## Verification

### Feature checks

Nothing has been checked on the gaming PC or against a TAS replay. "Shared save" is a finished file someone put online, opened in BizHawk 2.9.1 by a list of timed presses. The 2026-12-03 run (below) was a driven emulator run on the dev machine, none of the listed check kinds, so what only it saw counts as not checked.

| Feature | Checked by | Evidence | Test |
|---|---|---|---|
| Map: Conker's position, in the throne room, outside the windmill and in the training area | attract | 2026-12-07, boot recipe in BizHawk: 107 placed frames, all inside the drawing; only where the level or a cutscene stands him, no walk | `snapshots.test.ts` |
| Map: the floors drawn for those levels | attract | same run: every placed frame on a drawn floor (2 into it to 60 above) but the throne's (4963-12300), off the drawn floor | `snapshots.test.ts` |
| Location (the level) and phase in a cutscene and in play | attract | same run: 11 frames' screens match the level and phase (7200-45000) | `snapshots.test.ts` |
| Phase: title, menu and loading | attract | same run: the boot, the menus, the loads and the opening's bar scenes | — |
| Map: position while walking | not checked | the attract run sent no input; only the 2026-12-03 run saw walking move it; no route has crossed a map | — |
| Map: facing (the arrow) | not checked | never against the screen; the 2026-12-03 run saw it turn while walking; its zero is checked against the ROM only | — |
| Map: the other levels' drawings (floors, hazards, water, objects, walls) | not checked | ROM only: 53 maps build; 378 of 411 spawn points stand on a drawn floor | `water.test.ts` |
| Map: the ground shaded by height | not checked | ROM only: 53 maps build; 305 of 411 spawn points stand within a unit of a drawn floor; looked at in the app with Conker put at places of 7 | `map.test.ts` |
| Map: `Water, later` pins and the paler water | not checked | ROM census only: four levels | `map.test.ts` |
| Map: `Entrance` pins | not checked | ROM only: all 411 over a drawn floor | `water.test.ts` |
| Map: `Cash` pins and their taken state | not checked | ROM census only: 55 records at 49 spots, 32 spots with a taken state | `chapters.test.ts`, `cash.test.ts` |
| Map: `Context pads` pins | not checked | ROM census only: 66 pads | `chapters.test.ts` |
| Map: `Scene starts` pins (off by default) and reached | not checked | ROM only: each scene's spawn point inside its level | `chapters.test.ts` |
| Map: enemy and NPC dots | not checked | never seen live (Limitations); the spawn tables' census and synthetic memory | `actors.test.ts` |
| Conker: Chocolate | not checked | only the 2026-12-03 run: 3 at a new game's start | — |
| Conker: Squirrel tails | not checked | only the 2026-12-03 run: 2 at a new game's start | — |
| Conker: Cash | shared save | 2026-12-23 (below): the slot screen and the pack both say 1000000 for a finished file; the lava race and cutscene offsets on synthetic memory only | `source.test.ts` |
| Phase: paused | not checked | only the 2026-12-03 run: Start read paused, Start again play | — |
| Missions: a chapter each, a step per scene | shared save | 2026-12-23 (below): a finished file only, no scene seen to tick; the table checked against the ROM | `chapters.test.ts` |
| Save slot: Chapters reached, Scenes reached | shared save | as Missions | `chapters.test.ts`, `progress.test.ts` |
| Reference: Chapters | not checked | reveals on hand-made bits only; the ROM test checks no title is the menu's own | `chapters.test.ts` |
| Reference: the manual (Backstory, The Story So Far, Characters, How to Play) | not checked | reveals on task bits decoded through the source, over a playthrough a chapter at a time | `manual.test.ts` |
| The `Multiplayer` variant (P1 only) | not checked | synthetic memory only | — |
| AI chips (`Where do I go next?`, `What's left in my chapters?`, `What do the B pads here do?`, `Low on chocolate`) | not checked | unit tests only | — |

**The finished file, 2026-12-23.** The slot screen shows GAME 1 with 1000000 and 8:49:03, and in play the pack reads that cash. The Chapters menu lists all nine chapters. The four with four scenes or fewer fit its page whole, and each lists as many as the pack's table has: 3, and 4 each for Sloprano, Spooky and Heist. The other five show their first five scenes; the menu wasn't scrolled to the rest. This run found the bank job's last scene missing from the pack (61 of 62 scenes, the chapter never done): the menu lists it by the seen text above. With that read, the pack has all nine chapters done.

#### What a PC run would settle

Play from a save slot (GAME 1 to 3, not the Chapters menu), so the slot's progress is sent.

- **Position while walking and facing**: in the training area, walk Conker around. The Map's dot should follow him over the drawn floor, and the arrow point the way he walks.
- **The other levels' drawings**: walk into any level past the training area; the dot should stay on the drawn floors, red hazards and blue water where the screen has them.
- **Conker panel**: `Chocolate` (a count) should match the HUD's chocolate and fall when he's hit; `Squirrel tails` (a count) the tails the HUD draws (the phone shows them before the first death, the HUD doesn't); `Cash` (dollars) the pause screen's cash, and no `Cash` row at 0.
- **Paused**: press Start in play; the state should read paused, and play again after a second Start.
- **Save slot panel and Missions**: `Chapters reached` and `Scenes reached` (counts) should match what the game's Chapters menu lists for that slot; Missions' scene steps tick as scenes are listed.
- **Reference: Chapters and The Story So Far**: a chapter's entry and its story part should be revealed once one of its scenes is reached (with every chapter before it).
- **Cash pins**: in a level with cash (Windy has 8 spots), take a wad at a pin that has a taken state; it should read taken once its task is done.
- **Context pads**: stand on a B pad; its `Context pad` pin should be under him.
- **Scene starts**: turn the category on; a pin should stand where each scene the Chapters menu lists starts.
- **Entrances**: arriving in a level, Conker should appear at one of its `Entrance` pins.
- **Later water**: in a level whose water a task turns on (the barn arena's flood, the poo cabin), once the task is done the paler water should be where the screen shows water.
- **Enemy and NPC dots**: near enemies (wasps, Tediz, Uga Buga cavemen) and NPCs (the bees, Berri, Franky), a dot where each stands; none for a carried or dying one, none under a bull Conker rides.
- **Multiplayer**: start a multiplayer match; the state should read the `Multiplayer` variant, with P1 only.
- **AI chips**: in play, the chips should appear in the chat; `Low on chocolate` only at 1 chocolate or less.

#### Runs and tests

- `source.test.ts` drives the decoder with synthetic memory laid out by `addresses.ts`.
- `actors.test.ts` pins the actor tables (sizes, one entry per model), which slots become dots (players, free slots, the overflow slot, unnamed models, each dying type, attached actors and ridden mounts left out), their ids and facing, the size of every read (one read of the whole array, and none outside play or before the first match), actors while paused and in multiplayer, the retries, the unknown poll and the throw after 3 (a poll without actors breaking the run), on synthetic memory. **With `CONKER_ROM` set**, a census of every read level's spawn table (bank 0x0E): every read level has one but five (the animation, hits, Ed's test levels, the cut present cutscene and the flooded raptor nest), every table model is placed somewhere except three the code turns another model into (the extinguished fire imp and two Tediz models), every placed model is under 187, and the 927 records hold 459 enemies and 129 NPCs.
- `progress.test.ts` pins the HUD's cash (the sentinel, each lava race scale and past it, an unloaded task, each cutscene offset, the race and a cutscene together, none where the HUD draws none, and the refusals), the chapters and scenes listed for given bits, progress only with a slot, the moved pointer read again (and the throw when it keeps moving), and the working set walk (found, unloaded, a list torn once read again, one that changes during the walk read again, a torn list or a count past `TASK_COUNT` refused). `source.test.ts` drives the progress and cash through the decoder: in play, loading and cutscenes, none without a slot or in the menus, no cash at 0, and polls at the decomp's addresses, the lava race's included.
- `chapters.test.ts` pins the missions and reference (a scene by its task bit, a chapter by all of them, unknown without a slot, a chapter's Where line, its own level first, with every scene's level, reveals, the chapters chip only with progress) and that every story level is in one chapter. **With `CONKER_ROM` set**: no chapter title is the menu's own; every chapter's scenes, task and level match the ROM's resource tables, `gMenuListCategorySizes` and `gTaskManifest` (its spawn point too, inside the level's); and the census: 55 cash records, all `removed`, at 49 spots (training 1, Windy 8, Bats Tower 8, the barn 5, the sewer 4, Uga Buga 8, Spooky 0, the war 2, the bank job 19) and 66 context pads (5, 12, 14, 9, 3, 11, 2, 10, 0), every one over a drawn floor but the raptor nest's pad 5.
- `pins.test.ts` pins the cash and context records read from hand-made level files, and their pins (one per cash spot with its count, apart by `removed`, taken by its task's bit only when a task brings out every record there, the text for a spot several tasks bring out, inside the drawing off the floor too, a scene start per spawn point a scene starts at, reached by the bits of every scene there, labelled by chapter when several start there, refused for an index past the level's points, none in a level no scene starts in; the declared categories and their glyphs).
- `cash.test.ts` table-tests when a spot is taken (one task, several records of one task, a record two tasks bring out, several tasks, a record or a spot member no task brings out, the barn's and the lava race's spots). **With `CONKER_ROM` set**, it reads the table again from the ROM (every level's cash records, the tasks it loads and what their scripts bring out), checks no task brings cash out in its DONE entry and that every listed task pays and sets its own bit (the barn's and the lava race's are the two that don't), and pins the census: 56 records (the 55 above and the cut nursery's one), 34 tracked, 32 of 50 spots taken.
- `task-scripts.test.ts` pins the script reader on hand-made task files: a long immediate, a constant `start`, a loop over ids, the BSS carried from START to RUN and zeroed first, `TASK_QUERY_LEVEL` answered with the level, both ways of an unknown branch, the DONE entry kept apart, DONE run again on a zeroed BSS as a level load runs it, the commands objects and zones are given with their parameters, a command past an unknown branch marked guarded, a command's class from its low half, a call to a script function and its return, a BSS word two paths leave different, a RUN still changing after its passes, a loop on an unknown bound ended without a cut, a store at an unknown index (the whole BSS, or the frame's locals), an entry no path leaves, the cut of a jump or call to an unknown place (and `spawnedRecords` refusing it), a frame of unknown size refused, a division by zero unknown, and an opcode past the table refused.
- `later-water.test.ts` pins which water a task turns on later: a prop where the level places it or where the DONE entry moves it (a kept coordinate), a zone moved to s16s, grouped by task, water that is on and other objects left out, the tasks read only for a level with water off and only once, and the refusals (no task, only a running entry, past a branch, two tasks, no id, an unknown or second place, a DONE entry the run couldn't follow all of, water with no surface).
- `map.test.ts` pins the asset table, the display-list walker, the spawn points, the tasks a level loads (in order, none without settings or at a count of 0, a short header or id list refused, a task with no script refused, traced only for a level with water off) and the drawing on hand-made bytes (later water paler, only where the floor isn't water already, its surface drawn, its pin done by its task and inside the frame), and the extractor's refusals. **With `CONKER_ROM` set**, the later water census: four levels, by the tasks above, each drawn and pinned.
- `objects.test.ts` pins where an object's vertex lands (each angle, the order they turn, scale before turn), which objects are solid (status, `inactive`, the grouped defaults), their models and materials, and the game data segment's read, on hand-made bytes.
- `water.test.ts` pins the object and zone records, which objects and zones hold water, whether each zone shape holds a point (turns, tilts and the s16 truncation), and the water height (props, ceilings, surface type 8, zones) on hand-made bytes.
  - **With `CONKER_ROM` set** to a US dump, it builds every place from the ROM: 53 maps in about a second. Water is drawn in the harbour, outside the molehole and in the training area, each wet by two of the decomp's sources (the harbour's camera hook for Conker in water, `prop_animateWaveMesh`'s harbour and molehole modes, `actor_applyWaterCurrent`'s current, Rare's task name `TRAINING_WATERFALL_CASH`), and none inside the volcano or in the flame tunnel. All 411 spawn points lie over a drawn floor, and 378 stand on one (no more than 60 units above it), as the projection check. The objects lift that from 367 on the mesh alone: the barn's entrance 3, over no mesh floor, stands 8 units over an object, and both object lists add some.
- `snapshots.test.ts`, **with `CONKER_ROM` and `CONKER_SNAPSHOTS` set** (a BizHawk run's snapshot folder; skipped in CI, which has neither, so rerun it after a change to the position read): polls each snapshot's RDRAM through the pack's own source and, wherever it places Conker, checks the point lands inside the ROM-built drawing of the level it reports, standing on a drawn floor (2 units into it to 60 above), and that the frames whose screens were read report the level they show. Swapping x and z in the source's read fails it.
- **Run on 2026-12-07** (BizHawk 2.9.1 on the dev machine, the US ROM, empty EEPROM, `gameslate drive attract <rom> 45000 --every 300 --steps-file verify/conkers-bad-fur-day-new-game.steps`, snapshots each 300 frames and at each change of level, front-end mode or level request): the game has no attract demos (a 30000-frame idle run sat on the GAME 1 menu), so a blind boot recipe starts a new game on GAME 1 and sends nothing after it, and the opening plays itself. 107 snapshots place Conker, in 4 levels, all inside the drawing:
  - **The throne room's opening** (frames 4963-12300, `cutscene`): Conker seated on the throne. The point lands at the hall's far end, past the drawn floor: the dais isn't in the collision the map draws. The only placed frames not on a floor.
  - **Outside the windmill** in the rain (21495-23100, `cutscene`, the Nice/Nasty sign on screen): on a drawn floor, at two positions as the scene moves him.
  - **The throne room again** (23273-27600, `cutscene`, the Panther King on screen): on a drawn floor.
  - **The training area**: `cutscene` as Conker wakes (27932-29400), then `in_stage` from 29700 to the run's end at 45000, standing by the fence with the water beyond, on a drawn floor near the drawn water's edge.
  - **Not placed**: the opening's bar scenes play in the front end's level and read `menus`; the boot, the menus and the loads read `title`, `menu` and `loading`.
  - **What it doesn't show**: Conker never moves in play (no input), and the in-play position is where the level starts him, so no walking route crosses a map; the heading isn't checked against the screen. This was an emulator run, not a live run on the gaming PC.
- **Run on 2026-12-03** (RetroArch 1.22.2 + mupen64plus-next on the dev machine, the US ROM, driven over the network RetroPad, RAM read with `READ_CORE_MEMORY`):
  - **The menus**: the front-end table (level 33) and the front end (level 29) read `menu`. Starting a game read `loading` while `gLevelChangeRequest` was set.
  - **The opening**: the throne room's opening cutscene (level 24) read `cutscene` there.
  - **Play**: the new game's start in the training area (level 41) read `in_stage`, with 3 chocolate, 2 tails and $0.
    - Walking moved the position and turned the heading.
    - Start read `paused`, and Start again read `in_stage`.

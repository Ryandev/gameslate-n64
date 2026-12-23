# Third-party notices

Parts of this repository are derived from other projects' source code. Their licences require
the notices below to go with that code, including in the built plugin.

## monde-lointain/mariogolf64

The Mario Golf decompilation, <https://github.com/monde-lointain/mariogolf64>. Derived from it:

- `plugin/mario-golf/lz.ts`: Mario Golf's LZ decoder, ported from `DecodeLzChunk`
  (`src/course/lz_decoder.c`).
- `plugin/mario-golf/hole.ts`: the hole reader, following `ReadHoleTriangles`
  (`src/course/hole_builder.c`), `ShrinkMiniGolfHole` and `ShrinkMiniGolfHolePoints`
  (`src/course/hole_loader.c`) and `ReadAssetFileBounds` (`src/system/asset.c`).
- `plugin/mario-golf/golfer-faces.ts`: the encoded-asset decoder, ported from `DecodeByteRuns` and
  `DecodeHalfwordRuns` (`src/system/asset.c`), and the faces' tables and layout (`LoadPlayerFace`,
  `g_CharacterFirstFaceAssets`, `g_CharacterFirstPaletteFiles` in `src/round/round_hud.c`,
  `include/characters/character.h`).
- `plugin/mario-golf/source.ts`: the live reader, following `GetCourseRecordIndex` and
  `GetHoleRecordIndex` (`src/course/course.c`), `GetFirstHoleIndex` and `GetLastHoleIndex`
  (`src/round/scoring.c`), `DrawScoresPage`'s holes (`src/round/scorecard_drawing.c`),
  `GetSelectedClub`, the HUD's wind in metres (`src/round/round_hud.c`) and the wind limits of
  `src/course/hole_loader.c` and `src/round/pause_menu.c`.

```text
MIT License

Copyright (c) 2023 monde-lointain

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## sholdee/conker-decomp

The Conker's Bad Fur Day decompilation, <https://github.com/sholdee/conker-decomp> (commit
b7370dd), following the layouts, bit fields and constants it documents (`docs/formats/`) and
its source reads (`conker/include/structs.h`, `conker/include/conker/rom.h`,
`conker/include/conker/level.h`). Derived from it:

- `plugin/conkers-bad-fur-day/rom-table.ts`: the asset table tree and its rzip files, as
  `rom_loadPathTable` and `rom_loadPathTo` (`src/game/Rom/RomTable/romtable.c`) read them.
- `plugin/conkers-bad-fur-day/collision.ts`: the collision triangles of a level model and of an
  object's model, as `level_buildCollisionTris` (`src/game/Level/LevelModels/levelmodels.c`) and
  `collision_addDlTris` (`src/game/Collision/QuadTree/quadtree.c`) build them, with the materials
  `level_setMeshTriMaterials` and `collision_findFloorCore` give them.
- `plugin/conkers-bad-fur-day/objects.ts`: the objects' collision (map 2 of
  `level_buildCollisionTris`), which objects and models as `level_spawnObjects`
  (`src/game/Level/LevelObjects/levelobjects.c`) loads them, their place as
  `collision_transformPropTris` (`src/game/Collision/PropTris/proptris.s`) and
  `gfx_getObjectModelMtx` (`src/game/Gfx/WorldObject/worldobject.c`) compute it, and the
  `gGroupedObjectDefaults` read from the game data segment as `boot_mainThread`
  (`src/init/Boot/BootMain/bootmain.c`) unpacks it.
- `plugin/conkers-bad-fur-day/level-reader.ts`: a level's models, spawn points, objects and zones,
  as `level_loadModels`, `player_loadSpawnPoints`, `level_spawnObjects` and `zone_loadObjects` read
  them, its cash records as `level_loadSpawnTable` and `collision_trySpawnRecord` read them, and its
  context zones as `zone_updateActor` and `text_queueObjectText` use them.
- `plugin/conkers-bad-fur-day/water.ts`: the water props and zones, as
  `collision_findPropsInBox`, `zone_updateActor`, `zone_computeAllBounds` and `zone_isOutside`
  find them.
- `plugin/conkers-bad-fur-day/under-water.ts`: the water height, as `collision_findFloorCore`
  (`src/game/Collision/Floor/floor.c`) and `movement.c` take it.
- `plugin/conkers-bad-fur-day/map.ts`: floors, hazards, water and heading, from
  `collision_isHitFacingUp`, `collision_getSurfaceType` and `actor_splitVelocity`.
- `plugin/conkers-bad-fur-day/actors.ts`: the live actors of `movement_obj`
  (`src/game/Actor/Movement/movement.c`), which slots are used and when a slot changes hands, as
  `actor_alloc`, `actor_clearSlot`, `actor_remove` (`src/game/Actor/ActorMotion/actormotion.c`),
  `collision_spawnObject`, `collision_createChildObject` and `collision_setObjectModel`
  (`src/game/Collision/Spawn/spawn.c`), `actor_swapSlots` (`src/game/Actor/ActorBody/actorbody.c`),
  `effect_killAndSplitActor` (`src/game/Effects/ContactEffects/contacteffects.c`) and
  `actor_seatRider` (`movement.c`) handle them, the types an actor takes on its way out, and the
  names of `enum CharacterType` (`conker/include/structs.h`).
- `plugin/conkers-bad-fur-day/chapters.ts`: the Chapters menu's scenes, as `save_updateListPage`,
  `script_loadResourceTable`, `script_areResourceDepsLoaded` and `save_startListSelection`
  (`src/game/Save/FrontEnd/frontend.c`, `src/game/Script/TaskTable/tasktable.c`) read them.
- `plugin/conkers-bad-fur-day/progress.ts`: the save's task bits and the HUD's cash, as
  `script_reallocTaskDoneBits` and `script_findTask` (`src/game/Script/TaskSet/taskset.c`),
  `save_readFile` (`src/game/Save/SaveData/savedata.c`) and `hud_drawSinglePlayerHud`
  (`src/game/Hud/HudOverlay/hudoverlay.c`) handle them.
- `plugin/conkers-bad-fur-day/cash.ts`: which tasks bring out each cash record, and when it is
  gone for good, as `script_spawnActor` (`src/game/Script/ActorCmd/actorcmd.c`),
  `script_getTask` and `script_runTasks` (`src/game/Script/TaskSet/taskset.c`) handle them.
- `plugin/conkers-bad-fur-day/task-scripts.ts` (in the asset extractor, not the live bundle): the
  task scripts' instruction set as `docs/formats/script.md` describes `script_runTask`
  (`src/game/Script/ScriptInterp/scriptinterp.s`), and the tasks a level loads as
  `collision_loadMapSettings` (`src/game/Collision/MapSettings/mapsettings.c`) reads them.
- `plugin/conkers-bad-fur-day/later-water.ts`: water a task turns on later, as
  `script_worldObjectCommand` (`src/game/Script/ObjectCmd/objectcmd.c`), `script_zoneCommand`
  (`src/game/Script/ZoneCmd/zonecmd.c`), `zone_setDisabled` and `zone_setPosition`
  (`src/game/Zone/ZoneState/zonestate.c`) handle it.

```text
MIT License

Copyright (c) 2026 sholdee

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## mkst/sssv

The Space Station Silicon Valley decompilation, <https://github.com/mkst/sssv> (commit d2690ef),
by Mark Street and contributors, dedicated to the public domain under CC0 1.0 Universal
(<https://creativecommons.org/publicdomain/zero/1.0/>). No notice is required; this one records
where the code came from. Derived from it:

- `plugin/space-station-silicon-valley/level.ts`: the level table and section walk of
  `load_level_data` and `load_level_data_sections`, the terrain copy of `func_8029ACC8`, and the
  ground height of `sample_ground_height_at_xz`.
- `plugin/space-station-silicon-valley/animals.ts`: the animal names, from `include/animals.h`.

The decomp's RNC ProPack unpacker (`rnc.c`, "All Rights Reserved") is not used:
`plugin/space-station-silicon-valley/rnc.ts` was written in a clean room. One agent read `rnc.c`
and wrote a prose spec of its behaviour, with no code; a separate agent that never opened any RNC
source implemented it from the spec. No compiled reference was run against it (running one was
blocked), so it is checked by RNC's own CRC-16s of the packed and unpacked bytes, which match on
all 36 level files of the US ROM.

## DavidSM64/Diddy-Kong-Racing

The Diddy Kong Racing decompilation, <https://github.com/DavidSM64/Diddy-Kong-Racing> (commit
a5eb080), by its contributors, dedicated to the public domain under CC0 1.0 Universal
(<https://creativecommons.org/publicdomain/zero/1.0/>). No notice is required; this one records
where the code came from. Derived from it:

- `plugin/diddy-kong-racing/asset-table.ts`: the asset lookup table and table sections as
  `asset_table_load` reads them (`src/asset_loading.c`), and the compressed item header of
  `rzipUncompress` (`src/gzip.c`).
- `plugin/diddy-kong-racing/level-model.ts`: the level model as `generate_track` and
  `track_init_collision` read it, and its water as `get_level_segment_waves` and
  `get_wave_properties` find it (`src/tracks.c`), with the flags of
  `include/structs.h` and the surface types of `src/textures_sprites.h`.
- `plugin/diddy-kong-racing/object-map.ts`: the object map as `track_spawn_objects` and
  `spawn_object` read it, and object headers as `load_object_header` reads them
  (`src/objects.c`), with `include/level_object_entries.h`, and which golden balloons it holds
  (`obj_init_goldenballoon`, `obj_loop_goldenballoon`, `src/object_functions.c`).
- `plugin/diddy-kong-racing/level-things.ts`: the keys, silver coins, bananas, exits, doors,
  teleport and trophy cabinets a level's object maps place, as `obj_init_worldkey`,
  `obj_init_silvercoin`, `obj_init_silvercoin_adv2`, `obj_loop_exit`, `obj_loop_door`,
  `obj_loop_teleport` and `obj_loop_trophycab` use them (`src/object_functions.c`), with
  `include/level_object_entries.h`.
- `plugin/diddy-kong-racing/object-model.ts`: object models as `object_model_init` lays them out
  and the triangles `model_init_collision` builds collision from (`src/object_models.c`).
- `plugin/diddy-kong-racing/solid-objects.ts`: which objects collide (`obj_init_property_flags`,
  `process_object_interactions`, `collision_objectmodel`, `src/objects.c`), where their init
  functions place, turn and size them (`src/object_functions.c`; `obj_init_animation`,
  `func_8001F23C` and `obj_init_animobject` for animation nodes), and their matrix as
  `mtxf_from_transform` builds it (`src/hasm/math_util.c`, matching `src/hasm/ido/math_util.s`).
- `plugin/diddy-kong-racing/level.ts`: the level header's fields as `level_load` and `init_track`
  use them.
- `plugin/diddy-kong-racing/hud-icons.ts`: the 2D texture header as `load_texture` reads it
  (`include/structs.h`, `src/textures_sprites.c`), and undoing RENDER_LINE_SWAP as the asset
  tool's `N64Image::interlace` does (`tools/dkr_assets_tool_src/helpers/imageHelper.cpp`).

## sonicdcer/sf64

The Star Fox 64 decompilation, <https://github.com/sonicdcer/sf64> (commit 65eacdc), by its
contributors, dedicated to the public domain under CC0 1.0 Universal
(<https://creativecommons.org/publicdomain/zero/1.0/>). No notice is required; this one records
where the code came from. Derived from it:

- `plugin/star-fox-64/hud-icons.ts`: which pictures the HUD draws (`src/engine/fox_hud.c`) and
  where each sits in its file (`assets/yaml/us/rev1`), with the 16-colour palette load of
  `Lib_TextureRect_CI4`.

## inspectredc/fzerox

The F-Zero X decompilation, <https://github.com/inspectredc/fzerox> (commit 4b00f36), by its
contributors, dedicated to the public domain under CC0 1.0 Universal
(<https://creativecommons.org/publicdomain/zero/1.0/>). No notice is required; this one records
where the code came from. Derived from it:

- `plugin/f-zero-x/hud-icons.ts`: where each pilot portrait and the "1st" marker sit in the race
  HUD's block, and their format (`assets/yaml/us/rev0/hud_gfx.yaml`). Only positions are taken,
  no code.

## banjo.decomp/banjo-kazooie

The Banjo-Kazooie decompilation, <https://gitlab.com/banjo.decomp/banjo-kazooie> (commit
7b6a4c4), by its contributors, dedicated to the public domain under CC0 1.0 Universal
(<https://creativecommons.org/publicdomain/zero/1.0/>). No notice is required; this one records
where the code came from. Derived from it:

- `plugin/banjo-kazooie/asset-table.ts`: the assets segment as `assetcache_get` reads it
  (`src/core2/code_B3A80.c`, `include/assets.h`), and the compressed asset header of
  `rarezip_get_uncompressed_size` (`src/core1/code_660.c`).
- `plugin/banjo-kazooie/collision.ts`: the model's collision list as `src/core2/mapModel.c` and
  `src/core2/code_C4B0.c` read it (`include/core2/model.h`), with the flags the player's queries
  test (`src/core2/ba/marker.c`) and the floor normal of `func_8029350C`; a model's bounds as
  `vtxList_getBounds_s32` reads them (`src/core2/code_654C0.c`).
- `plugin/banjo-kazooie/setup.ts`: the setup file as `gsworld_load` (`src/core2/gsworld.c`) and
  the cube code (`src/core2/gccube.c`, `src/core2/code_A5BC0.c`) read it, with `include/prop.h`,
  and the exit actors of `nodeprop_getExitActorId`; model props as `code7AF80_initCubeFromFile`
  loads them and `func_803311D4` tests them (`src/core2/code_A5BC0.c`); the warp nodes Banjo
  sets off, as `func_80307CA0` (`src/core2/gccube.c`) and `__codeA5BC0_initPropPointerForCube`
  (`src/core2/code_A5BC0.c`) choose them; the z bits `code7AF80_initCubeFromFile` clears in the
  other-node list.
- `plugin/banjo-kazooie/warps.ts`: where each warp leads, `sWarpFunctions`
  (`src/core2/code_AD110.c`) entry by entry, from its functions (`src/core2/code_956B0.c`,
  `src/CC/ma/clanker.c` and the others the table names).
- `plugin/banjo-kazooie/map.ts`: a warp node's box, position ± radius on each axis, as
  `func_80307CA0` (`src/core2/gccube.c`) tests Banjo against it.
- `plugin/banjo-kazooie/props.ts`: which model props collide (`func_803311D4`, `func_80331638`,
  `func_803319C0` in `src/core2/code_A5BC0.c`, `propModelList_getModel` in
  `src/core2/propModelList.c`) and where their models are placed (`collisionList_intersectLineGlobal`
  in `src/core2/code_5FD90.c`, `func_80252C08` and the rotations in `src/core1/mlmtx.c`), with the
  props handed to moving objects by `func_803515EC` (`src/core2/code_C9F00.c`).
- `plugin/banjo-kazooie/map-models.ts`: each map's models and cube offsets, from
  `sMapModelDescriptions` (`src/core2/mapModel.c`), and the cube grid as
  `mapModel_getCubeBounds`, `coords_scale` (`src/core2/coords.c`) and
  `__code7AF80_getCubeAtPosition` (`src/core2/gccube.c`) make and test it.
- `plugin/banjo-kazooie/actors.ts`: the live actor array as `actor_new`, `__actor_free` and
  `actorArray_findActorFromActorId` keep and read it (`src/core2/code_9E370.c`, `include/prop.h`),
  bounded by the marker pool of `func_803329AC` (`src/core2/code_A5BC0.c`).
- `plugin/banjo-kazooie/progress.ts`: the save's progress bits as `bitfieldarray_getBit` and
  `bitfieldarray_getNBits` read them (`src/core2/code_98CB0.c`), the puzzles' sizes and fields
  from `PICTURE_INFO` (`src/lair/jigsawpicture.c`), the note doors' costs from
  `note_door_cost_data` (`src/lair/lairspawnqueue.c`), Cheato's codes (`src/lair/ch/cheato.c`),
  each Jinjo colour's bit as `__chJinjo_collected` sets it (`src/core2/ch/jinjo.c`), the world
  entrances, grates and pipes as their actors set them (`src/lair/lairspawnqueue.c`), the warp
  cauldrons' bits and pairing (`src/lair/ch/cauldron.c`, `src/core2/ba/marker.c`), the switches'
  and breakables' bits (`src/core2/ba/marker.c`, `src/core2/code_4C020.c`), the codes entered at
  the sandcastle (`src/TTC/ma/castle.c`) and the capacities they double (`src/core2/code_BEF20.c`).
- `plugin/banjo-kazooie/flags.ts`: the flag nodes as a map's load files them (`func_803062D0`,
  `func_80306AA8`, `__code7AF80_concatElementsAndRemoveEmpty` and `func_80307164` in
  `src/core2/gccube.c`; `func_803303B8` and `__codeA5BC0_initPropPointerForCube` in
  `src/core2/code_A5BC0.c`), and `setup.ts` reads them and the sprite props (`include/prop.h`).
- `plugin/banjo-kazooie/pins.ts`: the id a placed jiggy, empty honeycomb piece or Mumbo token
  takes (`getJiggyId`, `src/core2/ch/jiggy.c`; `func_802C9C40`, `src/core2/code_42CB0.c`;
  `func_802E0A90`, `src/core2/ch/mumbotoken.c`), the save bit it despawns on (`mumboscore.c`
  and the others), each Jinjo colour's actor (`src/core2/ch/jinjo.c`) and the note sprite
  (`src/core2/code_A5BC0.c`).
- `plugin/banjo-kazooie/lair-pins.ts`: which lair actor stands for which route, from what each
  one's code sets and reads (`src/lair/lairspawnqueue.c`, `src/core2/ba/marker.c`,
  `src/core2/code_4C020.c`), the brick walls' and floor cobwebs' selectors, the coffin that
  spawns the crypt's lid (`func_8038982C`), and the cauldron's bit (`src/lair/ch/cauldron.c`).
- `plugin/banjo-kazooie/given.ts`: where each jiggy and honeycomb piece handed out appears, from
  its spawn call (`jiggy_spawn` and `func_80332D98`, `src/core2/code_ABC00.c`; the symbols and
  statics locating the positions the givers' code holds, such as `maClankerJiggyPosition` in
  `src/CC/ma/clanker.c` and `chFrogMinigameJiggyLocation` in `src/BGS/ch/frogminigame.c`, whose
  values are read from the player's ROM and not committed; the instructions holding the heights
  the givers add, in `src/MM/ch/juju.c`, `lmonkey.c`, `conga.c` and `src/BGS/ch/mudhut.c`, located
  by function symbol and read the same way; the markers they look up with
  `nodeProp_findPositionFromActorId`, `src/core2/gccube.c`; the fifth Croctus and the mud hut's
  number, `src/BGS/ch/croctus.c` and `src/BGS/ch/mudhut.c`), each cited beside its entry.
- `plugin/banjo-kazooie/overlays.ts`: how an overlay's code and data streams sit back to back in
  the ROM and where its code and data are loaded (`src/core1/overlay.c`, `_rarezip_uncompress` in
  `src/core1/code_660.c`; `<name>_TEXT_START` and `<name>_DATA_START` in the build's map; the ROM starts from
  `rzip_dummy_addrs.us.v10.txt`).
- `plugin/banjo-kazooie/collectibles.ts`: where a score id's save bit sits, as `jiggyscore`,
  `honeycombscore` and `mumboscore` index it (`src/core2/jiggyscore.c`,
  `src/core2/honeycombscore.c`, `src/core2/mumboscore.c`).
- `plugin/banjo-kazooie/hud-icons.ts`: the asset ids of the HUD's pictures as the HUD draws them
  (`src/core2/fx/`: `healthscore.c`, `honeycarrierscore.c`, `common2score.c`, `jinjoscore.c`,
  `lifescore.c`), and the note's tint as its code sets it; the pictures are decoded from the
  player's ROM, never committed.

## Unstripped/decomp_dk64

The Donkey Kong 64 decompilation, <https://github.com/Unstripped/decomp_dk64> (commit e4e5d28),
by its contributors, dedicated to the public domain under CC0 1.0 Universal
(<https://creativecommons.org/publicdomain/zero/1.0/>); its libultra files, which are excluded,
aren't used. No notice is required; this one records where the code came from. Derived from it:

- `plugin/donkey-kong-64/hud-icons.ts` (no code, only ids and sizes): which sprite the HUD
  draws for each counter (`slotQueueGetSpriteAsset`, `src/global/FCCD0_slot_queue.c`), each
  sprite's frames as asset ids and cell sizes (`src/global/124780_effect_sprite_data.c`), and
  the table they load from (`effectLoadFrameAssets`, `src/global/119370_effect_grid.c`).
- `plugin/donkey-kong-64/asset-table.ts`: the asset tables as `assetInitTables`,
  `assetEnsureTableLoaded` and `assetResolveRomRange` read them
  (`src/global/6AD90_collision.c`). Its gzip header is read per RFC 1952 alone (FNAME only, as
  the game's streams use).
- `plugin/donkey-kong-64/collision.ts`: the map header (`include/map.h`), the floor and wall
  lists as `collisionBuildCellTable` and `collisionInitStaticCache` read them, the floor flags
  of `collisionTestStaticMeshFloor`, the water surfaces of `effectWaterInitNodes`
  (`include/water.h`), and the spawn points of `playerLoadSpawnerAsset` (`include/actor.h`)
  with the walk-in of `playerWaypointPathStartLineFromPoint`.
- `plugin/donkey-kong-64/map-reader.ts`: the map load path of `mapLoadLevel`
  (`src/global/450_main_loop.c`), the setup and model files included.
- `plugin/donkey-kong-64/objects.ts`: the placed models of a map's setup as `modelSlotsLoadMap`
  reads them (`include/model.h`), their collision triangles and placement as
  `modelSlotBuildTriangleBuffer` builds them (`src/global/36880_model_slot.c`), and the floor test
  of `collisionTestDynamicActorFloor`. The placement follows the conventions the N64 SDK documents
  for its `gu` matrix functions; no libultra code is used.
- `plugin/donkey-kong-64/maps.ts`: the map ids of `enum MapId` (`include/actor.h`), the count of
  `gMapLevelSettings`, and the maps its code singles out (`bonusControllerUpdate`,
  `gfxDrawMapBackground`, `actorScriptedUpdate`), with its emulator survey's notes
  (`tools/emu/maps.tsv`) as a second source for names.
- `plugin/donkey-kong-64/actors.ts`: the actor table as `actorTableInsert`, `actorTableRemove`
  and `actorTableSort` keep it, and the instance id `actorAllocate` gives each actor
  (`src/global/7CA80_actor_manager.c`).
- `plugin/donkey-kong-64/global-data.ts`: the global segment's two gzip members as
  `decompressGlobal` unpacks them (`src/boot/main.c`), and the flag tables a collectible's save
  bit is looked up in (`gMapObjectFlags`, `gSpawnFlagConditions`, `gRewardDropFlags`,
  `gVolumeTriggerHooks`), and each world's boss map (`gWorldBossMaps`).
- `plugin/donkey-kong-64/scripts.ts`: the model scripts as `csScriptLoad` reads them
  (`42630_cutscene_interp.c`), the camera paths as `camLoadPathData` and `camLoadPathTable` read
  them (`201B0_camera.c`), and the reward of `camPathCommandDispatch`'s spawn command
  (`2C910.c`).
- `plugin/donkey-kong-64/scripted.ts`: the golden bananas the code hands out (the minecart goals of
  `minecartCoinGoalUpdate*`, the boulder of `carryObjectUpdateScaled`, the vulture of
  `behaviourEnemyBatUpdate`, the races' wins), the arenas' crown flags of `bonusGetSoundForMap`,
  the boss keys of `bossSpawnParticleRing` on each world's boss map (`gWorldBossMaps`), and a
  golden banana's kong as `flagLookupValueById` gives it.
- `plugin/donkey-kong-64/pin-spec.ts`: a pin's kong from `enum MapObjectKongOnly`.
- `plugin/donkey-kong-64/setup.ts`: a setup's actor list (`actorListSpawnNodeInternal`,
  `src/global/8D3E0_actor_list.c`), the spawn nodes as `spawnNodeListInitFromMap` reads them and
  the volume triggers as `volumeTriggerTableLoad` reads them (`src/global/1332B0_volume_trigger.c`).
- `plugin/donkey-kong-64/collectibles.ts`: each collectible's save bit as the game tests it
  (`modelSlotsLoadMap`, `eepromCalculateTotalModelCount`, `actorListBuildLookupTable`,
  `kongItemEnemyUpdate`, `spawnFlagConditionMet`, the bonus barrels of `80150_barrels.c`).
- `plugin/donkey-kong-64/exits.ts`: the loading zones, the triggers whose hook is
  `actorCutsceneDispatchEvents`' map transitions.
- `plugin/donkey-kong-64/collectible-places.ts` (no code, only ids): which map holds each golden
  banana, Kasplat, fairy and crown pad's save flag.
- `plugin/donkey-kong-64/checklists.ts`: a row for each of those flags.
- `plugin/donkey-kong-64/moves.ts`: the levels and bits the shops write (`menuApplyPurchase`,
  `src/menu/1AF0_shop.c`) in `KongInventory` (`include/actor.h`).
- `plugin/donkey-kong-64/save.ts`: the per-level grids of `flagGridIndex` and the model bits of
  `eepromReadBitfield`.

## harvestwhisperer/hm64-decomp

The Harvest Moon 64 decompilation, <https://github.com/harvestwhisperer/hm64-decomp> (commit
9824b88), by its contributors, dedicated to the public domain under CC0 1.0 Universal
(<https://creativecommons.org/publicdomain/zero/1.0/>). No notice is required; this one records
where the facts came from. Taken from it, as addresses, sizes and table values only, no code:

- `tools/hm64-addresses.json` and the reads in `plugin/harvest-moon-64/`: the structs and globals
  the plugin reads (`Player`, `Entity`, `npcInfo`, the map tables).
- `plugin/harvest-moon-64/item-icons.ts`: the tools and holdable-items sprite banks' ROM addresses
  (`config/us/splat.us.yaml`), `toolAnimationIndices` and `keyItemAnimationIndices`
  (`src/game/overlayScreens.c`), and the
  sprite layouts `setBitmapFormat`, `setBitmapFormatAndSize`, `getPalettePtrType2` and
  `getAnimationFrameMetadataPtrFromFrame` read (`src/system/`).

## Isotarge/ScriptHawk

ScriptHawk, <https://github.com/Isotarge/ScriptHawk> (commit 31b51aa). Its Donkey Kong 64 module
(`games/dk64.lua`) names the game's actor types; `plugin/donkey-kong-64/actors.ts` takes the
names of the enemy and NPC types it shows from that list (each checked against the ROM's
placements). No code is used.

```text
MIT License

Copyright (c) 2022 Isaac Miell

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## moisesPC/cvlod_extendedStageSelect

cvlod_extendedStageSelect, <https://github.com/moisesPC/cvlod_extendedStageSelect> (commit
64baa2c). Its headers (`include/game/`) give `plugin/castlevania-legacy-of-darkness/` three sets
of facts, each checked against the game's RAM and screen: the model node's field offsets
(`model_info.h`), the meanings of the game state ids (`gamestate.h`), and the save's layout (`save.h`): its
character byte, its event flags (46 u32 at its start) and the difficulty bits of its flags word
(Easy, Normal, Hard). No code is used.

```text
MIT License

Copyright (c) 2026 moisesPC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## n64decomp/sm64

The Super Mario 64 decompilation, <https://github.com/n64decomp/sm64> (commit 9921382), by the
n64decomp contributors, dedicated to the public domain under CC0 1.0 Universal
(<https://creativecommons.org/publicdomain/zero/1.0/>). No notice is required; this one records
where the code came from. Derived from it:

- `plugin/super-mario-64/level-script.ts`: the level-script commands of `include/level_commands.h`
  and `src/engine/level_script.c` (`OBJECT_WITH_ACTS`, its model byte included, `MACRO_OBJECTS`,
  `LOAD_MODEL_FROM_GEO` and `LOAD_MODEL_FROM_DL` as `level_cmd_place_object`,
  `level_cmd_set_macro_objects`, `level_cmd_load_model_from_geo` and `_dl` read them), and the
  level table, the shared segments and models of `levels/scripts.c` and its global scripts
  (`script_func_global_N`).
- `plugin/super-mario-64/collision.ts`: the collision data as `load_area_terrain`,
  `load_static_surfaces`, `surface_has_force` and `read_surface_data` read it
  (`src/engine/surface_load.c`), with the surface types of `include/surface_terrains.h`, the
  special objects as `spawn_special_objects` reads them (`src/game/macro_special_objects.c`)
  the environment regions as `find_water_level` and `find_poison_gas_level` read them, and the
  static floor under a point as `find_floor` finds it (`src/engine/surface_collision.c`, with
  the partition order of `add_surface_to_cell` in `surface_load.c`).
- `plugin/super-mario-64/special-presets.ts`: the shape of `sSpecialObjectPresets`
  (`include/special_presets.inc.c`, its model field included) and of `sMacroObjectPresets` before
  it (`include/macro_presets.inc.c`, its model field included), read from the player's ROM.
- `plugin/super-mario-64/objects.ts`: written from the decomp's code, not copied from it. Which
  objects an area spawns and where (`spawn_objects_from_info`, `spawn_macro_objects`,
  `convert_rotation`, `spawn_special_objects`), the behaviour-script commands and their lengths
  (`data/behavior_data.c`, `src/engine/behavior_script.c`), the native inits that move a solid
  object, the object collision model and its transform (`load_object_collision_model`,
  `transform_object_vertices`, `obj_build_transform_from_pos_and_angle`,
  `mtxf_rotate_zxy_and_translate`, `obj_apply_scale_to_matrix`) and the sine table's values
  (`include/trig_tables.inc.c`).
- `plugin/super-mario-64/lost-cap.ts`: where the file says Mario's cap is (`src/game/save_file.c`,
  `src/game/behaviors/cap.inc.c`, `src/game/interaction.c`).
- `plugin/super-mario-64/levels.ts`: each level's course, from `levels/level_defines.h`.
- `plugin/super-mario-64/hud-icons.ts`: where the HUD's coin, Mario's head and star glyphs sit in
  segment 2 (`assets.json`, `bin/segment2.c`), decoded from the player's ROM, never committed.
- `plugin/super-mario-64/star-homes.ts`: where a star giver's code sets the star's spawn position
  (each call's function and offset, from the decomp's build), read from the player's ROM; the
  positions themselves are never committed.
- `plugin/super-mario-64/pins.ts`: which behaviours an area places that a player hunts, the
  star index as `interact_star_or_key` and `exclamation_box_spawn_contents` give it
  (`sExclamationBoxContents`), the star doors' star counts (`interact_door`), and the act masks
  `level_cmd_place_object` tests.
- `plugin/super-mario-64/star-givers.ts`: the stars a boss, a race, an NPC or a puzzle gives:
  each giver's star home (its `spawn_default_star` arguments in `src/game/behaviors/*.inc.c` and
  `sKoopaTheQuickProperties`), the parameters each giver's code reads before giving one, the
  Toads' and MIPS's castle stars (`src/game/mario_misc.c`, `mips.inc.c`) and the slide's timed
  star (`pss_end_slide`, `src/game/interaction.c`).
- `plugin/super-mario-64/display-lists.ts`: written from the decomp's code, not copied from it.
  The geo layout's commands and their lengths and nesting (`src/engine/geo_layout.c`,
  `GEO_BILLBOARD`, `GEO_RENDER_RANGE` and `GEO_SWITCH_CASE` among them, from
  `include/geo_commands.h`; `geo_process_level_of_detail`, `geo_switch_area` and
  `geo_switch_anim_state` for what those draw), `MODEL_NONE` (`include/model_ids.h`), the drawing layers
  (`include/sm64.h`), the F3D_OLD display-list commands the levels are built with
  (`include/PR/gbi.h`), and the static objects drawn with their models (`bhvStaticObject`,
  `data/behavior_data.c`; `special_level_geo_03`, `include/special_presets.inc.c`).
- `plugin/super-mario-64/floors.ts`: the surface types of `include/surface_terrains.h` that
  are lava and quicksand.
- `plugin/super-mario-64/source.ts`: the red coins and secrets taken this visit, as
  `unload_deactivated_objects_in_list` and `set_object_respawn_info_bits` mark them in the
  current area's macro object list (`src/game/object_list_processor.c`, `struct Area`).
- `plugin/super-mario-64/act-names.ts`: where the act names are (`seg2_act_name_table`,
  `text/define_text.inc.c`, `star_select.c`) and the charset they are written in
  (`charmap.txt`), read from the player's ROM; no name is committed.

## madler/zlib: puff.c

zlib's reference inflate, `contrib/puff/puff.c`, <https://github.com/madler/zlib>. Derived from
it, and altered (rewritten in TypeScript, reading the sandbox's byte arrays, throwing on bad
input):

- `plugin/inflate.ts`: GoldenEye's raw DEFLATE decoder, after puff's `construct()`, `decode()`,
  `stored()`, `codes()`, `fixed()` and `dynamic()`.

```text
Copyright (C) 2002-2013 Mark Adler, all rights reserved
version 2.3, 21 Jan 2013

This software is provided 'as-is', without any express or implied
warranty.  In no event will the author be held liable for any damages
arising from the use of this software.

Permission is granted to anyone to use this software for any purpose,
including commercial applications, and to alter it and redistribute it
freely, subject to the following restrictions:

1. The origin of this software must not be misrepresented; you must not
   claim that you wrote the original software. If you use this software
   in a product, an acknowledgment in the product documentation would be
   appreciated but is not required.
2. Altered source versions must be plainly marked as such, and must not be
   misrepresented as being the original software.
3. This notice may not be removed or altered from any source distribution.

Mark Adler    madler@alumni.caltech.edu
```

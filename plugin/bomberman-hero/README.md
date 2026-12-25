---
gameId: bomberman-hero
title: Bomberman Hero
builds:
  - id: NBDE.0
    label: US N64 ROM (sha1 a36364b7…)
    verification: tas_verified
map:
  status: partial
  assetSource: local_rom
  geometry: vector_surfaces
  layers: single
  controls:
    panZoom: true
    rotate2d: false
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: false
  actors:
    enemies: dots
    npcs: none
    rivalsOrPlayers: none
  pins:
    exits: false
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: true
    customNotes: false
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [health, bombs, fire, gems, score]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: true
  reference: [planets, scoring, pickups]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Bomberman Hero

Built from GameShark leads, the game's own debug display and its code, checked across a TAS replay and cross-checked against a work-in-progress decompilation:
the map the game is on (its planet, area and stage), the player's position and facing on a
top-down map of that stage built from the player's ROM, with the enemies of 26 types where they are, the HUD (health, bombs, fire, gems,
score), which stages are cleared, with their clear points, and the save slot's gold (Adok) bombs and
treasures, pinned on their stages' maps with the other pickups placed there; and a Ref panel on the planets, clear
points and medals, and the pickups.

## Builds & Asset Extraction

- **Supported Build (`NBDE.0`)**: the US N64 ROM (`sha1 a36364b7e59351f7551ab351cb3b41ebc4be285b`, from `gameslate drive sha1` on the local ROM, 2026-12-13), the one TASVideos 8700S was made on.
  - Decomp search (2026-12-07): Bomberhackers/bmhero decompiles the US ROM (WIP, no licence: facts only; its `splat.yaml` names this ROM's sha1); BMHeroRecomp uses its headers. It was found after the pack was built, so the addresses were found from a TAS replay (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"), and `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **The decomp's role**: a cross-check and a source of names, read at commit a07c57e. Every address and layout the pack uses matches a decomp symbol or struct field (`gHealthCount`, `gMaxHealth`, `gBombCount`, `gFireCount`, `gGemCount`, `gScore`, `gCurrentLevel`, `gLevelInfo`, `gObjects` and `struct ObjectStruct`, `gView`, the object ids of `enum ObjIds`, and the unnamed `D_` globals at the stage table, save slot, save area, fade and placement table), and `addresses.ts` names each. It also gave what the replay couldn't: which object types are enemies (the type table `gObjInfo`, Map), the camera's field of view, and the gem and score caps. Nothing of its code is here: only names, layouts and constants.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replay's snapshots with `gameslate drive codes`; and the debug display left in the ROM, whose format strings (`STAGE=%d AREA=%d MAP=%d CLEAR=%d`, `PLAY.POS X=%5d Y=%5d Z=%5d`, `PLAY.ROT …`) name the globals its code reads.
- **Asset Extraction** (`assets.ts`, from the player's own US ROM, nothing committed): one map for each of the 95 maps play happens on (a record with a planet, and not an event's), named by the planet, area and stage its record gives (`Planet 3, area 3, stage 1`; with its map number when two maps share a stage).
  - **Tables**: `mapRecords` (0x8010B3FC), `mapFiles` (0x80108238) and `areaStages` (0x80103B3C) are static data, at their RAM address less 0x8000DAE0 in the ROM. A map's file entry gives the ROM span of its model file and, in three words at +0x14, +0x18 and +0x1C, the offset in it of up to three models (0xFFFFFFFF for none).
  - **Packing**: each file is a u32 little-endian packed length, then a textbook LZSS stream (4096-byte window, `lzss.ts`).
  - **Licence**: no code is ported, from the game or from the decomp (which has no licence and is read for facts only). `lzss.ts` is the textbook LZSS algorithm written here; only its parameters (the window's start at 4078, the little-endian u32 length prefix) are facts taken from the game's unpacker at 0x80014BA0. The addresses, the tables' layouts and the model format are facts read from the ROM and the replay's RAM.
  - **Model**: each of a file's models is a header (`0x3634`), then 12-byte entries; those with the float 1.0, up to the one marked 1, are F3DEX display lists in segment 2 (based at that model's header) whose vertices are in world units. `model.ts` walks them; `maps.ts` draws every model the file entry names.

## Map

- **Partial**: each map's floors (the triangles that face up, from every model its file entry names), in eight height bands drawn low to high, x right and z down: the view from above, unmirrored. Walls and ceilings are left out.
- **Player**: the position (x, z on the map, y for height) and facing (an arrow; a facing θ looks along (sin θ, cos θ), so the arrow turns 180 − θ). Placed only in play: not under a fade (loading, the results and planet screens) nor on an event map (story scenes).
- **Pins** (`placements.ts`): each map's gold bombs and treasures, where its placement list (the ROM's table at 0x8010BC30, the list the game's spawner places objects from) puts them, each shown collected once its save bit is set. Treasure pins are hidden unless the game places treasures (the byte at 0x80177630 isn't 0).
  - The pickups whose effect the pickup code shows, from the same lists: extra bombs, fire, hearts, full hearts and extra lives under `Power-ups and hearts`, and gems (1 and 5) under `Gems`, off until asked for. Nothing saves them, so they have no collected state: a pin stays when its pickup is taken.
- **Enemies** (`source.ts`, `OBJECT_TYPE.enemies` in `addresses.ts`): a dot for each live object of an enemy type in the placed slots (14 to 77 of the object array), where it is now, in the map's frame (the floats the player's own position is read from), only in play and not on a boss map. 26 types: each is one the decomp's type table (`gObjInfo`, 0x80124D90) marks as an enemy (a creature, which the homing bomb steers at, hurts on touch and scores when killed), was seen on the screen as a creature where the camera puts its object, and moved since it was placed (Verification); the id table holds the frames.
- **Not drawn**: bosses, hazards, platforms and every other placed object (Limitations).

## Vitals, Inventory, Missions & Reference

- **Health**: the bar's red segments, out of its length (4 to 8 segments; it grows by one each time the gems pass 200, as the pickup code and the replay show).
- **Bombs and fire**: as the HUD shows them; the game stores each one less.
- **Gems**: the HUD's count.
- **Score**: the HUD's score, on stage maps (kind 0); the game keeps it in tens (`gScore`). Elsewhere gScore is a timer (`func_8006AD28`) in the same place on the HUD, so no score is sent there.
- **Where**: planet, area and stage, from the map's record.
- **Missions**: one a stage, `Stage 3` under `Planet 1, area 2`, for the 72 stages the game's area table lists (planets 1 to 4 by area, planet 5's seven and planet 6's three), done once the game's stage table counts the stage cleared.
- **Progress**: `Stages cleared` (of 72), `Clear points` (of 360: each cleared stage's 1 to 5, as the planet screens show them), `Gold bombs` (of 24) and `Treasures` (of 24). Treasures are read only while the game places them (the byte at 0x80177630 isn't 0); otherwise their count and checklist read not tracked, as their pins are hidden.
- **Checklists** (`checklists.ts`, BMH-01): `Stages cleared` opens the 72 stages, ticked as the game counts each cleared; `Clear points` opens them again, ticked at the full 5. Rows are headed by planet and area.
- **Collectibles** (`collectibles.ts`): the 24 gold (Adok) bombs and the 24 treasures (three sets of 8), each named for itself ("Gold bomb 3", "Treasure 2 of set 1") with its stage on the Where line, and collected once the save slot's bit is set: the pickup code sets bit n for an object whose parameter is n, and each stage's placement list holds the object with that parameter. Which bit is on which stage is an id table from the ROM (`GOLD_BOMBS`, `TREASURES`), checked against the player's ROM; no position is committed.
- **Reference** (`reference.ts`): the planets in order with their areas' stage counts; clear points, planet medals (gold's rule on the Needs line; the lower medals' totals aren't given, so no tiers) and the secret planet, what opens it on its own Needs line; what each pickup does. In our own words; the pickups' effects are read from the game's pickup code (0x80022B54), the medal rule from its medal check (0x800697F0), and planets 2 and 3's names from their planet screens.
- **AI**: where the player is, the HUD, the stages cleared, clear points and gold bombs as facts, and a chip when one health segment is left.

## Caveats

What ships with a known gap, in a line or two each. [Limitations](#limitations) has the detail,
and [Verification](#verification) what each was checked by.

- **Checked against a TAS replay only:** nothing has been checked on the gaming PC
  (`tas_verified`).
- **Gold bombs (untested):** read from the save's bits as the game's pickup code sets them; the
  replay set them one at a time on the stage each belongs to, but no screen showing them (the gold
  bomb screen) was reached.
- **Treasures:** never seen placed, so their checklist reads not tracked.

## Limitations

- **Not shown:** enemies of types outside the id table. The decomp's type table marks 109 types as enemies; 83 of them no snapshot confirms, so they stay out until one does. Seen in the replay but never moving off their placement (or moving in only one sighting): 0x72, 0x8E, 0x8F, 0x93, 0xA0, 0xA1, 0xA9, 0xAD, 0xB3, 0xB6, 0xB7, 0xC1, 0xCB, 0xD6, 0xDB, 0xEE, 0xF0, 0xFE, 0x10A, 0x110, 0x111, 0x117, 0x118, 0x124, 0x13B, 0x145, 0x149, 0x14D, 0x154, 0x158, 0x15B, 0x15C, 0x15F (skull bombs that sit still), 0x160, 0x174. Moving, but not where a screen showed a creature (out of view, or nothing drawn there): 0x79, 0x7E, 0x80, 0x98, 0xA3, 0xAB, 0xB9, 0xE9, 0x127, 0x166, 0x16D. Never seen: 0x70, 0x73, 0x75, 0x86, 0x87, 0x95, 0x9C, 0x9E, 0xA4, 0xA5, 0xA6, 0xBB, 0xBF, 0xC0, 0xD0, 0xD1, 0xDC, 0xDD, 0xDE, 0xE1, 0xE3, 0xE4, 0xEC, 0x12B, 0x130, 0x137, 0x142, 0x151, 0x15E, 0x162, 0x16E, 0x178, 0x17C, 0x17E, 0x17F, 0x180, 0x181 (some are likely bosses). Next: runs with close snapshots on their stages, each type to its screen.
- **Not shown:** bosses (their bodies sit still at a fixed place while their parts and attacks move), hazards (lava pillars, spikes, rolling snowballs, skull bombs), moving platforms, and spawners such as the robot dispenser on planet 1's first stage (0x187, which never leaves its place). None is a dot: a boss and its parts aren't told apart, and the rest don't act on their own. A boss map sends no enemy list at all, so a fight doesn't read as "no enemies".
- **Not shown:** crystal keys, the card key and data disk and the bomb type (GameShark leads 0x80165242, 0x80165247, 0x80165248, 0x80165250): the HUD never showed a key count or a card in the snapshots checked. The decomp's pickup code (`func_80022B54`) explains the bytes: 0x80165242 counts crystal keys (`OBJ_ITMKEYCR`) and also each screw creature (`OBJ_NEJI`) destroyed, which is why it read 9 at 242500 among the screws; 0x80165247 is set by the data disk (`OBJ_ITMFLOPY`), 0x80165248 by the ID card (`OBJ_ITMIDC`); 0x80165250 is the bomb type (0 to 3, set by `OBJ_ITMSOLT`, `OBJ_ITMFREEZ` and `OBJ_ITMREMOT`), beside the suit, transform and glove bytes at 0x80165258, 0x80165260 and 0x80165268. The top of the HUD shows an icon for the power-up held (a vest at 5000, 40000 and 72500 as 0x80165258 reads 1; a glove at 190000 as 0x80165268 reads 1); not tracked yet, since what each icon is called wasn't checked.
- **Not shown:** the timer on bonus and boss maps (the record's kinds 1 and 2): there the HUD's number counts down from 10000 (`gScore` from 1000, `func_8006AD28`; frames 50000, 62500, 125000, 175000 and 210000), and the score counter is left out rather than showing it as a score.
- **Not shown:** areas 2 and 3 of planets 5 and 6: the area table gives each one stage pointing at area 1's list, so they aren't listed as stages.
- **Not shown:** the inner entries of each model after its display lists (a word of 7, then another) aren't decoded. With every model of a map's file drawn, all 82 snapshots in play land on their map's drawing.
- **Not shown:** walls and ceilings aren't drawn, only floors; the map is flat, seen from above, and can't be turned or tilted; there are no exit pins.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Not shown:** at the default spoiler level an uncleared stage's row reads "?", and Ask tells more (gameslate#256). Clear points' rows are stages, ticked at 5 points; a stage's own rating isn't written on its row.
- **Not shown:** enemies' health: 22 of the 26 kinds on the Map had one hit left in every one of the replay's snapshots, and the four that take two (0x171, 0xBA, 0xC3 and 0xD4) are given it as they are made (`unk100`), with no full amount kept beside it. Bosses aren't on the Map.
- **Can be wrong:** an enemy shows where its object is, which for a creature the game draws from several parts may be its base rather than its middle (0x7F's marker sits where its spring meets the floor). A dot's id is its object slot, so a creature the game puts in a slot another has left takes that one's id.
- **Can be wrong:** with the treasure byte at 1 to 4, or in save slot 3 (both set only on start-up menu paths the replay never took), the other reads (the map, the stage table, the phase) are unchecked: they were verified only in slot 0 with the byte at 0. Slot 3's save bytes are read where the code's own indexing puts them.
- **Can be wrong:** a pickup pin stays on the map after the pickup is taken (no save bit marks it), and a pickup not placed from the list (a drop: two extra bombs in the replay) has no pin.
- **Can be wrong:** the gold bombs and treasures are read from the game's code and data, not from a screen: no snapshot shows a pickup or the 24-cell gold bomb screen (code at 0x80070030). The save run (2026-12-07) read all 24 gold bits set in slot 0, but never reached a screen that shows them. The 21 gold bits the replay sets rise one at a time, each while the game is on the stage the table names (or leaving it), and the 17 gold bomb objects the snapshots hold (24 sightings, bits 1 to 6, 8 and 10 to 18 and 20) each sit on the map their bit's placement names (bit 1's at 22500 exactly at its placed position).
- **Can be wrong:** the treasures were never seen: the replay never placed one (0x80177630 reads 0 throughout; stores of 1 to 4 sit on start-up menu paths not taken), so their pins stay hidden and their count and checklist read not tracked. Their sets and bits come from the pickup and spawner code alone. The pack doesn't name what those other menu paths start.
- **Can be wrong:** a gold bomb or treasure shows collected as soon as its bit is set. On two of the game's stage exits (0x80083860, when 0x8016E3CC reads 4 or 1) it copies back the sets saved as the stage began, so one taken in a stage left that way reads collected until then. The replay never left a stage so.
- **Can be wrong:** a stage can read cleared, at 1 clear point, before its results screen: the replay's 1/1/2 at 10000, 1/2/3 at 37500 and 4/1/2 at 220000, each the stage whose clear also opened a later stage (1/1/4, 1/2/5, 4/1/4). The game's own stage-select code counts 1 as cleared, so the mission shows done there.
- **Can be wrong:** a hacked save's numbers read past normal play, as the game holds them (decided 2026-12-17: they are the game's own): the gems past 199 (normal play takes 200 off once a pickup reaches 200), the score past the game's cap of 99990 or below 0 (`Score_Update` holds its tenths to 9999; it is read signed, as the game keeps it), health past the bar's length, a bar outside its 4 to 8 segments (0 too, once any other HUD value is set: only a HUD all 0 reads as the start-up screens, the boot's cleared memory, as the game keeps no mode byte to read), and bombs and fire past the HUD's one digit. Only the position (the maps' s16 range) and the facing (0 to 360) are refused, as no map can draw them.
- **Can be wrong:** not confirmed live: checked against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.
- **Not supported:** a save slot other than 0 or 3 (the only values the code stores at 0x8013488C; 0 throughout the replay) throws.
- **Not supported:** the title menu, file select, pause and game-over screens aren't recognised: the replay from power-on goes from the licence screen through white fades into the opening room by frame 1200, so none of them was seen. The save run (2026-12-07) went through the title, the file screen and the Score pages with the bar's length still 0, so all of it read as `Start-up screens` and a loaded file's stages and clear points aren't shown until a game starts. Before a game is set up (the boot and licence screens: the bar's length still 0, which no code writes) the pack reports the title phase at `Start-up screens` and nothing else, without reading the map or the stage table; the HUD's health, bombs, fire, gems and score read 0 there too, as at frames 200 to 600; a bar of 0 with any of them set reads as play. A bar of 0 is the one bound on a player's value kept, because the game keeps no mode byte to tell cleared memory from play: in the decomp (`func_80083180`) the title, the file screens and play are calls in turn, each loading its own overlay at 0x80330000, and no variable records which one runs. A hacked bar of 0 with every other HUD value 0 too reads as the start-up screens. A map index past the 192 tables is refused, a record pointer outside the static data, or a stage-table value the game never writes (7 to 15).
- **Not supported:** map 6E (its record's kind 5) was never seen in the replay, so a poll on it throws rather than guess whether it is play or a scene. Its map is still drawn, since its record names a planet.
- **Not supported:** any build but the US ROM (`NBDE.0`).

## Verification

- **Enemies, 2026-12-07** (`placements.test.ts`, with `BMH_ROM`, `BMH_SNAPSHOTS` and `BMH_ENEMY_RUNS`): the camera found in RAM (`CAMERA`, the decomp's `gView`: the look-at, the eye and the up) puts each object on the screen, and a creature stood at that place in these snapshots of TAS 8700S: 0x138 a domed robot at the foot of the screen, its base just below the frame (10000), 0x7F a red hopping creature beside the player (22500), 0x8C walking bombs (27500), 0x136 armoured robots (57500, 60000, 92500), 0xBD blue rays (80000), 0xA2 a red blob (95000, 105000), 0x8B red spiked creatures (132500, 135000, 137500), 0x13A robots on hover boards (142500), 0xBA a round yellow creature (160000), 0x88, 0x89 and 0x8A yellow ball creatures with arms (162500; 182500, 185000, 190000; 200000), 0x6F a cone-headed creature (165000), 0xBC pink squid-like creatures (195000, 200000); and, added 2026-12-07 from the decomp's type table, 0xC8 a yellow chick (5000), 0xC4 a white hen, its object at its feet, and 0xC5 yellow chicks (25000), 0xBE a spider-legged creature (40000), 0xB8 a small orange-headed creature on a mound (72500), 0x96 a one-eyed spiked creature with an orange body (80000), 0x122 a blue capsule drone (100000), 0x171 a blue fish in the water (115000), 0x94 flying swords (152500), 0xC3 a robot with antennae (157500), 0xD4 red flower creatures (222500), 0x167 floating ice crystals (225000). Across the replay's 87 snapshots in play, every type is off its map's placement record (more than 10 units: moved since placed) in two sightings or more; the test pins each type's count, and checks that the source sends exactly the live objects of these types (its wiring, not the offsets). "In view" uses the decomp's projection (`guPerspective`, a 50° vertical field of view at 4:3) with a quarter's margin. With `BMH_ROM`, every type's entry in the ROM's `gObjInfo` (0x80124D90, 0x60 bytes a type) has the marks of an enemy (no block or pickup flags, a homing-bomb target, hurts on touch, scores), each pinned pickup the collect mark, and the robot dispenser 0x187 no target mark; only whether each byte is zero is checked, no value is copied.
- **Decomp cross-check, 2026-12-07**: Bomberhackers/bmhero at a07c57e (its `splat.yaml` names the ROM's sha1). Each address and layout in `addresses.ts` was compared with the decomp's `tools/symbol_addrs.txt`, `include/variables.h`, `include/obj.h`, `include/types.h` and `splat.yaml` (the code segment at ROM 0x1000 for 0x80000400, the data at 0x4DFF0 for 0x8005BAD0 to 0x80134790, the placement lists at 0x2193A0 for 0x80300000, `sizeof(struct ObjectStruct)` 0x150 over 207 objects, the save slot's 0x78 bytes): all match, and `addresses.ts` names each. No mismatch was found.
  - **Replay window**: the replay resumed at 22500 with a snapshot every 15 frames to 22920 (BizHawk 2.8; stopped there, its memory had grown past 6 GB): 28 snapshots from 22515, 405 frames: each 0x7F object travels over 800 units while live (the test pins more than 500). Its screens came out stale, so the screen check is the replay's own 22500.
  - **No save runs**: a run from a save stops at the loaded save (the maintainer's rule of 2026-12-07: a boot recipe runs from power-on to the loaded save, never on into a stage), so no enemy here rests on a run from a save.

- **Save run, 2026-12-07** (`stages.test.ts`, with `BMH_SAVE_SNAPSHOTS` set): the US ROM in BizHawk 2.9.1 (`gameslate drive attract`, 7800 frames, a snapshot every 60), from a 512-byte EEPROM save shared on GameFAQs (1148; the file screen shows four files), following `verify/bomberman-hero-load-save.steps` blind to file 1's Score pages, each judged by BizHawk's screenshot afterwards. Planet 1's page (6180) shows the medals 4,3,5,4,4 / 4,3,4,2,3,3,2 / 4,3,2,4 by area with a clear-point total of 54, and planet 2's (7200) 2,1,2,3,2 / 2,2,1,4,1,1 / 4,3,5,1, total 34: the stage table read each medal, so the values 1 to 4 are checked as well as 5. An earlier run's page for planet 5's area 1 showed 4,4,2,5,5,3,1, as the same save's bytes read. The save slot byte read 0. The gold bomb bits read all 24 set, but no screen showing them was reached, so they stay unchecked. Every frame read as `Start-up screens` (no game set up), without a throw.
- `collectibles.test.ts` and `placements.test.ts`: the bit tables against the ROM's placement lists (with `BMH_ROM`); the placement reader (the end record, a record the spawner skips at 30000, a pointer outside the lists) and the pins and their conditions on a synthetic ROM; with `BMH_SNAPSHOTS`, every gold bomb object in the replay's object arrays lies on its bit's map, and bits 0 to 20 rise one at a time, each on or leaving its stage. `source.test.ts` reads the slot's sets (slot 0 and 3, refusing others), counts them and marks each entry, and leaves the treasures' set and count out while the treasure byte is 0; `map.test.ts` puts all 24 gold bomb and 24 treasure pins, and every pickup pin, on their maps' drawings.
- `placements.test.ts`, pickups: each pickup type's pin and category, no pin for other types; with `BMH_ROM`, the pickup switch's jump table (0x8004BD40) sends each pinned type to a case that does what its pin says (an extra bomb and fire load, add 1 to and store their own HUD byte below 3; a heart adds 1 to health below the bar's length, a full heart stores the length; both gem types share the case that puts 1 for 0x25, else 5, into the gems; an extra life calls the routine the gem case calls for a life, below 99); with `BMH_SNAPSHOTS`, of the 287 live pickups in slots 14 to 77 across the replay's frames in play (sightings, not distinct objects), 285 sit within a unit of a placement record of their type on the map being played, and two extra bombs (2000, 75000) on none: drops, or moved since placed.
- `reference.test.ts` checks the Ref panel's sections and, with `BMH_ROM`, that the rules it states are the ROM's: the pickup code's limits (200 gems, a bar of 8, 3 stored bombs and fire) and each planet's top-medal threshold, its stage count times 5. The ROM's instructions are decoded (`plugin/mips.ts`: the instruction, its immediate, the globals a case loads and stores, the routines it calls), so no instruction word is committed.
- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`, the stage table by table (locked, open, cleared at 1 to 5, refused past them); `lzss.test.ts`, `model.test.ts` and `map.test.ts` drive the unpacker, the display-list walk, the drawing (where the affine puts a floor, which way the arrow points), the models a file entry names, and the extractor with a synthetic ROM.
- **TAS replay, 2026-12-04**: TASVideos 8700S ("100%", Captain_Forehead, BizHawk 2.8, the same ROM), replayed in BizHawk 2.8 by `gameslate drive tas --emulator bizhawk` with a snapshot every 2500 frames. The run was stopped at frame 242500 of 307110; its 97 snapshots were filed afterwards. On 2026-12-06 the same movie was replayed from power-on with a snapshot every 200 frames to 2400.
  - **Start-up** (`map.test.ts`): frames 200 to 600 (the boot, the licence screen, a white screen) read the bar's length 0 and report the title phase, with every HUD value 0; from 800 it is 4 (800 is no longer the title), and frames 1200 to 2400 in play land on their map's drawing.
  - **Gems** matched the HUD at 14 frames, from 26 to 195. **Health** matched the bar at 4/4, 1/4, 2/5 and 8/8. **Bombs and fire** read one less than the HUD at 2/3, 3/4 (bombs) and 1/2, 2/3, 3/4 (fire). **Score** read a tenth of the HUD at 350 and 135 on stage maps, and at 859 and 985, which were the timer on a boss and a bonus map (62500, 175000; `placements.test.ts` checks no score is sent on the five such frames in play).
  - **Maps and position** (`map.test.ts`, with `BMH_ROM` and `BMH_SNAPSHOTS`): all 95 play maps build schema-valid, and every play map's layer words name a model but map 0B's second (0xAF8, map 0E's value, which lands in 0B's texture data: it is skipped); 82 snapshots are in play, and all 82 land on their map's drawing; in 21 snapshots on 20 maps where the player stands, a drawn floor lies within one unit of the position's height, right under it, among them 0E at 45000 (y 0) and 12 at 57500 (y 1298), whose floors are in their second model. 15 snapshots read as loading (fades, results and planet screens) and place nothing.
  - **Stages** (`stages.test.ts`, 2026-12-06): `STAGE_COUNTS` matches the ROM's area table. At the planet screen of 127500 (planet 2, its 15 stages each with the medal 5, and a clear-point total of 75) the table reads 5 for all 15, and the pack counts 31 stages cleared (planets 1 and 2) and 155 points; at 212500 planet 3's first area shows five medals of 5, as its bytes read. The results screens of 1/1/3 (17500), 1/2/6 (47500) and 2/1/5 (90000) show the medal 5 as the stage's byte turns 5.

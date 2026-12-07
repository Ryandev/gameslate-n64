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

Built from GameShark leads, the game's own debug display and its code, checked across a TAS replay:
the map the game is on (its planet, area and stage), the player's position and facing on a
top-down map of that stage built from the player's ROM, with the enemies of 13 types where they are, the HUD (health, bombs, fire, gems,
score), which stages are cleared, with their clear points, and the save slot's gold (Adok) bombs and
treasures, pinned on their stages' maps with the other pickups placed there; and a Ref panel on the planets, clear
points and medals, and the pickups.

## Builds & Asset Extraction

- **Supported Build (`NBDE.0`)**: the US N64 ROM (`sha1 a36364b7…`), the one TASVideos 8700S was made on.
  - **No decompilation** covers this game, so the addresses were found from a TAS replay (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replay's snapshots with `gameslate drive codes`; and the debug display left in the ROM, whose format strings (`STAGE=%d AREA=%d MAP=%d CLEAR=%d`, `PLAY.POS X=%5d Y=%5d Z=%5d`, `PLAY.ROT …`) name the globals its code reads.
- **Asset Extraction** (`assets.ts`, from the player's own US ROM, nothing committed): one map for each of the 95 maps play happens on (a record with a planet, and not an event's), named by the planet, area and stage its record gives (`Planet 3, area 3, stage 1`; with its map number when two maps share a stage).
  - **Tables**: `mapRecords` (0x8010B3FC), `mapFiles` (0x80108238) and `areaStages` (0x80103B3C) are static data, at their RAM address less 0x8000DAE0 in the ROM. A map's file entry gives the ROM span of its model file and, in three words at +0x14, +0x18 and +0x1C, the offset in it of up to three models (0xFFFFFFFF for none).
  - **Packing**: each file is a u32 little-endian packed length, then a textbook LZSS stream (4096-byte window, `lzss.ts`).
  - **Licence**: no decomp covers the game, and no code is ported. `lzss.ts` is the textbook LZSS algorithm written here; only its parameters (the window's start at 4078, the little-endian u32 length prefix) are facts taken from the game's unpacker at 0x80014BA0. The addresses, the tables' layouts and the model format are facts read from the ROM and the replay's RAM.
  - **Model**: each of a file's models is a header (`0x3634`), then 12-byte entries; those with the float 1.0, up to the one marked 1, are F3DEX display lists in segment 2 (based at that model's header) whose vertices are in world units. `model.ts` walks them; `maps.ts` draws every model the file entry names.

## Map

- **Partial**: each map's floors (the triangles that face up, from every model its file entry names), in eight height bands drawn low to high, x right and z down: the view from above, unmirrored. Walls and ceilings are left out.
- **Player**: the position (x, z on the map, y for height) and facing (an arrow; a facing θ looks along (sin θ, cos θ), so the arrow turns 180 − θ). Placed only in play: not under a fade (loading, the results and planet screens) nor on an event map (story scenes).
- **Pins** (`placements.ts`): each map's gold bombs and treasures, where its placement list (the ROM's table at 0x8010BC30, the list the game's spawner places objects from) puts them, each shown collected once its save bit is set. Treasure pins are hidden unless the game places treasures (the byte at 0x80177630 isn't 0).
  - The pickups whose effect the pickup code shows, from the same lists: extra bombs, fire, hearts, full hearts and extra lives under `Power-ups and hearts`, and gems (1 and 5) under `Gems`, off until asked for. Nothing saves them, so they have no collected state: a pin stays when its pickup is taken.
- **Enemies** (`source.ts`, `OBJECT_TYPE.enemies` in `addresses.ts`): a dot for each live object of an enemy type in the placed slots (14 to 77 of the object array), where it is now, in the map's frame (the floats the player's own position is read from), only in play. 13 types: each was seen on the screen as a creature where the camera puts its object, and moving since it was placed (Verification); the id table holds the frames.
- **Not drawn**: bosses, hazards, platforms and every other placed object (Limitations).

## Vitals, Inventory, Missions & Reference

- **Health**: the bar's red segments, out of its length (4 to 8 segments; it grows by one each time the gems pass 200, as the pickup code and the replay show).
- **Bombs and fire**: as the HUD shows them; the game stores each one less.
- **Gems**: the HUD's count.
- **Score**: the HUD's score; the game keeps it in tens.
- **Where**: planet, area and stage, from the map's record.
- **Missions**: one a stage, `Stage 3` under `Planet 1, area 2`, for the 72 stages the game's area table lists (planets 1 to 4 by area, planet 5's seven and planet 6's three), done once the game's stage table counts the stage cleared.
- **Progress**: `Stages cleared` (of 72), `Clear points` (of 360: each cleared stage's 1 to 5, as the planet screens show them), `Gold bombs` (of 24) and `Treasures` (of 24). Treasures are read only while the game places them (the byte at 0x80177630 isn't 0); otherwise their count and checklist read not tracked, as their pins are hidden.
- **Collectibles** (`collectibles.ts`): the 24 gold (Adok) bombs and the 24 treasures (three sets of 8), each named by its stage and collected once the save slot's bit is set: the pickup code sets bit n for an object whose parameter is n, and each stage's placement list holds the object with that parameter. Which bit is on which stage is an id table from the ROM (`GOLD_BOMBS`, `TREASURES`), checked against the player's ROM; no position is committed.
- **Reference** (`reference.ts`): the planets in order with their areas' stage counts; clear points, planet medals and what opens the secret planet; what each pickup does. In our own words; the pickups' effects are read from the game's pickup code (0x80022B54), the medal rule from its medal check (0x800697F0), and planets 2 and 3's names from their planet screens.
- **AI**: where the player is, the HUD, the stages cleared, clear points and gold bombs as facts, and a chip when one health segment is left.

## Limitations

- **Not shown:** enemies of types outside the id table. The table holds only the 13 types the screens confirmed (Verification); the game has many more creature types, seen in no snapshot or in one only (0xA9, 0xAD, 0xB6, 0x160: seen once, or never away from where they were placed). No rule in the type table singles enemies out: types the screens show as creatures mostly have the bytes +0x10 = 0, +0x11 = 1 and +0x16 = 10, but that is a lead, not checked on enough types to use. Next: more runs on other stages, each type to its screen.
- **Not shown:** bosses (their bodies sit still at a fixed place while their parts and attacks move), hazards (lava pillars, spikes, rolling snowballs, skull bombs), moving platforms, and spawners such as the robot dispenser on planet 1's first stage (0x187, which never leaves its place). None is a dot: a boss and its parts aren't told apart, and the rest don't act on their own.
- **Not shown:** crystal keys, the card key and data disk and the bomb type (GameShark leads 0x80165242, 0x80165247, 0x80165248, 0x80165250): the HUD never showed them in the snapshots checked, and the key byte reads 9 at 242500, which isn't a key count.
- **Not shown:** areas 2 and 3 of planets 5 and 6: the area table gives each one stage pointing at area 1's list, so they aren't listed as stages.
- **Not shown:** the inner entries of each model after its display lists (a word of 7, then another) aren't decoded. With every model of a map's file drawn, all 82 snapshots in play land on their map's drawing.
- **Not shown:** walls and ceilings aren't drawn, only floors; the map is flat, seen from above, and can't be turned or tilted; there are no exit pins.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Can be wrong:** an enemy shows where its object is, which for a creature the game draws from several parts may be its base rather than its middle (0x7F's marker sits where its spring meets the floor).
- **Can be wrong:** with the treasure byte at 1 to 4, or in save slot 3 (both set only on start-up menu paths the replay never took), the other reads (the map, the stage table, the phase) are unchecked: they were verified only in slot 0 with the byte at 0. Slot 3's save bytes are read where the code's own indexing puts them.
- **Can be wrong:** a pickup pin stays on the map after the pickup is taken (no save bit marks it), and a pickup not placed from the list (a drop: two extra bombs in the replay) has no pin.
- **Can be wrong:** the gold bombs and treasures are read from the game's code and data, not from a screen: no snapshot shows a pickup or the 24-cell gold bomb screen (code at 0x80070030). The save run (2026-12-07) read all 24 gold bits set in slot 0, but never reached a screen that shows them. The 21 gold bits the replay sets rise one at a time, each while the game is on the stage the table names (or leaving it), and the 17 gold bomb objects the snapshots hold (24 sightings, bits 1 to 6, 8 and 10 to 18 and 20) each sit on the map their bit's placement names (bit 1's at 22500 exactly at its placed position).
- **Can be wrong:** the treasures were never seen: the replay never placed one (0x80177630 reads 0 throughout; stores of 1 to 4 sit on start-up menu paths not taken), so their pins stay hidden and their count and checklist read not tracked. Their sets and bits come from the pickup and spawner code alone. The pack doesn't name what those other menu paths start.
- **Can be wrong:** a gold bomb or treasure shows collected as soon as its bit is set. On two of the game's stage exits (0x80083860, when 0x8016E3CC reads 4 or 1) it copies back the sets saved as the stage began, so one taken in a stage left that way reads collected until then. The replay never left a stage so.
- **Can be wrong:** a stage can read cleared, at 1 clear point, before its results screen: the replay's 1/1/2 at 10000, 1/2/3 at 37500 and 4/1/2 at 220000, each the stage whose clear also opened a later stage (1/1/4, 1/2/5, 4/1/4). The game's own stage-select code counts 1 as cleared, so the mission shows done there.
- **Can be wrong:** the gem count's limit isn't known (a byte). Health is held to the bar's length, the bar to its 4 to 8 segments (the game's code starts it at 4 and stops growing it at 8), bombs and fire to the HUD's one digit, the score to its five, the position to the maps' s16 range and the facing to 0 to 360.
- **Can be wrong:** not confirmed live: checked against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.
- **Not supported:** a save slot other than 0 or 3 (the only values the code stores at 0x8013488C; 0 throughout the replay) throws.
- **Not supported:** the title menu, file select, pause and game-over screens aren't recognised: the replay from power-on goes from the licence screen through white fades into the opening room by frame 1200, so none of them was seen. The save run (2026-12-07) went through the title, the file screen and the Score pages with the bar's length still 0, so all of it read as `Start-up screens` and a loaded file's stages and clear points aren't shown until a game starts. Before a game is set up (the boot and licence screens: the bar's length still 0, which no code writes) the pack reports the title phase at `Start-up screens` and nothing else, without reading the map or the stage table; the HUD's health, bombs, fire, gems and score must read 0 there, as at frames 200 to 600, or the poll throws. A health bar outside 4 to 8 segments is refused with an error rather than shown as play, as is a map index past the 192 tables, a record pointer outside the static data, or a stage-table value the game never writes (7 to 15).
- **Not supported:** map 6E (its record's kind 5) was never seen in the replay, so a poll on it throws rather than guess whether it is play or a scene. Its map is still drawn, since its record names a planet.
- **Not supported:** any build but the US ROM (`NBDE.0`).

## Verification

- **Enemies, 2026-12-07** (`placements.test.ts`, with `BMH_ROM`, `BMH_SNAPSHOTS` and `BMH_ENEMY_RUNS`): the camera found in RAM (`CAMERA`: the look-at and the eye) puts each object on the screen, and a creature stood at that place in these snapshots of TAS 8700S: 0x7F a red hopping creature beside the player (22500), 0x8C walking bombs (27500), 0x136 armoured robots (57500, 60000, 92500), 0xBD blue rays (80000), 0xA2 a red blob (95000, 105000), 0x8B red spiked creatures (132500, 135000, 137500), 0x13A robots on hover boards (142500), 0xBA a round yellow creature (160000), 0x88 and 0x89 yellow ball creatures with arms (162500; 182500, 185000, 190000), 0x6F a cone-headed creature (165000), 0xBC pink squid-like creatures (195000, 200000). Across the replay's 87 snapshots in play, every type is off its map's placement record (more than 10 units: moved since placed) in two sightings or more; the test pins each type's count and checks the source sends exactly the live objects of these types.
  - **Replay window**: the replay resumed at 22500 with a snapshot every 15 frames to 22920 (BizHawk 2.8; stopped there, its memory had grown past 6 GB): both 0x7F objects hop more than 800 units in 400 frames. Its screens came out stale, so the screen check is the replay's own 22500.
  - **Save run**: the 1148 save on BizHawk 2.9.1 (`gameslate drive attract`, 10650 frames, a snapshot every 30), following `verify/bomberman-hero-enemies.steps` blind into planet 1's first stage, out of the door and right, then pressing nothing: from 8250 three 0x138 domed robots come out of the dispenser and walk at the player (1390 to 2090 units each), and a 0x7F creature hops on its spring (2640 units), each seen on the screen at its object's place (8400 to 9480) as the health bar falls from 4 to 2. Seven earlier runs found the menu path: the planet screen opens on the save's last planet with the cursor on its last stage (the first run walked into a boss), B twice reaches the planet chooser, and a stick press held 4 frames walks only a few units, so a walk is a press every 5 frames.

- **Save run, 2026-12-07** (`stages.test.ts`, with `BMH_SAVE_SNAPSHOTS` set): the US ROM in BizHawk 2.9.1 (`gameslate drive attract`, 7800 frames, a snapshot every 60), from a 512-byte EEPROM save shared on GameFAQs (1148; the file screen shows four files), following `verify/bomberman-hero-load-save.steps` blind to file 1's Score pages, each judged by BizHawk's screenshot afterwards. Planet 1's page (6180) shows the medals 4,3,5,4,4 / 4,3,4,2,3,3,2 / 4,3,2,4 by area with a clear-point total of 54, and planet 2's (7200) 2,1,2,3,2 / 2,2,1,4,1,1 / 4,3,5,1, total 34: the stage table read each medal, so the values 1 to 4 are checked as well as 5. An earlier run's page for planet 5's area 1 showed 4,4,2,5,5,3,1, as the same save's bytes read. The save slot byte read 0. The gold bomb bits read all 24 set, but no screen showing them was reached, so they stay unchecked. Every frame read as `Start-up screens` (no game set up), without a throw.
- `collectibles.test.ts` and `placements.test.ts`: the bit tables against the ROM's placement lists (with `BMH_ROM`); the placement reader (the end record, a record the spawner skips at 30000, a pointer outside the lists) and the pins and their conditions on a synthetic ROM; with `BMH_SNAPSHOTS`, every gold bomb object in the replay's object arrays lies on its bit's map, and bits 0 to 20 rise one at a time, each on or leaving its stage. `source.test.ts` reads the slot's sets (slot 0 and 3, refusing others), counts them and marks each entry, and leaves the treasures' set and count out while the treasure byte is 0; `map.test.ts` puts all 24 gold bomb and 24 treasure pins, and every pickup pin, on their maps' drawings.
- `placements.test.ts`, pickups: each pickup type's pin and category, no pin for other types; with `BMH_ROM`, the pickup switch's jump table (0x8004BD40) sends each pinned type to a case that does what its pin says (an extra bomb and fire load, add 1 to and store their own HUD byte below 3; a heart adds 1 to health below the bar's length, a full heart stores the length; both gem types share the case that puts 1 for 0x25, else 5, into the gems; an extra life calls the routine the gem case calls for a life, below 99); with `BMH_SNAPSHOTS`, of the 287 live pickups in slots 14 to 77 across the replay's frames in play (sightings, not distinct objects), 285 sit within a unit of a placement record of their type on the map being played, and two extra bombs (2000, 75000) on none: drops, or moved since placed.
- `reference.test.ts` checks the Ref panel's sections and, with `BMH_ROM`, that the rules it states are the ROM's: the pickup code's limits (200 gems, a bar of 8, 3 stored bombs and fire) and each planet's top-medal threshold, its stage count times 5. The ROM's instructions are decoded (`mips.ts`: the instruction, its immediate, the globals a case loads and stores, the routines it calls), so no instruction word is committed.
- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`, the stage table by table (locked, open, cleared at 1 to 5, refused past them); `lzss.test.ts`, `model.test.ts` and `map.test.ts` drive the unpacker, the display-list walk, the drawing (where the affine puts a floor, which way the arrow points), the models a file entry names, and the extractor with a synthetic ROM.
- **TAS replay, 2026-12-04**: TASVideos 8700S ("100%", Captain_Forehead, BizHawk 2.8, the same ROM), replayed in BizHawk 2.8 by `gameslate drive tas --emulator bizhawk` with a snapshot every 2500 frames. The run was stopped at frame 242500 of 307110; its 97 snapshots were filed afterwards. On 2026-12-06 the same movie was replayed from power-on with a snapshot every 200 frames to 2400.
  - **Start-up** (`map.test.ts`): frames 200 to 600 (the boot, the licence screen, a white screen) read the bar's length 0 and report the title phase, with every HUD value 0; from 800 it is 4 (800 is no longer the title), and frames 1200 to 2400 in play land on their map's drawing.
  - **Gems** matched the HUD at 14 frames, from 26 to 195. **Health** matched the bar at 4/4, 1/4, 2/5 and 8/8. **Bombs and fire** read one less than the HUD at 2/3, 3/4 (bombs) and 1/2, 2/3, 3/4 (fire). **Score** read a tenth of the HUD at 350, 135, 859 and 985.
  - **Maps and position** (`map.test.ts`, with `BMH_ROM` and `BMH_SNAPSHOTS`): all 95 play maps build schema-valid, and every play map's layer words name a model but map 0B's second (0xAF8, map 0E's value, which lands in 0B's texture data: it is skipped); 82 snapshots are in play, and all 82 land on their map's drawing; in 21 snapshots on 20 maps where the player stands, a drawn floor lies within one unit of the position's height, right under it, among them 0E at 45000 (y 0) and 12 at 57500 (y 1298), whose floors are in their second model. 15 snapshots read as loading (fades, results and planet screens) and place nothing.
  - **Stages** (`stages.test.ts`, 2026-12-06): `STAGE_COUNTS` matches the ROM's area table. At the planet screen of 127500 (planet 2, its 15 stages each with the medal 5, and a clear-point total of 75) the table reads 5 for all 15, and the pack counts 31 stages cleared (planets 1 and 2) and 155 points; at 212500 planet 3's first area shows five medals of 5, as its bytes read. The results screens of 1/1/3 (17500), 1/2/6 (47500) and 2/1/5 (90000) show the medal 5 as the stage's byte turns 5.

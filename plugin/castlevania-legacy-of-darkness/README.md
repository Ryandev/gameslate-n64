---
gameId: castlevania-legacy-of-darkness
title: 'Castlevania: Legacy of Darkness'
builds:
  - id: ND4E.0
    label: US N64 ROM (sha1 879ead98…)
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
    pointsOfInterest: false
panels:
  vitals: [character, health, status, jewels, gold, subWeapon, powerUp]
  inventory:
    items: partial
    equipment: true
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: [stages]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Castlevania: Legacy of Darkness

Built from GameShark leads and a search of a TAS replay's memory, each value checked across the
replay: the stage, the character (checked in save runs), health, red jewels, the sub-weapon and its power-up, the game's clock, the items
and keys the replay named, and the player's position and facing in his
room, drawn on a map of the room built from the player's own ROM, with the items the room places, each gone once taken.
Gold, the knife and the Deck Key, which the replay never showed, were checked in a live run on the gaming PC (2026-12-07).

## Builds & Asset Extraction

- **Supported Build (`ND4E.0`)**: the US N64 ROM (`sha1 879ead98…`), the one TASVideos 10360S was made on.
  - Decomp search (2026-12-07): none for Legacy of Darkness (GitHub and the awesome-game-decompilations list); fliperama86/cvlod_recomp is a static recompilation, not a decomp; Castlevania 64's (k64ret/cv64, no licence) names the shared engine and is used for facts only.
  - **No decompilation** covers this game, so the addresses were found from a TAS replay (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replay's snapshots with `gameslate drive codes`.
- **Asset Extraction** (`assets.ts`, from the player's own US ROM, nothing committed): one map for each stage the reader names (and each `area-0x..` id), one layer for each map id in it, chosen by the room the player is in. Story scenes get none, nor do the two maps whose room files draw no floor (0x16, and the final battle's arena, 0x2E).
  - **Fact sources** (facts only: no code from any of them is ported): the Castlevania 64 decomp (k64ret/cv64, no licence; the enemy list's layout from its `enemy_list.h`, a count then state + actor entries with the ALIVE/ACTIVE/ATTACKING/DYING flag values, re-measured in this ROM; a sister game on the same engine, so leads only, each re-checked in this ROM and the replay's RAM), fliperama86/cvlod_recomp's symbol list (GPL-3.0, facts only: the map overlays' ROM and RAM ranges; the state manager's symbols `gamestate_change` and `GameStateMgr_execute`, its pointer `0x800C1520`, its state field at +0x24, and the object header's offsets; `EnemyList_init` at 0x80045640, and the notes that the Art Tower knight, actor 0x20DD, sets enemy-list states 0x03 and 0x23; `gfx_build_cull_list`'s camera matrix at 0x801CAE38) and moisesPC/cvlod_extendedStageSelect's headers (MIT, facts only: the model node's field offsets, the game state ids' names, and the save's character byte; `THIRD_PARTY_NOTICES.md`).

## Map

- **Status (`partial`)**: each room the player stands in is drawn from his own ROM, with his position and heading on it, the items its spawn lists place, and the enemies of eight types as dots (other types are left out: Limitations). Not drawn yet: what actors draw (the boat, moving platforms, lifts, the final arena), items that drop from candles, crates and enemies, and the enemy types not checked on screen (Limitations).
- **You**: the player's model, through the pointer at `0x801CAC20`: its f32 x, y, z (y up) and its u16 yaw θ (a turn in 65536). The heading is θ in degrees, the game's own sense: he faces (cos θ, −sin θ) in x and z (the replay's walking frames, `addresses.ts`). With z down on the drawing, the layer turns the arrow (up at 0°) clockwise by 90 − θ (heading sign −1, offset 90). The room is `roomId`, the map id of the room he is in (`0x801CAB91`).
- **No position between rooms**: the stage byte (`0x801CAE79`) moves to the next room as a transition starts, while the old room is still drawn; until the room byte follows, the old room's position would land on the next room's map, so none is sent. Story scenes, the opening, the attract demo and the menus send none either; outside play the model pointer isn't read at all: there the game has no player (the pointer holds a heap address on the title from frame 309, and the opening and the demo move models of their own).
- **Items** (`pins.ts`): every spawn entry of actor 0x27 (the interactable: what is picked up, read or saved at) whose flags have 0x80 and whose first variable names an event flag, pinned where the entry puts it (131 in the US ROM). The fourth variable is the item: the five the TAS took from a spawn entry are named (Roast beef 0x08, Winch lever 0x16, Art Tower Key 2 0x2B, Control Room Key 0x2C, Clocktower Key B 0x30; 20 pins), the rest read "Item" with the kind in the pin's notes. Three pin categories: keys and items the TAS named, and the unidentified rest (any of which may be a key).
  - **Gone once taken**: the game's spawn gate (US ROM code at `0x801420A8`, read in the replay's RAM) skips an entry with 0x80 once the event flag its first variable names is set (a first variable of 0 names no flag: the gate tests none then, and no 0x80 entry has it); the pin is collected on the same bit of the save's event flags (`addresses.ts` `eventFlags`, sent as the `event-flags` flag set).
  - **Only where the game places it**: the same gate spawns an entry with any of the bits 0x7800 only for the characters whose bit is set (0x800 shifted by the character id: Reinhardt 0x800, Carrie 0x1000, Cornell 0x2000, Henry 0x4000), and one with any of 0x700 only on the difficulties whose bit is set (0x100, 0x200, 0x400 for the save's flags bits 0x10, 0x20, 0x40, sent as the `save-flags` flag set). A pin is hidden where the gate would refuse its entry, so a spot that holds a different item per character or difficulty shows the one this game has. An entry with 0x20 spawns only once that same flag is set (the gate reads the first variable for both tests), so its pin stays hidden until then; no item entry in the US ROM has it. Entries whose flags give the room's code (0x08) or a count (0x04) the last word say so in their notes.
- **Enemies** (`enemies.ts`): the game's own list of the room's enemies (`addresses.ts` `ENEMY_LIST`, 0x800F9120: a count, then up to 24 entries of a state word and an actor pointer; found from the code that clears and fills it, which the LoD recomp's symbols name), each entry whose state has the alive bit (0x01) and whose actor's object id is one of the eight types checked on screen (`ENEMY_TYPES`), drawn where its model stands (the model pointer at the actor's +0x24, its position at +0x50 as the player's is), with no heading. Dormant entries (state 0: Castle Wall's skeletons under the floor, the Villa's hounds by the gate), dying ones (0x10, 0x12) and the dead (2) aren't drawn. None are sent while the next room loads. Labels: Hound (0x20CE), Laser turret (0x252), Statue (0x20DF), Dragon (Castle Wall's two, 0x20CC), Knight (Art Tower's two, 0x20DD, once they step off their stands), and Enemy for the Forest's hunched creatures (0x20F0), the maze's cart (0x20E7) and Tower of Execution's axe creatures (0x20E8), whose names no run showed.
- **The drawing** (`rooms.ts`, `dlist.ts`, `map.ts`): each map's floors seen from above (the triangles that face up, as the game winds them), x to the right and z down, shaded by height in eight bands, higher over lower. Each map fills its own square, so the panel pans and zooms within one room.
  - **Files**: the ROM's `Nisitenma-Ichigo` table (ROM `0xB1B88`, then 8-byte entries: start with bit 31 set when compressed, then end; 472 files). A compressed file is a 4-byte header and a zlib stream (k64ret/k64-rom-decompressors, MIT, documents the table). Map *m* loads file *m* + 2 at segment 6: textures and display lists for F3DEX2 (the ROM's microcode text: "F3DEX fifo 2.06", 32 vertex slots). Across every map's lists only G_VTX, G_TRI1/2, G_DL calls, G_MTX loads and G_POPMTX place vertices; the rest is render state (texture, geometry mode, other modes, syncs, tiles and loads, primitive colour, combine), skipped by name. Any other opcode stops the build.
  - **The room's own lists**: each map has a code overlay (ROM ranges at `0xB39E8`, RAM ranges at `0xB3858`, all loaded at `0x802E3B70`; the overlay in RAM equals the ROM's in every play snapshot). It holds one culling grid: a header of a cell count, a pointer to the cells, columns, layers and rows (count = their product) and an f32 box, then 12-byte cells whose first word is a display list (0 for an empty cell). The game draws these lists at the origin; some load matrices of their own (G_MTX).
  - **Placed pieces**: a table at ROM `0x10D150` gives each map four overlay pointers: a piece table, two spawn lists, and room lists. A spawn entry is 0x20 bytes: flags (0x8000 ends the list), f32 x, y, z, a u16 actor id and seven u16 values. Actors 0x1B3, 0x1B6 and 0x1B7 are pieces of the room: the piece table's entry (12 bytes, display list first) at the low byte of value 3, at a tenth scale, turned by value 2 (yaw, a turn in 65536) and, for 0x1B6 and 0x1B7, value 1 (pitch), at the entry's position. Checked against the matrices the game built for the pieces in RAM. Every piece entry has flags 0 (a piece with other flags stops the build: they may gate it by character or event), the largest piece index any map uses is 63, and the fourth value's high byte (0x04 to 0x1C) isn't known; the ROM test pins all three.
  - **Collision** isn't used: files from 52 hold the rooms' 0x40-byte collision polygons in their own local frames.
- **Checked** (`map.test.ts`, on the player's ROM and the replay's snapshots): of the 168 play snapshots, 82 stand on a drawn floor of their room (within a unit), 55 are above one (jumping, or on a crate or piece the floor filter drops), 4 are in the final battle's arena (no drawing), 6 are below every drawn floor under him, and 21 are over no drawn floor, each named with what held him. Below: Foggy Lake's first frame at the origin, and the ending's five frames in Castle Keep (map 0x15), 23 units under its floor, where no node the game built drew under him either. Over none: Foggy Lake's boat (9), the Tower of Execution's and Sorcery's moving platforms (8), a Clock Tower lift (2), two frames where no node the game had built drew under him either, and one room's first frame at the origin. The heading: in three walks (60 to 96 frames apart) the arrow points within 10° of the way he went on the drawing.

## Vitals, Inventory, Missions & Reference

- **Game state**: the game's own state id, from its state manager (`addresses.ts` `GAME_STATE_MANAGER`), says whether the player plays. Only gameplay (3) reads the stage, vitals and position. The logos, the Controller Pak and Expansion Pak screens, the title screen (6), the menus before play (8: the save-data menu, file select, difficulty and player select) and the attract demo read as the title at "Menus"; the opening (5) and the ending's credits (10) as a cutscene ("A story scene"); options and game over as a menu; boot (no state manager yet) and a pending state change as loading, at the story scene when the change is to the opening or the credits (so the opening's map changes don't flick to "Menus"). None of these sends vitals.
- **Place**: in play, the stage, from the map id, named where the replay showed the stage's title card or walked into the id from a named stage (`places.ts`). An id the replay never visited (another character's stage) reads as "an area not named yet", with its id, never as a guessed name. The story scenes inside play (ids 0x2C, 0x2D) read as a cutscene.
- **Character**: Reinhardt, Carrie, Cornell or Henry, the first counter in Vitals, from the save's character byte (`0x801CAB34`), read in play only, its story scenes included (each character's intro is on the scene map 0x2C): outside play the byte holds the loaded file's character until the pick, and 0 in the attract demo. An id past the four throws. The AI gets "playing as <name>".
- **Health**: the health bar's value, full at 10000, shown as a percentage.
- **Status**: `Good`, `Poisoned`, `Vampire bite`, or `Vampire bite and poisoned`, from the top byte of the save's player status (`0x801CAB84`, `addresses.ts` `status`): 0x08 is poison and 0x04 vampirism, and with both the HUD shows one combined word, each matched to the HUD's status in poke runs (2026-12-08). The other six bits (0x01, 0x02, 0x10, 0x20, 0x40, 0x80) are dropped because each, held alone, showed the HUD's good status (0x80 also emptied the health bar into a game over), and the TAS has 0x10 set with the HUD good. Every bit of the byte was held on screen; a test fails if the dropped and named bits stop covering the byte. These are not Castlevania 64's bits (there 0x10 is poison and 0x08 vampirism): don't "fix" them back to the sister game's decomp.
- **Red jewels**: the HUD's count.
- **Gold**: the HUD's count (the live run); a read past 99999, the most its five digits show, throws (the game's own cap wasn't found).
- **Sub-weapon** and **Power-up**: the HUD's box, as "None", "Knife" (the live run) or "Axe" (the replay); holy water and the cross, which no run held, show their id, and the digit in its corner (1 to 3), shown only with the axe in the box: no run checked the digit with another sub-weapon (Limitations).
- **Clock**: two counters, **Hour** (0-23) and **Minute** (0-59), from the game's own clock: at 11:08 in the pause menu's header they read 11 and 8.
- **Items**: Roast beef, Sun card, Moon card, Winch lever, and the keys Deck Key (the live run), Art Tower Key 2, Control Room Key, Clocktower Key B, D and E, each with its count (×2), from the pause menu's item table. The rest of the table isn't read: no run showed those items' names.
- **Reference**: the stages GameSlate names.
- **AI**: the stage, the character, vitals and gold, sub-weapon, time of day, the items carried and the status as facts; a chip asking where to heal when health is under a third, and one asking for a cure while poisoned (`Cure poison?`) or bitten (`Cure the bite?`).

## Limitations

- **Not shown:** what actors draw: Foggy Lake's boat, the towers' moving platforms and lifts, doors, and the final battle's arena (map 0x2E, no layer). The player rides them off the drawn floors (`## Map`, Checked).
- **Not shown:** items that aren't placed by a spawn entry: what candles, crates and lamps drop (actor 0x1D9 entries, 594 of them; Clocktower Keys D and E came from two), and what bosses and enemies drop (both cards came from the Castle Wall boss). Which 0x1D9 entry holds what isn't known. The Deck Key is one of these: taken on Foggy Lake in the live run, it set event flag 0x27C, which no spawn entry in the US ROM names, so no pin is it.
- **Not shown:** enemies of the types no run saw alive on screen in three frames (`addresses.ts` `ENEMY_TYPES`): skeletons (0x20E4: the TAS's only alive entry is off screen; burning ones read 2, dormant ones 0), the bats or flying heads (0x20AA: one clear frame, the reticle on it at 20820; at 24425 to 24545 and 83630 to 84050 the marks float beside small flyers or land 30 px off the creature), the boat's 0x20EA (alive, never on screen), 0x20DE, Foggy Lake's boss (0x20D8, which reads 2, not alive, through most of its fight), the Forest's giant skeleton (0x20E9, one alive frame on screen), the Tower of Sorcery's crystals (0x23A to 0x23E, alive only at 93060 to 93120), and the objects with id 0x8000 (made at run time, no spawn entry). Enemy start pins aren't drawn either. The earlier note here that a list at 0x800F913C held breakables (0x1D9) was a misread: that address is the actor word of the list's first entry, and over the TAS the list holds the ids above and 0x1D9 once (70535, state 0).
- **Not shown:** an enemy's facing; and a boss's dot is its model's root, not its body: Castle Wall's dragons share one, at the top of the tower their necks come out of.
- **Not shown:** map 0x16 (its room file draws one triangle), and doors, walls and ceilings: only floors are drawn.
- **Not shown:** the power-up digit with any sub-weapon but the axe, the only one whose digit a run checked against the HUD (the TAS). In the live run Cornell held the knife and picked up a power-up (about 20:59:40 to 21:00:00); nothing in 0x801CAB00-0x801CABFF changed for it and the power-up byte (0x801CAE27) stayed 0, but the HUD's digit wasn't read, so whether the pickup raised the knife's digit, or the digit lives elsewhere for it, is an open question. Vitals leave the digit out and the AI says it isn't tracked.
- **Not shown:** the other items and keys (healing items, the other stages' keys). A key is read only once the replay showed its name in a pickup's text box; one more key (0x801CAB6F, held from frame 99631 to 100379 in the Clock Tower) had its text box queued behind a red jewel's, so it stays unread. The rest of the table never changed in the replay, so nothing ties those bytes to names; the GameShark list's order is a lead, not a source.
- **Not shown:** the other characters' stages: only Cornell's are named (the TAS). Reinhardt's, Carrie's and Henry's runs (2026-12-07) went no further than their intros, so their stages read as "an area not named yet", with the id.
- **Not shown:** the stages have no missions or collectibles: the pack lists the stages it names as reference only.
- **Not shown:** the player's position between rooms, in story scenes and on the title: the stage byte (`0x801CAE79`) moves to the next room as a transition starts, while the old room is still drawn, so none is sent until the room byte follows.
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Can be wrong:** an item pin names its item only for the five kinds the TAS took (`pins.ts` `ITEM_KINDS`); the others read "Item". 111 pins are unnamed.
- **Can be wrong:** a pin whose entry the room's own code gates (flags 0x08, 5 entries) or a count gates (0x04) is shown while its gate is open or shut alike.
- **Can be wrong:** a room's first frame can read the new model at the origin before the game places it (frame 1064 read (0, 0, 0) on Foggy Lake's black first frame).
- **Can be wrong:** a map is fitted to all its floors, so a room with a wide ground plane under it (Castle Wall's map 0x02) draws its walkways small in the square.
- **Can be wrong:** a cutscene inside play reads as play unless it is on a scene map (0x2C, 0x2D): the game stays in its gameplay state for them. The TAS's ending in Castle Keep (frames 149329 to 155092: the crystal, then the story text) reads as play at map 0x15, with the model 23 units below the floor. Picking Cornell from the GameFAQs save (2026-12-07), play started (3480) with the camera passing through maps 0x09 to 0x0C with no HUD, the model still (at the origin from 0x0A on) and the clock at 0:00, to the run's end at 7200: it reads as play at "an area not named yet" (0x09 to 0x0C). The other three characters' intros are on the scene map 0x2C and read as a story scene.
- **Can be wrong:** the title art at the end of the opening reads as the opening (a cutscene): the game draws it inside the opening's state (attract frames 3600-4800, 24900-26100, 30300-32100). Options (9) was never seen: it takes the MIT header's name unchecked; a run that reaches the options screen would confirm it. Game over (11) was seen in a status poke run (2026-12-08: the byte's 0x80 emptied the health bar; state 11 with the Game Over screen from 2700). The title screen (6) and the menus before play (8) were seen settled in the save runs (2026-12-07). State 2 has no name and throws.
- **Can be wrong:** the time of day is the game's clock as the pause menu shows it; the HUD's clock face wasn't checked against it.
- **Can be wrong:** the live run (2026-12-07) confirmed health, red jewels, gold, the knife, the Deck Key, the character, the stage and the event flags on the PC, but not the position on the map, the clock or the other items: the build stays `tas_verified` until a live run checks those too.
- **Not supported:** any build but the US ROM (`ND4E.0`).

## Verification

### Feature checks

| Feature | Checked by | Evidence | Test |
|---|---|---|---|
| Vitals: Character, Cornell | PC | 2026-12-07 live run on Foggy Lake: Cornell throughout; also every TAS and save-run play frame | `source.test.ts` |
| Vitals: Health (a percentage) | PC | 2026-12-07: 10000 to 9000 at a hit (20:52:01), as the bar showed; TAS 2026-12-04: full, 44%, two thirds, empty | — |
| Vitals: Red jewels | PC | 2026-12-07: pickups and knife throws; the HUD's 21 matched (20:58:35-20:59:24); TAS 2026-12-04 at 7 counts | — |
| Vitals: Gold | PC | 2026-12-07: the HUD's 0, 500 (20:51:07) and 1000 at the end; the TAS never picked gold up (0 in every play frame) | `source.test.ts` (the TAS's 0 only) |
| Vitals: Sub-weapon, Knife | PC | 2026-12-07: 0 to 1 at a dagger pickup (20:52:48), the jewels down 1 a throw | — |
| Items: Deck Key | PC | 2026-12-07: 1 at the pickup (20:57:43), 0 at a door (21:01:37) | — |
| Location: Foggy Lake | PC | 2026-12-07: from 20:49:42, after the start's camera pass | — |
| Location: Cornell's other stages | TAS | 2026-12-04, TASVideos 10360S in BizHawk: 14 stage ids matched their title cards | — |
| Vitals: Sub-weapon, Axe | TAS | 2026-12-06: the axe from 6114 (in the box from 7277) | — |
| Vitals: Power-up, with the axe | TAS | 2026-12-06: 1, 2 and 3 at 12 snapshots | — |
| Clock: Hour, Minute | TAS | 2026-12-06: 11:08, 06:20 and 01:26 against the pause menu; the HUD's clock face not checked | — |
| Items: Roast beef, Sun card, Moon card, Winch lever | TAS | 2026-12-06: each count against its pickup on screen (23638-33988), the cards' use in the pause menu | — |
| Items: Art Tower Key 2, Control Room Key, Clocktower Key B, D, E | TAS | 2026-12-06: each up at a pickup (48034-107145), its name on screen, 0 at a door | — |
| Map: the room's drawing, a layer per room | TAS | 2026-12-07: 168 play snapshots, the overlay in RAM the ROM's, each room with a layer; the pieces against the game's matrices | `map.test.ts` |
| Map: your position | TAS | 2026-12-05 and 07: of 168 play snapshots, 82 on a drawn floor, 55 above one, 31 off, each named (boat, platforms, lifts, the final arena, the ending); the live run didn't check it | `map.test.ts` |
| Map: facing | TAS | 2026-12-07: three walks, the arrow within 10° of the way he went; 2026-12-05: yaw matched the matrix in 85 of 87 | `map.test.ts` |
| Map: enemy dots (Hound, Laser turret, Statue, Dragon, Knight, Enemy) | TAS | 2026-12-07: each type's projected mark on its creature in 3 frames or more, within 12 px | `enemies.test.ts` |
| Map: item pins (`Keys`, `Items`, `Unidentified`), gone once taken | TAS | 2026-12-07: at the 5 pickups from a spawn entry, one entry within 16 units, its flag set by the next snapshot; only those five kinds named | `pins.test.ts` |
| Map: item pins hidden where the game doesn't spawn them, for Cornell on Normal | TAS | 2026-12-07: no hidden entry spawned in any play snapshot of the TAS or the save runs | `pins.test.ts` |
| Vitals: Character, Reinhardt, Carrie, Henry | attract | 2026-12-07 save runs (a GameFAQs save, a blind boot recipe): the pick in every play frame; each intro on screen at 7200 | `source.test.ts` |
| Phase: Menus (logos, title, menus before play, the demo) and A story scene (the opening, the intros) | attract | 2026-12-07 attract run (frames 23-40000) and save runs: the state id matched the screen in every snapshot | `source.test.ts` |
| Map: no position on the title, in the opening or the demo | attract | the same attract run: no frame reads as play | `source.test.ts` |
| Vitals: Status, Poisoned | TAS (poked) | 2026-12-08: 0x08 held from 1950; the HUD's status read poison at 1980 and 2100, health drained 9250 to 3700 | `source.test.ts` |
| Vitals: Status, Vampire bite | TAS (poked) | 2026-12-08: 0x04 held from 2450; the HUD read vampirism at 2480 and 2570 | `source.test.ts` |
| Vitals: Status, Vampire bite and poisoned | TAS (poked) | 2026-12-08: 0x0C held from 1700; the HUD showed one combined word (1850-1950), health drained 10000 to 6650 | `source.test.ts` |
| Vitals: Status, Good (other bits dropped) | TAS (poked) | 2026-12-08: 0x01, 0x02, 0x10, 0x20, 0x40 and 0x80 each held alone, and 0, the HUD good each time; unpoked, 0x10 in the TAS (14926-19624) with the HUD good | `source.test.ts` |
| Vitals: Sub-weapon, holy water and the cross | not checked | no run held them; shown as their id | — |
| Phase: game over (a menu) | TAS (poked) | 2026-12-08: the status byte's 0x80 emptied the health bar; state 11 with the Game Over screen (2700-2900) | `source.test.ts` |
| Phase: options (a menu) | not checked | never seen; the MIT header's name | — |
| Map: item pins for Reinhardt, Carrie, Henry, or on Easy or Hard | not checked | the gate's code decoded in RAM, hand-made entries; no run played them past the intros | — |
| Reference: Stages | not checked | the panel wasn't looked at in a run; its names are the TAS's title cards | — |
| AI chip: `Healing nearby?` | not checked | unit tests only | `source.test.ts` |
| AI chips: `Cure poison?`, `Cure the bite?` | not checked | unit tests only | `source.test.ts` |

`TAS (poked)`: a value we wrote in a TAS replay (`gameslate drive tas --poke-file`, held), and the screen showed it. It checks what a byte means to the game, not that play reaches that value by itself.

The snapshot and ROM tests run only with their env vars set: `source.test.ts` with `CVLOD_SNAPSHOTS` (TAS), `CVLOD_ATTRACT_SNAPSHOTS`, `CVLOD_PICK_SNAPSHOTS` (save runs) or `CVLOD_POKE_SNAPSHOTS` (the three status poke runs, in order); `map.test.ts` and `pins.test.ts` with `CVLOD_ROM` and `CVLOD_SNAPSHOTS`; `enemies.test.ts` with `CVLOD_SNAPSHOTS` and `CVLOD_ENEMY_SNAPSHOTS`.

#### What a PC run would settle

Load a save and play Cornell on Normal unless a line says otherwise.

- **Map: position, facing and the room's drawing**: walk through a room and into the next. The dot should stay on the drawn floor, the arrow point the way he walks, and the drawing change to the next room's once it's on screen.
- **Map: enemy dots**: where the TAS saw them (the Villa's hounds, Castle Wall's dragons, Art Tower's knights), a dot should stand at each creature's feet while it's alive, and go when it dies.
- **Map: item pins**: pick up an item a pin marks (Roast beef, the Winch lever, a key); its pin should go once the text box is up.
- **Location: other stages**: each stage's title card should match the location's name.
- **Sub-weapon and Power-up**: pick up the axe and a power-up; Vitals should read `Axe` and the box's digit (1 to 3).
- **Clock**: `Hour` and `Minute` (counts) should match the pause menu's clock and the HUD's clock face; a Sun or Moon card moves them to 6:00 or 18:00.
- **Items**: Roast beef, the Sun and Moon cards, the Winch lever and the keys (Art Tower Key 2, Control Room Key, Clocktower Key B, D and E) should show in Items with the count picked up, and go when used.
- **Holy water and the cross**: pick one up; Vitals' `Sub-weapon` shows an id, not a name: note which.
- **Options**: open the options from the title; it should read as a menu.
- **Other characters and difficulties**: play Reinhardt, Carrie or Henry past the intro, or Cornell on Easy or Hard; the item pins should show only what that game spawns.
- **Reference: Stages**: open it; it should list the stages GameSlate names.
- **AI chip**: with health at a third or under, `Healing nearby?` should appear in the chat.
- **Status**: get poisoned, then bitten by a vampire; Vitals' `Status` should read `Poisoned`, then `Vampire bite`, as the HUD's status changes, `Good` once each is cured, and the chips `Cure poison?` and `Cure the bite?` should appear in the chat while each lasts.

#### Runs and tests

- **Live run, 2026-12-07** (the gaming PC, RetroArch with the mupen64plus-next core, the US ROM): the maintainer played Cornell on Foggy Lake (maps 0x10 and 0x11) for about 15 minutes while a debug build of the reader logged, with the time, every change of the words 0x801CAB00 to 0x801CABFF, the pack's counters and its event flags, and noted what the HUD showed (the logs aren't committed). **Gold** (`addresses.ts` `gold`): the HUD's 0 at the start, 500 at 20:51:07 and 1000 at the end matched the word (500 from 0 at 20:51:07; 600, 900 and 1000 at 21:00:17, 21:02:28 and 21:02:40). **Sub-weapon**: 0 to 1 at 20:52:48 as he picked up a throwing dagger, then the jewels fell by 1 at each throw: 1 is the knife. **Red jewels** (`addresses.ts` `jewels`): 0 to 5 (20:51:36) and 5 to 10 (20:52:41) at pickups, +10 at 20:53:45, 20:54:33 and 20:58:35, and down 1 at each knife throw between them; the HUD's 21 matched the read from 20:58:35 to 20:59:24 (the log ends at 18, after more throws and a +5 at 21:02:29). **Health**: 10000 to 9000 at a hit (20:52:01), as the bar showed. **Deck Key** (`items.ts`): its byte (0x801CAB65) 0 to 1 at the pickup (20:57:43), event flag 0x27C set a second later, and 0 again at a door (21:01:37, flag 0x28E) before the room changed to map 0x11. **Event flags**: byte 39 went 0x02 to 0x0A (20:55:38) and 0x0A to 0x0E (20:57:13), a mast switch each (flags 0x13C and 0x13D). The character read Cornell throughout, and the stage Foggy Lake from 20:49:42 (after the start's camera pass, Limitations). Not settled by it: the status (never changed) and the knife's power-up digit (not read on the HUD; Limitations). `source.test.ts` and `pins.test.ts` drive the reader with the logged values.

- **Status poke run, 2026-12-08** (`source.test.ts`, with `CVLOD_POKE_SNAPSHOTS` set): TAS 10360S replayed in BizHawk 2.9.1 on Foggy Lake (map 0x10) by `gameslate drive tas --poke-file`, the status byte (0x801CAB84) set and held in turn: 0x10 from 1700, 0x08 from 1950, 0x20 from 2200, 0x04 from 2450, then 0 from 2700, each frame judged by BizHawk's screenshot afterwards. With 0x08 the HUD's status read poison (1980, 2100), health drained from 9250 to 3700 and the s16 at 0x801CAB88 counted down; with 0x04 it read vampirism (2480, 2570); with 0x10, 0x20 and 0 it read good (1820, 2320, 2730, 2820, 2990). The candidate came from the Castlevania 64 decomp's save layout (k64ret/cv64, no licence, facts only), but the bits moved: in Castlevania 64 0x10 is poison and 0x08 vampirism. Gold was poked to 1234 at 1300 in the same run (the HUD's 01234). Two more runs the same day settled the other bits, each held about 250 frames: 0x01 from 1700, 0x02 from 1950 and 0x40 from 2200, the HUD read good (1820, 2070, 2320); 0x80 from 2450, the HUD read good while health fell to 0 within 30 frames and the game went to game over (state 11 from 2700, so that run's 0x0C window fell on the Game Over screen). The third run held 0x0C from 1700: the HUD showed one combined word, vampirism first (1850, 1900, 1950), health drained 10000 to 6650, and good again with 0 from 1950 (2050).

- **Save runs, 2026-12-07** (`source.test.ts`, with `CVLOD_PICK_SNAPSHOTS` set): the US ROM in BizHawk 2.9.1 (`gameslate drive attract`), loading a save shared on GameFAQs (22810; its Controller Pak's ID blocks needed their check words fixed in a scratch copy), each run following `verify/castlevania-legacy-of-darkness-load-save.steps` blind: Start past the opening, file 1, Normal, then at the player select (Cornell, Reinhardt, Carrie, Henry, the cursor on Cornell) the stick pushed right 0 to 3 times and A. Snapshots every 120 frames to 7200, each judged by BizHawk's screenshot afterwards. The character byte read 2, 0, 1 and 3 in every frame of play (from 3480, 3600, 3600 and 3720 on), as picked; the one-push run's player select (3240) has the cursor on Reinhardt as the byte reads 0, and at 7200 the Reinhardt, Carrie and Henry runs show that character's intro with the name on screen. Before the pick the byte held the loaded file's value (3 from 2640). The title screen with its two-item menu read state 6 (1920 to 2040), and the save-data menu, file select, difficulty and player select state 8 (from 2160 until play); both read as the title. Those intros read as a story scene (map 0x2C in play); Cornell's run read as play on maps 0x09 to 0x0C with no HUD (Limitations).
- **Attract run, 2026-12-07** (`source.test.ts`, with `CVLOD_ATTRACT_SNAPSHOTS` set): the US ROM run with no input in BizHawk 2.9.1 (a `gameslate drive` movie), frames 23 to 40000: snapshots every 300 frames and at each change of the stage bytes, each judged by BizHawk's screenshot. It runs boot, the Controller Pak and Expansion Pak screens, the logos, the opening twice (the forest chase, the castle, the skeletons on map 0x2B, the story text, the other characters' stages 0x09 to 0x0C and Castle Keep, the title art) and the demo (Cornell on Foggy Lake). The title byte the reader used before (`0x800C616B`) held 0x2C from boot (26) to the skeletons (13471) and 0 from there on, so boot (23), the skeletons (13471-17507), the demo's load (26400) and the second opening (32332-40000) read as play. The game's state id (`addresses.ts` `GAME_STATE_MANAGER`) matched the screen in every snapshot of both runs; no attract snapshot reads as play now, and every TAS frame the title byte and the stage read as play still does but two: boot (23) and the end card (149089, a state change pending).
- **Sub-weapon, power-up, clock, items and keys, 2026-12-06**: the same movie replayed in BizHawk 2.9.1 from its frame-6000, 22908 and 33000 states with `--watch` on the HUD bytes and the item table to the movie's end, then each change set against BizHawk's screenshot 60-240 frames later. The sub-weapon went from none to the axe at 6114 (an empty box to 6000, the axe from 7277); the power-up digit read 1, 2 and 3 at 12 snapshots. The Sun card counted 1 at 23638 ("Sun card" on screen at 23691) and 2 at 24081; the Moon card 1 at 23691 and 2 at 23963; the Winch lever 1 at 24467 ("Winch Lever" at 24550) and 0 at 27226, at the winch. Each card's use showed in the pause menu (the blue card at 28012 and 47274, the red at 46094), with the clock 11:08, 06:20 and 01:26 matching the clock bytes, and the hour moved to 18:00 after each Moon card and to 6:00 after each Sun card. Roast beef rose at 33928 ("Roast beef" on screen at 33988). Each key rose at a pickup, showed its name 60-120 frames later, and fell to 0 at a door: Art Tower Key 2 (48034-50764), Control Room Key (74635-75921), Clocktower Key B (101324-101451), D (105493-105921) and E (107145-107826). The gold word never changed in the whole movie.

- **Enemies, 2026-12-07** (`enemies.test.ts`, with `CVLOD_SNAPSHOTS` and `CVLOD_ENEMY_SNAPSHOTS` set): the same movie replayed in BizHawk 2.9.1 (`gameslate drive tas --resume`) through windows where the list held enemies, a snapshot every 60 frames (2460-3240, 7530-8370, 20340-21000, 31920-32940, 35660-36560, 45600-46560, 70800-71760, 86400-87300, 92460-93420) and every 30 or 60 in a second pass (24395-24725, 45870, 45930, 83630-84050), kept in a folder of their own beside the movie's. On each screenshot the alive entries' positions were projected through the game's camera (the view matrix at 0x801CAE38, a 52° field of view) and marked; each shown type's mark landed on its creature's feet or base in three frames or more (`addresses.ts` `ENEMY_TYPES`, pinned to within 12 pixels by the test). The list's code is checked decoded in the TAS's RAM (`ENEMY_LIST_CODE`), and over the TAS's 229 snapshots every frame reads and the frames with dots are pinned.
- **Item pins, 2026-12-07** (`pins.test.ts`, with `CVLOD_ROM` and `CVLOD_SNAPSHOTS` set): at each of the TAS's five pickups from a spawn entry (the frame the count rose: 24467, 33928, 48034, 74635, 101324) the player stood within 16 units (6 to 14) of exactly one item entry the gate lets spawn for Cornell on Normal, its fourth variable the item whose count rose and its flag unset; at the next snapshot (60 to 127 frames later, the text box up) the flag was set. The spawn gate's instructions were read in RAM and are checked decoded, by opcode and immediate, never as instruction words (`pins.test.ts` `GATE_CODE`, through `plugin/mips.ts`), and over every play snapshot no entry the pins hide (for Cornell on Normal, the save's flags 0x20 in every play frame of the TAS and the save runs, which picked Normal on screen) was ever spawned (the entry's state halfword at +2 has 0x8000 once spawned). The ROM test pins the count of item entries (131) and named ones (20), and that no 0x80 entry has flag 0 and no item entry has 0x20. The hand-made tests drive the gate's conditions (each character and difficulty), the pins and the reader on made-up entries and memory.

- **Map, 2026-12-07** (`map.test.ts`, with `CVLOD_ROM` and `CVLOD_SNAPSHOTS` set): every stage builds, schema-valid, from the US ROM; in each of the 168 play snapshots the map's overlay in RAM is the ROM's, the room has a layer and the position is on it, and it stands on or above a drawn floor of its room bar 27 frames named with what holds him there (21 over no floor, 6 below them). The pieces' matrices were checked against the ones the game built in RAM, and the heading against three walks between snapshots (he faces (cos θ, −sin θ), so the layer turns the arrow by 90 − θ). The hand-made tests drive the display-list walker, the tables and the extractor on a made-up ROM.
- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`, including the player model through its pointer, the room-change gate, and the heading against the replay's trail at frame 33000.
- **Position, 2026-12-05**: in the 87 play snapshots with a room in, the model's position equalled the game's own trail of positions in 78, its matrix's translation in 71, and a floor triangle of the room's display lists in 18 (`addresses.ts`). Its yaw matched the matrix's rotation in 85, and the direction of travel in 36 of the 48 snapshots where he was walking.
- **TAS replay, 2026-12-04**: TASVideos 10360S ("Cornell", zggzdydp, BizHawk 2.9.1, the same ROM), replayed to its end (frame 155092) in BizHawk 2.9.1 by `gameslate drive tas --emulator bizhawk`. Snapshots every 3000 frames, at each change of the map id, and 240 frames after each change.
  - **Screens**: `screen.png` (drawn from RDRAM) came out blank for this game, so frames were judged by BizHawk's own screenshot (`bizhawk.png`).
  - **Jewels** matched the HUD at 0, 5, 48, 50, 53, 59 and 77. **Health** matched the bar: full, 44%, two thirds, and empty at 1. **Fourteen stage ids** matched their title cards (`addresses.ts`). The title byte, watched through the whole movie, changed only at boot and at the game's start.

---
gameId: goldeneye-007
title: GoldenEye 007
builds:
  - id: NGEE.0
    label: US N64 ROM (sha1 abe01e4a…)
    verification: live_route
map:
  status: done
  assetSource: local_rom
  geometry: vector_surfaces
  layers: multi_floor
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
    exits: true
    collectiblesOrItems: true
    objectives: true
    autoHideCollected: false
    customNotes: true
    wayfinding: true
    pointsOfInterest: false
panels:
  vitals: [health, armor, magazine, ammoReserve]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: none
  missions:
    main: true
    side: false
    collectibles: false
  reference: [missions, difficulties, backstory, story_so_far, people, villains, hidden_villains, how_to_play]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: true
---

# GoldenEye 007

## Builds & Asset Extraction

- **Supported Build (`NGEE.0`)**: US N64 ROM (`sha1 abe01e4aeb033b6c0836819f549c791b26cfde83`, from `gameslate drive sha1` on the local ROM, 2026-12-13), built byte-identically by `n64decomp/007` (`tools/ge-addresses.json`, `struct player` `0x2A80`, `saves` verified by the game's own checksum).
- **Asset Extraction (`gameslate extract-assets goldeneye-007`)**: Inflates `0x1172` DEFLATE data (`plugin/inflate.ts`), reads `levelinfotable`, `setup_text_pointers`, and `file_resource_table`, and extracts both walkable stand-tile (`stan`) meshes (`plugin/goldeneye-007/stan.ts`) and stage setup (`Usetup*Z`) landmarks (`plugin/goldeneye-007/setup.ts`) for all 20 solo missions, with each stage's objectives under the watch's own line for them, read from the ROM's text banks (`LnameX_lookuptable`, `plugin/goldeneye-007/lang.ts`) and kept on the player's PC.

## Map

- **Geometry & Layers**: Multi-floor stand-tile surfaces (`multi_floor`: rooms overlapping vertically by > 2 m split into separate floors, e.g. Dam 4, Facility 3, Frigate 5, Silo 5, each floor over the others), pan/zoom, and 2D rotation.
- **Ground by height** (`map.ts`, `surface.ts`): each floor hands the app the stand tiles with their heights, so the ground is shaded relative to Bond: his own height is always the same mid grey, higher ground lighter, lower darker. His height is read at his eyes (the tile's height and `eyeheight`, `bondview2.c`; 164 and 167 over his tile in the two live Dam samples), so the ground is handed over 165 units higher. A floor shows its own rooms, what joins on to them without climbing a floor, and every room that lies over none of its own; a room that does is only an outline there. Lines mark where he can't walk on: a wall or a drop. A device that can't shade draws the floors flat, as before.
- **Live Entities**: Bond's `prop->pos`, `vv_theta` heading (`bondview2.c` `theta_transform`), and `prop->stan->room` for automatic floor selection; live guards/soldiers (`g_ChrSlots`) as `enemies`, each with the health they have left and began with on the scale of Bond's own bar (100 is his), so a hurt one has a bar under them, and Xenia (Jungle), Trevelyan (Cradle), Jaws (Aztec) and Baron Samedi's three forms (Egypt) with a named bar along the top once hurt (`enemy-health.ts`, GE-08, GE-09), and scientists/civilians/Natalya/Valentin as `npcs` (filtered to the active floor via `roomId`).
- **Pins**: Mission start pad, `Destroy` / `Collect` / `Photograph` objective targets, `Exit / Objective Zone` & `Drop-off Zone` room triggers, Body Armour vests, unheld Keys, and unheld Weapon/Gadget pickups (176 across the 20 missions; not the uncollectable grenades the stages blow up by script) — resolved to their exact multi-floor `StandTile.room` via `stanPackId` with per-difficulty `hiddenWhen` rules (`prop.c`), plus custom player notes and wayfinding.
- **Objective pins done** (`objectives.ts`): the 136 `Destroy` / `Collect` / `Photograph` / `Objective` targets, `Objective Zone`s and `Drop-off Zone`s across the 20 missions show done, each tied to its objective (`requiresObjective`, the Missions panel's row). A pin that is all its objective waits on (26: one criterion to complete, `FAIL_CONDITION` aside, and one pin) takes the objective's own condition, the flag the reader sets from `objectiveStatuses[menu]` beside the objective's status, so the pin and the row can't disagree. Any other takes its own criterion's record (counted by criteria, so a target whose objective also waits on the exit, a room or a stage flag that draws no target pin still turns done on its own) where the game keeps one per target (`get_status_of_objective`): a `Destroy` target (89, from Dam's alarms to Depot's 17 targets) is done once `objFindByTagId` finds no object, or one with no prop or not healthy (`PROPSTATE_DESTROYED`), and Silo's four drop-offs (4) by their own deposit flags. The rest (17) take the objective's state and say so on their card: a `Collect` asks Bond's inventory and an `Objective` target the AI's stage flag, neither per target, and Bunker 1's copy drop-off waits on the key analyzer's copy too. Off a solo stage the pins read unknown.
- **Collected pickups** (`pickups.ts`): each pickup pin is collected by a `taken_<LEVELID>_<propdef index>` flag. The setup file's propdef records are the objects themselves, loaded into RAM at `g_CurrentSetup.propDefs`, so the reader walks that list (once per stage load) and reads each armour, key and weapon record every poll. Taking one leaves one of two marks (`propPickupByPlayer`, `propobj.c`): armour and untagged weapons are freed (`objFree` sets `obj->prop` to NULL), keys and AI-tagged objects are reparented to Bond's prop (`TICKOP_GIVETOPLAYER`: `prop->parent` is `g_CurrentPlayer->prop`). Every other way a placed object is freed in solo play sets `RUNTIMEBITFLAG_REMOVE` first (destroyed with flags2 `0x2000`, a placed grenade or mine detonated by a shot, a projectile slot taken back or aged out), and `objFree` never clears it, so a freed object without it was taken. Guards never pick up floor weapons; only their AI can equip a tagged object (`AI_ChrEquipObject`), which parents it to the guard. A pickup the setup skipped at this difficulty has no flag, nor does one it never set up (`domakedefaultobj` places an object only when it finds a floor under it): `objInit` sets `obj->model` along with `obj->prop` and `objFree` never clears it, so a record with no model was never an object. A pickup seen taken stays taken until the stage is left, and a record `weaponCreate` has reused for another weapon (below) has no flag unless it was seen taken first. Off a solo stage (menus, debrief, loading, attract demos, multiplayer) no flag is streamed and the pins read unknown.

## Vitals, Inventory, Missions & Reference

- **Vitals**: Health, body armour, magazine rounds, reserve ammo, mission, and difficulty (`Agent`, `Secret Agent`, `00 Agent`, `007`).
- **Inventory**: Right-hand equipped weapon/gadget (`equipped`) plus left-hand dual-wielded weapon tracking (`hands[1].weaponnum` in `inventory` and `dualWield` state).
- **Best times** (Items; GE-06, GE-07): the chosen folder's best time for each mission on Agent, Secret Agent and 00 Agent, read from the same save field the completion steps read (`save_data.times`, whole seconds, shown as 2'14"000), labelled "Dam best time (Agent)" and so on, mission by mission. Only the times the save keeps are listed: none for a mission not completed on that difficulty, nor for one completed with no time kept (the field's `0x3FF`, which completing a harder difficulty or the all-missions cheat leaves on the easier ones, and which a run of 17'03" or more is clamped to); the Mission Complete debrief shows no Best Time for either. None without a folder or from the attract demo's save. The AI reads them with the other counters.
- **Missions**: All 20 solo missions with Agent / Secret Agent / 00 Agent save-folder completion steps, plus the stage's objectives at the active difficulty (the watch's list, in its order), each Complete, Incomplete or Failed as the watch shows it, under the watch's own line once the maps are built.
- **Reference & AI**: Mission dossiers & difficulty rules, live Bond/dual-wield/objective facts, wayfind nudges, and stage prompt chips.
- **Reference, the manual** (`manual.ts`, its text `manual-text.ts`, in our own words from three agreeing sources; GE-01 to GE-05): after Missions and Difficulties, Backstory (always shown); The Story So Far, one part per mission, Dam from the start and each other once it is open in the chosen folder (every mission before it completed on some difficulty, `fileIsStageUnlockedAtDifficulty`), Aztec once every mission to Cradle is completed on Secret Agent (or all on 00 Agent) and Egypt once every one to Aztec is on 00 Agent; a part tells what the missions before it turned up and what Bond goes in to do, never how its own mission or the game ends; Characters and Villains, the booklet's own cast at its depth, from the start; Hidden Villains, Jaws and Baron Samedi, once their mission is open; How to Play, the controller, the watch, objectives and difficulties, health and armour, and staying quiet. All of it opens on the save's completion bits the Missions panel already reads (untested, Caveats). `manual.test.ts` walks a playthrough a mission at a time and checks that none of the turns it pins (`TURNS`: 006 left behind, the capture, the strike on Severnaya, who Janus is, Natalya snatched, Ourumov's and Xenia's falls, the satellite brought down) is told before its mission is completed, and no hidden villain is named early.

## Caveats

What ships with a known gap, in a line or two each. [Limitations](#limitations) has the detail,
and [Verification](#verification) what each was checked by.

- **The stage's objectives in Missions and their map pins (untested):** read from the game's own
  status array and records, at offsets the probe gave and the compiled `objective_status.o` and
  `propobj.o` confirm, but no run has shown a row or pin turn on screen.
- **Collected pickups on the map (untested):** read from the weapon records' flags at offsets the
  compiled `propobj.o` confirms; no run has watched a pin turn collected.
- **17 objective pins** turn done only with their whole objective, as their cards say.
- **Enemies' health bars and the four bosses' (untested):** read from each character's own
  damage and the damage that kills them, at offsets the compiled `chr.o` confirms; the attract
  demos show a guard unhurt and dead, but none hurt and alive, and no run has reached a boss.
- **Items' best times and the Ref's story so far (untested):** read from the chosen folder's save,
  as Missions' completion steps are, which match the game's own ticks (Verification); no run has
  yet shown a best time on screen, or a part open as its mission is completed.

## Limitations

- **Not tracked:** a pickup freed by `weaponCreate` for reuse before the reader saw it taken has no flag, so its pin reads unknown. With its 30 weapon slots busy (thrown knives, dropped guns), `weaponCreate` takes a setup weapon record (`setupFindObjForReuse`, `loadobjectmodel.c`), one Bond already took or else an unheld one lying offscreen, which it frees first, and writes a new weapon over it. The reader tells a reused record by its model number and pad changing (a dropped weapon gets pad 1, a guard's gets his chr number; flags2, zeroed too, is already 0 on nearly every placed weapon, and the new prop is usually the old one, as freed props are reused last-in first-out), and keeps a pickup it saw taken taken.
- **Not tracked:** pickup and objective pins, and the stage's objectives in Missions, read unknown off a solo stage (menus, debrief, loading, attract demos, multiplayer): no flag or objective is streamed there.
- **Not tracked:** an objective the game counts but the reader can't report (a status outside the enum, or a slot in `objective_ptrs` the setup filed none under) is left out of Missions and counted in `objectivesUntracked`; the AI's line says so ("objectives: 1 left of 3 (1 not tracked)"). The US ROM has neither.
- **Not shown:** the stage's objectives appear in Missions only once the maps are built (the cog's build button, or `extract-assets goldeneye-007`): their text is the game's, read from the player's ROM. Maps built by an older plugin list none, and their objective pins have no done state; rebuild them.
- **Not shown:** the ground shaded by height, for maps built before it was added, until the player builds them again.
- **Not shown:** armour. The game takes a character's armour before their health, so an armoured guard, and each of the four bosses, reads unhurt, with no bar, until it is gone.
- **Not shown:** a boss bar for anyone else the story names: Ourumov, Boris and the others flee, talk or are shot like a guard, and Xenia, Trevelyan and Jaws have it only in the mission of their fight.
- **Not shown:** magazines and ammo boxes aren't pinned, nor the uncollectable grenades the stages blow up by script.
- **Not shown:** the cheat-target times (the debrief's Target): they are the game's own values, not the player's.
- **Not shown:** a best time the save keeps as "no time" (`0x3FF`): a mission completed only by completing a harder difficulty, opened by the all-missions cheat, or run in 17'03" or more (the game clamps it), as the debrief shows none either.
- **Not shown:** 007 completions: the save keeps a time for Agent, Secret Agent and 00 Agent only, and 007 isn't kept per mission.
- **Not shown:** the map is flat, seen from above (no 3D tilt), and weapons and gadgets have no icons.
- **Not shown:** no hints of our own: the chat answers from the live state, the chips and the wayfind nudges.
- **Not shown:** the Ref's story so far opens by mission, not inside one: a mission's part tells what the missions before it turned up, and a turn met inside a mission waits for the next part. The two villains only multiplayer uses (Mayday, Oddjob) aren't in the manual.
- **Can be wrong:** crouching brings Bond's eyes down, and the shading takes them for his height, so the ground he crouches on reads a little lighter than the mid grey.
- **Can be wrong:** the best times and the Ref's story so far are unverified live, and no run has watched a mission's step tick as it's completed (Verification).
    - Live check: in a folder that has completed Dam on Agent, open Missions (Dam's Agent step ticked) and Ref → The Story So Far (Dam and Facility shown, Runway a "?"); complete Facility and Runway opens.
    - Live check: in the same folder, open Items → Best times: "Dam best time (Agent)" shows the time, in minutes, seconds and 000 ms, that the Mission Complete debrief gives as Best Time after a Dam run on Agent (the debrief shows 02:14 where the app shows 2'14"000); no row for a mission or difficulty not completed. Complete Dam on Secret Agent and its own row appears, the Agent row unchanged.
- **Can be wrong:** 17 objective pins turn done only with their whole objective, not on their own: Silo's four and Egypt's two `Collect` targets (the game asks Bond's inventory, `bondinvHasPropInInv`, and keeps no record per target), the `Objective` targets of objectives the AI's stage flags complete (two each for two of Dam's objectives and one of Bunker 1's, four for one of Caverns'), and Bunker 1's copy drop-off (a `DEPOSIT_OBJECT` beside a `COPY_ITEM`, the key analyzer's flag). Their cards say so.
- **Can be wrong:** a `Destroy` target the setup didn't place at this difficulty reads done from the start, as the game itself counts it (`objFindByTagId` finds no object).
- **Can be wrong:** the objective pins and rows are unverified live: no GoldenEye TAS replay was at hand and the PC was off (Verification).
    - Live check: build the maps, start Dam on Secret Agent, open Missions (two objectives listed, the alarms' first) and the map: shoot one alarm and its pin turns done while the other three stay open and the row stays Incomplete; destroy all four and the row turns Complete.
- **Can be wrong:** a pickup reads taken when the game frees it with its holder and no mark: a gun still inside a crate that is itself freed (only through a projectile slot taken back while the intact crate falls, or ages out), or a tagged object an AI handed a guard whom the AI then removes. No placed pickup is known to do either.
- **Can be wrong:** a pickup reused before the daemon first read the stage reads as the new weapon, and reuse for the same model by a guard whose number is the pickup's pad goes unseen. No placed weapon in the US ROM sits on pad 1 (the `GE_ROM` test checks), so only that case of reuse is missed.
- **Can be wrong:** a pickup a script gives Bond (`AI_BondCollectObject`) reads taken, as Bond holds it.
- **Can be wrong:** the collected pickups are unverified live: no GoldenEye TAS replay was at hand and the PC was off (Verification).
    - Live check: start Dam on Agent, open the map and walk to the Body Armour pin (Dam shows one on Agent) and to a KF7 Soviet pin lying in the open: each pin turns collected as Bond walks over it, as the HUD reports the pickup; restart the mission and both show uncollected again.
- **Not supported:** the 2P–4P multiplayer arenas (`multiplayer` location) aren't read or mapped.
- **Not supported:** any build but the US ROM (`NGEE.0`).

## Verification

- **Enemies' health, 2026-12-25**: `chrSetMaxDamage` and `chrGetArmor` in the compiled `chr.o` load and store `maxdamage` at 0x100 and `damage` at 0xFC. In 30000 frames of the attract demos (BizHawk 2.9.1, no input) every guard of the two stages shown reads 4 or 8 to kill and starts at 0, and each one killed went from 0 to 4 in one step as they died, so no run has shown a guard hurt and alive, whose bar would be drawn. The four bosses are the setup files' own guards (`Usetup*Z.c`).
- Verified live in RetroArch (`mupen64plus-next`) via `verify/ge-dam-start-retroarch.json` (passed twice unattended) and live Dam guard/Bond room samples across 3 of Dam's 4 floors (`map.test.ts`), plus ROM-level verification of all 20 solo stage `stan` + `Usetup*Z` extractions.
- Ground by height: on 2026-12-24, all 20 stages built from the US ROM, every tile on every floor shaded or outlined (`map.test.ts`, with `GE_ROM` set). Looked at in the app at phone and iPad size with Bond put at places of 16 stages, not in a running game.
- Collected pickups: offsets by probe (`tools/ge-addresses.json`), `ObjectRecord`'s corrected by the 4-byte header the probe drops (`inherits PropDefHeaderRecord`) and checked in the compiled `propobj.o` (`objFree` stores NULL at `0x10` and only loads `model` at `0x14`; `objInit` stores `model` at `0x14`; `objTick` tests `0x64` with `0x4`). With `GE_ROM` set, every pickup pin's flag names a pickup propdef of its own stage that Bond can take, one flag per pin. **Unverified live**: no GoldenEye TAS replay was at hand and the PC was off. To check: start Dam on Agent, open the map and walk to the Body Armour pin (Dam shows one on Agent) and to a KF7 Soviet pin lying in the open: each pin turns collected as Bond walks over it, as the HUD reports the pickup; restart the mission and both show uncollected again.
- Objectives: offsets by probe (`tools/ge-addresses.json`), `TagObjectRecord`'s corrected by the 4-byte header (`inherits PropDefHeaderRecord`), each checked in the compiled `objective_status.o` (`objFindByTagId`: `lhu 0x4` ID, `lw 0xc` TaggedObject, `andi 0x10` on `lw 0x64`; `objectiveTakePictureHandler` and `objectivestatusCheckRoomEntered` set `0x8`, `objectivestatusCheckDeposit` `0xc`) and `propobj.o` (`objGetDestroyedLevel`: `lbu 0x2` with `0x80`, `lwc1 0x70`). With `GE_ROM` set, every objective pin's done state is its objective's own condition (the same object) or a criterion with a record inside that objective, and the census (89 destroy targets, 4 drop-offs, 26 whole, 17 shared, every `target_` flag on one pin) holds. **Unverified live**: no GoldenEye TAS replay was at hand and the PC was off. To check: build the maps, start Dam on Secret Agent, open Missions (two objectives listed, the alarms' first) and the map: shoot one alarm and its pin turns done while the other three stay open and the row stays Incomplete; destroy all four and the row turns Complete.
- Missions' completion steps, Items' best times and the Ref's story so far: the save block's address (`saves`) and `save_data` layout come from the byte-identical decomp build (`tools/ge-addresses.json`), and the unlock rule the parts follow from `fileIsStageUnlockedAtDifficulty` (`file2.c`); `source.test.ts` reads hand-built saves (a slot marked for reset skipped, the demo folder read as none; times seeded apart per mission and difficulty, with a 0 and a `0x3FF` left out of Best times, as the debrief's `besttime < 0x3FF` test in `constructor_menu0D_missioncomplete` leaves them out) and `manual.test.ts` decodes each playthrough step through `geState`. **Completion steps seen on screen, 2026-12-23** (BizHawk 2.9.1, a part-done folder of a save someone shared, opened by a list of timed presses): the difficulty page ticks Dam on all three, Facility on Agent and 00 Agent but not Secret Agent, and Surface on 00 Agent alone, and Missions' steps say the same for each. **Unverified live**: a best time on screen, and a step ticking as a mission ends. To check: in a folder that has completed Dam on Agent, open Missions (Dam's Agent step ticked) and Ref → The Story So Far (Dam and Facility shown, Runway a "?"); complete Facility and Runway opens; Items → Best times' "Dam best time (Agent)" matches the Best Time the Mission Complete debrief gives after a Dam run on Agent.

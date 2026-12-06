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
  reference: [missions, difficulties]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: true
---

# GoldenEye 007

## Builds & Asset Extraction

- **Supported Build (`NGEE.0`)**: US N64 ROM (`sha1 abe01e4a…`), built byte-identically by `n64decomp/007` (`tools/ge-addresses.json`, `struct player` `0x2A80`, `saves` verified by the game's own checksum).
- **Asset Extraction (`gameslate extract-assets goldeneye-007`)**: Inflates `0x1172` DEFLATE data (`plugin/inflate.ts`), reads `levelinfotable`, `setup_text_pointers`, and `file_resource_table`, and extracts both walkable stand-tile (`stan`) meshes (`plugin/goldeneye-007/stan.ts`) and stage setup (`Usetup*Z`) landmarks (`plugin/goldeneye-007/setup.ts`) for all 20 solo missions.

## Map

- **Geometry & Layers**: Multi-floor stand-tile surfaces (`multi_floor`: rooms overlapping vertically by > 2 m split into separate floors, e.g. Dam 4, Facility 3, Frigate 5, Silo 5, with faint cross-floor ghosting), pan/zoom, and 2D rotation.
- **Live Entities**: Bond's `prop->pos`, `vv_theta` heading (`bondview2.c` `theta_transform`), and `prop->stan->room` for automatic floor selection; live guards/soldiers (`g_ChrSlots`) as `enemies` and scientists/civilians/Natalya/Valentin as `npcs` (filtered to the active floor via `roomId`).
- **Pins**: Mission start pad, `Destroy` / `Collect` / `Photograph` objective targets, `Exit / Objective Zone` & `Drop-off Zone` room triggers, Body Armour vests, unheld Keys, and unheld Weapon/Gadget pickups (176 across the 20 missions; not the uncollectable grenades the stages blow up by script) — resolved to their exact multi-floor `StandTile.room` via `stanPackId` with per-difficulty `hiddenWhen` rules (`prop.c`), plus custom player notes and wayfinding.
- **Collected pickups** (`pickups.ts`): each pickup pin is collected by a `taken_<LEVELID>_<propdef index>` flag. The setup file's propdef records are the objects themselves, loaded into RAM at `g_CurrentSetup.propDefs`, so the reader walks that list (once per stage load) and reads each armour, key and weapon record every poll. Taking one leaves one of two marks (`propPickupByPlayer`, `propobj.c`): armour and untagged weapons are freed (`objFree` sets `obj->prop` to NULL), keys and AI-tagged objects are reparented to Bond's prop (`TICKOP_GIVETOPLAYER`: `prop->parent` is `g_CurrentPlayer->prop`). Every other way a placed object is freed in solo play sets `RUNTIMEBITFLAG_REMOVE` first (destroyed with flags2 `0x2000`, a placed grenade or mine detonated by a shot, a projectile slot taken back or aged out), and `objFree` never clears it, so a freed object without it was taken. Guards never pick up floor weapons; only their AI can equip a tagged object (`AI_ChrEquipObject`), which parents it to the guard. A pickup the setup skipped at this difficulty has no flag, nor does one it never set up (`domakedefaultobj` places an object only when it finds a floor under it): `objInit` sets `obj->model` along with `obj->prop` and `objFree` never clears it, so a record with no model was never an object. A pickup seen taken stays taken until the stage is left, and a record `weaponCreate` has reused for another weapon (below) has no flag unless it was seen taken first. Off a solo stage (menus, debrief, loading, attract demos, multiplayer) no flag is streamed and the pins read unknown.

## Vitals, Inventory, Missions & Reference

- **Vitals**: Health, body armour, magazine rounds, reserve ammo, mission, and difficulty (`Agent`, `Secret Agent`, `00 Agent`, `007`).
- **Inventory**: Right-hand equipped weapon/gadget (`equipped`) plus left-hand dual-wielded weapon tracking (`hands[1].weaponnum` in `inventory` and `dualWield` state).
- **Missions**: All 20 solo missions with Agent / Secret Agent / 00 Agent save-folder completion steps, plus live in-stage watch objectives (`a`..`e`) at the active difficulty.
- **Reference & AI**: Mission dossiers & difficulty rules, live Bond/dual-wield/objective facts, wayfind nudges, and stage prompt chips.

## Limitations

- **Not tracked:** the objective pins (`Destroy` / `Collect` / `Photograph` targets, `Objective Zone` and `Drop-off Zone`) never turn done: they have no `collectedBy`. The stage's watch objectives in Missions do show their state.
- **Not tracked:** a pickup freed by `weaponCreate` for reuse before the reader saw it taken has no flag, so its pin reads unknown. With its 30 weapon slots busy (thrown knives, dropped guns), `weaponCreate` takes a setup weapon record (`setupFindObjForReuse`, `loadobjectmodel.c`), one Bond already took or else an unheld one lying offscreen, which it frees first, and writes a new weapon over it. The reader tells a reused record by its model number and pad changing (a dropped weapon gets pad 1, a guard's gets his chr number; flags2, zeroed too, is already 0 on nearly every placed weapon, and the new prop is usually the old one, as freed props are reused last-in first-out), and keeps a pickup it saw taken taken.
- **Not tracked:** pickup pins read unknown off a solo stage (menus, debrief, loading, attract demos, multiplayer): no flag is streamed there.
- **Not shown:** magazines and ammo boxes aren't pinned, nor the uncollectable grenades the stages blow up by script.
- **Not shown:** the missions' best times and the cheat-target times: the save's times (`save_data.times`) are read only to tell which difficulties are completed.
- **Not shown:** 007 completions: the save keeps a time for Agent, Secret Agent and 00 Agent only, and 007 isn't kept per mission.
- **Not shown:** the map is flat, seen from above (no 3D tilt), and weapons and gadgets have no icons.
- **Not shown:** no hints of our own: the chat answers from the live state, the chips and the wayfind nudges.
- **Can be wrong:** a pickup reads taken when the game frees it with its holder and no mark: a gun still inside a crate that is itself freed (only through a projectile slot taken back while the intact crate falls, or ages out), or a tagged object an AI handed a guard whom the AI then removes. No placed pickup is known to do either.
- **Can be wrong:** a pickup reused before the daemon first read the stage reads as the new weapon, and reuse for the same model by a guard whose number is the pickup's pad goes unseen. No placed weapon in the US ROM sits on pad 1 (the `GE_ROM` test checks), so only that case of reuse is missed.
- **Can be wrong:** a pickup a script gives Bond (`AI_BondCollectObject`) reads taken, as Bond holds it.
- **Can be wrong:** the collected pickups are unverified live: no GoldenEye TAS replay was at hand and the PC was off (Verification).
    - Live check: start Dam on Agent, open the map and walk to the Body Armour pin (Dam shows one on Agent) and to a KF7 Soviet pin lying in the open: each pin turns collected as Bond walks over it, as the HUD reports the pickup; restart the mission and both show uncollected again.
- **Not supported:** the 2P–4P multiplayer arenas (`multiplayer` location) aren't read or mapped.
- **Not supported:** any build but the US ROM (`NGEE.0`).

## Verification

- Verified live in RetroArch (`mupen64plus-next`) via `verify/ge-dam-start-retroarch.json` (passed twice unattended) and live Dam guard/Bond room samples across 3 of Dam's 4 floors (`map.test.ts`), plus ROM-level verification of all 20 solo stage `stan` + `Usetup*Z` extractions.
- Collected pickups: offsets by probe (`tools/ge-addresses.json`), `ObjectRecord`'s corrected by the 4-byte header the probe drops (`inherits PropDefHeaderRecord`) and checked in the compiled `propobj.o` (`objFree` stores NULL at `0x10` and only loads `model` at `0x14`; `objInit` stores `model` at `0x14`; `objTick` tests `0x64` with `0x4`). With `GE_ROM` set, every pickup pin's flag names a pickup propdef of its own stage that Bond can take, one flag per pin. **Unverified live**: no GoldenEye TAS replay was at hand and the PC was off. To check: start Dam on Agent, open the map and walk to the Body Armour pin (Dam shows one on Agent) and to a KF7 Soviet pin lying in the open: each pin turns collected as Bond walks over it, as the HUD reports the pickup; restart the mission and both show uncollected again.

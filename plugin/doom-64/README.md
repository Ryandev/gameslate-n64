---
gameId: doom-64
title: Doom 64
builds:
  - id: NDME.0
    label: US N64 ROM (sha1 799a588d…)
    verification: tas_verified
map:
  status: done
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
    npcs: none
    rivalsOrPlayers: none
  pins:
    exits: true
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: true
    customNotes: true
    wayfinding: false
    pointsOfInterest: false
panels:
  vitals: [health, armor, bullets, shells, cells, rockets, kills, items, secrets]
  inventory:
    items: full
    equipment: false
    counters: true
    icons: rom
  missions:
    main: false
    side: false
    collectibles: true
  reference: [levels, secret_levels, backstory, how_to_play]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Doom 64

The level and skill, the status bar, the weapons, keys and artifacts held, the level's kills,
items and secrets as percentages of its totals, and a map of each level built from the player's
ROM, with the player and the monsters still alive on it, and its keys, pickups and secret areas
pinned.

## Builds & Asset Extraction

- **Supported Build (`NDME.0`)**: the US N64 ROM, version 1.0 (`sha1 799a588d73da3fcce8031026a8187da92b91c817`, from `gameslate drive sha1` on the local ROM, 2026-12-13).
  - **Addresses** come from Erick194's DOOM64-RE, the reverse-engineered source for this ROM, which notes each global's address (`gameskill`, `gamemap`, `players[]`, `demoplayback`). The RE is GPL-3.0: only facts come from it (addresses, struct offsets, level names, the four base ammo limits), no code. The `player_t` offsets are `offsetof` on its struct. The ROM's own code agrees: `P_Start` reads `gamemap` and `players[0].cheats` at those addresses and sets `DrawerStatus` (0x8005A470, which the RE leaves unaddressed). The GameShark leads name the low byte of each word (`addresses.ts`).
  - **The level totals and sectors** come from the ROM's code, as the RE's addresses for them read 0 in a level: `P_SpawnMobj` (0x80018A20) adds 1 to `totalkills` (0x80063398) and `totalitems` (0x800633A0), `P_SpawnMapThing` and `P_SpawnSpecials` to `totalsecret` (0x8006339C); `P_SpawnSpecials` walks `numsectors` (0x800A5EE8) sectors of 0x78 bytes from `sectors` (0x800A5E88), flags at +0x40 (the RE's `sector_t`, compiled 32-bit, agrees: sizeof 0x78, flags at 0x40), and `P_PlayerInSpecialSector` (0x80022B1C) clears `MS_SECRET` there as it counts a secret. `end_time` (0x80063394), which `P_Stop` (0x80021D58) sets as each level instance ends, tells one instance from the next.
  - **Version 1.1** (`NDME.1`) moves the player block by +0xB0 (the leads' V1.1 list); it isn't supported yet.
- **Asset Extraction** (`assets.ts`, from the player's US 1.0 ROM; nothing from it is committed): the ROM's WAD sits at ROM 0x63D10, the offset `W_Init` (0x8002BEC0) DMAs it from. Each level is a `MAPxx` lump packed with Doom 64's own compression (an adaptive Huffman code feeding a sliding-window copy, `DecodeD64` in the RE's `decodes.c`), holding a WAD of its own whose lumps are read as `P_SetupLevel` reads them (`p_setup.c`, layouts in `doomdata.h`). `decompress.ts` is a clean-room decoder: written from a prose description of the format by an agent that never saw the RE's code (the RE is GPL-3.0), and checked as a black box against the RE's C decoder built on the dev machine (not committed). On 2026-12-05 it unpacked all 33 `MAPxx` lumps byte-for-byte as that decoder did, and refused every corrupted lump it refused. Its tests use streams from a test-only encoder written from the same description (`decompress.encode.ts`). Its counts are shorts, as in the game: in MAP07 the root's count steps past the rescale point and wraps, and a decoder with wider counts unpacks MAP07 wrong. The weapon pickups' and keys' sprites (`SHOTA0` … `BSKUA0`; the plasma rifle's pickup is `PLSMA0`, not `PLASA0`, the rifle in hand) are packed with a second scheme, a flag-byte LZ, and laid out for the N64's texture memory (16 colours, a palette of their own after the pixels, odd rows' 4-byte halves swapped within each strip). `sprite-lz.ts` and `sprite.ts` are clean-room code too (2026-12-11): written from a prose description by an agent that never saw the RE, and checked against the RE's C decoder built on the dev machine (not committed): all 966 lumps it unpacks came out byte for byte the same, and the 483 it refuses (textures, flats, skies and demos, which use the levels' scheme) are refused. They become the icons of the weapon and key slots (ICONS-12), and the artifacts' (`ART1A0` to `ART3A0`, each pickup's first frame) and the backpack's (`BPAKA0`, ICONS-18). The fist and pistol have no pickup, so no picture.

## Map

- **Geometry & Camera**: each level from above as its automap draws it (`am_main.c`, `AM_DrawLine`): floors filled from each subsector's leaf outline (the LEAFS lump), secret sectors (`MS_SECRET`) and damaging floors in their own colours, and sectors flagged `MS_HIDESSECTOR` left out; walls, steps (two-sided lines between different heights), lines that do something (yellow), key-locked lines in their key's colour, exits green and secret exits purple (by the line's special or its macro's actions; an exit beats a key lock). Lines flagged `ML_DONTDRAW` aren't drawn, secret doors (`ML_SECRET`) draw as walls, and lines flagged `ML_HIDEAUTOMAPTRIGGER` draw as the wall or step they're built as, with no exit, key or trigger colour, as on the automap (so the map doesn't give a hidden secret exit away). One layer per level, Doom's +y up.
- **Live Entities**: the player's body (`players[0].mo`): its position, height and heading (Doom's angle, anticlockwise from east). The monsters still alive (in the `mobjhead` ring, `MF_COUNTKILL` and `MF_SHOOTABLE` with health left), by name, each with what it has left and what its kind begins with (`mobjinfo[]`, read from the running game), so a hurt one has a bar under it; the Cyberdemon and the Mother Demon have a named bar along the top once they are awake, that is, no longer in a state whose action is `A_Look` (`monster-health.ts`, D64FIGHT-01, D64FIGHT-02); in a level the list is always sent, empty when none is alive. A thing counted as a kill (`MF_COUNTKILL`) of a type the monster table lacks throws. The ring is walked while the emulator runs, so a walk that hits a broken link (out of RAM, or round a loop) is retried once from `mobjhead`; broken twice running, it throws. Both only in a level (`DrawerStatus` 1, no demo): in the menus `players[0].mo` can point at a freed body.
- **Pins**: the player's start, each exit and secret exit, and each key with the skills it's placed on (a key thing's skill bits, as the ROM's `P_SpawnMapThing` tests them: `MTF_EASY` the two easiest skills, `MTF_NORMAL` I own Doom!, `MTF_HARD` Watch me die!). A key's pin is hidden on the skills it isn't placed on, and counts as collected once the key is held.
  - **Pickups** (`pickups.ts`): every weapon, ammo, health, armor, power-up and artifact thing, by the game's names, in categories the map can toggle (single ammo and the bonuses start hidden), with the same skill gating and notes (one waiting to spawn says so; one flagged `MTF_SECRET` says picking it up counts as a secret, and isn't spoiler-free). Collected once the item no longer lies where the level placed it: the source streams a flag per placed pickup it has seen in the ring in this instance of the level, true while it lies there, false once gone (a dropped one, `MF_DROPPED`, doesn't count). The list starts again with each instance (a new `gamemap` or `end_time`, a death's reload included) and after any poll outside a level or unread, so a pickup not seen since (taken before GameSlate attached, or not back yet) stays unknown. A thing with a tid isn't tracked, and its pin says so: `Fade Out Thing` (action 242) removes things by tid with no pickup, and every thing that waits to spawn has a tid (a minority of the pins). The ROM test checks the pickup table against the ROM's own `mobjinfo[]`: each row's doomednum, and every `MF_SPECIAL` thing a pickup or a key.
  - **Secret areas**: each sector flagged `MS_SECRET`, pinned in its largest subsector. Found once the game has cleared the flag, which it does only as it counts the secret; the source streams each sector's flag as a bitset. A sector whose tag a `Modify Sector Flags` action (220) names isn't tracked; on the US ROM no action names a secret sector (the ROM test checks it).
  - The flags and bitsets carry the level's id, so another level's pins read unknown, not this level's state.

## Vitals, Inventory, Missions & Reference

- **Phase**: the title screen and the attract demos (both play as demos, `demoplayback`) read as the title; `DrawerStatus` tells a level (1) from the menus (0) and the story text or finale (2, 3). The pause and options menus inside a level keep it at 1, so they read as the level.
- **Place**: the level, by the game's own name and number (Staging Area (MAP01) … Hectic (MAP32)).
- **Skill**: Be Gentle!, Bring it on!, I own Doom!, Watch me die! A `gameskill` past the four (a hacked game) is held raw (`skill-4`) and the AI hears "on skill #4", the rest of the level kept (HACKED-02). It matches no skill a thing is placed on, so the pins placed by skill read hidden (Limitations).
- **Status bar**: health and armor (0–200 in normal play), and the four ammo types with what can be carried (doubled by the backpack). A hacked save's values past those limits (or a carry limit the backpack doesn't explain) are shown as the game holds them (decided 2026-12-17).
- **Inventory**: the weapons, the six keys, the three artifacts and the backpack. The weapon, key and backpack words are `player_t` booleans the game tests as C truth (`p_inter.c`'s `if (player->cards[card])` and `if (!player->backpack)`, `p_spec.c`'s door checks, `st_main.c`'s key draw), so any non-zero value is held, a hacked 2 too (HACKED-01).
- **This level**: kills, items and secrets found, each as a percentage of the level's total so far (`totalkills`, `totalitems`, `totalsecret`: a monster or item spawned later adds to its total as it appears, as the game's own tally does). A poll is dropped when the level ends or reloads while it's read (`DrawerStatus` or `end_time` changed by the last read) or once when a count reads over its total (a load tearing the read); over its total on two polls running in one instance, it is the game's own count (a hacked save) and is shown.
  - **Items** and **Secrets** open a list of what's left in the level, a row a pin (`checklists.ts`, D64ITEMS-01), built from your ROM with the maps: an item named as its pin is, a secret as "Secret area 1" or "Secret pickup 1", never what it holds. Only what your skill places is listed, and a tracked row wayfinds to its pin.
- **Reference**: the levels by number (MAP01 to MAP28), then Secret levels, MAP29 to MAP32, each row named only while the player is in its level (D64REF-05), then the Ref read like the game's manual (`manual.ts`, D64REF-01 to D64REF-04), every entry shown from the start: Backstory, the setup as the game opens; How to Play, the skills, the first preset's buttons, doors, keys and the automap, the weapons by the ammo they take, every health, armor and power-up pickup with its amount or time (from the game's code), dangers, secrets, passwords and the Controller Pak, and dying. Nothing in it tells where the demons lead, the weapon the game adds or what powers it, or how the game ends.
- **AI**: the level, skill, status bar and keys as facts; a chip at 25 health or less, one medikit's worth, while alive, and one asking where the level's secrets are.

## Limitations

- **Not tracked:** pickups with a tid (a minority of the pins; every thing that waits to spawn has one) show as not tracked, and their pin says so: `Fade Out Thing` (action 242) removes things by tid with no pickup.
- **Not tracked:** a pickup taken before GameSlate attached, or not seen since the level last started (a new `gamemap` or `end_time`, a death's reload included, or a poll outside a level or unread), stays unknown: a pickup is collected only once the source has seen it lying in the ring in this instance of the level and then seen it gone.
- **Not tracked:** a secret sector whose tag a `Modify Sector Flags` action (220) names isn't tracked; on the US ROM no action names a secret sector (the ROM test checks it).
- **Not tracked:** between levels the inventory is not tracked: the stats screen, the story text and the menus don't read `players[0]` (after Quit Game it still holds the last game's player), so the weapon and key grids read "Not tracked" there.
- **Not shown:** a level with no secrets (or no items) shows "—", not the game's 100%: the sdk's `percent` format leaves a share of a zero total unknown. Some levels count no secrets.
- **Not shown:** monsters aren't pinned where they're placed: they show live instead. Monsters a level spawns later (`MTF_SPAWN`) show once spawned, like any other; their pins aren't drawn beforehand.
- **Not shown:** the map is flat, seen from above (no 3D tilt), and the fist and pistol have no icon (the game has no pickup sprite for them).
- **Not shown:** no hints of our own or wayfinding: the chat answers from the live state and the chips.
- **Not shown:** Ref has no Story So Far: the pack reads only the level being played and what the player holds in it, all lost at the title, and no record of the levels finished (the game keeps none but the password, which the pack doesn't read), so a part opened by the live level would close again on the title (D64REF-02). For the same reason the manual leaves out the weapon the game adds and the three pickups that power it: the pack reads them only as held in the current game.
- **Not shown:** a secret level's row in Ref's Levels (MAP29 to MAP32) shows only while the player is in that level, and closes again on leaving it: the pack reads only the level being played, and no record of the levels reached (D64REF-05). At "Everything" the rows are named but drawn "Not yet" outside their level, and the section counts only the one being played. The asset build lists them as "MAP29 map" to "MAP32 map", by number alone.
- **Not shown:** Kills this level opens no checklist: it's an amount, and the monsters still alive are the Map's live dots. Items and Secrets do (D64ITEMS-01), once the maps are built from your ROM: until then they open nothing. Build the maps again if you built them with 0.159.29 or older.
- **Not shown:** at the default spoiler level a secret's row reads "?" until it's found, and Ask tells more (gameslate#256). A row for a thing with a tid never ticks, as its pin doesn't.
- **Can be wrong:** on a `gameskill` past the four (a hacked game), the pins placed by skill read hidden. Which things the game spawns then isn't known: the retail `P_SpawnMapThing` (DOOM64-RE's code without its added `ENABLE_NIGHTMARE`) sets the spawn bit only for skills 0 to 3, so on any other it tests whatever the bit's register held. Checking it needs the ROM's code at 0x80018C24.
- **Can be wrong:** the Cyberdemon's and the Mother Demon's named bar is untested in play: no run has met either. That it is up only once one is awake rests on the game's code (`A_Look`, `doominfo.c`'s states) and on the other monsters' states in the replay.
- **Can be wrong:** the stats screen after a level reads as the menus (`DrawerStatus` is 0 there).
- **Can be wrong:** the kills, items and secrets counts' offsets rest on `offsetof` and on `P_SpawnPlayer` clearing them (0x80063310/14/18); the HUD never shows them, and on MAP01 the replay read only 0–3.
- **Can be wrong:** a found secret and a picked-up pickup are checked on MAP01's replay only in part: the replay never found a secret, so the cleared flag rests on the ROM's code; pickups were seen taken (1–4 at a time) and every tracked pickup pin of the skill played was seen in the ring.
- **Can be wrong:** copying a secret sector's flags onto another sector (action 220 from a secret sector) would make a secret the total doesn't count, and the count would show over its total. A probe of the US ROM's macros (2026-12-06) found none; no test checks that direction.
- **Can be wrong:** play is checked on MAP01 only, since the replay desynced, and MAP29's start from a shared save (Verification). The other 30 levels' maps unpack, parse and draw, but no snapshot stood in them.
- **Can be wrong:** the title phase is checked on the opening's fly-through (Verification), not on a gameplay demo: no run has reached one.
- **Can be wrong:** not confirmed live: confirmed against a TAS replay only (`tas_verified`). A live run on the PC makes it `live_route`.
- **Can be wrong:** the stricter level checks (2026-12-05) haven't met the ROM yet: MACROS' total word (read as the sum of the macros' action counts), a two-sided line needing a back sidedef, a seg side of 0 or 1, and a counted kill needing a known type all throw, and were checked on synthetic data only. The `D64_ROM` and `D64_SNAPSHOTS` runs (Verification) show whether real levels and monsters pass them.
- **Not supported:** any build but the US 1.0 ROM (`NDME.0`). Version 1.1 (`NDME.1`) moves the player block by +0xB0 (the leads' V1.1 list); it isn't supported yet.

## Verification

- **Monsters' health, 2026-12-25** (`monster-health.test.ts` with `D64_SNAPSHOTS`): in every snapshot of MAP01 (the replay) and MAP29 (the shared save) in a level, each monster's `mobj->info` is the row of `mobjinfo[]` for its type and its health is that row's or less; in 8 snapshots a monster was hurt and alive (a Demon at 84 of 150, Shotgun Guys down to 3 of 30), and every monster standing guard was in a state whose action is `A_Look`, while those chasing weren't. No run has met a Cyberdemon or the Mother Demon.

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`, the body and the `mobjhead` ring included.
- `decompress.test.ts` unpacks a stream the RE's own encoder made from bytes we wrote (`decompress.fixture.ts`: every offset range and a rescale); `wad.test.ts`, `level.test.ts` and `map.test.ts` read and draw a synthetic level (`synthetic-wad.ts`). `map.test.ts` also runs the extractor over a synthetic US 1.0 ROM (a WAD at 0x63D10 holding a plain MAP01), and tables each line colour and floor fill branch.
- **Against the ROM** (`D64_ROM=<rom> yarn vitest run plugin/doom-64`): every level builds, schema-valid. With `D64_SNAPSHOTS=<the replay's snapshot folder>` too, the player and every live monster read by the plugin's own reader stand on a drawn floor in every snapshot taken in a level: 30 snapshots of MAP01 (frames 2500-86094), the player and 21-55 monsters each, on 2026-12-05.
- **Lists** (`checklists.test.ts`): on synthetic levels, and with `D64_ROM` over the ROM: in all 32 levels on each of the four skills the lists hold as many rows as things with the ROM's own `MF_COUNTITEM` flag, and as secret sectors plus `MTF_SECRET` things, placed on that skill (2026-12-23). Not seen on screen.
- **Heading**: the game's own code fixes the convention (`P_Thrust` moves along (cos, sin) of `mo->angle`; `AM_DrawThings` points the automap arrow that way with +y up). In the replay, frame 57500's momentum ran at 30.4° with the body's angle at 30.1° (straight forward); frame 2500 faces 99.6° (north) with a ledge running along the right of the screen, and the map draws that room's only step line along its east side.
- **Title and menus on screen, 2026-12-23** (`gameslate drive attract`, BizHawk 2.9.1, timed presses, a snapshot every 60 frames): the pack reads the title in every snapshot of the opening's fly-through (frames 420 to 960), and the menus before it and in the main, Options and Control Pad menus after. No gameplay demo was reached.
- **A second level, 2026-12-23**: a Controller Pak save someone shared (`--pak memory`; Options, Password, then C Left and C Right together to load), BizHawk 2.9.1. The entry the game calls Level 29 loads as MAP29, and the pack's 175 health, 125 armor and 400 bullets are the status bar's. With this run as `D64_SNAPSHOTS`, `map.test.ts` and `pins.test.ts` pass on its 30 snapshots there: Doomguy and every monster stand on drawn floors, and the totals equal what the level places. He never leaves the start.
- **TAS replay, 2026-12-04**: TASVideos 3799M (submission 6051S; Headshot, made on BizHawk 1.11.5, the same ROM), replayed to its end (frame 86094) in BizHawk 2.2.1 by `gameslate drive tas --emulator bizhawk`, with a snapshot every 2500 frames and at each change of `gamemap`.
  - **Desynced**: on the newer BizHawk the inputs fell into the menus (pause, Control Pad, Quit Game), so the run stayed on MAP01. It still showed the title loading (`gamemap` 33 at frame 501), MAP01 (`gamemap` 1), and the status bar.
  - **Totals, pickups and secret areas, 2026-12-06** (`pins.test.ts`, `D64_ROM` and `D64_SNAPSHOTS`): in all 30 snapshots in MAP01, on both skills the run played, the totals equal what the level's THINGS and SECTORS place on that skill (within what waits to spawn); every sector's floor, ceiling and secret flag in RAM matched the ROM's; every pickup lying in the ring was one the level placed there on that skill, every tracked pickup pin was seen lying in some frame, and no secret area read found while the secret count stayed 0. Over the whole ROM, every secret area is tracked and every `MF_SPECIAL` thing placed on some skill has its pin.
  - **Screens** (BizHawk's `bizhawk.png`): health matched the HUD at 63, 64, 100, 75, 48, 26, 12, 2 and 0 (dead); bullets at 43, 105 and 135; shells at 7; the shotgun's pickup message turned its `weaponowned` on. The pause and options menus read `DrawerStatus` 1.

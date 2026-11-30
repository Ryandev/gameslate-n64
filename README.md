# gameslate-n64

A [GameSlate](https://www.npmjs.com/package/@gameslate/sdk) plugin for N64 games in an emulator:
a first pass built from RetroAchievements code notes, then checked against decompilations where
they exist, then verified live (below).

```bash
yarn install
yarn check   # typecheck, tests (in the core's own sandbox), build, validate
```

Built against `@gameslate/sdk` ^0.3.7 from npm (it adds `raToGuest`).

## Games

| Game | ROM (build id) | Addresses from | Status |
|---|---|---|---|
| Mario Kart 64 | US, `NKTE.0`, sha1 579c48e2… | n64decomp/mk64 symbol map: the decomp builds this ROM byte-identical. Player offsets from `tools/probe-mk64.c`. RA notes (game 10078) corroborate. | **verified live** |
| Star Fox 64 | US 1.0, `NFXE.0`, md5 caf9a78d… | RA notes (game 10248) first. The sonicdcer/sf64 decomp builds only US 1.1, whose variables sit 0xA190 above 1.0's: every RA lead (gold rings included) lands on its 1.1 symbol less 0xA190, so the rest come from the 1.1 symbol map the same way. Types from the decomp's declarations; offsets and save bits from `tools/probe-sf64.c`. | **verified live** |

### What each game shows

- **Mario Kart 64:** course, mode and class; place, lap, race time and lap times; your driver
  and the item you're holding. From the save: a Grand Prix mission per cup and class (bronze,
  silver and gold steps; Extra appears once every cup has a 150cc gold) and the best 3-lap
  time-trial record per course. Reference: cups and courses, items, classes and points. The save
  layout (`gSaveData`) comes from the decomp, with offsets from `tools/probe-mk64.c`.
- **Star Fox 64:** level, Normal or Expert; Fox's shield against its maximum (255, or 383 with
  three gold rings), lives, hits, bombs, gold rings, laser and each wingman's shield; the run's
  stage and medals. From the save: a mission per planet (cleared, medal) and its Expert twin
  (shown once Expert is open). While flying a level, a mission tracks its medal: the hits it
  needs and the whole team still flying. Reference: each planet's medal hits and the map's routes
  by colour (`sPaths` in the decomp).

Each game reads only what its ROM header names, through the core's N64 attach (GameSlate finds
the console's RAM by the game's own boot code).

## Maps

Built on the player's PC from their own ROM (the cog's build button, or
`gameslate extract-assets mario-kart-64` / `star-fox-64`), in the core's sandbox. Nothing from a
ROM is in this repo.

- **Mario Kart 64:** all 20 courses (16 race, 4 battle), drawn from above from the game's own
  collision mesh: floors filled by surface (road, dirt, sand, grass, snow) and lighter the higher
  they are, walls as lines, the racing line, and pins at the start line and each row of item
  boxes. The kart's arrow follows its position and heading; Extra's mirrored courses are drawn
  unmirrored and the kart is placed on them the same way. The extractor reads the ROM as the game
  does (`plugin/mk64-course.ts`): `gCourseTable`, MIO0 segments, the packed display lists
  unpacked like `displaylist_unpack`, and the lists `course_generate_collision_mesh` collides
  with. US ROM only (`.z64`, `.v64` or `.n64`).
- **Star Fox 64:** a Lylat route chart on every level: planets by stage, the map's paths in their
  colours, and each planet's pin collected once its medal is saved. It's a schematic drawn from the
  route facts, offered once the US 1.0 ROM is found.

The games also need their registry entries (`gameslate-registry/games/<id>/`: title, item names,
difficulties), as Doom does; the maps come only from extraction.

Tests that read a ROM run only when one is given, and should be run after changing the decoder:

```sh
MK64_ROM="/path/to/Mario Kart 64 (U).z64" yarn test
```

They build every course and check four kart positions read live on Luigi Raceway land on its
floors.

## RetroAchievements notes are leads

- **Addressing.** RA's N64 addresses are RDRAM offsets in the emulator's little-endian 32-bit
  words. The console's address is `0x80000000 | (ra ^ 3)` for a byte, `^ 2` for a 16-bit value,
  and unchanged for 32 bits (`raToGuest` in the SDK; `test/games.test.ts` pins it against the
  MK64 decomp).
- **Sizes.** A note's size can be half the real variable: SF64's 16-bit hit counter is the low
  half of an `s32`. Sizes come from a decomp's declarations wherever there is one.
- **Meanings.** Checked against MK64's byte-identical decomp, 4 of the notes used landed exactly on
  the variable they describe. 4 others did not:
  - "current track" is the course's index within its cup;
  - "CC selection" is a menu cursor;
  - "mode" isn't the game mode at all;
  - "game state" is the *next* state.

  The real ones are `gCurrentCourseId`, `gCCSelection`, `gModeSelection` and `gGamestate`. So a
  note without a decomp is a guess until it's checked live.
- **Credit.** Star Fox 64's addresses, and the leads for Mario Kart 64's, come from the
  [RetroAchievements](https://retroachievements.org) community's code notes. Thank you. Addresses
  and value meanings are facts, paraphrased in comments; no note text is copied.

## Verified live (2026-11-30)

In Gopher64, with the GameSlate daemon attached through its normal path, driven by an agent with
no human input: freeze the emulator, read the plugin's state, read the frame the game drew from
RDRAM (libultra's `__osViCurr`), resume, press buttons, repeat.

- **Mario Kart 64:** the attract demo, then a 1-player Grand Prix reached from the title by
  pressing Start. Matched the screen: course (Kalimari Desert in the demo; Luigi Raceway in the
  GP), mode (Grand Prix), class (50cc), place (7th, then 8th), lap (1/3), and a moving position. Later the same day the race time matched the HUD's
  TIME (0.89 s read against 00'00"86 drawn a moment earlier). The held item matched the item window
  (a Red Shell from Luigi Raceway's first row of boxes), shown lit in the Inventory tab, and the
  course map placed the kart on the start straight pointing the way it drove.
- **Star Fox 64:** title (game state 2), then Corneria from the menus. Matched the HUD: lives
  (×2), hits (003 after firing), bombs (3), laser (single), level (Corneria), in a mission
  (game state 7). Wingmen read 255 with full bars. Later the same day: Fox's shield (255,
  through `gPlayer`), Normal, stage 1, no run medals; and the save's address proven by the game's
  own checksum (`Save_Checksum` over the block read live matched the stored 0x9536).

## Verify specs

`verify/mk64-gp-start.json` and `verify/sf64-corneria-start.json` drive each game from boot to a
known moment and check the plugin there, with no person playing. They need `@gameslate/sdk`
0.3.8 or later and a GameSlate daemon with this plugin, plus three environment variables:

```sh
export GAMESLATE=/path/to/gameslate/dist/gameslate.mjs   # its `drive` commands run the steps
export GOPHER64=/path/to/gopher64                        # the emulator
export N64_ROMS=/path/to/your/roms                       # your own dumps, named as in the specs
GAMESLATE_PLUGINS_DIR=$PWD/dist node "$GAMESLATE" &      # the daemon, with this plugin
yarn dlx -p @gameslate/sdk gameslate-plugin verify verify/mk64-gp-start.json
```

Both passed twice in a row on 2026-11-30. Frames they save stay local (git-ignored).

Leave the emulator's window in front while a route runs: key presses go to whichever window has
focus. The Mario Kart route picks 1 player, Grand Prix, 50cc and the Mushroom Cup by checking the
game's own menu variables, since the game saves the last choices.

## Verifying a game

1. Make a RetroArch save state at a moment with known values (a race on lap 2 in 3rd place;
   Corneria with 3 lives).
2. Write `verify/<moment>.json` (the skill shows the format) with a `memory` check per struct.
3. Run `gameslate-plugin verify` against a local daemon with this plugin.
4. Record the result here, then change the build's `region` label from "unverified".

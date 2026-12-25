# gameslate-n64

A [GameSlate](https://www.npmjs.com/package/@gameslate/sdk) plugin for N64 games in an emulator.
Each game's folder under `plugin/<game-id>/` carries its own `README.md` with YAML frontmatter
validated against `GameSupportSchema` (builds, map geometry/layers/controls/actors/pins, vitals,
inventory, missions, reference, AI, known gaps, and verification).

```bash
yarn install
yarn run check # typecheck, tests (in the core's own sandbox), build, validate
yarn check-and-commit -m "type(scope): description" <path>...   # the check, then a commit of only those paths, on exit 0
```

Built against `@gameslate/sdk` ^0.33.0.

Each game's registry entry (title, capabilities, location and item names, hints) is committed in
`plugin/registry/games/<game-id>/` and ships in the build; the core serves it at
`/registry/games/<game-id>/`. Games whose places come from the plugin's own tables take theirs
from `node tools/registry-specs.ts`: rerun it after changing a game's places and commit the
result (`tools/registry-specs.test.ts` fails while they differ). Maps are never committed: they
are built from the player's own ROM.

## Support Matrix

<!-- gameslate:support-table:start -->

| Game | Builds | Map & Layers | Camera | Live on Map | Pins & Wayfind | Inventory & Missions | Ref & AI |
|---|---|---|---|---|---|---|---|
| [Mario Kart 64](plugin/mario-kart-64/README.md) | `NKTE.0` (live route) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), rivals/players | items, POIs, notes | items (full)+gear+game icons; missions (main+collectibles) | ref (5), chips |
| [Star Fox 64](plugin/star-fox-64/README.md) | `NFXE.0` (live route), `NFXE.1` (attract) | 2D surfaces · per-mode | pan/zoom, 2D rotate | player (heading+room), enemies (dots), NPCs (dots) | items, objectives, POIs, auto-hide, notes | counters+game icons; missions (main+side+collectibles) | ref (6), chips |
| [Paper Mario](plugin/paper-mario-64/README.md) | `NMQE.0` (live route) | 2D surfaces · per-room | pan/zoom, 2D rotate | player (heading+room), enemies (dots), NPCs (dots) | exits, items, notes | items (full)+gear+game icons; missions (main+side+collectibles) | ref (7), chips |
| [Dr. Mario 64](plugin/dr-mario-64/README.md) | `NN6E.0` (live route) | puzzle (n/a) | — | — | — | counters; no missions | ref (1), chips |
| [Super Smash Bros.](plugin/smash-bros-64/README.md) | `NALE.0` (live route) | 2D surfaces · per-room | pan/zoom | player (heading+room), enemies (dots), NPCs (dots) | POIs | counters; missions (main+side) | ref (3), chips |
| [Harvest Moon 64](plugin/harvest-moon-64/README.md) | `NYWE.0` (live route) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), NPCs (dots) | exits, POIs, notes | items (full)+game icons; missions (main+side) | ref (4), chips |
| [Kirby 64: The Crystal Shards](plugin/kirby-64/README.md) | `NK4E.0` (live route) | 2D surfaces · per-room | pan/zoom, 2D rotate | player (heading+room), enemies (dots), NPCs (dots) | exits, items, POIs, notes | items (full)+gear; missions (main+collectibles) | ref (8), chips |
| [Quest 64](plugin/quest-64/README.md) | `NETE.0` (live route) | 2D surfaces · per-room | pan/zoom, 2D rotate | player (heading+room), enemies (dots), NPCs (dots) | exits, notes | items (full); missions (main) | ref (5), chips |
| [Mario Party 3](plugin/mario-party-3/README.md) | `NMVE.0` (live route) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), NPCs (dots) | exits, items, POIs, notes | counters; missions (collectibles) | ref (2), chips |
| [F-Zero X](plugin/f-zero-x/README.md) | `CFZE.0` (live) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), rivals/players | items, POIs, notes | items (full)+gear+game icons; missions (main+collectibles) | ref (2), chips |
| [Wave Race 64](plugin/wave-race-64/README.md) | `NWRE.1` (live) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), rivals/players | items, POIs, notes | items (full)+gear; missions (main) | ref (2), chips |
| [GoldenEye 007](plugin/goldeneye-007/README.md) | `NGEE.0` (live route) | 2D surfaces · multi-floor | pan/zoom, 2D rotate | player (heading+room), enemies (dots), NPCs (dots) | exits, items, objectives, wayfind, notes | items (full)+gear; missions (main) | ref (8), chips, wayfind UI |
| [Yoshi's Story](plugin/yoshis-story/README.md) | `NYSE.0` (TAS) | 2D surfaces · per-room | pan/zoom, 2D rotate | player (heading+room), enemies (dots), NPCs (dots) | exits, items, POIs, notes | items (full)+gear; no missions | ref (2), chips |
| [Super Mario 64](plugin/super-mario-64/README.md) | `NSME.0` (live route) | 2D surfaces · per-room | pan/zoom, 2D rotate | player (heading+room), enemies (dots), NPCs (dots) | exits, items, POIs | items (full)+game icons; missions (main+side) | ref (6), chips |
| [Diddy Kong Racing](plugin/diddy-kong-racing/README.md) | `NDYE.1` (live route) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), rivals/players | items, auto-hide | items (full)+game icons; missions (main+side+collectibles) | ref (5), chips |
| [Banjo-Kazooie](plugin/banjo-kazooie/README.md) | `NBKE.0` (live route) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), enemies (dots), NPCs (dots) | exits, items, POIs | items (full)+game icons; missions (main+side+collectibles) | ref (6), chips |
| [Mario Party](plugin/mario-party/README.md) | `CLBE.0` (live route) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), rivals/players | exits, POIs | counters; no missions | ref (2), chips |
| [Conker's Bad Fur Day](plugin/conkers-bad-fur-day/README.md) | `NFUE.0` (live route) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), enemies (dots), NPCs (dots) | exits, items, objectives, POIs | counters; missions (main+collectibles) | ref (5), chips |
| [Donkey Kong 64](plugin/donkey-kong-64/README.md) | `NDOE.0` (live route) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), enemies (dots), NPCs (dots) | exits, items, auto-hide | items (partial)+game icons; missions (main+collectibles) | ref (7), chips |
| [Pokémon Puzzle League](plugin/pokemon-puzzle-league/README.md) | `NPNE.0` (live route) | puzzle (n/a) | — | — | — | counters; no missions | ref (1), chips |
| [Castlevania: Legacy of Darkness](plugin/castlevania-legacy-of-darkness/README.md) | `ND4E.0` (TAS) | 2D surfaces · per-room | pan/zoom | player (heading+room), enemies (dots) | exits, items, auto-hide | items (partial)+gear; no missions | ref (4), chips |
| [Bomberman Hero](plugin/bomberman-hero/README.md) | `NBDE.0` (TAS) | 2D surfaces · single | pan/zoom | player (heading), enemies (dots) | items, POIs, auto-hide | counters; missions (main+collectibles) | ref (3), chips |
| [Doom 64](plugin/doom-64/README.md) | `NDME.0` (TAS) | 2D surfaces · single | pan/zoom, 2D rotate | player (heading), enemies (dots) | exits, items, auto-hide, notes | items (full)+game icons; missions (collectibles) | ref (4), chips |
| [Space Station Silicon Valley](plugin/space-station-silicon-valley/README.md) | `NSVE.0` (TAS) | 2D surfaces · single | pan/zoom | player (heading), NPCs (dots) | exits, items, auto-hide | items (full); missions (main+side+collectibles) | ref (5), chips |
| [Mario Golf](plugin/mario-golf/README.md) | `NMFE.0` (TAS) | 2D surfaces · per-room | pan/zoom | player (heading+room), rivals/players | POIs | items (partial)+game icons; no missions | ref (1), chips |
| [Mario Tennis](plugin/mario-tennis/README.md) | `NM8E.0` (TAS) | 2D surfaces · single | pan/zoom | player (heading), enemies (dots), NPCs (dots), rivals/players | POIs | counters; no missions | chips |
| [Pokémon Stadium](plugin/pokemon-stadium/README.md) | `NPOE.0` (TAS) | puzzle (n/a) | — | — | — | counters; no missions | ref (1), chips |
| [Body Harvest](plugin/body-harvest/README.md) | `NBHE.0` (TAS) | 2D surfaces · single | pan/zoom | player (heading), enemies (dots), NPCs (dots) | POIs | items (partial); missions (main) | ref (3), chips |

<!-- gameslate:support-table:end -->

## Themes

Every game has its own look in the app: a dark base, an accent for what is picked, and the
colours of its pages, taken from the game's own screens (its attract demos on the dev machine).
A game sets only those four seeds (`theme: n64Theme({...})` in its `pack.ts`); `plugin/n64-theme.ts`
derives the rest, so all 28 stay one design. Red and green are never an accent: in the app they
mean danger and done. `plugin/theme.test.ts` (the sdk's rules) fails on a game without a theme, on any text
under 4.5:1 against what it sits on. No game art yet: icons and logos from the ROM come later,
where a decomp maps them: Super Mario 64 has its HUD's star, coin and head
(`plugin/super-mario-64/hud-icons.ts`) and Paper Mario its menus' heart, coin, stars and gear
(`plugin/paper-mario-64/menu-icons.ts`) Banjo-Kazooie its HUD's pictures
(`plugin/banjo-kazooie/hud-icons.ts`) Mario Kart 64 its items and drivers
(`plugin/mario-kart-64/hud-icons.ts`) and Diddy Kong Racing its balloons, banana, trophy, key and
amulets (`plugin/diddy-kong-racing/hud-icons.ts`) and Star Fox 64 its Arwing, bomb, gold ring and
team portraits (`plugin/star-fox-64/hud-icons.ts`), all through the shared decoder `plugin/n64-texture.ts`.

## Maps & Local Extraction

Map floorplans and location manifests are extracted on the player's PC from their own US ROMs (via
the cog's build button or `gameslate extract-assets <game-id>`) inside GameSlate's QuickJS asset
sandbox. Nothing from a ROM is committed to this repository.

Optional real-ROM decoder tests run when the corresponding ROM path is set:

```sh
MK64_ROM="/path/to/Mario Kart 64 (U).z64" yarn test
FZX_ROM="/path/to/F-Zero X (U).z64" yarn test
WR64_ROM="/path/to/Wave Race 64 (U) (V1.1).z64" yarn test
SF64_ROM="/path/to/Star Fox 64 (U) (V1.0).z64" yarn test
GE_ROM="/path/to/GoldenEye 007 (U).z64" yarn test
Q64_ROM="/path/to/Quest 64 (U).z64" yarn test
HM64_ROM="/path/to/Harvest Moon 64 (U).z64" yarn test
PM64_ROM="/path/to/Paper Mario (U).z64" yarn test
```

## RetroAchievements Notes Are Leads

- **Addressing.** RA's N64 addresses are RDRAM offsets in the emulator's little-endian 32-bit
  words. The console's address is `0x80000000 | (ra ^ 3)` for a byte, `^ 2` for a 16-bit value,
  and unchanged for 32 bits (`raToGuest` in the SDK; `plugin/leads.test.ts` pins it against the
  MK64 decomp).
- **Sizes & Meanings.** Sizes and struct offsets come from byte-identical decompilations wherever
  one exists (`gameslate-plugin addresses tools/<game>-addresses.json`, compiled with a C89 MIPS
  probe and checked against symbol sizes). Leads from [RetroAchievements](https://retroachievements.org)
  community code notes are verified live before shipping; no note text is copied.

## Running Verify Routes

`verify/*.json` specs drive a game from boot to a known moment and check both GameSlate's live
state and raw memory reads:

```sh
export GAMESLATE=/path/to/gameslate/dist/gameslate.mjs
export GOPHER64=/path/to/gopher64
export N64_ROMS=/path/to/your/roms
GAMESLATE_PLUGINS_DIR=$PWD/dist node "$GAMESLATE" &
yarn dlx -p @gameslate/sdk gameslate-plugin verify verify/mk64-gp-start.json
```

The variables (and every other machine path the repo's tests and tools read: each game's
`<GAME>_ROM`, its snapshot folders) are listed in `.env.local.example`; copy it to `.env.local`
and fill in what you have. `verify/README.md` describes the route files.

## Release

Bump the version in `package.json` and `plugin/manifest.json`, then push a `vX.Y.Z` tag. The release
workflow runs the whole check, then uploads `n64-X.Y.Z.zip`, its `.sha256` and `manifest.json`.
Players add the plugin in GameSlate's settings (the cog, "Add plugin") with
`https://github.com/Ryandev/gameslate-n64/releases/latest/download/manifest.json`, and GameSlate
checks that URL for updates.

## Disclaimer

GameSlate is an unofficial, free, open source project. It is not made, endorsed or sponsored by, or
affiliated with, any game's publisher or developer, or any console maker. Game and console names
are trademarks of their owners and are used only to say what GameSlate works with. This repository
contains no games, ROMs, or artwork or audio copied from them: maps and pictures are built on your
own PC from your own copy of the game.

If you hold rights in something you think this repository contains, please
[open an issue](https://github.com/Ryandev/gameslate-n64/issues/new) saying what and where, and
it will be looked at promptly.

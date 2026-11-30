---
name: build-gameslate-plugin
description: Build a GameSlate plugin for a game, from choosing how to read its state through memory addresses, packs, asset extractors, tests and release. Use when adding a game, reading a new value from a game, or making a plugin's map assets.
---

# Building a GameSlate plugin

A plugin teaches GameSlate one or more games. It runs in GameSlate's sandbox (QuickJS: no files, no
network, no Node APIs) and gets only what the core hands it: a game's memory (`GameMemory`) for live
state, and the player's own files (`InputFile`s) for assets. Work through the steps in order. Don't
skip verification: a wrong address that looks plausible is worse than no address.

## 1. Pick the state source

Decide before writing code, and write the decision in the README.

| The game is… | Read state from | Addresses come from |
|---|---|---|
| an open-source port (Ship of Harkinian, dsda-doom) | its process memory | `offsetof` / `sizeof` from its own headers, compiled for its ABI |
| a console game in an emulator (N64) | the emulated RAM (the core finds it) | a decompilation built **byte-identical** to the player's ROM |
| a closed PC game | its process memory | leads (LiveSplit autosplitters, RetroAchievements code notes), verified live, read by signature (`memory.scan()`) |
| protected by anti-cheat (VAC, EAC) | **nothing** | don't: use its mods or console, or skip it |

## 2. Scaffold

```sh
yarn dlx -p @gameslate/sdk gameslate-plugin init my-plugin --id my-plugin --name "My Plugin"
```

Then `yarn install && yarn check`. `check` runs the typecheck, the tests, the build and
`validate`, and it's what CI runs. You get:

- `plugin/manifest.json`: the plugin's id, name, version, `sdkApi`, and `games[]`;
- `plugin/live.ts`: the plugin module, with its packs and memory sources. Put the decoder in
  `plugin/decode.ts` and the offsets in `plugin/offsets.ts`, both imported by `live.ts`. The
  bundler follows the imports.
- optionally `plugin/assets.ts`: asset extractors (add `assets` to the manifest);
- `test/live.test.ts`: builds the plugin, loads it in the core's own sandbox, reads a fake
  memory, and runs the pack contract check (`checkCatalogue`). Keep it.
- CI, and `.claude/skills/`: this skill and `verify-gameslate-plugin`.

Each manifest game has:

- `id`, `title`, and optional `aliases` (short names a player may type);
- optional `inputs[]`, only for asset extractors: a `label`, the `folders` under `~` where the
  player's files usually are, and `subfolders` whose files count too, such as a port's `mods/`.
  Hidden folders are refused except under `~/.var/app`, `~/.local/share` and `~/.steam`.

The build fills in the code files' hashes. Never edit those by hand.

**Against an unreleased SDK** (you're changing the SDK too): `yarn pack` in the SDK, then depend
on the tarball (`"@gameslate/sdk": "file:../gameslate-sdk.tgz"`). With Yarn's PnP, `link:` skips
the SDK's own dependencies and type-checks its sources, so don't use it.

## 3. The pack: what the game means

Write the decoder against **fixtures first**: raw snapshots you captured, turned into `GameState`.
The catalogue (items, missions, counters, collectibles, reference) and its conditions are data. One
evaluator in the SDK decides "done", "collected" and "available". Rules:

- Every condition references ids that exist. `checkCatalogue(pack.catalogue)` checks it, and the
  template's test already calls it.
- Every poll returns a whole `GameState`: `phase`, `provenance` (`{ source: 'ram', asOf, frame }`),
  `locationId`, `position` (or `null`), `inventory`, `objectives`, `flags`, `enemies`. Add
  `counters`, `difficulty` and `variant` as needed. The core validates every state against
  `GameStateSchema` and drops one that fails.
- **Unknown is not false.** A value you can't read is "untracked", never "missing": leave the
  counter out of `counters` rather than reporting 0.
- Give counters a `role` (`health`, `magic`, `armor`, `keys`) so shared UI finds them.
- Use `format: 'percent'` with a `max` for meters.

## 4. Memory addresses, verified

**Pin the build.** List the exact builds you verified in the source's `supportedBuildIds` (a
`Map` from build id to `{ region }` on the `GamePlugin` in `live.ts`, not in the manifest):

- ELF or PE build id for PC games;
- `CODE.version` from the ROM header for N64 (e.g. `CZLE.2`).

An unknown build means refuse to attach, never "try the nearest offsets".

**Open-source ports.** Compile a probe against the game's headers: print `sizeof` of a big struct
(it must equal what the shipped build uses) and the `offsetof` of each field. Put each value in
`offsets.ts`, with a comment naming the struct field and where the number came from. Header
comments like `/* 0x0E9C */` are not a source.

**Console decompilations:**

1. Build the decomp and check the output's **md5 equals the player's ROM**. Mind the region: some
   Makefiles default to another region and still print "OK" against their own checksum.
2. Probe the struct offsets by compiling the decomp's headers for the console's ABI. For N64 that's
   MIPS o32: `clang --target=mips-unknown-linux-gnu -mabi=32 -S`, then read the constants back.
3. Take global addresses from the build's symbol map.
4. If a global pointer outlives its object (a pointer that isn't cleared when the scene unloads),
   trust it only with a check from the same build, such as "this state's update function is the
   one the map says".

**Leads, from LiveSplit or RetroAchievements:**

- A lead is not a source. Verify every value live, across levels, menus and loads.
- Record where it came from, and **never copy their code**: addresses are facts, scripts aren't.
- **RetroAchievements N64 addresses are in the emulator's little-endian 32-bit words.** To get the
  console's big-endian address: byte = address ^ 3, 16-bit = address ^ 2, 32-bit as is.
- RA notes are per game, not per revision. Struct offsets carry across revisions; absolute
  addresses don't.
- A byte-pattern lead stays a pattern: read it with `memory.scan({ pattern, kind, offset })`, so it
  survives patches. It must match exactly once.

**Reading:** read whole blocks (the save struct in one read) where the values sit together.
Sample with `seqlockSample(readFrameCounter, readPayload)` (from `@gameslate/sdk/plugin`) so a
frame isn't half old and half new: it rereads until the game's frame counter is the same before
and after. A game without a frame counter you can read has nothing to sample against: read once
per poll. Numbers are explicit about width, sign and byte order (`readUInt16BE` for N64,
`readInt32LE` for PC).

## 5. Assets (optional): maps, icons, meshes from the player's files

`assets.ts` exports an extractor per game:

- `listAssets(inputs, pick)` must be cheap: name what can be built.
- `buildAsset(id, inputs)` returns outputs in the SDK's shapes: floorplan, location, nav, mesh
  (GS3D), and image.

Images have a `purpose` (`atlas`, `map`, `icon`, `actor`, which picks the folder) and an `encoding`:

- PNG;
- `{ format: 'webp', lossless: true }`;
- `{ format: 'webp', quality: 88 }`.

Every image of a game uses one format. In the sandbox:

- **No `TextDecoder`, `TextEncoder` or `Buffer`.** Decode UTF-8 by hand, and decode files in
  chunks (`String.fromCharCode(...bytes)` has an argument limit).
- **One asset per unit of work** (per map, per actor): each gets its own time budget (10 minutes)
  and its own up-to-date stamp, and jobs build assets across several threads.
- Inputs are named relative to the folder the player picked (`mods/pack.o2r`). The core also hands
  in the game's registry manifest as `registry/manifest.json` when there is one, so renders line up
  with the registry's maps.
- **Data licensing:** ship the extractor, never its output. Textures, models and renders are
  built on the player's machine and never committed.

## 6. Tests

- **Decoders:** fixture snapshot in, expected `GameState` out, including menus, no save, and edge
  values.
- **Conditions:** table tests, one row per branch.
- **The sandbox bundle:** the template's test runs the built `live.js` in the core's sandbox. Keep
  it, and add an extraction test on a synthetic archive.
- **Ports of existing tools:** compare against the original's real output with **the same library
  versions** that made it. A newer Pillow or numpy changes pixels on its own: Pillow 12 changed its
  resample order, and numpy's matmul differs per CPU.
- **Every bug fix gets a test that fails without the fix.** Break the code, watch it fail, restore.
- **No game data in fixtures:** build synthetic ones (bytes you wrote) and record what the reference
  tool produced from them.

## 7. Verify live

Use the `verify-gameslate-plugin` skill. It runs the game from a save state, reads what your plugin
reports, screenshots the game and GameSlate, and checks them against `verify.json`. Until a build
passes, say so in the README ("unverified: offsets from leads") and keep it out of a release.

## 8. Release

```sh
yarn check
```

That's the typecheck, the tests, the build, then `validate dist/<id>`, which checks the built
plugin exactly as the core will before running it. Then bump `version`, tag `vX.Y.Z`, and publish the release bundle. GameSlate installs presets from
`plugins.lock.json` (an entry with the release URL and its sha256).

## Pitfalls seen in real plugins

- **Texture packs:** a port's HD packs (`mods/*.o2r`) replace textures. Read them the way the game
  does: packs first, in name order, each preferring its `alt/` asset, then the base archive.
  Otherwise you overwrite HD output with vanilla.
- **Big inputs:** files over 256 MiB are identified by size and modification time, not hashed.
  Don't rely on a byte change inside a huge file being noticed unless its size or mtime changes too.
- **Emulators:** the core finds an N64 game's RAM by the ROM's boot code. The ROM must be on the
  emulator's command line, and the game must have booted.
- **Prove it on real data before writing to a player's files.** Back up what's there before the
  first run on a real machine.

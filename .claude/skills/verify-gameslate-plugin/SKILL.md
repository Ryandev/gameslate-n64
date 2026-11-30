---
name: verify-gameslate-plugin
description: Verify a GameSlate plugin against the running game: load a known moment (an emulator save state), read what the plugin reports through a local GameSlate daemon, cross-check memory through the emulator, and screenshot both. Use before calling a build verified, after changing offsets, or when promoting a first-pass (unverified) pack.
---

# Verifying a GameSlate plugin

Tests prove the decoder does what you think. Verifying proves what you think is true of the game.
A plugin's build is **verified** when a known moment of the game reads correctly: the right
location, counters that match the screen, and, for an emulated console, memory values the
emulator itself agrees with.

## 1. Pick moments the screen can confirm

For each build, pick one to three moments with distinct, visible values: a town with an odd rupee
count, a dungeon with keys, a menu. For each, write down what the screen shows. Include at least
one moment that's **not** gameplay (title or file select), so "no save loaded" is checked too.

## 2. Make the moment repeatable

- **Emulated consoles: a save state.** Use RetroArch: it loads a state from the command line
  (`-e <slot>`), so no one has to press Start, and it answers network commands. Turn those on in
  a small config the run appends:

  ```ini
  network_cmd_enable = "true"
  network_cmd_port = "55355"
  ```

  Making the state needs a person once: play to the moment, then save to a slot (F2 by default).
  The state belongs to the person who made it. Keep it out of the repo: it's game data.
- **PC games:** a save file at that moment, loaded by hand. The tool then only reads; skip
  `retroarch` in the spec.

## 3. Write `verify.json`

```json
{
  "game": "2ship2harkinian",
  "retroarch": {
    "binary": "/path/to/retroarch",
    "core": "/path/to/mupen64plus_next_libretro.so",
    "rom": "/path/to/game.z64",
    "stateSlot": 1,
    "config": "verify-retroarch.cfg"
  },
  "ui": "http://localhost:4310/",
  "settleMs": 5000,
  "expect": {
    "phase": "in_stage",
    "locationId": "south_clock_town",
    "difficulty": "day_1",
    "counters": { "rupees": 123, "health": { "min": 0.4, "max": 0.6 } }
  },
  "memory": [{ "address": "0x801EF6AA", "size": 2, "signed": true, "counter": "rupees" }]
}
```

- Paths are relative to the file. Keep one file per moment (`verify/<moment>.json`), next to the
  tests. They hold no game data; the ROM and the state stay on your machine.
- `memory` reads each address through RetroArch (`READ_CORE_RAM`, RetroAchievements'
  addressing; the tool converts a guest address for you) and requires it to equal the plugin's
  counter. That second opinion catches a wrong offset that still looks plausible. Use it for at
  least one value per struct the plugin reads (save, live game state).
- Where only a game's parent may read its memory (ptrace_scope 1, as on ChimeraOS), add
  `"launchPrefix": ["node", "<gameslate>/dist/gameslate.mjs", "run", "--"]` so the game starts
  through GameSlate's launch wrapper.

## 4. Run it

1. Build the plugin: `yarn check`.
2. Start a local GameSlate daemon with your build:
   `GAMESLATE_PLUGINS_DIR=$PWD/dist node <gameslate>/dist/gameslate.mjs`.
3. `yarn dlx -p @gameslate/sdk gameslate-plugin verify verify/<moment>.json`

It starts RetroArch on the state, waits `settleMs`, then reads the daemon's next state for the
game. It compares that state with `expect` and the emulator's reads with `memory`, takes a game
screenshot (RetroArch's `SCREENSHOT`, into its screenshot directory), and screenshots the
GameSlate page if Playwright is installed. Then it stops RetroArch. It exits 0 only when
everything matched.

## 5. Look at the screenshots

The JSON checks what you predicted. The screenshots catch what you didn't: a pin in the wrong
room, a counter shown under the wrong label, a menu reported as gameplay. Open both and compare
them with the game's screen. Write down anything odd as a finding, even if the JSON passed.

## 6. Record the result

- In the README, list each verified build id with the date, the moments, and the emulator.
- A failure is a finding about the offsets, never about the expectation. Don't loosen
  `expect` to make it pass. Find which read is wrong; the `memory` checks usually say which.
- An emulator that disagrees with the plugin on a value the screen confirms means the
  translation is wrong, not the plugin. Check the size and the byte order: RetroAchievements'
  N64 addresses are little-endian words, so a byte moves by `^3` and a 16-bit value by `^2`.

## When the tool can't run

- **RetroArch doesn't answer** (`didn't answer "READ_CORE_RAM …"`): network commands are off, or
  the port is taken. Check the appended config.
- **No state from the daemon:** is the daemon running with your plugin (its log lists the
  plugins it loaded), and does `validate` pass? Does the ROM's build id match one in
  `supportedBuildIds`? The daemon reports an unsupported build to the page.
- **The game never starts** (the emulator idles at about 0% CPU): the display or GPU stack is
  broken (seen in WSL). Restart it; that's not the plugin.

# Acceptance criteria

What the maintainer asks of these games, as criteria with ids, each held by a test that names it
(`it('ICONS-02: …')`, or the id in a comment beside the check). `plugin/spec-trace.test.ts` (the
core's, unchanged) fails on a criterion no test names, an id no file defines, or one defined
twice. The app's shared behaviour is the core's (`gameslate/docs/specs/`); only what's particular
to these games is here.

- A request or report becomes a criterion first, then a failing test, then the fix.
- One checkable promise per criterion, in plain words, with who asked and when.

| File | Covers |
|---|---|
| `sources.md` | Which folders a map build is offered |
| `skins.md` | Every game's theme, and the icons read from the player's ROM |
| `missions.md` | What these games' missions say |
| `design.md` | How these games' entries read under the app's design rules |
| `hacked.md` | How a hacked game's values are shown |
| `heights.md` | Which maps are shaded by height, and what each floor shows |
| `banjo-kazooie.md` | Banjo-Kazooie's Ref manual |
| `super-mario-64.md` | Super Mario 64's Ref manual |
| `paper-mario-64.md` | Paper Mario's Ref manual |
| `donkey-kong-64.md` | Donkey Kong 64's Ref manual |
| `kirby-64.md` | Kirby 64's Ref manual, and foes' health |
| `goldeneye-007.md` | GoldenEye 007's Ref manual |
| `mario-kart-64.md` | Mario Kart 64's Ref manual |
| `conkers-bad-fur-day.md` | Conker's Bad Fur Day's Ref manual, and Items' lists |
| `diddy-kong-racing.md` | Diddy Kong Racing's Ref manual |
| `star-fox-64.md` | Star Fox 64's Ref manual, and its bosses' bar |
| `quest-64.md` | Quest 64's Ref manual |
| `smash-bros-64.md` | Super Smash Bros.'s Ref manual |
| `castlevania-legacy-of-darkness.md` | Castlevania: Legacy of Darkness's Ref manual |
| `harvest-moon-64.md` | Harvest Moon 64's Ref manual |
| `space-station-silicon-valley.md` | Space Station Silicon Valley's Ref manual, and Items' lists |
| `doom-64.md` | Doom 64's Ref manual, and Items' lists |
| `body-harvest.md` | Body Harvest's health bars |
| `bomberman-hero.md` | Bomberman Hero's stage lists |
| `mario-party-3.md` | Mario Party 3's Story Mode list |
| `f-zero-x.md` | F-Zero X's Time Attack list |
| `pads.md` | How to Play: which of the pad's buttons each row is for |

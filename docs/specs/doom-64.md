# Doom 64

- **D64REF-01** Ref reads like the game's manual, after the pack's own Levels: Backstory, then
  How to Play, in our own words from sources that agree (`gameslate-plugin overlap` passes on
  the text before it is committed); each entry draws more than its title, and its summary is one
  short line. _(the maintainer's Ref trial, 2026-12-21: "think of [the Ref page] a little like
  the manuals that used to come with some games"; the lead's brief, 2026-12-23)_
- **D64REF-02** There is no Story So Far, and every manual entry shows from the start: the pack
  reads only the level being played and what the player holds in it, lost at the title, and no
  record of the levels finished. The README's Limitations say so. _(the lead's brief, 2026-12-23:
  "only if the pack reads lasting progress … otherwise leave it out and say so in Limitations")_
- **D64REF-03** The Backstory tells only the setup (the marine back, the installations closed off
  since the first fight, something left behind raising the demons), and nothing
  the pack draws, in the manual or anywhere else (the catalogue, the registry, describeState, the
  chips, the map's pin and dot labels), tells where the demons lead the marine, what the creature
  is, the weapon the game adds or what powers it, or how the game ends; the only strings naming
  that weapon or the last monster are its own slot and pin (held back by the app until the weapon
  is held) and the monster's live dot in its own level, and the pack's neutral "Artifact" labels
  (the three pickups' slots and pins, the grid's title and the items' category) name nothing more. _(the lead's brief, 2026-12-23)_
- **D64REF-04** How to Play gives, from the start: the skills and what each changes, the first
  preset's buttons (as the booklet's picture and the game's own default layout agree), doors and
  keys (either form of a colour opens its doors, keys stay in their level), the automap, the
  weapons by the ammo they take with each kind's carry limit and the order B steps through them,
  every health, armor and power-up pickup with its amount or time from the game's code, the
  dangers, secrets, the exit's tally, what a password keeps and the Controller Pak, and what a
  death leaves you. _(the lead's brief, 2026-12-23)_
- **D64REF-05** The secret levels, MAP29 to MAP32, are named only while the player is in one:
  Ref's "Levels by number" lists MAP01 to MAP28, and each secret level is an entry of its own "Secret levels" section, shown
  while it is the current level (a "?" at "What's left", left out at "Only what I've found", shown
  at "Everything"); nothing else the pack draws from a new game names them (the catalogue, the
  chips, describeState, the asset build's labels, the plugin manifest's entry, the map's pins),
  but the registry's place names and a built level's own place name, which the app draws only for the player's own place and counts
  as unseen elsewhere (SPOILERS-07). The README's Limitations say a secret level's row closes
  again on leaving it, and why. _(gameslate-n64#2, 2026-12-23)_
- **D64ITEMS-01** Items and Secrets this level, on Items, each open a list of the level's own:
  every thing the game counts as an item, every secret sector and every thing whose pickup counts
  as a secret, on the skill being played, ticked by what ticks its pin and in the list only in its
  level. A secret's row never says what it holds. Built from the player's ROM. Kills opens none:
  the monsters alive are the Map's dots. _(design rule 12; gameslate-n64#3, 2026-12-23)_
- **D64FIGHT-01** Each live monster on the Map has the health it has left and what its kind begins
  with, from the game's own table, so the Map draws a bar under a hurt one. A dead one is off the Map.
  A read that fails gives no sample. _(the maintainer, 2026-12-24, asked of every game: health bars
  on enemies and bosses)_
- **D64FIGHT-02** The Cyberdemon and the Mother Demon are marked as bosses once they are awake
  (no longer in a state that only looks for the player), and not before. _(the lead session, 2026-12-25)_

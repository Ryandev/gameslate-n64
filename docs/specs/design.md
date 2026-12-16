# Design rules

How these games' entries read under the app's design rules (`gameslate/docs/game-skins.md`, design
rules 1-11), from the design audit of 2026-12-16. _(the maintainer, 2026-12-16: "just go address
all comments")_

- **DESIGN-01** Paper Mario: a Star Pieces checklist row is named for the thing ("Star Piece 2",
  numbered in its area), with its spot on the Where line and no room code anywhere in it.
- **DESIGN-02** Paper Mario: the Star Pieces checklist and the Items tab's counter have different
  names, and the checklist's title says it lists 63 of the game's 160.
- **DESIGN-03** Paper Mario: a side quest's mission gives Where, Needs and Reward on its own lines
  (MISSIONS-23), its steps only what to do, with no Ref copy of the same facts,
  the Dojo's cards a tier a win.
- **DESIGN-04** Paper Mario: the README doesn't say badges have no checklist entry: all 80 are
  listed.
- **DESIGN-05** Every game README with a feature not checked, or a read unverified, has a
  `## Caveats` section before Limitations, linking to it, a line a gap, "(untested)" on each value
  the decomp names that no screen has shown (Conker's Missions, Save slot, Chocolate, Squirrel
  tails and Cash; GoldenEye's objectives and pickups; Castlevania's other characters' pins;
  Bomberman Hero's gold bombs). Conker's Chapters note tells the player too.
- **DESIGN-06** Donkey Kong 64: Ref's Levels give what Snide gives and what he takes, and the boss
  and what opens its door, on rows of their own, never one sentence.
- **DESIGN-07** Banjo-Kazooie: each move's slot is labelled by the word that tells it apart, and
  Ref's Empty honeycombs gives the health a tier each six pieces, the pieces' places on the Where
  line.
- **DESIGN-08** Harvest Moon 64: the tool in hand is marked in Tools owned as the one in use,
  not named in a "Tool in hand" counter.
- **DESIGN-09** Super Mario 64: Ref's Star doors titles each door by what it opens, the stars it
  takes on the Needs line, and says once that a door stays unlocked.
- **DESIGN-10** Diddy Kong Racing: Ref's Balloon doors titles the boss doors by the race they
  open, what it takes on the Needs line.
- **DESIGN-11** Bomberman Hero: gold bombs and treasures are named for themselves, the stage on
  the Where line; Gossick Star has its own Ref entry, what opens it on the Needs line.
- **DESIGN-12** Body Harvest: Ref's "how a level is laid out" is a part an entry, places on
  Where lines and what they give on Reward lines, all three crystals or artifacts as a tier.
- **DESIGN-13** Every game: `spoilerProblems` finds no always-drawn text naming what a pack holds back
  with `revealWhen` (design rule 11); Donkey Kong 64's level missions and Items layouts, and
  Conker's chapter missions, are held back as their Ref entries are. What's left for a later pass
  is listed in the test, with why, and the list only shrinks.
- **DESIGN-14** Conker's Bad Fur Day: a chapter's mission gives the levels its scenes start in on
  its Where line (MISSIONS-23), its own level first, and each step only says which scene to reach.

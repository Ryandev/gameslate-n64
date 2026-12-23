# Space Station Silicon Valley

- **SSVREF-01** Ref reads like the game's manual, after the pack's own Levels and in a manual's
  order: Backstory, The Story So Far, People and Creatures and How to Play, in our own words from
  sources that agree (`gameslate-plugin overlap` passes on the text before it is committed); each
  person and animal titled "Name, the description", with a Where line and a one-line summary.
  _(the maintainer's Ref trial, 2026-12-21: "think of [the Ref page] a little like the manuals
  that used to come with some games")_
- **SSVREF-02** The Story So Far tells a first part from the start, then a part for each of the
  four regions (Euro Eden, Arctic Kingdom, Jungle Safari, Desert Adventure) once the save marks
  every zone of that region completed, each standing alone as the regions overlap, and one more
  once all thirty zones before the parade are completed. The parade's own completed bit opens
  nothing: that is the ending. Until then drawn as the spoiler level says, and held back where
  the save isn't read (the intro, bank select).
- **SSVREF-03** People and Creatures names Evo and Dan Danger from the start, Euro Eden's animals
  from the start, and each later region's animals once its first zone is open.
- **SSVREF-04** How to Play gives the controller (as the booklet and the decomp agree), taking
  over animals, energy, a zone's goals (the brief, teleporters, power cells, the souvenir),
  how zones and regions open (as the decomp's `determine_available_levels` opens them) and
  saving, from the start.
- **SSVREF-05** No text in the Ref names a region's animals before that region opens or tells
  which suit piece a region gives before every region is completed, and a text once shown
  stays shown; no string the pack draws, gated or not (the catalogue, the registry,
  describeState, the map's dot labels), tells who runs the station or how the last zone ends.
- **SSVREF-06** Items shows Evo's four suit pieces, each lit once the save says it is back; not
  tracked where the save isn't read. No slot says which region gives a piece, and the chat is told
  none (SSVREF-05). _(gameslate-n64#3, item 12)_
- **SSVREF-07** Items' Levels open and Levels completed each open a list of the 31 levels under
  their regions, ticked by the save, saying what opens or completes each; Power cells kept opens
  the 26 levels that keep cells, ticked once all 15 are kept. Power cells this visit is an amount
  and opens none. No row says which region gives a suit piece (SSVREF-05).
  _(design rule 12; gameslate-n64#3, 2026-12-23)_

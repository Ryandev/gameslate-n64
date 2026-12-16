# Skins

Each game looks like its own menus, and shows its own pictures where its decomp says where they
are. The pictures are built from the player's ROM on their PC and never committed. Which games
have icons, and why the others don't, is in the core's `docs/game-skins.md`.

- **SKIN-01** Every game ships a theme of its own colours. _(the maintainer, 2026-12-10: "unpark
  for skins, start with the mockups, but we are just skinning here", then "Looks good")_
- **SKIN-02** Every text in a theme reads at 4.5:1 or better, on a dark base: the app has no light
  mode. _(the maintainer, 2026-12-09: "default to a dark-mode anyhow (no light mode)")_
- **SKIN-03** A game's support block says `icons: rom` exactly when it shows pictures read from the
  ROM, so the support table doesn't understate or overstate a game. _(the review of the sdk 0.4.3
  move, 2026-12-11: ten games had shipped ROM icons while still saying `icons: none`)_
- **SKIN-04** No two games look alike: their themes' base, accent and page colours differ by a
  mean of 12 (CIELAB ΔE) or more, each seeded from the game's own screens, and no accent is the
  green that means done. _(the maintainer,
  2026-12-11, call (q): "accept, ideally assets/iconography would help differentiate")_
- **ICONS-01** Super Mario 64: the Power Star, coin and Mario's head, on their counters and tabs.
  _(the maintainer, 2026-12-10: pilot of step 2 of the skins plan)_
- **ICONS-02** Paper Mario: the heart, flower, coin, Star Point, Star Piece, boots and hammer.
  _(the maintainer, 2026-12-10: "go with Paper Mario next")_
- **ICONS-03** Banjo-Kazooie: the HUD's honeycombs, egg, feathers, Mumbo token, Jinjo, head and
  note. _(the maintainer, 2026-12-10: "go with Banjo-Kazooie next")_
- **ICONS-04** Mario Kart 64: every item and driver slot shows its picture. _(the maintainer,
  2026-12-10: "go with Mario Kart 64 next")_
- **ICONS-05** Diddy Kong Racing: the balloons, banana, trophy, key and amulets. _(the maintainer,
  2026-12-10: "carry on, do what you can")_
- **ICONS-06** Star Fox 64: the Arwing, bomb, gold ring and the team's portraits. _(the maintainer,
  2026-12-10: "carry on, do what you can")_
- **ICONS-07** F-Zero X: every pilot slot shows the pilot's portrait. _(the maintainer,
  2026-12-10: "f-zero x is still lacking asset branding")_
- **ICONS-08** Donkey Kong 64: the melon, banana coin, orange, crystal coconut, film and golden
  banana. _(the maintainer, 2026-12-10: the overnight plan's item 3, more ROM icons)_
- **ICONS-09** Harvest Moon 64: every tool and key item slot shows its picture, as the pause
  screen draws it. _(the maintainer, 2026-12-10: the overnight plan's item 3)_
- **ICONS-10** Mario Golf 64: every golfer slot shows the golfer's face, Metal Mario included.
  _(the maintainer, 2026-12-10: the overnight plan's item 3)_
- **ICONS-11** F-Zero X: the HUD's "1ST" marker heads the Missions tab and no counter: on the Place
  card it would read as a place beside the place actually read. _(UI review, 2026-12-11)_
- **ICONS-12** Doom 64: every weapon and key slot with a pickup sprite in the game shows it (the
  fist and pistol have none), and the Items tab shows the shotgun. _(the overnight plan's refill,
  2026-12-11: Doom 64 had neither icons nor a recorded reason)_
- **ICONS-13** F-Zero X: a pilot's portrait shows without the game's thin white frame, everywhere
  it appears (the tab bar, Items' Pilot grid): in the app the frame read as a white box round the
  pilot. _(the maintainer, 2026-12-12, design call (p): "cut it off")_
- **ICONS-14** Doom 64: the weapons on Items sit in four columns, which the app draws as wide
  rounded cards, as it does the keys and artifacts below: the wide weapon pictures sat small in
  round slots. _(the maintainer, 2026-12-12, design call (x): "four columns")_
- **ICONS-15** Paper Mario: every item in Items and every badge in the Badges checklist shows the
  picture the game's menus draw for it, the same picture in both; a Star Pieces checklist row shows
  the Star Piece. Partners keep their names: the game draws them as sprites. _(design audit,
  2026-12-16, rules 1, 5 and 7)_
- **ICONS-16** Donkey Kong 64: Progress's Boss keys, Battle crowns, Banana medals, Banana fairies
  and Blueprints turned in show the pause menu's or HUD's picture; every Boss keys slot the key,
  the Nintendo and Rareware coins their own, every medal slot the medal, and each blueprint slot
  (held and turned in) its kong's coloured blueprint. The freed kongs keep their names. _(design
  audit, 2026-12-16, rules 1, 5 and 7)_
- **ICONS-17** Banjo-Kazooie: each of "Jinjos found here"'s five counters shows its colour's
  Jinjo head, coloured as the HUD's code colours it, never a guessed tint. _(design audit,
  2026-12-16, rule 7)_
- **ICONS-18** Doom 64: the three artifacts and the backpack show their pickup sprites from the
  player's ROM, like the weapons and keys. _(design audit, 2026-12-16)_

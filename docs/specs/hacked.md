# A hacked game's values

**Decided (the maintainer, 2026-12-17):** "If someone has hacked the game, we should be as authentic
to the game memory data as we can, if they have stats above 999 show it, if they have explored 9000
rooms, just show it." (`fail-loud.md`, "The game's own value"; review notes in issue #1)

- **HACKED-01** A value the game holds (a count, a stat, a time, a flag it reads as C truth) is
  shown as the game holds it, past what normal play allows too, worked out as the game works it
  (Mario Golf's wind in u32, a Banjo-Kazooie puzzle finished only at exactly its pieces), and no
  range check on it blanks the state. _(the maintainer, 2026-12-17)_
- **HACKED-02** A value the game uses as a key into one of its tables (a driver, a rider, a
  species, an item code, a difficulty, a form), past that table, is shown raw for that field alone,
  named by its number ("driver #8") where a name would go (in the panel when one of its fields
  holds the key, and always to the AI), and the rest of the state is kept.
  _(the maintainer, 2026-12-17; issue #1's review: ten packs dropped the field instead)_
- **HACKED-03** Mario Party 3's Story Mode rank tallies add up to the stages cleared: a cleared
  stage whose rank is no letter (a hacked save's), and each stage a count past the rank tables
  holds, is tallied apart, not dropped. _(issue #1's
  review, 2026-12-17)_

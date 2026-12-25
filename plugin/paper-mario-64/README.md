---
gameId: paper-mario-64
title: Paper Mario
builds:
  - id: NMQE.0
    label: US N64 ROM (sha1 3837f44c…)
    verification: live_route
map:
  status: done
  assetSource: local_rom
  geometry: vector_surfaces
  layers: per_room
  controls:
    panZoom: true
    rotate2d: true
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: true
  actors:
    enemies: dots
    npcs: dots
    rivalsOrPlayers: none
  pins:
    exits: true
    collectiblesOrItems: true
    objectives: false
    autoHideCollected: false
    customNotes: true
    wayfinding: false
    pointsOfInterest: false
panels:
  vitals: [hp, fp, bp, coins, starPoints, starPower]
  inventory:
    items: full
    equipment: true
    counters: true
    icons: rom
  missions:
    main: true
    side: true
    collectibles: true
  reference: [backstory, story_so_far, people, how_to_play, bosses, enemies, areas]
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Paper Mario

## Builds & Asset Extraction

- **Supported Build (`NMQE.0`)**: US N64 ROM (`sha1 3837f44cda784b466c9a2d99df70d77c322b97a0`, from `gameslate drive sha1` on the local ROM, 2026-12-13), built byte-identically by `pmret/papermario` (`tools/pm64-addresses.json`, `tools/gen-pm64-items.mjs`).
- **Asset Extraction (`gameslate extract-assets paper-mario-64`)**: Reads `gAreas` (`0x6E8F0`) and `ASSET_TABLE_FIRST_ENTRY` (`0x1E40020`), decompressing each room's Yay0 `<map>_hit` collision mesh (including all 19 `wMapHitName` overlay overrides) across all 25 playable areas (403 unique rooms).

## Icons

The game's own heart, flower, coin, Star Point, Star Piece, boots and hammer, and the menu picture
of every item and badge, decoded from the player's US ROM by the `menu-icons` asset
(`menu-icons.ts`): they head the Items and Missions tabs, the HP, FP, Coins, Star Points, Star
Pieces held, Boots and Hammer counters, every item in Items, every badge in the Badges checklist,
and every row of the Star Pieces checklist. The icons sit back to back in one uncompressed block
(decomp `ver/us/splat.yaml`, the `pm_icons` segment); each one's offset is the sum of the sizes
before it in `tools/splat_ext/icon.yaml` (commit 222af07), whose total lands exactly on the
block's end, and an item's picture is its `icon` in `src/item_table.yaml`
(`tools/gen-pm64-icons.mjs` writes both into `icon-table.ts`). One picture has one id: the Boots
item and the Boots counter share theirs. Partners keep their names: the pause menu's party page
draws each partner's animated world sprite (`src/pause/pause_partners.c`), and `pm_icons` has no
partner picture.

## Map

- **Geometry & Layers**: Per-room collision floorplans (`per_room`, keyed by `gGameStatus.mapID`): walkable triangles shaded in three elevation bands, wall spans, pan/zoom, and 2D rotation.
- **Live Entities**: Mario's live field position (`gPlayerStatus.pos`), world yaw (`curYaw`, `add_vec2D_polar`), and `mapID` room, plus live field NPCs and overworld enemy encounters from `gWorldNpcList` + `gCurrentEncounter` (`ENEMY_FLAG_PASSIVE` separates friendly NPCs from battle-triggering enemies, named by sprite from `npc_sprite_names.yaml`, excluding partners, invisible/hidden helpers, and `NPC_DISPOSE_LOCATION` `y = -1000`, and suppressed during battles and non-playable cards).
- **Pins**: Room doorway/pipe entrances (`MapSettings.entryList`), custom player map notes, and the items each room's scripts place, and the items trees and bushes drop, in four categories (`pin-categories.ts`, declared in the pack): badges (44) and Star Pieces (63: 22 in the open, 36 under hidden panels, 1 in a crate, 4 in trees), hidden by default as spoilers, and items (117) and key items and gear (60), shown. The extractor reads them from the EVT bytecode in each room's overlay (`placements.ts`): `MakeItemEntity` calls, and `MakeEntity` calls for item blocks (yellow, red and hidden), hidden panels, chests and wooden crates (told apart by the blueprint's `entityType`, read from the ROM's entity segment), each with the `Assign*Flag` call right after it; a small chest's item comes from the script `AssignScript` gives it. Tree and bush drops (`foliage.ts`) come from the config a room hands its shake or search script in `LVar0` (`Set(LVar0, config)`, then `BindTrigger` or `Exec`, across the arms of an `If`): the script is told by how it unpacks the config (`UseBuf(LVar0)`, `BufRead4`, plus `BufRead1` for a tree) and its `DropItemEntity` call, and each entry of the config's `FoliageDropList` gives the item, where it falls and its pickup flag (layouts from the probe). Item ids and positions come from the player's ROM; names come from the item table. Each pin is collected by the game flag the game itself checks before spawning the item (or turns its block inert, or its chest open): the save's `SaveData.globalFlags` (offset `0xFB0` by the probe), streamed as the `game-flags` flag set while a file is in play. A room that places one item in two spots (for two story states) gets one pin, at the first.

## Vitals, Inventory, Missions & Reference

- **Vitals**: HP/maxHP, FP/maxFP, BP + BP used by equipped badges, level, Star Points and how many the next level still needs (100 a level, up to level 27: `src/battle/level_up.c`; PMLEVEL-01), coins, Star Pieces, Star Spirits, and Star Power.
- **Inventory**: Joined partners (with active partner `equipped`), consumable items, key items, all owned/equipped badges (`item_table.yaml`), and Boots/Hammer tiers.
- **Missions & Collectibles**: Split **Main Quests** (Prologue + Chapters 1–8 from `GB_StoryProgress`) and **Side Quests** (Toad Town Dojo, Koopa Koot's Playroom Credits, Ultra Stone, Boots & Hammer upgrades: a mission gives its Where, Needs and Reward on labelled lines, the Dojo's cards a tier a win, and its steps only what to do), plus a **Badges** checklist across all 80 obtainable badges in `src/world`, and a **Star Pieces found (63 of 160 tracked)** checklist of the 63 Star Pieces the game keeps a flag for (`star-pieces.ts`: each row is "Star Piece N", numbered in its area, with its spot on the Where line, is grouped by area, shows the Star Piece picture, links to its map pin and is collected by its game flag; the committed copy holds only flag ids, room ids and holders, checked against the ROM by `map.test.ts`).
- **Star Spirits checklist**: Items' "Star Spirits" opens the seven, in the order the chapters free them, each ticked as the counter counts it (the save's `maxStarPower`) and named once the story progress byte has passed its chapter's rescue, as the Ref names them; until then its row is held back below spoiler level 3. Unit-tested on synthetic states (`pack.test.ts`), not yet seen on the phone: on a save past Chapter 1, tap "Star Spirits" on Items and see Eldstar ticked and the other six not.
- **Reference (`manual.ts`)**: Ref reads like the game's instruction manual (PMREF-01 to PMREF-05): Backstory (always shown); The Story So Far, one part for the opening at the party, the prologue, the Star Spirits' plea and each chapter, each opening once the save's story progress byte (`SaveData.globalBytes[0]`) reaches its first value (the decomp's `StoryProgress`) and telling only how that chapter begins; Characters (the booklet's cast from the start, each partner once the story has them join with their slot set, Jr. Troopa and each Star Spirit once beaten or freed); How to Play (the controller, stats, blocks, partners, badges, battles, Action Commands, Star Power and levels from the start, each partner's field skill once they join, the Spin and Tornado Jumps once Mario has the boots); Bosses, each once beaten; Enemies, each once its chapter begins; then the Areas list. The partners' bare list it replaces is gone.
- **AI**: chapter/gear state facts and situational prompt chips.

## Limitations

- **Not shown:** 36 of the 80 badges have no map pin (the Badges checklist lists all 80), and the Star Pieces beyond the 63 pinned (of 160) have no pin and no checklist row: those given (shops, trades, Chuck Quizmo, Koopa Koot's favors, NPCs' rewards, Merlow's), and those a script places from a variable, whose item or position is only known at run time. The census counts 207 unread: those calls, plus 4 crates and chests holding an item with no flag call after them, so nothing says what records them (the Toad Town test room's two hammer chests and Boo's Mansion's two apple crates in `obk_05`). Every tree and bush bind is read (none unread): 81 drops, matching the decomp's drop lists room for room.
- **Not shown:** tree and bush drops with no pickup flag (20: berries, coconuts, an egg and a Strange Leaf) have no pin: the save doesn't record them; at most an area or map spawn flag the script checks first stops them dropping again until it resets.
- **Not shown:** coins and hearts aren't pinned, though most placed coins have a flag (105: 57 loose, 48 in blocks), and so do 44 coins trees and bushes drop. Items with no flag aren't pinned either: the game keeps no record of them (a block with no `AssignBlockFlag` refills on every visit; props and cutscene items).
- **Not shown:** the Star Pieces checklist lists only the 63 with a flag, and its title says so; the Items tab's "Star Pieces held" counter falls when Merlow takes them, so it is not the checklist's total.
- **Not shown:** a battle's enemies aren't on the Map: it shows the field, which a battle leaves, and an enemy in the field has no health of its own until its battle starts, so none has a health bar.
- **Not shown:** the manual leaves out what fewer than three sources agree on: the Fuzzy, Bandit, Spear Guy and Duplighost enemies, what five of the seven Star Powers do (their names are given), the Spin Jump's button and most boss tips.
- **Can be wrong:** of the item pins, a Star Piece in the open, one from a tree and one from under a panel have been watched turn collected in a running game (Verification); a Star Piece in a crate, a badge, a block's item or a key item hasn't. They read the same flags the same way, and the ROM census matches the decomp's placements (`map.test.ts`).
- **Can be wrong:** as a won battle's Star Points are counted up, the next level's bar counts from the old level for the few seconds until the level-up screen raises it.
- **Can be wrong:** water, lava and spikes that a room's scripts switch on at runtime (`ModifyColliderFlags` in Evt scripts) are shaded as regular floor height bands.
- **Can be wrong:** the manual's parts open on the story progress byte, which has been read at its first value and in saves two, three and seven Star Spirits in (Verification), but not watched change; the values between are the decomp's.
- **Not supported:** builds other than the US ROM (`NMQE.0`).

## Verification

- Verified live in Gopher64 via `verify/pm64-peachs-castle.json` and against all 25 playable areas / 403 rooms in the US ROM (`map.test.ts`).
- **Star Pieces picked up, 2026-12-23** (`star-piece-runs.test.ts` with `PM64_ROM` and `PM64_STAR_PIECE_SNAPSHOTS`; BizHawk 2.9.1). Saves a player shared online, moved to Toad Town, were loaded by `verify/paper-mario-64-load-save.steps`; Mario was put beside each piece by writing his position, and the game did the rest: one in the open, one a hammered tree dropped and one a Spin Jump turned up from under its panel (seen lying there first, its row still open). Each time the one row ticked and the one pin turned as the piece became his, the count went up by one as "You got the Star Piece!" showed, and nothing else changed for the rest of the run.
- **Saves against the pause menu, 2026-12-23** (the same saves, read against the screenshots by hand, not by the test): three files, two, three and seven Star Spirits in, read the level, HP, FP, BP, Star Points, coins, Star Pieces, boots and hammer the Stats tab shows. The Star Spirits list ticks the ones the Spirits tab draws (three and seven), the partners and key items are those it lists, and the Ref's story parts stop at the chapter after the last Star Spirit saved.
- **The next level, 2026-12-25**: every snapshot of those saves reads a level and Star Points that leave 1 to 100 to go (level 9 with 61: 39 to go; level 21 with 74: 26; level 11 with 0: 100). The level's rise itself, and level 27, are the decomp's and unit-tested.
- Item pins: a census over the US ROM (`map.test.ts`, with `PM64_ROM`) counts each category by flag and checks every pin lies within its room's drawn bounds; its 22 loose Star Pieces and 36 hidden panels match the decomp's `src/world` placements room for room (its test map and `dead/` copies aside), and its 81 tree and bush drops match the decomp's drop lists room for room (item, position and flag). It also checks the Star Pieces checklist's committed flags against the ROM, room by room. `foliage.test.ts` checks the tree and bush reading on hand-made overlays. The Star Pieces checklist's committed copy (`star-pieces.ts`) is checked against the ROM only when `PM64_ROM` is set; without it, the checklist's tests check its shape, names and links, not its flags. `hit.test.ts` checks how a room's overlay is read into placements, and the refusal of an overlay outside the ROM, on a hand-made ROM, without `PM64_ROM`.

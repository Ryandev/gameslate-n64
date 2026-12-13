---
gameId: mario-tennis
title: Mario Tennis
builds:
  - id: NM8E.0
    label: US N64 ROM (sha1 999047f0…)
    verification: tas_verified
map:
  status: partial
  assetSource: registry
  geometry: vector_surfaces
  layers: single
  controls:
    panZoom: true
    rotate2d: false
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: false
  actors:
    enemies: dots
    npcs: dots
    rivalsOrPlayers: dots
  pins:
    exits: false
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
    pointsOfInterest: true
panels:
  vitals: [p1Sets, p2Sets, p1Games, p2Games, p1Points, p2Points, p1Aces, p2Aces]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: []
  timelines: false
  ai:
    stateFacts: true
    chips: true
    curatedHints: false
    wayfindNudges: false
---

# Mario Tennis

Built from GameShark leads and searches checked across TAS and attract-demo replays: the player's
match (points, games, sets, service aces, who plays whom), told apart from the attract demos, the
menus and loading; and on court, a map with every player and the ball in play.

## Builds & Asset Extraction

- **Supported Build (`NM8E.0`)**: the US N64 ROM (`sha1 999047f07cec931ffbdcc7b33b8502ef602807ee`, from `gameslate drive sha1` on the local ROM, 2026-12-13), the one TASVideos user file 20199781441325454 was made on.
  - Decomp search (2026-12-07): DellM-79/MarioTennisN64 (no licence, last push 2024) calls itself a decompilation but holds 14 Ghidra exports of the boot chain only: the PIF and IPL3 code and the game's own decompressor at 0x80300080, which unpacks the main code to 0x80031000. It names no game symbol, has no build and names no ROM. Ieatzcrayonz/MarioTennisRecomp (a static recompilation, GPL-3.0: facts only) is made for this ROM (its README gives the same sha1); its symbol map names libultra and numbers the game's functions, and its notes name the camera block, the unlock and save bytes, but no player, ball or score field. The two agree with the RAM anchor (`addresses.ts`): the decompressor is the boot code the game draws over, and the anchor at 0x80042F50 lies inside libultra's `osInvalICache` (0x80042F20) in the recomp's map; the other addresses are data neither names, so they stand on the replays alone. Neither names a player's position, so the addresses below were found from TAS replays (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replays' snapshots with `gameslate drive codes`. The two phase bytes had no lead: a search of the snapshots found them.
- **Asset Extraction**: none. The court is a schematic of our own, drawn from the ITF's court dimensions (a public standard, not game data), and committed in the registry (`plugin/registry/games/mario-tennis/maps/court.svg`, written by `tools/registry-specs.ts` from `court.ts`).

## Map

- **Status (`partial`)**: one court for every match and demo (the two courts the replays showed, a hard court and Bowser's, have the same lines at the same scale), drawn from above with the near end at the bottom: the doubles and singles sidelines, the baselines with their centre marks, the service lines and the centre service line, the net, and the run-off to the arena's walls. Pins mark the net and both baselines' centre marks.
- **Scale**: 14.7 game units to the metre. A court of ITF proportions, fitted to each checked frame's lines (within 5 pixels at every line crossing), put the players the RAM read on the characters' feet: the baseline is at z ±174.7, the singles sidelines at x ±60.5, the doubles sidelines at ±80.6, the service lines at ±94.1.
- **Players**: P1 as the position, with its heading (the person's player in their match, the CPU's in a demo); P2 and P4 (the other side) as enemy dots, P3 (P1's doubles partner) as an npc dot, each labelled with its character and its number. The players change ends with the games, so the labels name the player, not the end; the AI is told which end P1 plays.
- **Ball**: an npc dot while it's in play, from the serve's toss until the point is decided.
- **During a replay** nothing is placed: the game then replays the last point with the same structs.
- Where each address came from, and the frames it was checked on: `addresses.ts`.

## Vitals, Inventory, Missions & Reference

- **Score**: sets, games and points for P1 and P2 (P1 starts at the near end; the players change ends with the games, so the score names the player, not the end), points as the umpire calls them (0, 15, 30, 40).
- **Service aces** for each player, over the match.
- **Players**: each side's character (a Players panel; P3 and P4 too in doubles), named where a replay showed it (Mario, Luigi, Wario, Birdo) and numbered otherwise.
- **Going into the match**: the black screen before it loads reads as loading, and the walk-on onto the court before the first serve as a cutscene at the match, with no score yet.
- **Outside a match**: an attract demo, the title or a menu (one place: the replays can't tell the title, the menus, the intro and a demo's walk-on onto the court apart), or loading. No score is read there (the match bytes keep the last match's values), so the Score panel shows each counter as not tracked.
- **AI**: the match as facts (in doubles, both pairs and that the score isn't read), and a chip on serving (not in doubles, which has no aces).

## Limitations

- **Not tracked:** points at deuce, advantage and in a tiebreak: the Score panel shows them as not tracked, and the AI is told the raw value, rather than either being shown a guess. No point past forty was played in the replays, and no set reached six games all: the points index's values past 3, and its meaning in a tiebreak (which counts 1, 2, 3), are unknown.
- **Not tracked:** the score in a doubles match (points, games, sets and aces): the score bytes were only checked in singles, so in doubles the Score panel shows each counter as not tracked and the AI is told the score isn't read.
- **Not tracked:** outside a match (an attract demo, the title, a menu, loading), the Score panel shows each counter as not tracked: the match bytes keep the last match's values there.
- **Not shown:** the ball between points (while the server holds it, and after the point's call until the next toss): its slot keeps the last point's ball then, so it's left out. Nothing is placed during a replay.
- **Not shown:** the court's own look (Bowser's checkerboard, clay, grass): the drawing is one schematic court. The court byte reads, but no screen names a court.
- **Not shown:** double faults, and return and smash winners: the leads read, but only return winners moved and only for P2.
- **Not shown:** the unlocks (Star characters, courts, Shy Guy and DK Jr.) and tournament clears: the leads never moved, as the replays start from an empty save.
- **Not shown:** the names of 12 of the 16 characters: only Mario, Luigi, Wario and Birdo are named; the rest show as "character N" until a replay shows them.
- **Can be wrong:** after a fault, until the second serve's toss, the ball shows where the fault landed (the game still counts the ball in play; demo frames 12060-12230), not in the server's hand.
- **Can be wrong:** the ball's dot leads the screen by a frame or two in a fast rally: the framebuffer the screen shows is a frame or two behind RAM, and the ball moves 6 to 9 units (half a metre) a frame.
- **Can be wrong:** the courts no replay showed (clay, grass, the other special courts) are drawn with the same lines, unchecked.
- **Can be wrong:** the title, the menus, the intro and an attract demo's walk-on onto the court all read as one place: the replays can't tell them apart.
- **Can be wrong:** a pause, a changeover between sets or quitting mid-match may show as the walk-on, with no score: none of them was played, and one that reads player-match 1 with court byte 5 would read as the walk-on instead of play.
- **Can be wrong:** confirmed against TAS replays only (`tas_verified`), not live; a live run on the PC makes it `live_route`. The replay probably desynced (Mario loses every point), so the movie's own route wasn't followed; it doesn't weaken the addresses, as each was checked against its own frame's screen.
- **Not supported:** modes other than an exhibition: tournaments, Ring Shot and the other modes weren't played (doubles was, in the demos: its players are placed, and its score is left out as not tracked). The phase byte may read differently in them, and an unseen value (or a court of other than 2 or 4 players) is refused with an error.
- **Not supported:** builds other than the US ROM (`NM8E.0`).

## Verification

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`.
- **TAS replays, 2026-12-05**, in BizHawk 2.9.1 by `gameslate drive tas --emulator bizhawk`, from a copy of the movie's sync settings with the interpreter core and the Angrylion renderer (the movie asks for the dynarec and Jabo, which 2.x doesn't have; GLideN64 left BizHawk's screenshots stale and `screen.png` misreads this game's framebuffer):
  - TASVideos user file 20199781441325454 (BizHawk 1.9.1, the same ROM), snapshots every 100 frames from 1500 to 8300. **Points** matched the banners at 0-15, 0-30, 0-40, 15-0 and 30-0; **games** the "GAME LUIGI" and 0-1 banners; **sets** and **aces** the Service Aces box (0 and 2) and the results screen (sets 0 and 1, aces 0 and 4).
  - The same ROM with 36000 neutral frames, a snapshot every 600: the intro, the title and five attract demos, where the player-match byte read 0 throughout and the court byte 3 in each demo, 5 elsewhere. The demos' players (Birdo v Mario, Wario v Birdo) matched their character bytes.
  - The same ROM with 18600 neutral frames (`gameslate drive attract <rom> 18600 --video angrylion`, then `--every 10 --resume 9600`, 2026-12-08), 901 snapshots through the first two demos (Birdo v Mario in singles, then Wario and character 15 v Birdo and Luigi in doubles on Bowser's court). **Positions**: the players' structs and the ball's slot, checked against the screen at TAS frames 1700, 2700 and 4000 (after the change of ends) and demo frames 11130, 12930 and 16240 (doubles), each with the court fitted to the frame's lines, the reads landing within 15 pixels of the characters' feet (one exception: P3 at 16240, by the net, read about a metre nearer the camera than the character is drawn); the ball crossing the net at 11120-11140; the **heading** against 404 sideways runs; the **replay** and **ball-in-play** bytes against the replay banner and the serves. `court.test.ts` repeats the checks with `MT_SNAPSHOTS=<that run's snapshot dir> yarn test`, and checks every place any of the 901 snapshots gives lands on the drawing.
  - The first movie again, with `--watch` on both phase bytes (a snapshot at every change, to frame 10013): going into the match they read 0/0 (between scenes), 1/0, 1/6 (a black screen), 1/5 (the walk-on, frames 1405-1428), then 1/3 for play. The demos after it passed through 0/6 (black) and 0/5 (their walk-on, which reads as the menus) too. 0.34.0 refused 1/6 and 1/5 with an error, so it failed the three seconds before every match (frames 1246-1428); 0.36.0 reads them.

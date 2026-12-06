---
gameId: mario-tennis
title: Mario Tennis
builds:
  - id: NM8E.0
    label: US N64 ROM (sha1 999047f0…)
    verification: tas_verified
map:
  status: open
  assetSource: none
  geometry: none
  layers: none
  controls:
    panZoom: false
    rotate2d: false
    tilt3d: false
  player:
    position: false
    heading: false
    roomOrFloor: false
  actors:
    enemies: none
    npcs: none
    rivalsOrPlayers: none
  pins:
    exits: false
    collectiblesOrItems: false
    objectives: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
    pointsOfInterest: false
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

A first cut, built from GameShark leads checked across TAS replays: the player's match (points,
games, sets, service aces, who plays whom), told apart from the attract demos, the menus and
loading.

## Builds & Asset Extraction

- **Supported Build (`NM8E.0`)**: the US N64 ROM (`sha1 999047f0…`), the one TASVideos user file 20199781441325454 was made on.
  - **No decompilation** covers this game, so the addresses were found from TAS replays (the main repo's `.claude/rules/memory-offsets.md`, "addresses found from TAS runs"). `addresses.ts` gives each one's evidence: the frames checked and what the screen showed.
  - **Leads**: the GameShark codes at almarsguides.com (URL in `addresses.ts`), read across the replays' snapshots with `gameslate drive codes`. The two phase bytes had no lead: a search of the snapshots found them.
- **Asset Extraction**: none yet.

## Map

- **Not drawn yet (`open`)**: no player or ball position is read, and no court is extracted (the main repo's `docs/maps-backlog.md`).

## Vitals, Inventory, Missions & Reference

- **Score**: sets, games and points for the near (P1) and far (P2) player, points as the umpire calls them (0, 15, 30, 40).
- **Service aces** for each player, over the match.
- **Players**: each side's character (a Players panel), named where a replay showed it (Mario, Luigi, Wario, Birdo) and numbered otherwise.
- **Going into the match**: the black screen before it loads reads as loading, and the walk-on onto the court before the first serve as a cutscene at the match, with no score yet.
- **Outside a match**: an attract demo, the title or a menu (one place: the replays can't tell the title, the menus, the intro and a demo's walk-on onto the court apart), or loading. No score is read there (the match bytes keep the last match's values), so the Score panel shows each counter as not tracked.
- **AI**: the match as facts, and a chip on serving.

## Known Gaps

- **Deuce, advantage and tiebreaks aren't read.** No point past forty was played in the replays, and no set reached six games all: the points index's values past 3, and its meaning in a tiebreak (which counts 1, 2, 3), are unknown. There the panel shows the points as not tracked, and the AI is told the raw value, rather than either being shown a guess.
- **1/5 seen only as the walk-on.** A pause, a changeover between sets or quitting mid-match wasn't played; if one reads player-match 1 with court byte 5, it would show as the walk-on (no score) instead of play.
- **One mode seen.** The player's match was a singles exhibition (one set, a hard court). Doubles, tournaments, Ring Shot and the other modes weren't played: the phase byte may read differently in them, and an unseen value is refused with an error.
- **Not read yet**: the court (the GameShark court byte reads, but no screen names a court), double faults, return and smash winners (the leads read, but only return winners moved and only for P2), the unlocks (Star characters, courts, Shy Guy and DK Jr.) and tournament clears (the leads never moved: the replays start from an empty save).
- **Characters**: 4 of the 16 named; the rest show as "character N" until a replay shows them.
- **The replay probably desynced**: Mario loses every point in the TAS replay. It doesn't weaken the addresses (each was checked against its own frame's screen), but it means the movie's own route wasn't followed.
- **Not confirmed live**: confirmed against TAS replays only (`tas_verified`). A live run on the PC makes it `live_route`.

## Verification

- `source.test.ts` drives the decoder with synthetic memory at `addresses.ts`.
- **TAS replays, 2026-12-05**, in BizHawk 2.9.1 by `gameslate drive tas --emulator bizhawk`, from a copy of the movie's sync settings with the interpreter core and the Angrylion renderer (the movie asks for the dynarec and Jabo, which 2.x doesn't have; GLideN64 left BizHawk's screenshots stale and `screen.png` misreads this game's framebuffer):
  - TASVideos user file 20199781441325454 (BizHawk 1.9.1, the same ROM), snapshots every 100 frames from 1500 to 8300. **Points** matched the banners at 0-15, 0-30, 0-40, 15-0 and 30-0; **games** the "GAME LUIGI" and 0-1 banners; **sets** and **aces** the Service Aces box (0 and 2) and the results screen (sets 0 and 1, aces 0 and 4).
  - The same ROM with 36000 neutral frames, a snapshot every 600: the intro, the title and five attract demos, where the player-match byte read 0 throughout and the court byte 3 in each demo, 5 elsewhere. The demos' players (Birdo v Mario, Wario v Birdo) matched their character bytes.
  - The first movie again, with `--watch` on both phase bytes (a snapshot at every change, to frame 10013): going into the match they read 0/0 (between scenes), 1/0, 1/6 (a black screen), 1/5 (the walk-on, frames 1405-1428), then 1/3 for play. The demos after it passed through 0/6 (black) and 0/5 (their walk-on, which reads as the menus) too. 0.34.0 refused 1/6 and 1/5 with an error, so it failed the three seconds before every match (frames 1246-1428); 0.36.0 reads them.

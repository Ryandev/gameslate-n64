/*
 * Which place each jiggy, empty honeycomb piece, Mumbo token and Jinjo is in, for the checklists'
 * Where lines (checklists.ts). Ids only (core data-licensing.md,
 * "Decided (the maintainer, 2026-12-06): ids commit, values don't"): which map a save bit's collectible belongs to, as the map
 * pins find it (pins.ts, the setup files' placings and given.ts's rewards); the positions stay on
 * the player's PC. map.test.ts checks every line against the ROM. A jiggy that stands in several
 * seasons of Click Clock Wood is in each; one with no fixed place is in none (given.ts, UNPINNED).
 */

interface PlaceHoldings {
    jiggies?: readonly string[];
    honeycombs?: readonly string[];
    tokens?: readonly number[];
    jinjos?: readonly string[];
}

/** By place slug: jiggy and honeycomb slugs, token ids and Jinjo colours. */
export const PLACE_HOLDINGS: Readonly<Record<string, PlaceHoldings>> = {
    'sm-spiral-mountain': { honeycombs: ['sm-waterfall', 'sm-tree', 'sm-stump', 'sm-underwater'] },
    'mm-mumbos-mountain': { jiggies: ['mm-ruins', 'mm-tickers-tower', 'mm-hill', 'mm-mumbos-skull', 'mm-juju', 'mm-chimpy', 'mm-conga'], honeycombs: ['mm-hill', 'mm-juju'], tokens: [1, 2, 3, 4], jinjos: ['yellow', 'orange', 'blue', 'pink'] },
    'ttc-blubbers-ship': { tokens: [6] },
    'ttc-nippers-shell': { jiggies: ['ttc-nipper'] },
    'ttc-treasure-trove-cove': { jiggies: ['ttc-alcove-2', 'ttc-pool', 'ttc-lockup', 'ttc-lighthouse', 'ttc-alcove-1', 'ttc-blubber'], honeycombs: ['ttc-underwater', 'ttc-floating-box'], tokens: [7, 8, 9, 10, 11, 12, 13, 14, 15], jinjos: ['orange', 'blue', 'green', 'yellow', 'pink'] },
    'ttc-sandcastle': { jiggies: ['ttc-sandcastle'] },
    'cc-clankers-cavern': { jiggies: ['cc-tail', 'cc-long-pipe', 'cc-bolt', 'cc-snippets', 'cc-clanker-raised'], honeycombs: ['cc-underwater', 'cc-above-water'], tokens: [16, 17, 18, 19], jinjos: ['yellow', 'blue', 'green', 'orange'] },
    'mm-tickers-tower': { tokens: [5] },
    'bgs-bubblegloop-swamp': { jiggies: ['bgs-elevated-walkway', 'bgs-pinkegg', 'croctus', 'bgs-huts', 'bgs-flibbits', 'bgs-maze', 'bgs-tanktup'], tokens: [21, 22, 23, 24, 25, 26, 27], jinjos: ['blue', 'yellow', 'green', 'pink', 'orange'] },
    'bgs-mr-vile': { tokens: [29] },
    'bgs-tiptup': { jiggies: ['bgs-tiptup'], honeycombs: ['bgs-tanktup'], tokens: [28] },
    'gv-gobis-valley': { jiggies: ['gv-grabba', 'gv-gobi-1', 'gv-gobi-2', 'gv-ancient-ones'], honeycombs: ['gv-cactus', 'gv-gobi-3'], tokens: [41, 42, 43, 44, 45], jinjos: ['blue', 'yellow', 'green'] },
    'gv-memory-game': { jiggies: ['gv-matching-game'], tokens: [46] },
    'gv-sandybutts-maze': { jiggies: ['gv-maze'], tokens: [47], jinjos: ['pink'] },
    'gv-water-pyramid': { jiggies: ['gv-water-pyramid'], tokens: [48] },
    'gv-rubees-chamber': { jiggies: ['gv-histup'], tokens: [49] },
    'gv-inside-jinxy': { jiggies: ['gv-shyinx'], tokens: [50], jinjos: ['orange'] },
    'mmm-mad-monster-mansion': { jiggies: ['mmm-church-roof'], tokens: [51, 52, 53, 54, 55, 56, 57, 60], jinjos: ['orange', 'green', 'blue'] },
    'mmm-church': { jiggies: ['mmm-motzhand'], honeycombs: ['mmm-church-rafters'], tokens: [58, 59] },
    'mmm-cellar': { jiggies: ['mmm-cellar'], tokens: [61], jinjos: ['pink'] },
    'cc-witch-switch-room': { jiggies: ['cc-slow-sawblades'] },
    'cc-inside-clanker': { jiggies: ['cc-tooth', 'cc-rings'], tokens: [20], jinjos: ['pink'] },
    'cc-goldfeather-room': { jiggies: ['cc-fast-sawblades'] },
    'mmm-tumblars-shed': { jiggies: ['mmm-tumblar'] },
    'mmm-well': { jiggies: ['mmm-well'], tokens: [63] },
    'mmm-nappers-room': { jiggies: ['mmm-napper'], tokens: [62] },
    'mmm-bathroom': { tokens: [65] },
    'mmm-bedroom': { tokens: [64], jinjos: ['yellow'] },
    'mmm-honeycomb-room': { honeycombs: ['mmm-floorboard'] },
    'mmm-waterdrain-barrel': { jiggies: ['mmm-rain-barrel'] },
    'mmm-inside-loggo': { jiggies: ['mmm-loggo'], tokens: [61] },
    'rbb-rusty-bucket-bay': { jiggies: ['rbb-crane-cage', 'rbb-funnel', 'rbb-propellor', 'rbb-snorkel', 'rbb-whistle'], tokens: [66, 67, 68, 69, 70, 71], jinjos: ['green', 'yellow', 'pink', 'orange'] },
    'rbb-engine-room': { jiggies: ['rbb-engine-room'], honeycombs: ['rbb-engine-room'], tokens: [77, 78, 79] },
    'rbb-warehouse': { jiggies: ['rbb-warehouse'] },
    'rbb-boathouse': { honeycombs: ['rbb-boat-house'] },
    'rbb-container-1': { tokens: [72] },
    'rbb-crew-cabin': { tokens: [74] },
    'rbb-boss-boom-box': { jiggies: ['rbb-boss-boom-box'] },
    'rbb-storage-room': { tokens: [80] },
    'rbb-kitchen': { tokens: [76] },
    'rbb-navigation-room': { tokens: [75] },
    'rbb-container-2': { tokens: [73], jinjos: ['blue'] },
    'rbb-captains-cabin': { jiggies: ['rbb-captains-cabin'] },
    'ccw-spring': { jiggies: ['ccw-tree-top'], tokens: [91, 92, 94, 95, 96, 97], jinjos: ['green'] },
    'ccw-summer': { jiggies: ['ccw-summer-leaf-jumps', 'ccw-house'], tokens: [99, 100, 101, 102, 103, 104], jinjos: ['yellow'] },
    'ccw-autumn': { jiggies: ['ccw-gnawty', 'ccw-summer-leaf-jumps', 'ccw-house', 'ccw-nabnut', 'ccw-flower'], tokens: [106, 107, 108, 109, 110], jinjos: ['orange'] },
    'ccw-winter': { jiggies: ['ccw-gnawty', 'ccw-tree-top'], honeycombs: ['ccw-gnawtys'], tokens: [111, 112, 113, 114, 115], jinjos: ['blue'] },
    'bgs-mumbos-skull': { honeycombs: ['bgs-mumbos'], tokens: [30] },
    'ccw-summer-mumbos-skull': { tokens: [105] },
    'fp-christmas-tree': { jiggies: ['fp-xmas-tree'] },
    'fp-boggys-igloo': { jiggies: ['fp-presents'], tokens: [40] },
    'fp-freezeezy-peak': { jiggies: ['fp-pipe', 'fp-boggy-1', 'fp-boggy-3', 'fp-snowman-buttons', 'fp-boggy-2', 'fp-sir-slush'], honeycombs: ['fp-sir-slush'], tokens: [31, 32, 33, 34, 35, 36, 37, 38, 39], jinjos: ['pink', 'blue', 'green'] },
    'fp-mumbos-skull': { jinjos: ['yellow'] },
    'ccw-summer-zubba-hive': { jiggies: ['ccw-zubbas'] },
    'ccw-spring-zubba-hive': { jiggies: ['ccw-zubbas'], jinjos: ['pink'] },
    'ccw-spring-nabnuts-house': { tokens: [98] },
    'ccw-winter-honeycomb-room': { honeycombs: ['ccw-nabnuts'] },
    'ccw-spring-whipcrack-room': { jiggies: ['ccw-top-room'] },
    'ccw-summer-whipcrack-room': { jiggies: ['ccw-top-room'] },
    'ccw-autumn-whipcrack-room': { jiggies: ['ccw-top-room'] },
    'ccw-winter-whipcrack-room': { jiggies: ['ccw-top-room'] },
    'gl-mm-lobby': { jiggies: ['lair-1st-jiggy', 'lair-mm-witch-switch'] },
    'gl-ttc-and-cc-puzzle': { jiggies: ['lair-cc-witch-switch'], tokens: [81] },
    'gl-180-note-door': { tokens: [82] },
    'gl-red-cauldron-room': { tokens: [83] },
    'gl-cc-lobby': { tokens: [84] },
    'gl-statue-room': { jiggies: ['lair-bgs-witch-switch'] },
    'gl-gv-lobby': { jiggies: ['lair-gv-witch-switch'], tokens: [85] },
    'gl-fp-lobby': { jiggies: ['lair-fp-witch-switch', 'lair-mmm-witch-switch'], tokens: [86] },
    'gl-crypt': { tokens: [87] },
    'gl-640-note-door': { jiggies: ['lair-rbb-witch-switch'], tokens: [88] },
    'gl-rbb-lobby': { tokens: [89] },
    'gl-rbb-and-mmm-puzzle': { tokens: [90] },
    'gl-ccw-lobby': { jiggies: ['lair-ccw-witch-switch'] },
    'fp-wozzas-cave': { honeycombs: ['fp-wozzas-cave'], jinjos: ['orange'] },
};

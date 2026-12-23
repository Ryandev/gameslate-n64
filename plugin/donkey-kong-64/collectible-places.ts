/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */

/*
 * Which map holds each golden banana, Kasplat, Banana Fairy and battle crown pad, by save flag:
 * where a checklist's row says to look (checklists.ts). Ids only (core data-licensing.md,
 * "Decided (the maintainer, 2026-12-06): ids commit, values don't"): map.test.ts checks every one
 * against the pins read from the player's ROM (DK64_ROM), no more and no fewer. Snide's forty
 * golden bananas have no place, and the keys and medals name theirs themselves.
 */

/** Who can take a golden banana: its reward row's kong, or any. */
export type GoldenKong = 'dk' | 'diddy' | 'lanky' | 'tiny' | 'chunky' | 'any';
/** How a golden banana that isn't standing there is got (collectibles.ts, scripted.ts). */
export type GoldenHow = 'barrel' | 'minecart' | 'race' | 'boulder' | 'bird' | 'cutscene';

export interface MapHoldings {
    /** the level its collectibles count towards (mapGetHubWorldIndex; a lobby's is DK Isles) */
    level: string;
    golden?: ReadonlyArray<readonly [flag: number, kong: GoldenKong, how?: GoldenHow]>;
    /** the flag of each blueprint its Kasplats carry */
    kasplats?: readonly number[];
    fairies?: readonly number[];
    crown?: number;
}

/** By map id. */
export const MAP_HOLDINGS: ReadonlyMap<number, MapHoldings> = new Map<number, MapHoldings>([
    [0x6, { level: 'jungle-japes', golden: [[0x18, 'diddy', 'minecart']] }],
    [0x7, { level: 'jungle-japes', golden: [[0x1, 'lanky', 'barrel'], [0x2, 'tiny', 'barrel'], [0x4, 'dk'], [0x5, 'dk'], [0x8, 'tiny'], [0xb, 'lanky', 'barrel'], [0x12, 'diddy'], [0x13, 'lanky'], [0x14, 'dk'], [0x15, 'tiny'], [0x16, 'chunky'], [0x17, 'diddy'], [0x19, 'chunky', 'boulder'], [0x1c, 'chunky', 'barrel'], [0x1f, 'diddy']], kasplats: [0x1d5, 0x1d6, 0x1d7, 0x1d8], fairies: [0x24d], crown: 0x261 }],
    [0xc, { level: 'jungle-japes', golden: [[0x9, 'tiny']] }],
    [0xd, { level: 'jungle-japes', golden: [[0xa, 'lanky']], fairies: [0x24e] }],
    [0xe, { level: 'angry-aztec', golden: [[0x4b, 'tiny']] }],
    [0x10, { level: 'angry-aztec', golden: [[0x40, 'chunky'], [0x41, 'tiny'], [0x43, 'diddy'], [0x44, 'lanky', 'bird']], crown: 0x262 }],
    [0x11, { level: 'hideout-helm', fairies: [0x256, 0x257], crown: 0x26a }],
    [0x13, { level: 'angry-aztec', golden: [[0x39, 'dk']] }],
    [0x14, { level: 'angry-aztec', golden: [[0x47, 'tiny'], [0x48, 'lanky'], [0x49, 'lanky', 'barrel'], [0x4d, 'dk']], kasplats: [0x1dc], fairies: [0x258] }],
    [0x15, { level: 'angry-aztec', golden: [[0x38, 'diddy']] }],
    [0x16, { level: 'angry-aztec', golden: [[0x3a, 'tiny']], fairies: [0x259] }],
    [0x17, { level: 'angry-aztec', golden: [[0x3c, 'lanky', 'barrel']] }],
    [0x18, { level: 'angry-aztec', golden: [[0x3b, 'chunky', 'barrel']], kasplats: [0x1de] }],
    [0x1a, { level: 'frantic-factory', golden: [[0x71, 'diddy'], [0x72, 'chunky'], [0x73, 'lanky'], [0x74, 'tiny', 'barrel'], [0x76, 'lanky'], [0x79, 'chunky'], [0x7a, 'dk'], [0x7b, 'tiny'], [0x7c, 'tiny'], [0x7d, 'lanky'], [0x7e, 'diddy'], [0x7f, 'chunky'], [0x82, 'dk'], [0x86, 'diddy', 'barrel'], [0x87, 'diddy', 'barrel'], [0x88, 'chunky', 'barrel'], [0x89, 'lanky', 'barrel']], kasplats: [0x1df, 0x1e0, 0x1e1, 0x1e2, 0x1e3], fairies: [0x24f, 0x25a], crown: 0x263 }],
    [0x1b, { level: 'frantic-factory', golden: [[0x8b, 'tiny']] }],
    [0x1d, { level: 'frantic-factory', golden: [[0x70, 'dk']] }],
    [0x1e, { level: 'gloomy-galleon', golden: [[0x9a, 'chunky'], [0xa3, 'diddy', 'barrel'], [0xa4, 'lanky', 'barrel'], [0xb6, 'chunky'], [0xc0, 'lanky'], [0xc1, 'dk'], [0xcc, 'diddy']], kasplats: [0x1e4, 0x1e5, 0x1e6, 0x1e7, 0x1e8], fairies: [0x250], crown: 0x264 }],
    [0x1f, { level: 'gloomy-galleon', golden: [[0xa6, 'chunky']] }],
    [0x21, { level: 'jungle-japes', golden: [[0xc, 'chunky']], kasplats: [0x1d9] }],
    [0x22, { level: 'dk-isles', golden: [[0x17d, 'dk'], [0x1a3, 'dk'], [0x1a4, 'tiny'], [0x1a5, 'lanky'], [0x1a6, 'chunky'], [0x1a7, 'diddy'], [0x1a8, 'chunky', 'cutscene'], [0x1a9, 'tiny', 'cutscene'], [0x1ac, 'diddy', 'barrel'], [0x1af, 'chunky']], fairies: [0x25e, 0x25f] }],
    [0x24, { level: 'frantic-factory', golden: [[0x80, 'dk']] }],
    [0x25, { level: 'jungle-japes', golden: [[0x3, 'dk']] }],
    [0x26, { level: 'angry-aztec', golden: [[0x31, 'chunky'], [0x33, 'dk'], [0x34, 'chunky', 'barrel'], [0x36, 'diddy'], [0x3e, 'dk', 'barrel'], [0x3f, 'diddy']], kasplats: [0x1da, 0x1db, 0x1dd] }],
    [0x27, { level: 'gloomy-galleon', golden: [[0xa5, 'any', 'race']] }],
    [0x2b, { level: 'gloomy-galleon', golden: [[0xc5, 'chunky', 'barrel'], [0xc6, 'diddy', 'barrel'], [0xc7, 'lanky']] }],
    [0x2d, { level: 'gloomy-galleon', golden: [[0xbf, 'tiny']] }],
    [0x2e, { level: 'gloomy-galleon', golden: [[0xc8, 'dk', 'barrel'], [0xc9, 'tiny']], fairies: [0x25b] }],
    [0x2f, { level: 'gloomy-galleon', golden: [[0xb7, 'lanky'], [0xb8, 'tiny', 'barrel']] }],
    [0x30, { level: 'fungi-forest', golden: [[0xd1, 'tiny'], [0xd3, 'diddy', 'barrel'], [0xd6, 'diddy'], [0xdb, 'dk'], [0xf9, 'lanky'], [0xfa, 'diddy', 'barrel'], [0xfd, 'chunky'], [0xfe, 'dk']], kasplats: [0x1e9, 0x1eb, 0x1ec, 0x1ed], crown: 0x265 }],
    [0x31, { level: 'gloomy-galleon', golden: [[0x9d, 'dk']] }],
    [0x33, { level: 'gloomy-galleon', golden: [[0xa7, 'diddy']] }],
    [0x34, { level: 'fungi-forest', golden: [[0xcd, 'tiny']] }],
    [0x37, { level: 'fungi-forest', golden: [[0xd7, 'any', 'minecart']] }],
    [0x38, { level: 'fungi-forest', golden: [[0xd8, 'diddy']], fairies: [0x253] }],
    [0x3a, { level: 'fungi-forest', golden: [[0xd9, 'lanky']] }],
    [0x3b, { level: 'fungi-forest', golden: [[0xeb, 'dk', 'barrel']], fairies: [0x254] }],
    [0x3c, { level: 'fungi-forest', golden: [[0xf7, 'tiny']] }],
    [0x3d, { level: 'fungi-forest', golden: [[0xdd, 'chunky']] }],
    [0x3f, { level: 'fungi-forest', golden: [[0xe0, 'lanky', 'barrel']] }],
    [0x40, { level: 'fungi-forest', golden: [[0xe3, 'tiny', 'barrel'], [0xe4, 'dk']], kasplats: [0x1ea] }],
    [0x46, { level: 'fungi-forest', golden: [[0xe2, 'lanky']] }],
    [0x47, { level: 'fungi-forest', golden: [[0xe1, 'chunky']] }],
    [0x48, { level: 'crystal-caves', golden: [[0x10c, 'chunky'], [0x10e, 'chunky'], [0x126, 'diddy', 'barrel'], [0x127, 'tiny', 'barrel'], [0x129, 'tiny'], [0x12a, 'dk']], kasplats: [0x1ee, 0x1ef, 0x1f0, 0x1f1, 0x1f2] }],
    [0x52, { level: 'crystal-caves', golden: [[0x103, 'lanky']] }],
    [0x54, { level: 'crystal-caves', golden: [[0x117, 'tiny']], fairies: [0x255] }],
    [0x55, { level: 'crystal-caves', golden: [[0x119, 'lanky']] }],
    [0x56, { level: 'crystal-caves', golden: [[0x113, 'dk']] }],
    [0x57, { level: 'creepy-castle', golden: [[0x15e, 'diddy', 'barrel']], kasplats: [0x1f5, 0x1f6] }],
    [0x58, { level: 'creepy-castle', golden: [[0x131, 'diddy', 'barrel']] }],
    [0x59, { level: 'crystal-caves', golden: [[0x114, 'dk']], crown: 0x268 }],
    [0x5a, { level: 'crystal-caves', golden: [[0x107, 'chunky', 'barrel']] }],
    [0x5b, { level: 'crystal-caves', golden: [[0x105, 'dk']] }],
    [0x5c, { level: 'crystal-caves', golden: [[0x106, 'diddy']] }],
    [0x5d, { level: 'crystal-caves', golden: [[0x104, 'tiny']] }],
    [0x5e, { level: 'crystal-caves', golden: [[0x108, 'lanky']] }],
    [0x5f, { level: 'crystal-caves', golden: [[0x116, 'chunky']] }],
    [0x61, { level: 'dk-isles', golden: [[0x1ad, 'lanky']] }],
    [0x62, { level: 'crystal-caves', golden: [[0x10f, 'lanky']] }],
    [0x64, { level: 'crystal-caves', golden: [[0x112, 'diddy']] }],
    [0x69, { level: 'creepy-castle', golden: [[0x132, 'lanky', 'barrel']] }],
    [0x6a, { level: 'creepy-castle', golden: [[0x13e, 'dk', 'minecart']] }],
    [0x6c, { level: 'creepy-castle', golden: [[0x134, 'lanky'], [0x135, 'tiny']] }],
    [0x70, { level: 'creepy-castle', golden: [[0x136, 'diddy'], [0x137, 'chunky', 'barrel']] }],
    [0x71, { level: 'creepy-castle', golden: [[0x13a, 'chunky']], fairies: [0x25c] }],
    [0x72, { level: 'creepy-castle', golden: [[0x139, 'dk']] }],
    [0x97, { level: 'creepy-castle', golden: [[0x13b, 'tiny', 'barrel']], kasplats: [0x1f7] }],
    [0xa3, { level: 'creepy-castle', golden: [[0x13c, 'lanky', 'barrel'], [0x146, 'dk'], [0x161, 'diddy']] }],
    [0xa4, { level: 'creepy-castle', golden: [[0x13f, 'chunky', 'barrel'], [0x140, 'dk']], kasplats: [0x1f3], fairies: [0x25d] }],
    [0xa6, { level: 'creepy-castle', golden: [[0x142, 'chunky']] }],
    [0xa7, { level: 'creepy-castle', golden: [[0x15f, 'tiny']] }],
    [0xa8, { level: 'creepy-castle', golden: [[0x143, 'lanky']], crown: 0x269 }],
    [0xa9, { level: 'dk-isles', golden: [[0x18e, 'lanky', 'cutscene']] }],
    [0xaa, { level: 'dk-isles', golden: [[0x196, 'chunky', 'barrel']], kasplats: [0x1f8] }],
    [0xad, { level: 'dk-isles', golden: [[0x192, 'tiny', 'barrel']] }],
    [0xae, { level: 'dk-isles', golden: [[0x193, 'tiny']], kasplats: [0x1fc] }],
    [0xaf, { level: 'dk-isles', golden: [[0x194, 'dk', 'cutscene']], kasplats: [0x1fb], fairies: [0x251] }],
    [0xb2, { level: 'dk-isles', fairies: [0x252], crown: 0x266 }],
    [0xb3, { level: 'gloomy-galleon', golden: [[0xca, 'tiny', 'barrel']] }],
    [0xb7, { level: 'creepy-castle', kasplats: [0x1f4] }],
    [0xb9, { level: 'creepy-castle', golden: [[0x145, 'any', 'race']] }],
    [0xbd, { level: 'dk-isles', golden: [[0x12d, 'tiny']] }],
    [0xc1, { level: 'dk-isles', golden: [[0x19f, 'lanky', 'barrel']], kasplats: [0x1f9] }],
    [0xc2, { level: 'dk-isles', golden: [[0x19a, 'diddy', 'cutscene'], [0x19b, 'dk']], kasplats: [0x1fa] }],
    [0xc3, { level: 'dk-isles', golden: [[0x1a0, 'diddy', 'barrel']], crown: 0x267 }],
    [0xc8, { level: 'crystal-caves', golden: [[0x125, 'diddy']], fairies: [0x260] }],
]);

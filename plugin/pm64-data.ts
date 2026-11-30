import { CONSTANTS as C } from './pm64-addresses.js';

/*
 * Paper Mario's tables from the pmret/papermario decompilation: areas in gAreas order
 * (src/world/world.c: an area's id is its index; names written here), partners by PartnerIDs,
 * and each chapter's end in StoryProgress (values generated into pm64-addresses.ts).
 */

/** gAreas, by area id */
export const AREAS = [
    { code: 'kmr', id: 'goomba-region', name: 'Goomba Region' },
    { code: 'mac', id: 'toad-town', name: 'Toad Town' },
    { code: 'tik', id: 'toad-town-tunnels', name: 'Toad Town Tunnels' },
    { code: 'kgr', id: 'inside-the-whale', name: 'Inside the Whale' },
    { code: 'kkj', id: 'peachs-castle', name: "Peach's Castle" },
    { code: 'hos', id: 'shooting-star-summit', name: 'Shooting Star Summit' },
    { code: 'nok', id: 'koopa-village', name: 'Koopa Village' },
    { code: 'trd', id: 'koopa-bros-fortress', name: 'Koopa Bros. Fortress' },
    { code: 'iwa', id: 'mt-rugged', name: 'Mt. Rugged' },
    { code: 'dro', id: 'dry-dry-outpost', name: 'Dry Dry Outpost' },
    { code: 'sbk', id: 'dry-dry-desert', name: 'Dry Dry Desert' },
    { code: 'isk', id: 'dry-dry-ruins', name: 'Dry Dry Ruins' },
    { code: 'mim', id: 'forever-forest', name: 'Forever Forest' },
    { code: 'obk', id: 'boos-mansion', name: "Boo's Mansion" },
    { code: 'arn', id: 'gusty-gulch', name: 'Gusty Gulch' },
    { code: 'dgb', id: 'tubba-blubbas-castle', name: "Tubba Blubba's Castle" },
    { code: 'omo', id: 'shy-guys-toy-box', name: "Shy Guy's Toy Box" },
    { code: 'jan', id: 'jade-jungle', name: 'Jade Jungle' },
    { code: 'kzn', id: 'mt-lavalava', name: 'Mt. Lavalava' },
    { code: 'flo', id: 'flower-fields', name: 'Flower Fields' },
    { code: 'sam', id: 'shiver-region', name: 'Shiver Region' },
    { code: 'pra', id: 'crystal-palace', name: 'Crystal Palace' },
    { code: 'kpa', id: 'bowsers-castle', name: "Bowser's Castle" },
    { code: 'osr', id: 'outside-peachs-castle', name: "Outside Peach's Castle" },
    { code: 'end', id: 'ending', name: 'Ending' },
    { code: 'mgm', id: 'minigames', name: 'Minigames' },
    { code: 'gv', id: 'game-over', name: 'Game Over' },
    { code: 'tst', id: 'test-map', name: 'Test map' },
] as const;

/** PartnerIDs, by id (0 is none) */
export const PARTNERS: ReadonlyArray<{ id: string; name: string; index: number; joins: boolean }> = [
    { id: 'goombario', name: 'Goombario', index: C.PARTNER_GOOMBARIO, joins: true },
    { id: 'kooper', name: 'Kooper', index: C.PARTNER_KOOPER, joins: true },
    { id: 'bombette', name: 'Bombette', index: C.PARTNER_BOMBETTE, joins: true },
    { id: 'parakarry', name: 'Parakarry', index: C.PARTNER_PARAKARRY, joins: true },
    { id: 'goompa', name: 'Goompa', index: C.PARTNER_GOOMPA, joins: false },
    { id: 'watt', name: 'Watt', index: C.PARTNER_WATT, joins: true },
    { id: 'sushie', name: 'Sushie', index: C.PARTNER_SUSHIE, joins: true },
    { id: 'lakilester', name: 'Lakilester', index: C.PARTNER_LAKILESTER, joins: true },
    { id: 'bow', name: 'Bow', index: C.PARTNER_BOW, joins: true },
    { id: 'goombaria', name: 'Goombaria', index: C.PARTNER_GOOMBARIA, joins: false },
    { id: 'twink', name: 'Twink', index: C.PARTNER_TWINK, joins: false },
];

/** each chapter and the story progress that ends it */
export const CHAPTERS = [
    { id: 'prologue', title: 'Prologue: Goomba Village', endsAt: C.STORY_CH0_RETURNED_TO_TOAD_TOWN },
    { id: 'chapter-1', title: 'Chapter 1: Koopa Bros. Fortress', endsAt: C.STORY_CH1_STAR_SPIRIT_RESCUED },
    { id: 'chapter-2', title: 'Chapter 2: Dry Dry Ruins', endsAt: C.STORY_CH2_STAR_SPIRIT_RESCUED },
    { id: 'chapter-3', title: "Chapter 3: Tubba Blubba's Castle", endsAt: C.STORY_CH3_STAR_SPIRIT_RESCUED },
    { id: 'chapter-4', title: "Chapter 4: Shy Guy's Toy Box", endsAt: C.STORY_CH4_STAR_SPIRIT_RESCUED },
    { id: 'chapter-5', title: 'Chapter 5: Mt. Lavalava', endsAt: C.STORY_CH5_STAR_SPRIT_DEPARTED },
    { id: 'chapter-6', title: 'Chapter 6: Flower Fields', endsAt: C.STORY_CH6_STAR_SPIRIT_RESCUED },
    { id: 'chapter-7', title: 'Chapter 7: Crystal Palace', endsAt: C.STORY_CH7_STAR_SPIRIT_RESCUED },
    { id: 'chapter-8', title: "Chapter 8: Bowser's Castle", endsAt: C.STORY_EPILOGUE },
] as const;

/** boots and hammer levels (PlayerData.bootsLevel / hammerLevel: -1 for none) */
export const GEAR = {
    boots: { '-1': 'None', '0': 'Boots', '1': 'Super Boots', '2': 'Ultra Boots' },
    hammer: { '-1': 'None', '0': 'Hammer', '1': 'Super Hammer', '2': 'Ultra Hammer' },
} as const;

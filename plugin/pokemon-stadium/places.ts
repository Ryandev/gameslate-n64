/* Data only (no package imports): tools/registry-specs.ts runs it under plain node. */

/** The pack's places: every mode below is one, and pack.ts names each. */
export const PLACE_IDS = [
    'intro',
    'title',
    'menu-select',
    'area-select',
    'options',
    'gallery',
    'event-battle',
    'stadium',
    'free-battle',
    'vs-mewtwo',
    'kids-club',
    'victory-palace',
    'pokemon-lab',
    'gb-tower',
    'gym-leader-castle',
    'battle-now',
] as const;
export type PlaceId = (typeof PLACE_IDS)[number];

/** Each place's name (tools/registry-specs.ts lists them all); typed by the place ids, so a place
 * without a name doesn't compile. */
export const PLACES: Readonly<Record<PlaceId, string>> = {
    intro: 'The N64 logo and intro',
    title: 'The title screen',
    'menu-select': 'The main menu',
    'area-select': 'Choosing an area',
    options: 'Options',
    gallery: 'The Gallery',
    'event-battle': 'Event Battle',
    stadium: 'Stadium (the cups)',
    'free-battle': 'Free Battle',
    'vs-mewtwo': 'VS Mewtwo',
    'kids-club': 'Kids Club',
    'victory-palace': 'Victory Palace',
    'pokemon-lab': 'Pokémon Lab',
    'gb-tower': 'GB Tower',
    'gym-leader-castle': 'Gym Leader Castle',
    'battle-now': 'Battle Now!',
};

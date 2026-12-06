/* Data only (no package imports): tools/registry-specs.ts runs it under plain node. */

/** The pack's places: the frontend, then each level the Level enum names. */
export const PLACE_IDS = ['frontend', 'greece', 'java', 'america', 'siberia', 'comet'] as const;
export type PlaceId = (typeof PLACE_IDS)[number];

/** The levels: every place but the frontend. */
export type LevelId = Exclude<PlaceId, 'frontend'>;
export const isLevelId = (id: string): id is LevelId => id !== 'frontend' && PLACE_IDS.some(place => place === id);

/** Each place's name (tools/registry-specs.ts lists them all); typed by the place ids, so a place
 * without a name doesn't compile. */
export const PLACES: Readonly<Record<PlaceId, string>> = {
    frontend: 'The title and file select',
    greece: 'Greece, 1916',
    java: 'Java, 1941',
    america: 'America, 1966',
    siberia: 'Siberia, 1991',
    comet: 'The Comet',
};

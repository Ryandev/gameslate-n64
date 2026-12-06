/* the map pins' categories, shared by the pack (live) and the area maps (pins.ts) */
export const PIN_CATEGORIES = {
    redCoins: 'red-coins',
    stars: 'stars',
    secrets: 'secrets',
    oneUps: 'one-ups',
    boxes: 'boxes',
    cannons: 'cannons',
    pipes: 'pipes',
    starDoors: 'star-doors',
} as const;
export type Sm64PinCategory = (typeof PIN_CATEGORIES)[keyof typeof PIN_CATEGORIES];

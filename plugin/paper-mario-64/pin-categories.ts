/* the map pins' categories, shared by the pack (live) and the extractor (pins.ts) */
export const PIN_CATEGORIES = {
    badges: 'badges',
    starPieces: 'star-pieces',
    items: 'items',
    keyItems: 'key-items',
} as const;

/* the save's game flags (SaveData.globalFlags), streamed as a flag set: item pins read them by bit */
export const GAME_FLAGS_SET = 'game-flags';

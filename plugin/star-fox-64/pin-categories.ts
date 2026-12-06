/* the map pins' categories, shared by the pack (live) and the level maps (map.ts) */
export const PIN_CATEGORIES = { supplies: 'supplies', checkpoints: 'checkpoints', rings: 'rings' } as const;
export type Sf64PinCategory = (typeof PIN_CATEGORIES)[keyof typeof PIN_CATEGORIES];

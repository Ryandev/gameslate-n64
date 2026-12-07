import type { MapLandmark } from '@gameslate/sdk';
import { PM64_ITEMS } from './items.js';
import { GAME_FLAGS_SET, PIN_CATEGORIES } from './pin-categories.js';
import { gameFlagBit, STAR_PIECE, type Pm64ItemHolder, type Pm64Placement } from './placements.js';

/*
 * A room's item pins: one per game flag its scripts place an item with (placements.ts), at the
 * first place they put it (a room's scripts may place one item in two spots, for two story
 * states), collected once that flag is set: the save's own record, which keeps the item from
 * spawning again. Items with no flag respawn on every visit (a block with no AssignBlockFlag) or
 * aren't pickups (props, cutscene items), so they get no pin; neither do coins.
 */

/* what a pin is: its category and its id's prefix */
const KINDS = {
    badge: { category: PIN_CATEGORIES.badges, idPrefix: 'badge' },
    starPiece: { category: PIN_CATEGORIES.starPieces, idPrefix: 'star-piece' },
    item: { category: PIN_CATEGORIES.items, idPrefix: 'item' },
    keyItem: { category: PIN_CATEGORIES.keyItems, idPrefix: 'key-item' },
} as const;
type Kind = (typeof KINDS)[keyof typeof KINDS];

/* item_table.yaml categories by pin kind; UTILITY holds coins, hearts and Star Points, so only Star Pieces are kept from it */
const KIND_BY_ITEM_CATEGORY: Readonly<Record<string, Kind>> = {
    BADGE: KINDS.badge,
    CONSUMABLE: KINDS.item,
    KEY: KINDS.keyItem,
    QUEST: KINDS.keyItem,
    GEAR: KINDS.keyItem,
};

const WHERE: Readonly<Record<Pm64ItemHolder, string>> = {
    field: '',
    block: ' (in a block)',
    'hidden-block': ' (in a hidden block)',
    panel: ' (under a hidden panel)',
    chest: ' (in a chest)',
    crate: ' (in a crate)',
};

function kindOf(item: number): Kind | null {
    if (item === STAR_PIECE) return KINDS.starPiece;
    const entry = PM64_ITEMS[item];
    if (!entry) throw new Error(`item ${item} is not in the item table`);
    return KIND_BY_ITEM_CATEGORY[entry[2]] ?? null;
}

/** The pins for a room's placements, in script order. */
export function itemPins(placements: readonly Pm64Placement[]): MapLandmark[] {
    const seen = new Set<number>();
    return placements.flatMap((p): MapLandmark[] => {
        const kind = kindOf(p.item);
        if (p.flag === null || kind === null || seen.has(p.flag)) return [];
        seen.add(p.flag);
        const [, name = '', , bp = 0] = PM64_ITEMS[p.item] ?? [];
        const bit = gameFlagBit(p.flag);
        const { idPrefix, ...category } = kind;
        return [
            {
                id: `${idPrefix}-gf${p.flag}`,
                label: `${name}${WHERE[p.holder]}`,
                world: [p.x, p.y, p.z],
                kind: 'poi',
                ...category,
                ...(kind === KINDS.badge ? { context: `A badge (${bp} BP).` } : {}),
                collectedBy: { bit: { set: GAME_FLAGS_SET, index: bit.index, mask: bit.mask } },
            },
        ];
    });
}

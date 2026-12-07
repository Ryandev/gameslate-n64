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
    tree: ' (in a tree)',
    bush: ' (in a bush)',
};

function getItem(item: number): (typeof PM64_ITEMS)[number] {
    const entry = PM64_ITEMS[item];
    if (!entry) throw new Error(`item ${item} is not in the item table`);
    return entry;
}

function kindOf(item: number): Kind | null {
    const [, , category] = getItem(item);
    return item === STAR_PIECE ? KINDS.starPiece : (KIND_BY_ITEM_CATEGORY[category] ?? null);
}

/** An item's name and where it sits: "Star Piece (in a tree)". */
export function placementLabel(item: number, holder: Pm64ItemHolder): string {
    return `${getItem(item)[1]}${WHERE[holder]}`;
}

/** The id of the pin for `item` on game flag `flag`; throws for an item that gets no pin (coins, hearts). */
export function itemPinId(item: number, flag: number): string {
    const kind = kindOf(item);
    if (!kind) throw new Error(`item ${item} gets no pin`);
    return `${kind.idPrefix}-gf${flag}`;
}

/**
 * The pins for a room's placements, in script order. Two placements of one item on one flag are one
 * pin; two different items on one flag are refused, since the pin couldn't say which one it is.
 */
export function itemPins(placements: readonly Pm64Placement[]): MapLandmark[] {
    const itemByFlag = new Map<number, number>();
    return placements.flatMap((p): MapLandmark[] => {
        const kind = kindOf(p.item);
        if (p.flag === null) return [];
        const earlier = itemByFlag.get(p.flag);
        if (earlier !== undefined && earlier !== p.item) throw new Error(`game flag ${p.flag} records both item ${earlier} and item ${p.item}`);
        itemByFlag.set(p.flag, p.item);
        if (kind === null || earlier !== undefined) return [];
        const [, , , bp] = getItem(p.item);
        const bit = gameFlagBit(p.flag);
        const { idPrefix, ...category } = kind;
        return [
            {
                /* itemPinId's id, which the Star Pieces checklist links to (star-pieces.test.ts) */
                id: `${idPrefix}-gf${p.flag}`,
                label: placementLabel(p.item, p.holder),
                world: [p.x, p.y, p.z],
                kind: 'poi',
                ...category,
                ...(kind === KINDS.badge ? { context: `A badge (${bp} BP).` } : {}),
                collectedBy: { bit: { set: GAME_FLAGS_SET, index: bit.index, mask: bit.mask } },
            },
        ];
    });
}

import type { CatalogueItem } from '@gameslate/sdk';
import { ADDRESSES as A } from './addresses.js';

/*
 * The items the pause menu holds: one u8 count each, in a byte table from 0x801CAB47 (GameShark
 * "Item counts start here"). A row is here only when a run showed its name: the TAS's pickup text
 * boxes, the pause menu's picture as it was used, and what using it did, or the live run's pickup
 * (addresses.ts `items`).
 * The rest of the table stays unread: an unnamed count would be a slot nobody can label.
 */

export interface CvlodItem {
    id: string;
    label: string;
    category: 'item' | 'key';
    /* the byte holding how many are carried */
    address: number;
}

/* each row's evidence is under addresses.ts `items` */
export const ITEMS: readonly CvlodItem[] = [
    { id: 'roast-beef', label: 'Roast beef', category: 'item', address: A.items + 0x04 },
    { id: 'sun-card', label: 'Sun card', category: 'item', address: A.items + 0x10 },
    { id: 'moon-card', label: 'Moon card', category: 'item', address: A.items + 0x11 },
    { id: 'winch-lever', label: 'Winch lever', category: 'item', address: A.items + 0x12 },
    /* the live run (2026-12-07), not the TAS */
    { id: 'deck-key', label: 'Deck Key', category: 'key', address: A.items + 0x1e },
    { id: 'clocktower-key-d', label: 'Clocktower Key D', category: 'key', address: A.items + 0x22 },
    { id: 'art-tower-key-2', label: 'Art Tower Key 2', category: 'key', address: A.items + 0x24 },
    { id: 'control-room-key', label: 'Control Room Key', category: 'key', address: A.items + 0x25 },
    { id: 'clocktower-key-e', label: 'Clocktower Key E', category: 'key', address: A.items + 0x27 },
    { id: 'clocktower-key-b', label: 'Clocktower Key B', category: 'key', address: A.items + 0x29 },
];

/* the counter holding an item's count (its slot shows ×N) */
export const countId = (item: CvlodItem) => `${item.id}-count`;

/* the first and last byte read: the item table's named rows in one read */
export const ITEM_READ_START = ITEMS.reduce((first, item) => Math.min(first, item.address), Infinity);
export const ITEM_READ_BYTES = ITEMS.reduce((last, item) => Math.max(last, item.address), -Infinity) - ITEM_READ_START + 1;

export const CATALOGUE_ITEMS: CatalogueItem[] = ITEMS.map(item => ({
    id: item.id,
    label: item.label,
    category: item.category,
    count: countId(item),
}));

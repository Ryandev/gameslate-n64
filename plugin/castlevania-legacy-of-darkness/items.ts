import type { CatalogueItem } from '@gameslate/sdk';
import { ADDRESSES as A } from './addresses.js';

/*
 * The items the pause menu holds: one u8 count each, in a byte table from 0x801CAB47 (GameShark
 * "Item counts start here"). A row is here only when a run showed its name: the pause menu's item
 * panel with the count poked (2026-12-08), the TAS's pickup text boxes, or the live run's pickup
 * (addresses.ts `items`). +0x09 to +0x0C are left out: poked, the panel never listed them.
 */

export interface CvlodItem {
    id: string;
    label: string;
    category: 'item' | 'key';
    /* the byte holding how many are carried */
    address: number;
}

const itemRow = (id: string, label: string, index: number): CvlodItem => ({ id, label, category: 'item', address: A.items + index });
const keyRow = (id: string, label: string, index: number): CvlodItem => ({ id, label, category: 'key', address: A.items + index });

/* each row's evidence is under addresses.ts `items`; each label is the item panel's text as written, letter for letter */
export const ITEMS: readonly CvlodItem[] = [
    itemRow('special-1', 'Special1', 0x00),
    itemRow('special-2', 'Special2', 0x01),
    itemRow('special-3', 'Special3', 0x02),
    itemRow('roast-chicken', 'Roast chicken', 0x03),
    itemRow('roast-beef', 'Roast beef', 0x04),
    itemRow('healing-kit', 'Healing kit', 0x05),
    itemRow('purifying', 'Purifying', 0x06),
    itemRow('cure-ampoule', 'Cure ampoule', 0x07),
    itemRow('powerup', 'PowerUp', 0x08),
    itemRow('the-contract', 'The contract', 0x0d),
    itemRow('magical-nitro', 'Magical Nitro', 0x0e),
    itemRow('mandragora', 'Mandragora', 0x0f),
    itemRow('sun-card', 'Sun card', 0x10),
    itemRow('moon-card', 'Moon card', 0x11),
    itemRow('winch-lever', 'Winch Lever', 0x12),
    itemRow('oldreys-diary', 'Oldreys Diary', 0x13),
    itemRow('crest-half-a', 'Crest Half A', 0x14),
    itemRow('crest-half-b', 'Crest Half B', 0x15),
    itemRow('rose-brooch', 'Rose Brooch', 0x16),
    keyRow('archives-key', 'Archives key', 0x17),
    keyRow('left-tower-key', 'Left Tower Key', 0x18),
    keyRow('storeroom-key', 'Storeroom Key', 0x19),
    keyRow('garden-key', 'Garden Key', 0x1a),
    keyRow('copper-key', 'Copper Key', 0x1b),
    keyRow('chamber-key', 'Chamber Key', 0x1c),
    keyRow('execution-key', 'Execution Key', 0x1d),
    /* the live run (2026-12-07), not a poke */
    keyRow('deck-key', 'Deck Key', 0x1e),
    keyRow('rose-garden-key', 'Rose Garden key', 0x1f),
    keyRow('thorn-key', 'Thorn Key', 0x20),
    keyRow('clocktower-key-c', 'Clocktower Key C', 0x21),
    keyRow('clocktower-key-d', 'Clocktower Key D', 0x22),
    keyRow('art-tower-key-1', 'Art Tower Key 1', 0x23),
    keyRow('art-tower-key-2', 'Art Tower Key 2', 0x24),
    keyRow('control-room-key', 'Control Room Key', 0x25),
    keyRow('wall-key', 'Wall Key', 0x26),
    keyRow('clocktower-key-e', 'Clocktower Key E', 0x27),
    keyRow('clocktower-key-a', 'Clocktower Key A', 0x28),
    keyRow('clocktower-key-b', 'Clocktower Key B', 0x29),
];

/*
 * Sub-weapon ids as the HUD's box drew them: the knife live, holy water and the cross poked, the axe
 * in the TAS (addresses.ts `subWeapon`); each name as its pickup's text box writes it (pins.ts).
 */
const SUB_WEAPONS = { 0: 'None', 1: 'Knife', 2: 'Holy water', 3: 'Cross', 4: 'Axe' } as const;
export const SUB_WEAPON_NAMES: Readonly<Record<string, string>> = SUB_WEAPONS;

/** What a map pin's pickup gives besides an item count: red jewels, a sub-weapon, gold; each label as its text box writes it (pins.ts `ITEM_KINDS`). */
export const OTHER_PICKUPS: readonly { id: string; label: string; category: 'item' }[] = [
    { id: 'red-jewel-s', label: 'Red jewel(S)', category: 'item' },
    { id: 'red-jewel-l', label: 'Red jewel(L)', category: 'item' },
    { id: 'knife', label: SUB_WEAPONS[1], category: 'item' },
    { id: 'holy-water', label: SUB_WEAPONS[2], category: 'item' },
    { id: 'cross', label: SUB_WEAPONS[3], category: 'item' },
    { id: 'axe', label: SUB_WEAPONS[4], category: 'item' },
    { id: 'gold-500', label: '500 GOLD', category: 'item' },
    { id: 'gold-300', label: '300 GOLD', category: 'item' },
    { id: 'gold-100', label: '100 GOLD', category: 'item' },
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

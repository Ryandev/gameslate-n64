/*
 * Quest 64's items, by the id gInventory holds. The inventory menu draws an item's name as
 * names[id] (the menu's draw at 0x80022064 loads `-0x66AC(0x803B0000 + id * 4)`, the pointer
 * table at 0x803A9954, which the boot copies with the rest of ROM 0xD77380..0xD884F0 to 0x80399AB0), so
 * the id is the table's index. The table has 32 pointers: these 26 names, then six empty strings
 * no item uses. The names are as the table spells them, with the font's capital after an
 * apostrophe ("Dragon'S potion") written as a small letter.
 */

export interface Q64Item {
    /** the byte gInventory holds */
    code: number;
    id: string;
    label: string;
}

const NAMES = [
    'Spirit light',
    'Fresh bread',
    'Honey bread',
    'Healing potion',
    "Dragon's potion",
    'Dew drop',
    'Mint leaves',
    'Heroes drink',
    'Silent flute',
    "Celine's bell",
    'Replica',
    "Giant's shoes",
    'Silver amulet',
    'Golden amulet',
    'White wings',
    'Yellow wings',
    'Blue wings',
    'Green wings',
    'Red wings',
    'Black wings',
    'Earth orb',
    'Wind jade',
    'Water jewel',
    'Fire ruby',
    "Eletale's book",
    'Dark gaol key',
] as const;

const slug = (name: string) => name.toLowerCase().replace(/'/g, '').replace(/ /g, '-');

export const Q64_ITEMS: readonly Q64Item[] = NAMES.map((label, code) => ({ code, id: slug(label), label }));

/** func_80021170 fills gInventory with 0xFF when a game starts: a slot holding it is empty */
export const EMPTY_SLOT = 0xff;

const BY_CODE = new Map(Q64_ITEMS.map(item => [item.code, item]));

const UNKNOWN_ITEM = /^item-(\d+)$/;

/*
 * The id a pouch byte streams as. A code past the 26 items (a hacked save's) names no item: it is
 * sent raw, as `item-<code>`, and that slot alone has no name (decided 2026-12-17, fail-loud.md).
 */
export const pouchItemId = (code: number): string => BY_CODE.get(code)?.id ?? `item-${code}`;

/** The label of an id the pouch streams: an item's own, "item #<code>" for a raw code; any other id throws. */
export function getItemLabel(id: string): string {
    const item = Q64_ITEMS.find(i => i.id === id);
    if (item) return item.label;
    const raw = UNKNOWN_ITEM.exec(id);
    if (!raw) throw new Error(`Quest 64's inventory names an unknown item "${id}"`);
    return `item #${raw[1]}`;
}

/** the counter that says how many of an item the pouch holds (a slot each, as potions stack by slot) */
export const heldCounter = (id: string): string => `held_${id}`;

/** How many slots hold each held item (an item the pouch lacks has no count, so the AI isn't told
 * 26 zeros; its slot is unlit anyway). */
export function pouchCounts(slots: readonly number[]): Record<string, number> {
    const held = slots.filter(code => code !== EMPTY_SLOT).map(pouchItemId);
    return Object.fromEntries([...new Set(held)].map(id => [heldCounter(id), held.filter(h => h === id).length]));
}

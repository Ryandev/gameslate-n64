import type { CatalogueItem } from '@gameslate/sdk';
import { HM64_HELD_ITEMS, HM64_KEY_ITEMS, HM64_TOOLS } from './items.js';
import { rawKeyName } from '../table-key.js';

/*
 * What Pete owns, from gPlayer's slots (player.c): tools in the rucksack (toolSlots) or the house's
 * toolbox (gToolboxSlots), key items (keyItemSlots) and the rucksack's goods (belongingsSlots).
 * Every slot is a u8 id from items.h, 0 where empty: acquireKeyItem, storeTool and
 * addItemToRucksack each fill the first slot holding 0.
 */

const EMPTY = 0;

export type Hm64ItemKind = 'tool' | 'key' | 'item';

const TABLES: Record<Hm64ItemKind, Readonly<Record<string, string>>> = {
    tool: HM64_TOOLS,
    key: HM64_KEY_ITEMS,
    item: HM64_HELD_ITEMS,
};

const CATEGORY: Record<Hm64ItemKind, string> = { tool: 'Tools', key: 'Key items', item: 'Rucksack' };

const slug = (name: string) => name.toLowerCase().replace(/ /g, '-');

/** the catalogue id of an item of a kind, by its name */
export const itemId = (kind: Hm64ItemKind, name: string) => `${kind}-${slug(name)}`;

function itemsOf(kind: Hm64ItemKind): CatalogueItem[] {
    /* a tool's or key item's slot shows its picture from the ROM (item-icons.ts), named by its own id */
    return Object.values(TABLES[kind]).map(name => ({
        id: itemId(kind, name),
        label: name,
        category: CATEGORY[kind],
        ...(kind === 'item' ? {} : { icon: itemId(kind, name) }),
    }));
}

export const HM64_ITEMS: readonly CatalogueItem[] = [...itemsOf('tool'), ...itemsOf('key'), ...itemsOf('item')];
export const TOOL_IDS = itemsOf('tool').map(i => i.id);
export const KEY_ITEM_IDS = itemsOf('key').map(i => i.id);

/** The item an inventory id names; an id the catalogue doesn't have throws. */
export function getHm64Item(id: string): CatalogueItem {
    const item = HM64_ITEMS.find(i => i.id === id);
    if (!item) throw new Error(`Harvest Moon 64's inventory names an unknown item "${id}"`);
    return item;
}

/*
 * A code items.h doesn't name (a hacked save) is the game's own value: it streams raw, as
 * `<kind>-code-<code>`, which no catalogue item is, and the AI is told "<kind> #<code>" (decided
 * 2026-12-17, fail-loud.md's "The game's own value"; HACKED-02). Not table-key.ts's `<kind>-<n>`:
 * this pack's named items are already `<kind>-<slug>`, so `-code-` keeps a raw code apart from them.
 */
const rawCodeId = (kind: Hm64ItemKind, code: number) => `${kind}-code-${code}`;
const KINDS: readonly Hm64ItemKind[] = ['tool', 'key', 'item'];

/** What an inventory id is called: its item's label, or "<kind> #<code>" for a raw code; any other id throws. */
function ownedName(id: string): string {
    for (const kind of KINDS) {
        const code = id.startsWith(`${kind}-code-`) ? Number(id.slice(`${kind}-code-`.length)) : NaN;
        if (Number.isInteger(code) && id === rawCodeId(kind, code)) return rawKeyName(kind, code);
    }
    return getHm64Item(id).label;
}

/** The names of the owned items of one kind, in inventory order. Every id is named first, so one that
 * is no item and no raw code throws rather than drop out of its kind. */
export const ownedNamesOf = (kind: Hm64ItemKind, inventory: readonly string[]) =>
    inventory.map(id => ({ id, name: ownedName(id) })).flatMap(({ id, name }) => (id.startsWith(`${kind}-`) ? [name] : []));

/** The ids a kind's slots hold, each once, in slot order; a code items.h doesn't name streams raw. */
export function ownedOf(kind: Hm64ItemKind, slots: readonly number[]): string[] {
    const ids = slots.flatMap(code => {
        if (code === EMPTY) return [];
        const name = TABLES[kind][String(code)];
        return [name ? itemId(kind, name) : rawCodeId(kind, code)];
    });
    return [...new Set(ids)];
}

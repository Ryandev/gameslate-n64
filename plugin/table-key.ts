/*
 * A value the game uses as a key into one of its tables (a driver, a rider, an item code) names
 * nothing past that table, and only a hacked save holds one there. It is still the game's own
 * value, so it is streamed raw and named by its number ("driver #8"), and only that field lacks a
 * name (fail-loud.md, "The game's own value", decided 2026-12-17; HACKED-01).
 *
 * In an inventory, a table's entry streams as `<kind>_<entry id>` and a raw value as
 * `<kind>-<value>`: no catalogue item has that id, so no slot lights, and the AI is told its number.
 */

/** The inventory id of a keyed value: its entry's own, or the raw `<kind>-<value>` past the table. */
export const keyedItemId = (kind: string, entryId: string | undefined, value: number): string =>
    entryId === undefined ? `${kind}-${value}` : `${kind}_${entryId}`;

/** A value's name past its table: "<kind> #<value>". */
export const rawKeyName = (kind: string, value: number): string => `${kind} #${value}`;

/**
 * What the AI is told the inventory holds of a kind: the first entry's id in words, or
 * "<kind> #<value>" for a raw value; `undefined` when the inventory holds none (or wasn't read).
 */
export function findHeldName(inventory: readonly string[] | undefined, kind: string): string | undefined {
    for (const id of inventory ?? []) {
        if (id.startsWith(`${kind}_`)) return id.slice(kind.length + 1).replaceAll('_', ' ');
        if (id.startsWith(`${kind}-`)) {
            const value = Number(id.slice(kind.length + 1));
            if (Number.isInteger(value)) return rawKeyName(kind, value);
        }
    }
    return undefined;
}

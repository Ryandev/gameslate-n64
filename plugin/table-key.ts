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

/** The raw value of an id `keyedItemId` built past its table, or `undefined` for any other id
 * (one that only reads back to the same id counts, so `driver-` or `driver-1x` is none). */
export function rawValueOf(id: string, kind: string): number | undefined {
    if (!id.startsWith(`${kind}-`)) return undefined;
    const value = Number(id.slice(kind.length + 1));
    return Number.isInteger(value) && keyedItemId(kind, undefined, value) === id ? value : undefined;
}

/** A value's name past its table: "<kind> #<value>". */
export const rawKeyName = (kind: string, value: number): string => `${kind} #${value}`;

/** An id `keyedItemId` built, in words for the AI: a raw value as "<kind> #<value>", any other id as it is. */
export function keyedIdName(id: string, kind: string): string {
    const value = rawValueOf(id, kind);
    return value === undefined ? id : rawKeyName(kind, value);
}

/**
 * What the AI is told the inventory holds of a kind: the first entry's id in words, or
 * "<kind> #<value>" for a raw value; `undefined` when the inventory holds none (or wasn't read).
 */
export function findHeldName(inventory: readonly string[] | undefined, kind: string): string | undefined {
    for (const id of inventory ?? []) {
        if (id.startsWith(`${kind}_`)) return id.slice(kind.length + 1).replaceAll('_', ' ');
        if (!id.startsWith(`${kind}-`)) continue;
        const value = rawValueOf(id, kind);
        if (value === undefined) throw new Error(`inventory id ${id} is no ${kind} and no raw value`);
        return rawKeyName(kind, value);
    }
    return undefined;
}

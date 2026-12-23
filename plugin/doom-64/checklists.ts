import type { CollectibleEntry, CollectibleSet, Condition, MapLandmark } from '@gameslate/sdk';
import type { Level, Thing } from './level.js';
import { keyPin, MTF_SECRET, pickupPin, secretPins } from './pins.js';

/*
 * What Items and Secrets on "This level" open (design rule 12): the level's own items and secrets,
 * a row a pin, read by the condition its pin reads, which is also how the app finds a
 * tracked row's pin to wayfind to. Built from the player's ROM with the maps (assets.ts): which thing lies where is the
 * game's data. A row is in the list only in its level, on the skills its thing is placed on.
 *
 * What counts, as the ROM's P_SpawnMapThing and P_SpawnSpecials add it up (DOOM64-RE, facts):
 * an item is a thing whose mobjinfo row has MF_COUNTITEM; a secret is a sector flagged MS_SECRET
 * or a thing flagged MTF_SECRET, counted as it's picked up. Kills open no list: the monsters
 * alive are dots on the map.
 */

/** The doomednums the game counts as items (MF_COUNTITEM; checklists.test.ts checks them against the ROM). */
export const COUNTED_ITEMS: ReadonlySet<number> = new Set([2014, 2015, 2013, 2022, 2023, 2024, 2026, 2045, 83]);

/** the asset that builds the lists, and the file the app reads them from */
export const LISTS_ASSET = 'level-lists';
const LISTS_FILE = `notes/${LISTS_ASSET}.json`;

export interface LevelLists {
    items: CollectibleEntry[];
    secrets: CollectibleEntry[];
}

/* a pin as a row of its level's list: there only in the level, and only on the skills it's placed on */
function rowOf(pin: MapLandmark, levelId: string, name: string, where: string): CollectibleEntry {
    const here: Condition = { at: levelId };
    return {
        id: `${levelId}-${pin.id}`,
        name,
        locationId: levelId,
        where: [where, pin.context].filter(Boolean).join(' '),
        when: pin.hiddenWhen ? { all: [here, { not: pin.hiddenWhen }] } : here,
        ...(pin.collectedBy ? { collectedBy: pin.collectedBy } : {}),
    };
}

const PINNED = 'Pinned on the Map.';

/** One level's rows. An item is safe to name once you're in its level, as its pin is; a secret never is. */
export function levelLists(level: Level, levelId: string): LevelLists {
    const pinned = (t: Thing, i: number) => keyPin(t, i) ?? pickupPin(t, i, levelId);
    const things = level.things.flatMap((t, i) => {
        const pin = pinned(t, i);
        return pin ? [{ t, pin }] : [];
    });
    return {
        items: things
            .filter(({ t }) => COUNTED_ITEMS.has(t.type))
            .map(({ t, pin }) => ({ ...rowOf(pin, levelId, pin.label, PINNED), ...(t.options & MTF_SECRET ? {} : { revealWhen: { at: levelId } }) })),
        secrets: [
            ...secretPins(level, levelId).map((pin, i) => rowOf(pin, levelId, `Secret area ${i + 1}`, `${PINNED} Step into it.`)),
            /* named for what it is, not what it holds: one can be a thing the pack keeps back (D64REF-03) */
            ...things.filter(({ t }) => t.options & MTF_SECRET).map(({ pin }, i) => rowOf(pin, levelId, `Secret pickup ${i + 1}`, PINNED)),
        ],
    };
}

export const D64_CHECKLISTS: CollectibleSet[] = [
    { id: 'level-items', title: 'Items this level', noun: 'item', counter: 'items', localSource: { file: LISTS_FILE, key: 'items' } },
    { id: 'level-secrets', title: 'Secrets this level', noun: 'secret', counter: 'secrets', localSource: { file: LISTS_FILE, key: 'secrets' } },
];

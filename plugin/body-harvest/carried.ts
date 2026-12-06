import type { Bytes, CatalogueItem } from '@gameslate/sdk';

/*
 * What Adam carries: weaponSlots (addresses.ts), the list the HUD's weapon picker shows. Its layout
 * is the decomp's: seven bytes (SaveSlotData.weaponSlots[7] in structs.h, and its code walks
 * seven), each an item id, 0 for an empty slot, kept sorted by id with the empty slots last. On
 * boarding a vehicle with weapons of its own, the game sets Adam's (ids 2 to 10) aside and lists the
 * vehicle's instead (ids 11 and 12); on leaving, his come back.
 *
 * Names only for the ids the replay showed on the HUD (README, Verification): the pistol (2) and a
 * vehicle's weapon (11). The rest are numbered until a run shows them.
 */

export const CARRIED_SLOTS = 7;
/* the highest id the game's code puts in the list (a special vehicle's set, 13 to 17) */
const LAST_ID = 0x11;

const NAMES: ReadonlyMap<number, string> = new Map([
    [2, 'Pistol'],
    [11, "Vehicle's weapon"],
]);

export const carriedItemId = (id: number) => `carried_${id}`;

/** One catalogue item per id the list can hold, in the list's own order (by id). */
export const CARRIED_ITEMS: CatalogueItem[] = Array.from({ length: LAST_ID }, (_, i) => i + 1).map(id => ({
    id: carriedItemId(id),
    label: NAMES.get(id) ?? `Weapon ${id}`,
    category: 'Weapons and items',
}));

/** The ids in weaponSlots' used slots, in its order. */
export function readCarried(bytes: Bytes): number[] {
    const ids: number[] = [];
    for (let slot = 0; slot < CARRIED_SLOTS; slot++) {
        const id = bytes.readUInt8(slot);
        if (id === 0) continue;
        /* past every id the game gives: a wrong address, not an item */
        if (id > LAST_ID) throw new Error(`Body Harvest's weaponSlots[${slot}] is ${id}, past the last item id the game gives (${LAST_ID})`);
        ids.push(id);
    }
    return ids;
}

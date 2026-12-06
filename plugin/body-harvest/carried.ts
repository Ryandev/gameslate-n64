import type { Bytes, CatalogueItem } from '@gameslate/sdk';

/*
 * What Adam carries: weaponSlots (addresses.ts), the list the HUD's weapon picker shows. Its layout
 * is the decomp's: seven bytes (SaveSlotData.weaponSlots[7] in structs.h, and its code walks
 * seven), each an item id, 0 for an empty slot, kept sorted by id with the empty slots last. On
 * boarding a vehicle with weapons of its own, the game sets Adam's (ids 2 to 10) aside and lists the
 * vehicle's instead (ids 11 and 12, its type's first and second weapons); on leaving, his come back.
 * Ids 13 to 17 are listed only for vehicle type 0x13, which gets a set of its own.
 *
 * Names come from what the game does with an id, or from the replay's HUD (README, Verification):
 * - 1 is a fuel refill: the vehicle menu offers a refuel only while the list starts with it, and
 *   choosing it fills the tank and takes the 1 away; it is the one item dropped to make room when
 *   the list is full, and the on-foot weapon picker passes over it;
 * - 2, the pistol, by its HUD icon;
 * - 11 and 12, the vehicle's two weapons, by how the game fills them in (11's switch seen on the HUD).
 * The rest are numbered until a run shows them (the decomp's names for them are guesses).
 */

export const CARRIED_SLOTS = 7;
/* the highest id the game's code puts in the list (a special vehicle's set, 13 to 17) */
const LAST_ID = 0x11;

export const FUEL_REFILL = 1;

const NAMES: ReadonlyMap<number, string> = new Map([
    [FUEL_REFILL, 'Fuel refill'],
    [2, 'Pistol'],
    [11, "Vehicle's first weapon"],
    [12, "Vehicle's second weapon"],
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

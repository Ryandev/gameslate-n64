import type { Bytes, CatalogueItem } from '@gameslate/sdk';
import type { PlaceId } from './places.js';

/*
 * What Adam carries: weaponSlots (addresses.ts), the list the HUD's weapon picker shows. Its layout
 * is the decomp's: seven bytes (SaveSlotData.weaponSlots[7] in structs.h, and its code walks
 * seven), each an item id, 0 for an empty slot, kept sorted by id with the empty slots last. On
 * boarding a vehicle with weapons of its own, the game sets Adam's (ids 2 to 10) aside and lists the
 * vehicle's instead (ids 11 and 12, its type's first and second weapons); on leaving, his come back.
 * Ids 13 to 17 are listed only for vehicle type 0x13, which gets a set of its own.
 *
 * Names are the ones the pause menu's items page (gameplayMode INVENTORY) gives the id in the
 * selected slot: the frontend overlay's code (bodyharvest-decomp's 40720.c, which builds it byte
 * for byte) picks an entry of the ROM's English string tables by id, and carried.test.ts reads each
 * name from the player's ROM at that entry:
 * - 1, "Fuel" there: here "Fuel refill", as the game uses it (the vehicle menu offers a refuel only
 *   while the list starts with it, and choosing it fills the tank and takes the 1 away);
 * - 2 to 9, entries 49 to 56 of the frontend's string table;
 * - 10, each level's own: entries 57 to 60 for Greece, Java, America and Siberia. On the Comet the
 *   page sets no name for it, so it stays numbered there;
 * - 11 and 12, the page's own two strings for a vehicle's first and second weapons.
 * 13 to 17 stay numbered: the page reads them from a six-entry pointer table, past its end, so 13
 * and 14 land on the French and German forms of "Vehicle Weapon 2" and the rest on whatever
 * follows; that table names nothing for them.
 */

export const CARRIED_SLOTS = 7;
/* the highest id the game's code puts in the list (a special vehicle's set, 13 to 17) */
const LAST_ID = 0x11;

export const FUEL_REFILL = 1;

/** The names the items page gives, by id (10 aside: ALIEN_WEAPONS). */
export const CARRIED_NAMES: ReadonlyMap<number, string> = new Map([
    [FUEL_REFILL, 'Fuel refill'],
    [2, 'Pistol'],
    [3, 'Shotgun'],
    [4, 'Rifle'],
    [5, 'Machine Gun'],
    [6, 'Rocket Launcher'],
    [7, 'TNT'],
    [8, 'Sun Shield'],
    [9, 'Grenades'],
    [11, 'Vehicle Weapon 1'],
    [12, 'Vehicle Weapon 2'],
]);

/** Id 10, named by the level the page is in: none on the Comet. */
export const ALIEN_WEAPON = 10;
export const ALIEN_WEAPONS: ReadonlyMap<PlaceId, string> = new Map<PlaceId, string>([
    ['greece', 'Tri-Spinner'],
    ['java', 'Starburst'],
    ['america', 'Lightning Gun'],
    ['siberia', 'Disruptor'],
]);

export const carriedItemId = (id: number) => `carried_${id}`;
const alienWeaponItemId = (place: PlaceId) => `carried_${ALIEN_WEAPON}_${place}`;

/** The item an id is in a place: id 10 is that level's own weapon where the page names one. */
export function carriedItemIn(id: number, place: PlaceId): string {
    return id === ALIEN_WEAPON && ALIEN_WEAPONS.has(place) ? alienWeaponItemId(place) : carriedItemId(id);
}

const CATEGORY = 'Weapons and items';

/** One catalogue item per id the list can hold, in the list's own order (by id), id 10 once per level that names it. */
export const CARRIED_ITEMS: CatalogueItem[] = Array.from({ length: LAST_ID }, (_, i) => i + 1).flatMap((id): CatalogueItem[] => {
    const named = { id: carriedItemId(id), label: CARRIED_NAMES.get(id) ?? `Weapon ${id}`, category: CATEGORY };
    if (id !== ALIEN_WEAPON) return [named];
    return [...[...ALIEN_WEAPONS].map(([place, label]) => ({ id: alienWeaponItemId(place), label, category: CATEGORY })), named];
});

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

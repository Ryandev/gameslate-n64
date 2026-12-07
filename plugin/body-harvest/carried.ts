import type { Bytes, CatalogueItem, CatalogueSlot } from '@gameslate/sdk';
import type { LevelId } from './places.js';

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
 * - 10, each level's own: entries 57 to 60 for Greece, Java, America and Siberia (none on the
 *   Comet). So id 10 streams as one item per level (carried_10_<level>), each with a grid cell
 *   drawn in its level only; on the Comet it stays carried_10, "Alien weapon", as the page names
 *   none there (the list is save data, so a weapon from Siberia may still be held);
 * - 11 and 12, the page's own two strings for a vehicle's first and second weapons.
 * 13 to 17 stay numbered: the page reads them from a six-entry pointer table, past its end, so 13
 * and 14 land on the French and German forms of "Vehicle Weapon 2" and the rest on whatever
 * follows; that table names nothing for them.
 */

export const CARRIED_SLOTS = 7;
/* the highest id the game's code puts in the list (a special vehicle's set, 13 to 17) */
const LAST_ID = 0x11;

export const FUEL_REFILL = 1;

/** The names the items page gives, by id; 10's is the level's (ALIEN_WEAPONS), so this one is the Comet's. */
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
    /* on the Comet, where the items page names none: elsewhere the level's own (ALIEN_WEAPONS) */
    [10, 'Alien weapon'],
    [11, 'Vehicle Weapon 1'],
    [12, 'Vehicle Weapon 2'],
]);

/** Id 10, named by the level the page is in: none on the Comet. */
export const ALIEN_WEAPON = 10;
export type AlienWeaponLevel = Exclude<LevelId, 'comet'>;
export const ALIEN_WEAPONS: Readonly<Record<AlienWeaponLevel, string>> = {
    greece: 'Tri-Spinner',
    java: 'Starburst',
    america: 'Lightning Gun',
    siberia: 'Disruptor',
};
const isAlienWeaponLevel = (id: string): id is AlienWeaponLevel => Object.hasOwn(ALIEN_WEAPONS, id);

export const carriedItemId = (id: number) => `carried_${id}`;
const alienWeaponItemId = (level: AlienWeaponLevel) => `${carriedItemId(ALIEN_WEAPON)}_${level}`;
const ALIEN_WEAPON_LEVELS: readonly AlienWeaponLevel[] = Object.keys(ALIEN_WEAPONS).filter(isAlienWeaponLevel);
/* the one level whose weapon the items page doesn't name */
const UNNAMED_WEAPON_LEVEL: Exclude<LevelId, AlienWeaponLevel> = 'comet';

/** The item an id in the list streams as in a place: id 10 is the level's own weapon where it has one. */
export function carriedItemIn(id: number, place: string): string {
    if (id !== ALIEN_WEAPON) return carriedItemId(id);
    if (isAlienWeaponLevel(place)) return alienWeaponItemId(place);
    if (place === UNNAMED_WEAPON_LEVEL) return carriedItemId(id);
    /* the list is read in a level only: a level's weapon elsewhere is a wrong read */
    throw new Error(`Body Harvest: the level's own weapon (id ${ALIEN_WEAPON}) read in ${place}, not a level`);
}

const category = 'Weapons and items';
const plainItem = (id: number): CatalogueItem => ({ id: carriedItemId(id), label: CARRIED_NAMES.get(id) ?? `Weapon ${id}`, category });
/* id 10's cells: the four levels' own, then the Comet's unnamed one; each drawn in its level only */
const ALIEN_WEAPON_CELLS: { item: CatalogueItem; slot: CatalogueSlot }[] = [
    ...ALIEN_WEAPON_LEVELS.map(level => ({
        item: { id: alienWeaponItemId(level), label: ALIEN_WEAPONS[level], category },
        slot: { id: alienWeaponItemId(level), when: { at: level } },
    })),
    {
        item: plainItem(ALIEN_WEAPON),
        slot: { id: carriedItemId(ALIEN_WEAPON), when: { at: UNNAMED_WEAPON_LEVEL } },
    },
];

/** The level's own weapon items (id 10 in a level that names it), which the AI is told are the level's. */
export const LEVEL_WEAPON_ITEMS: ReadonlySet<string> = new Set(ALIEN_WEAPON_LEVELS.map(alienWeaponItemId));

/* one cell per item, in the list's own order (by id), id 10's per level */
const CARRIED_CELLS: { item: CatalogueItem; slot: CatalogueSlot }[] = Array.from({ length: LAST_ID }, (_, i) => i + 1).flatMap(id => {
    if (id === ALIEN_WEAPON) return ALIEN_WEAPON_CELLS;
    const item = plainItem(id);
    return [{ item, slot: item.id }];
});

/** One catalogue item per item the list can stream, in the list's own order. */
export const CARRIED_ITEMS: CatalogueItem[] = CARRIED_CELLS.map(cell => cell.item);
/** The slot grid's cells: id 10's drawn only in the level each belongs to. */
export const CARRIED_GRID_SLOTS: CatalogueSlot[] = CARRIED_CELLS.map(cell => cell.slot);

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

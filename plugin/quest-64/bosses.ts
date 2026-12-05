import { Q64_MAPS } from './maps.js';

/*
 * Quest 64's eight bosses, in gBossData order (src/C120.c). func_8000B530 loads boss i's file on
 * entering its map and submap unless func_8000B9D8(i) finds it beaten: bit D_8004D740[i & 7] of
 * D_8007D19C[i >> 3]. D_8004D740 is 01 02 04 08 10 20 40 80 (ROM 0x4E340), so boss i is bit
 * 1 << i of the one byte at 0x8007D19C. gBossData's map and submap per boss are read from the US
 * ROM (0xD873A0, 0x18 bytes each); test/q64.test.ts checks them against it when Q64_ROM is set.
 */

/* D_8007D19C: beaten bosses, one bit each (func_8000BA0C sets them). The decomp names it only by
 * address (in no symbol file), so it is written here rather than taken from addresses.ts */
export const BOSSES_BEATEN = 0x8007d19c;

export interface Q64Boss {
    /** the gBossData index, and the bit in BOSSES_BEATEN */
    index: number;
    map: number;
    submap: number;
}

export const Q64_BOSSES: readonly Q64Boss[] = [
    { index: 0, map: 31, submap: 1 },
    { index: 1, map: 33, submap: 0 },
    { index: 2, map: 35, submap: 0 },
    { index: 3, map: 28, submap: 0 },
    { index: 4, map: 29, submap: 0 },
    { index: 5, map: 30, submap: 10 },
    { index: 6, map: 30, submap: 14 },
    { index: 7, map: 34, submap: 10 },
];

export const bossFlag = (b: Q64Boss) => `boss${b.index}Beaten`;

/** The boss's place, by its map's name; a map with two bosses tells them apart by order */
export function bossTitle(b: Q64Boss): string {
    const place = Q64_MAPS.get(b.map)?.[1];
    if (!place) throw new Error(`Quest 64 boss ${b.index} is on unknown map ${b.map}`);
    const sameMap = Q64_BOSSES.filter(o => o.map === b.map);
    if (sameMap.length === 1) return `Beat the boss of ${place}`;
    const nth = ['first', 'second', 'third'][sameMap.indexOf(b)] ?? `#${sameMap.indexOf(b) + 1}`;
    return `Beat the ${nth} boss of ${place}`;
}

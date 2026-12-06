/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { Condition, MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import type { Vec3 } from './collision.js';
import type { PIN_CATEGORIES } from './pin-categories.js';
import { FILE_FLAG_SET, KONGS } from './save.js';

/* the pins' shared shape: a point of interest the save's own bit marks collected */

/** The kong a map-object or reward value names (enum MapObjectKongOnly); throws on any other. */
export function kongOfValue(value: number, what: string): number {
    const kong = value - C.MAP_OBJ_DONKEY_ONLY;
    if (!Number.isInteger(kong) || kong < 0 || kong > C.MAP_OBJ_CHUNKY_ONLY - C.MAP_OBJ_DONKEY_ONLY) throw new Error(`${what}: kong value ${value} isn't one kong`);
    return kong;
}

export const kongName = (kong: number) => {
    const name = KONGS[kong]?.name;
    if (name === undefined) throw new Error(`no kong ${kong}`);
    return name;
};

const bitCondition = (bit: { index: number; mask: number }): Condition => ({ bit: { set: FILE_FLAG_SET, index: bit.index, mask: bit.mask } });

export interface PinSpec {
    id: string;
    label: string;
    category: (typeof PIN_CATEGORIES)[keyof typeof PIN_CATEGORIES];
    world: Vec3;
    bit: { index: number; mask: number };
    context: string;
}

export const pin = ({ world, bit, ...named }: PinSpec): MapLandmark => ({
    ...named,
    world: [world[0], world[1], world[2]],
    kind: 'poi',
    collectedBy: bitCondition(bit),
});

export const hex = (n: number) => n.toString(16);

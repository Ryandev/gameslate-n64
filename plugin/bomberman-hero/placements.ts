import type { MapLandmark } from '@gameslate/sdk';
import { ADDRESSES as A, DATA_RAM_TO_ROM, MAP_COUNT, OBJECT_TYPE, PLACEMENT, SAVE_SLOT } from './addresses.js';
import { goldBombTaken, TREASURES_PLACED, treasureTaken } from './collectibles.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import type { Rom } from '../rom.js';

/*
 * A map's placement list, read from the player's ROM (addresses.ts, placements): one record an
 * object the spawner places; a record it skips (a coordinate at PLACEMENT.unplaced) is left out.
 * Positions are the game's (local tier: never committed). Pins for the gold bombs and the
 * treasures, each collected once its save bit is set; treasures are placed only while
 * treasureMode isn't 0, so their pins are hidden while the flag says they aren't. Pins for the
 * pickups whose effect the code shows (OBJECT_TYPE.pickups), with no collected state: no save bit
 * marks one taken. Other records (enemies, props, doors) get no pin: the code read so far doesn't
 * say which they are.
 */

export interface Placement {
    type: number;
    x: number;
    y: number;
    z: number;
    param: number;
}

/** A map's placement records, up to the end record. */
export function readPlacements(rom: Rom, map: number): Placement[] {
    if (!Number.isInteger(map) || map < 0 || map >= MAP_COUNT) throw new Error(`Bomberman Hero has no map ${map}`);
    const pointer = rom.view.getUint32(A.placements - DATA_RAM_TO_ROM + 4 * map);
    const start = pointer - PLACEMENT.ramBase + PLACEMENT.romBase;
    if (pointer < PLACEMENT.ramBase || start + PLACEMENT.max * PLACEMENT.size > rom.bytes.length)
        throw new Error(`map ${map}'s placement pointer 0x${pointer.toString(16)} is outside the ROM's placement lists`);
    const out: Placement[] = [];
    for (let i = 0; i < PLACEMENT.max; i++) {
        const at = start + i * PLACEMENT.size;
        const type = rom.view.getUint16(at + PLACEMENT.type);
        if (type === PLACEMENT.end) return out;
        const [x, y, z] = [PLACEMENT.x, PLACEMENT.y, PLACEMENT.z].map(k => rom.view.getInt16(at + k));
        if (x === undefined || y === undefined || z === undefined) throw new Error('three coordinates');
        if ([x, y, z].includes(PLACEMENT.unplaced)) continue;
        out.push({ type, x, y, z, param: rom.view.getInt16(at + PLACEMENT.param) });
    }
    throw new Error(`map ${map}'s placement list has no end within ${PLACEMENT.max} records`);
}

const P = OBJECT_TYPE.pickups;
/* each pickup type's pin: what it does, in our words (reference.ts) */
const PICKUP_PINS: ReadonlyMap<number, { label: string; category: string }> = new Map([
    [P.extraBomb, { label: 'Extra bomb', category: PIN_CATEGORIES.powerUps }],
    [P.fire, { label: 'Fire', category: PIN_CATEGORIES.powerUps }],
    [P.heart, { label: 'Heart', category: PIN_CATEGORIES.powerUps }],
    [P.fullHeart, { label: 'Full heart', category: PIN_CATEGORIES.powerUps }],
    [P.extraLife, { label: 'Extra life', category: PIN_CATEGORIES.powerUps }],
    [P.gem, { label: 'Gem', category: PIN_CATEGORIES.gems }],
    [P.fiveGems, { label: 'Gem (5)', category: PIN_CATEGORIES.gems }],
]);

const BITS = 8;

/* a bit parameter the save set holds: 0 to 23 for gold bombs, 0 to 7 a treasure set */
function bitParam(p: Placement, bits: number, what: string, map: number): number {
    if (!Number.isInteger(p.param) || p.param < 0 || p.param >= bits) throw new Error(`map ${map}'s ${what} at ${p.x}, ${p.y}, ${p.z} has bit ${p.param}, not 0 to ${bits - 1}`);
    return p.param;
}

/** A map's gold bomb, treasure and pickup pins, `id` its location id. */
export function placementsToPins(map: number, placements: readonly Placement[], id: string): MapLandmark[] {
    return placements.flatMap((p, i): MapLandmark[] => {
        const world: [number, number, number] = [p.x, p.y, p.z];
        if (p.type === OBJECT_TYPE.goldBomb) {
            const bit = bitParam(p, SAVE_SLOT.setBytes * BITS, 'gold bomb', map);
            return [{ id: `${id}.gold-bomb-${i}`, label: `Gold bomb ${bit + 1}`, world, kind: 'poi', category: PIN_CATEGORIES.goldBombs, collectedBy: goldBombTaken(bit) }];
        }
        const pickup = PICKUP_PINS.get(p.type);
        if (pickup) return [{ id: `${id}.pickup-${i}`, world, kind: 'poi', ...pickup }];
        const set = OBJECT_TYPE.treasures.findIndex(t => t === p.type);
        if (set < 0) return [];
        const bit = bitParam(p, BITS, 'treasure', map);
        return [
            {
                id: `${id}.treasure-${i}`,
                label: `Treasure ${set + 1}-${bit + 1}`,
                world,
                kind: 'poi',
                category: PIN_CATEGORIES.treasures,
                collectedBy: treasureTaken(set, bit),
                hiddenWhen: { not: { flag: TREASURES_PLACED } },
            },
        ];
    });
}

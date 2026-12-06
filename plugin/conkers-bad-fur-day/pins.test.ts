import { worldToMapPoint } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { ConkerTriangle } from './collision.js';
import { contextPads, readCashRecords, type ConkerLevelData } from './level-reader.js';
import { levelToLocation } from './map.js';
import { conkerPack } from './pack.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { ZONE } from './water-bytes.js';

/** a spawn table of records with these models, positions and `removed` bytes (1 when not given) */
function spawnTable(records: readonly { model: number; at: readonly [number, number, number]; removed?: number }[]): Uint8Array {
    const out = new Uint8Array(records.length * SIZES.SpawnRecord);
    const v = new DataView(out.buffer);
    records.forEach((r, i) => {
        const at = i * SIZES.SpawnRecord;
        v.setUint8(at + O['SpawnRecord.type'], r.model);
        v.setInt16(at + O['SpawnRecord.x'], r.at[0]);
        v.setInt16(at + O['SpawnRecord.y'], r.at[1]);
        v.setInt16(at + O['SpawnRecord.z'], r.at[2]);
        v.setUint8(at + O['SpawnRecord.removed'], r.removed ?? 1);
        /* neighbours the reader must not pick up */
        v.setUint8(at + O['SpawnRecord.type'] + 1, 0xff);
    });
    return out;
}

const CONTEXT = C.ZONE_TYPE_CONTEXT << 2;

describe('cash and context pads from the level files', () => {
    it('reads the records of the two cash models, and no other model (the Heist money bag included)', () => {
        const table = spawnTable([
            { model: C.MODEL_TEDIZ, at: [1, 2, 3] },
            { model: C.MODEL_MONEY, at: [10, 20, 30] },
            { model: C.MODEL_MONEY_BAG, at: [4, 5, 6] },
            { model: C.MODEL_MONEY_ALTERNATE, at: [-10, -20, -30] },
            /* collision_trySpawnRecord skips only a `removed` of exactly 1 */
            { model: C.MODEL_MONEY, at: [7, 8, 9], removed: 0 },
            { model: C.MODEL_MONEY, at: [7, 8, 9], removed: 2 },
        ]);
        expect(readCashRecords(table)).toEqual([
            { index: 1, x: 10, y: 20, z: 30, removed: true },
            { index: 3, x: -10, y: -20, z: -30, removed: true },
            { index: 4, x: 7, y: 8, z: 9, removed: false },
            { index: 5, x: 7, y: 8, z: 9, removed: false },
        ]);
        expect(() => readCashRecords(table.subarray(1))).toThrow(/whole 48-byte records/);
    });

    it('takes the context zones by their type bits, whatever their shape, off only when inactive is 1', () => {
        const zones = [
            { ...ZONE },
            { ...ZONE, kind: CONTEXT | 2, pos: [5, 6, 7] as [number, number, number] },
            { ...ZONE, kind: CONTEXT, inactive: 1, pos: [8, 9, 10] as [number, number, number] },
            { ...ZONE, kind: CONTEXT + 4, pos: [0, 0, 0] as [number, number, number] },
            /* zone_isOutside skips only an inactive of exactly 1: any other value is on */
            { ...ZONE, kind: CONTEXT, inactive: 2, pos: [11, 12, 13] as [number, number, number] },
        ];
        expect(contextPads(zones)).toEqual([
            { index: 1, x: 5, y: 6, z: 7, inactive: false },
            { index: 2, x: 8, y: 9, z: 10, inactive: true },
            { index: 4, x: 11, y: 12, z: 13, inactive: false },
        ]);
    });
});

const flat = (y: number): ConkerTriangle => ({
    corners: [
        [0, y, 0],
        [0, y, 1000],
        [1000, y, 0],
    ],
    material: 0,
});

describe('the cash and context pad pins (map.ts)', () => {
    const level: ConkerLevelData = {
        triangles: [flat(0)],
        objects: [],
        water: [],
        spawns: [{ index: 0, x: 100, y: 0, z: 100 }],
        cash: [
            { index: 4, x: 200, y: 0, z: 100, removed: true },
            { index: 7, x: 200, y: 0, z: 100, removed: true },
            { index: 8, x: 200, y: 0, z: 100, removed: false },
            { index: 9, x: 300, y: 0, z: 50, removed: true },
            /* off the floor and past every spawn point */
            { index: 11, x: 4000, y: 0, z: -2500, removed: true },
        ],
        contextPads: [
            { index: 2, x: 50, y: 0, z: 300, inactive: true },
            { index: 5, x: 60, y: 0, z: 310, inactive: false },
        ],
    };
    const map = levelToLocation({ id: 'training', name: 'the training area' }, level).location.map;
    const layer = map?.layers[0];
    const pins = layer?.landmarks ?? [];
    const byCategory = (category: string) => pins.filter(p => p.category === category).map(({ id, label, world, context }) => ({ id, label, world, context }));

    it('pins each spot cash stands at once, with its count, apart by whether it is out from the start, no collected state', () => {
        expect(byCategory(PIN_CATEGORIES.cash)).toEqual([
            { id: 'cash-4', label: 'Cash ×2', world: [200, 0, 100], context: 'Not out when the level loads: a task brings it out.' },
            { id: 'cash-8', label: 'Cash', world: [200, 0, 100], context: 'Out from the start.' },
            { id: 'cash-9', label: 'Cash', world: [300, 0, 50], context: 'Not out when the level loads: a task brings it out.' },
            { id: 'cash-11', label: 'Cash', world: [4000, 0, -2500], context: 'Not out when the level loads: a task brings it out.' },
        ]);
        expect(pins.some(p => p.collectedBy !== undefined)).toBe(false);
    });

    it('draws every cash and context pin inside the drawing, one off the floor included', () => {
        if (!map || !layer) throw new Error('no map');
        const pinned = pins.filter(p => p.category !== undefined);
        expect(pinned.length).toBe(6);
        for (const l of pinned) {
            const p = worldToMapPoint(layer, { x: l.world[0], y: l.world[1], z: l.world[2], headingDeg: 0 });
            expect([l.id, p.u >= 0 && p.u <= map.viewBox[0] + 1e-6 && p.v >= 0 && p.v <= map.viewBox[1] + 1e-6]).toEqual([l.id, true]);
        }
    });

    it('declares every category it pins in, and no other', () => {
        expect(conkerPack.catalogue.pinCategories?.map(c => c.id).sort()).toEqual(Object.values(PIN_CATEGORIES).sort());
        expect(new Set(pins.flatMap(p => (p.category ? [p.category] : []))).size).toBe(2);
    });

    it('pins every context zone, saying which start off', () => {
        expect(byCategory(PIN_CATEGORIES.contextPads)).toEqual([
            { id: 'context-2', label: 'Context pad', world: [50, 0, 300], context: 'Off when the level loads: a task turns it on.' },
            { id: 'context-5', label: 'Context pad', world: [60, 0, 310], context: 'On from the start.' },
        ]);
    });
});

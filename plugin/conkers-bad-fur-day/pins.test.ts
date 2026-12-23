import { worldToMapPoint } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { ConkerTriangle } from './collision.js';
import { taskDone, type ConkerChapter } from './chapters.js';
import { contextPads, readCashRecords, type ConkerLevelData } from './level-reader.js';
import { cashLandmarks, levelToLocation, sceneStartLandmarks } from './map.js';
import { conkerPack } from './pack.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { ZONE } from './water-bytes.js';

/** a spawn table of records with these models, positions and `removed` bytes (1 when not given); each record's unique id is 0x40 + its index */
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
        v.setUint8(at + O['SpawnRecord.unique_id'], 0x40 + i);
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
            { index: 1, x: 10, y: 20, z: 30, removed: true, scriptId: 0x41 },
            { index: 3, x: -10, y: -20, z: -30, removed: true, scriptId: 0x43 },
            { index: 4, x: 7, y: 8, z: 9, removed: false, scriptId: 0x44 },
            { index: 5, x: 7, y: 8, z: 9, removed: false, scriptId: 0x45 },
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
        laterWater: [],
        /* the training area's scenes start at points 0, 0 and 6 (chapters.ts) */
        spawns: Array.from({ length: 7 }, (_, index) => ({ index, x: 100 + index * 10, y: 0, z: 100 })),
        cash: [
            { index: 4, x: 200, y: 0, z: 100, removed: true, scriptId: 9 },
            { index: 7, x: 200, y: 0, z: 100, removed: true, scriptId: 12 },
            { index: 8, x: 200, y: 0, z: 100, removed: false, scriptId: 13 },
            /* the training area's record 5, which task 0x09 brings out (cash.ts), alone at its spot; then a spot no task's records */
            { index: 5, x: 300, y: 0, z: 50, removed: true, scriptId: 11 },
            { index: 6, x: 300, y: 0, z: 60, removed: true, scriptId: 14 },
            { index: 9, x: 300, y: 0, z: 60, removed: true, scriptId: 15 },
            /* off the floor and past every spawn point */
            { index: 11, x: 4000, y: 0, z: -2500, removed: true, scriptId: 16 },
        ],
        contextPads: [
            { index: 2, x: 50, y: 0, z: 300, inactive: true },
            { index: 5, x: 60, y: 0, z: 310, inactive: false },
        ],
    };
    const map = levelToLocation({ id: 'training', name: 'the training area', level: C.LEVEL_W1_TRAINING }, level).location.map;
    const layer = map?.layers[0];
    const pins = layer?.landmarks ?? [];
    const byCategory = (category: string) => pins.filter(p => p.category === category).map(({ id, label, world, context }) => ({ id, label, world, context }));
    const LATER = 'Not out when the level loads: a task brings it out.';
    const UNTRACKED = "No taken state: no task's script brings it out, so nothing in the save marks it.";
    const TAKEN = 'Taken once the task that brings it out is done: the game never brings it out again.';

    it('pins each spot cash stands at once, with its count, apart by whether it is out from the start', () => {
        expect(byCategory(PIN_CATEGORIES.cash)).toEqual([
            { id: 'cash-4', label: 'Cash ×2', world: [200, 0, 100], context: `${LATER} ${UNTRACKED}` },
            { id: 'cash-8', label: 'Cash', world: [200, 0, 100], context: `Out from the start. ${UNTRACKED}` },
            { id: 'cash-5', label: 'Cash', world: [300, 0, 50], context: `${LATER} ${TAKEN}` },
            { id: 'cash-6', label: 'Cash ×2', world: [300, 0, 60], context: `${LATER} ${UNTRACKED}` },
            { id: 'cash-11', label: 'Cash', world: [4000, 0, -2500], context: `${LATER} ${UNTRACKED}` },
        ]);
    });

    it("marks a spot taken by its task's done bit only when a task brings out every record there", () => {
        expect(pins.filter(p => p.category === PIN_CATEGORIES.cash && p.collectedBy !== undefined).map(p => [p.id, p.collectedBy])).toEqual([['cash-5', taskDone(0x09)]]);
    });

    it('draws every cash and context pin inside the drawing, one off the floor included', () => {
        if (!map || !layer) throw new Error('no map');
        const pinned = pins.filter(p => p.category !== undefined);
        expect(pinned.length).toBe(9);
        for (const l of pinned) {
            const p = worldToMapPoint(layer, { x: l.world[0], y: l.world[1], z: l.world[2], headingDeg: 0 });
            expect([l.id, p.u >= 0 && p.u <= map.viewBox[0] + 1e-6 && p.v >= 0 && p.v <= map.viewBox[1] + 1e-6]).toEqual([l.id, true]);
        }
    });

    it('declares every category it pins in, and no other', () => {
        expect(conkerPack.catalogue.pinCategories?.map(c => c.id).sort()).toEqual(Object.values(PIN_CATEGORIES).sort());
        expect(new Set(pins.flatMap(p => (p.category ? [p.category] : []))).size).toBe(3);
    });

    it("pins each point a scene starts at as an objective, reached by the scenes' bits", () => {
        expect(pins.filter(p => p.category === PIN_CATEGORIES.sceneStarts).map(({ id, label, world, kind, collectedBy }) => ({ id, label, world, kind, collectedBy }))).toEqual([
            { id: 'scene-start-0', label: 'Scene start: The training area, scenes 1, 2', world: [100, 0, 100], kind: 'objective', collectedBy: { all: [taskDone(0x00), taskDone(0x04)] } },
            { id: 'scene-start-6', label: 'Scene start: The training area, scene 3', world: [160, 0, 100], kind: 'objective', collectedBy: taskDone(0x06) },
        ]);
    });

    it('pins no scene start in a level no scene starts in, and refuses a scene starting at a point the level lacks', () => {
        const none = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level).location.map?.layers[0]?.landmarks ?? [];
        expect(none.some(p => p.category === PIN_CATEGORIES.sceneStarts)).toBe(false);
        expect(() => levelToLocation({ id: 'training', name: 'the training area', level: C.LEVEL_W1_TRAINING }, { ...level, spawns: level.spawns.slice(0, 2) })).toThrow(
            `level ${C.LEVEL_W1_TRAINING}: a scene starts at spawn point 6 of 2`,
        );
        expect(() => sceneStartLandmarks(C.LEVEL_W1_TRAINING, [])).toThrow(/a scene starts at spawn point 0 of 0/);
    });

    it('names each chapter starting at a point, its scenes after it', () => {
        const scene = (task: number, spawn: number) => ({ task, level: 3, spawn });
        const chapters: ConkerChapter[] = [
            { slug: 'one', title: 'One', levels: [3], scenes: [scene(1, 0), scene(2, 1), scene(3, 0)] },
            { slug: 'two', title: 'Two', levels: [3], scenes: [scene(4, 0)] },
        ];
        const pins = sceneStartLandmarks(3, level.spawns, chapters).map(p => [p.id, p.label, p.collectedBy]);
        expect(pins).toEqual([
            ['scene-start-0', 'Scene start: One, scenes 1, 3; Two, scene 1', { all: [taskDone(1), taskDone(3), taskDone(4)] }],
            ['scene-start-1', 'Scene start: One, scene 2', taskDone(2)],
        ]);
    });

    it("CBFD-06: marks the bank's last scene reached as its mission does, by its seen text too", () => {
        const [pin] = sceneStartLandmarks(3, level.spawns, [{ slug: 'one', title: 'One', levels: [3], scenes: [{ task: 0xc7, level: 3, spawn: 0 }] }]);
        expect(pin?.collectedBy).toEqual({ any: [taskDone(0xc7), { bit: { set: 'seenText', index: 8, mask: 0x20 } }] });
    });

    it('says a spot several tasks bring out is taken once every one is done', () => {
        const table = new Map([[3, new Map([[1, [0x10, 0x20]]])]]);
        const [pin] = cashLandmarks(3, [{ index: 1, x: 0, y: 0, z: 0, removed: true, scriptId: 1 }], table);
        expect([pin?.collectedBy, pin?.context]).toEqual([
            { all: [taskDone(0x10), taskDone(0x20)] },
            'Not out when the level loads: a task brings it out. Taken once every task that brings it out is done: the game never brings it out again.',
        ]);
    });

    it('draws scene starts with the start glyph and later water with the switch glyph, both glyphs the app has', () => {
        expect(conkerPack.catalogue.pinCategories?.map(c => [c.id, c.icon])).toEqual([
            [PIN_CATEGORIES.cash, 'bonus'],
            [PIN_CATEGORIES.contextPads, 'switch'],
            [PIN_CATEGORIES.sceneStarts, 'start'],
            [PIN_CATEGORIES.laterWater, 'switch'],
        ]);
    });

    it('pins every context zone, saying which start off', () => {
        expect(byCategory(PIN_CATEGORIES.contextPads)).toEqual([
            { id: 'context-2', label: 'Context pad', world: [50, 0, 300], context: 'Off when the level loads: a task turns it on.' },
            { id: 'context-5', label: 'Context pad', world: [60, 0, 310], context: 'On from the start.' },
        ]);
    });
});

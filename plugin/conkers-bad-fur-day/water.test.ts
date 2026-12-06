import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { ConkerTriangle, Vec3 } from './collision.js';
import { heightAt, waterHeightAt } from './under-water.js';
import { propWater, readObjectSpawns, readTriggerZones, zoneHolds, zoneWater, type ObjectSpawn, type TriggerZone, type WaterSurface } from './water.js';
import { OBJECT, objectBytes, ZONE, zoneBytes } from './water-bytes.js';

/* ---------- hand-made bytes ---------- */

const concat = (parts: readonly Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
};

/** A level model of one triangle per three vertices: the 0x28-byte header, the vertices, then G_VTX, G_TRI1s and G_ENDDL. */
function modelOf(vertices: readonly Vec3[]): Uint8Array {
    const head = new Uint8Array(O['ModelAsset.vertices']);
    const verts = new Uint8Array(vertices.length * SIZES.Vtx);
    const vv = new DataView(verts.buffer);
    vertices.forEach(([x, y, z], i) => {
        vv.setInt16(i * SIZES.Vtx, x);
        vv.setInt16(i * SIZES.Vtx + 2, y);
        vv.setInt16(i * SIZES.Vtx + 4, z);
    });
    const dl = new Uint8Array(8 * (2 + vertices.length / 3));
    const dv = new DataView(dl.buffer);
    dv.setUint32(0, ((0x01 << 24) | (vertices.length << 12) | (vertices.length * 2)) >>> 0);
    dv.setUint32(4, 0x01000000);
    for (let t = 0; t < vertices.length / 3; t++) dv.setUint32(8 + t * 8, ((0x05 << 24) | ((t * 3 * 2) << 16) | ((t * 3 + 1) * 2) << 8 | ((t * 3 + 2) * 2)) >>> 0);
    dv.setUint32(dl.length - 8, 0xdf000000);
    new DataView(head.buffer).setInt32(O['ModelAsset.displayList'], head.length + verts.length);
    return concat([head, verts, dl]);
}

/* a 100-unit triangle at y 0, facing up, and one with no plan area */
const SHEET: Vec3[] = [
    [0, 0, 0],
    [0, 0, 100],
    [100, 0, 0],
];
const EDGE_ON: Vec3[] = [
    [0, 0, 0],
    [100, 0, 0],
    [0, 100, 0],
];

/* ---------- the records ---------- */

describe('object and zone records (level_spawnObjects, zone_loadObjects)', () => {
    it('reads every field of an object record', () => {
        const o: ObjectSpawn = { pos: [-1, 2, -3], rot: [4, -5, 6], scale: [1.5, 2, 0.5], displayList: 2, modelId: 7, cullRadiusXZ: 900, flags: 0x41, inactive: 1, id: 0xf4, material: 0x8000000e };
        expect(readObjectSpawns(concat([objectBytes(OBJECT), objectBytes(o)]))).toEqual([OBJECT, o]);
    });

    it('reads every field of a zone record', () => {
        const z: TriggerZone = { pos: [-1, 2, -3], size: [4, 5, 6], pitchDeg: 1.5, yawDeg: 245.25, inactive: 1, kind: 0x06, flags: 0x0a, subTypeData: 9 };
        expect(readTriggerZones(zoneBytes(z))).toEqual([z]);
    });

    it('passes over the zeros the packer pads a file with, and refuses anything else after the records', () => {
        expect(readObjectSpawns(concat([objectBytes(OBJECT), new Uint8Array(12)]))).toHaveLength(1);
        expect(readTriggerZones(concat([zoneBytes(ZONE), new Uint8Array(15)]))).toHaveLength(1);
        expect(readTriggerZones(new Uint8Array(0))).toEqual([]);
        expect(() => readObjectSpawns(concat([objectBytes(OBJECT), new Uint8Array([0, 0, 1])]))).toThrow(/objects: 3 bytes after 1 68-byte records aren't padding/);
        expect(() => readTriggerZones(concat([zoneBytes(ZONE), new Uint8Array(16)]))).toThrow(/zones: 16 bytes after 1 52-byte records/);
    });
});

/* ---------- water props ---------- */

const outlines = (w: readonly WaterSurface[]) => w.map(s => (s.source === 'prop' ? s.outline : s.zone));

describe('water props (collision_findPropsInBox, gSurfSetB)', () => {
    const models = [modelOf([...SHEET, ...EDGE_ON])];

    it.each([
        ['status 0x40', { flags: 0x40 }, 1],
        ['status 0x60', { flags: 0x60 }, 1],
        ['status 0x51, drawn', { flags: 0x51 }, 1],
        ['status 0x50, not drawn: still water to the probe', { flags: 0x50 }, 1],
        ['status 0x20, no collision', { flags: 0x20 }, 0],
        ['status 0x11, a solid object', { flags: 0x11 }, 0],
        ['an inactive water object, which a script turns on', { inactive: 1 }, 0],
        ['inactive 2', { inactive: 2 }, 0],
    ])('%s', (_, change, count) => {
        expect(propWater([{ ...OBJECT, ...change }], 'ungrouped', models)).toHaveLength(count);
    });

    it('places each triangle, scaled then moved, and leaves out those with no plan area', () => {
        const water = propWater([{ ...OBJECT, pos: [1000, -50, 2000], scale: [2, 3, 0.5] }], 'ungrouped', models);
        expect(water.map(w => w.source)).toEqual(['prop']);
        expect(outlines(water)).toEqual([
            [
                [1000, -50, 2000],
                [1000, -50, 2050],
                [1200, -50, 2000],
            ],
        ]);
    });

    it('takes level model 1 or 2 by its id, and passes over a grouped object with no display list, whose status is the defaults table', () => {
        const two = [null, models[0] ?? null];
        expect(propWater([{ ...OBJECT, displayList: 2, modelId: 1 }], 'grouped', two)).toHaveLength(1);
        expect(propWater([{ ...OBJECT, displayList: 0 }], 'grouped', models)).toEqual([]);
    });

    it('refuses water it cannot place: an object model, another display list, a turn, a missing model, past its cull radius', () => {
        expect(() => propWater([{ ...OBJECT, displayList: 0 }], 'ungrouped', models)).toThrow(/ungrouped object 0: water with display list 0, not a level model/);
        expect(() => propWater([{ ...OBJECT, displayList: 3 }], 'ungrouped', models)).toThrow(/display list 3/);
        for (const rot of [[1, 0, 0], [0, 1, 0], [0, 0, -1]] as const) expect(() => propWater([{ ...OBJECT, rot }], 'ungrouped', models)).toThrow(/water turned by/);
        expect(() => propWater([OBJECT, { ...OBJECT, modelId: 1 }], 'ungrouped', models)).toThrow(/ungrouped object 1: water with level model 1, which the level doesn't have/);
        expect(() => propWater([{ ...OBJECT, cullRadiusXZ: 100 }], 'ungrouped', models)).toThrow(/reaches 100 from its place, past its cull radius 100/);
        expect(propWater([{ ...OBJECT, cullRadiusXZ: 101 }], 'ungrouped', models)).toHaveLength(1);
        expect(() => propWater([{ ...OBJECT, scale: [2, 1, 2], cullRadiusXZ: 150 }], 'ungrouped', models)).toThrow(/reaches 200/);
    });
});

/* ---------- water zones ---------- */

const BOX = (C.ZONE_TYPE_CHAR_FLAGS << 2) | C.ZONE_AREA_BOX;
const SPHERE = (C.ZONE_TYPE_CHAR_FLAGS << 2) | C.ZONE_AREA_SPHERE;
/* a point of ZONE's frame offset from its place */
const near = (dx: number, dy: number, dz: number): Vec3 => [ZONE.pos[0] + dx, ZONE.pos[1] + dy, ZONE.pos[2] + dz];

describe('water zones (zone_updateActor, zone_isOutside)', () => {
    it.each([
        ['a water zone', {}, 1],
        ['another char-flags zone (subTypeData 3)', { subTypeData: 3 }, 0],
        ['a camera zone with subTypeData 2', { kind: 0 }, 0],
        ['inactive', { inactive: 1 }, 0],
        ['inactive 2, which zone_isOutside lets through', { inactive: 2 }, 1],
        ['flag 4, which no actor test reaches', { flags: 4 }, 0],
        ['flags 8 and 2 (always tested)', { flags: 0x0a }, 1],
        ['flag 1 (only near the ground)', { flags: 1 }, 1],
    ])('%s', (_, change, count) => {
        expect(zoneWater([{ ...ZONE, ...change }])).toHaveLength(count);
    });

    it('holds the surface at the top of the shape', () => {
        expect(zoneWater([ZONE])).toEqual([{ source: 'zone', zone: ZONE, surface: -100 }]);
    });

    it('refuses water in a gate, which holds Conker only as he crosses it', () => {
        expect(() => zoneWater([{ ...ZONE, kind: (C.ZONE_TYPE_CHAR_FLAGS << 2) | C.ZONE_AREA_GATE }])).toThrow(/water in a gate/);
    });
});

describe('whether a zone holds a point (zone_isOutside)', () => {
    it.each<[string, Partial<TriggerZone>, Vec3, boolean]>([
        ['an upright cylinder: inside', {}, near(0, 200, 0), true],
        ['an upright cylinder: by its rim', {}, near(299, 200, 0), true],
        ['an upright cylinder: past its rim', {}, near(0, 200, 301), false],
        ['an upright cylinder: on its base (dy > 0)', {}, near(0, 0, 0), false],
        ['an upright cylinder: at its top (dy < ySize)', {}, near(0, 400, 0), false],
        ['an upright cylinder: under its top', {}, near(0, 399, 0), true],
        /* the game keeps dy in an s16: 0.5 over the base is 0, on it */
        ['an upright cylinder: under a unit over its base, truncated to 0', {}, near(0, 0.5, 0), false],
        /* the cylinder pitched 30°: its axis leans toward +z, so a point 441 along z and 184 up lies 290 off the axis and 380 up it */
        ['an upright cylinder misses a point the pitched one holds', {}, near(0, 184, 441), false],
        ['a pitched cylinder', { pitchDeg: 30 }, near(0, 184, 441), true],
        ['a pitched cylinder misses a point the upright one holds', { pitchDeg: 30 }, near(0, 390, 250), false],
        ['a negative pitch turns nothing (zone_isOutside tests > 0.01)', { pitchDeg: -30 }, near(0, 390, 250), true],
        /* yaw 90 then pitch 30: the lean turns from +z to +x */
        ['pitch and yaw together: the lean turned to x', { pitchDeg: 30, yawDeg: 90 }, near(441, 184, 0), true],
        ['pitch and yaw together: not along z', { pitchDeg: 30, yawDeg: 90 }, near(0, 184, 441), false],
        ['a sphere holds a point under its centre', { kind: SPHERE }, near(0, -250, 0), true],
        ['a sphere misses a corner its cylinder would hold', { kind: SPHERE }, near(0, 250, 250), false],
        ['a box: inside', { kind: BOX }, near(290, 200, 190), true],
        ['a box: past its z half extent', { kind: BOX }, near(0, 200, 210), false],
        ['a box: on its base', { kind: BOX }, near(0, 0, 0), false],
        /* pitched 30°, the box leans toward +z: a point 441 along z and 184 up is 290 along it and 380 up it */
        ['an upright box misses a point the pitched one holds', { kind: BOX, size: [300, 400, 300] }, near(0, 184, 441), false],
        ['a pitched box', { kind: BOX, size: [300, 400, 300], pitchDeg: 30 }, near(0, 184, 441), true],
        ['a box turned 90°: its x extent along z', { kind: BOX, yawDeg: 90 }, near(0, 200, 250), true],
        ['a box turned 90°: its z extent along x', { kind: BOX, yawDeg: 90 }, near(250, 200, 0), false],
        /* x' = dx cos − dz sin, z' = dz cos + dx sin: at 30° the point (100, 230) has z' 249, past 200; at −30° z' is 149 */
        ['a box turned 30°', { kind: BOX, yawDeg: 30 }, near(100, 200, 230), false],
        /* x' at 30°: 300 cos 30 + 100 sin 30 = 310, past 300 (with the sign the other way it'd be 210) */
        ['a box turned 30°: past its x half extent', { kind: BOX, yawDeg: 30 }, near(300, 200, -100), false],
                ['a box turned −30° (no threshold for a box)', { kind: BOX, yawDeg: -30 }, near(100, 200, 230), true],
    ])('%s', (_, change, at, holds) => {
        expect(zoneHolds({ ...ZONE, ...change }, at)).toBe(holds);
    });
});

/* ---------- the water height (under-water.ts) ---------- */

const tri = (y: number, material: number | null = 0, size = 1000): ConkerTriangle => ({
    corners: [
        [0, y, 0],
        [0, y, size],
        [size, y, 0],
    ],
    material,
});
const ceiling = (y: number, material: number | null = 0): ConkerTriangle => {
    const [a, b, c] = tri(y, material).corners;
    return { corners: [a, c, b], material };
};
const prop = (y: number): WaterSurface => ({ source: 'prop', outline: tri(y).corners });
/* a box over [x, z] from base to surface */
const zone = (base: number, surface: number, [x, z] = [100, 100]): WaterSurface => ({
    source: 'zone',
    zone: { ...ZONE, kind: BOX, pos: [x, base, z], size: [50, surface - base, 50] },
    surface,
});
const AT: Vec3 = [100, 0, 100];

describe('the water height the floor probe gives (collision_findFloorCore)', () => {
    it.each<[string, number | null, ConkerTriangle[], WaterSurface[], number | null]>([
        ['nothing', 0, [], [], null],
        ['a water prop over the floor', 0, [], [prop(50)], 50],
        ['the highest of two props', 0, [], [prop(50), prop(80)], 80],
        ['a prop under the floor: the height is still the prop, under Conker', 0, [], [prop(-50)], -50],
        ['a prop over the nearest ceiling is shut out', 0, [ceiling(40)], [prop(50)], null],
        ['a prop under the nearest ceiling', 0, [ceiling(60)], [prop(50)], 50],
        ['a prop at the nearest ceiling is shut out', 0, [ceiling(50)], [prop(50)], null],
        ['a face down at the point itself is not over it', 0, [ceiling(0)], [prop(50)], 50],
        ['a type 8 ceiling: under water', 0, [ceiling(60, 8)], [], 10000],
        ['type 8 under other bits (0x28)', 0, [ceiling(60, 0x28)], [], 10000],
        ['a type 8 ceiling over a nearer plain one does nothing', 0, [ceiling(60), ceiling(90, 8)], [], null],
        ['a hidden ceiling (no material) is not water', 0, [ceiling(60, null)], [], null],
        ['a type 8 floor holds the water at itself', 8, [], [], 0],
        ['type 0x18, which shares 8 in its low four bits, is not water', 0x18, [], [], null],
        ['a type 8 floor under a prop takes the prop', 8, [], [prop(-50)], -50],
        ['a zone holding the point', 0, [], [zone(-100, 70)], 70],
        ['a zone over the prop', 0, [], [prop(50), zone(-100, 70)], 70],
        ['a prop over the zone', 0, [], [prop(90), zone(-100, 70)], 90],
        ['a zone whose base is over the point', 0, [], [zone(0, 70)], null],
        ['a zone whose top is under the point', 0, [], [zone(-100, 0)], null],
        ['a zone off to the side', 0, [], [zone(-100, 70, [600, 600])], null],
        ['the last zone holding the point wins, though lower (zone_updateActor)', 0, [], [zone(-100, 90), zone(-100, 70)], 70],
        ['a zone that misses the point does not undo one that holds it', 0, [], [zone(-100, 90), zone(-100, 70, [600, 600])], 90],
        ['a zone through a ceiling: zones see none', 0, [ceiling(20)], [zone(-100, 70)], 70],
    ])('%s', (_, floor, ceilings, water, height) => {
        expect(waterHeightAt(AT, floor, ceilings, water)).toBe(height);
    });

    it('reads a triangle at a point inside it, on its edge, and not past it', () => {
        const slope: [Vec3, Vec3, Vec3] = [
            [0, 0, 0],
            [0, 100, 100],
            [100, 0, 0],
        ];
        expect(heightAt(slope, 25, 50)).toBeCloseTo(50, 9);
        expect(heightAt(slope, 0, 100)).toBeCloseTo(100, 9);
        expect(heightAt(slope, 60, 60)).toBeNull();
        expect(heightAt(slope, -1, 10)).toBeNull();
        expect(heightAt([[0, 0, 0], [0, 50, 0], [10, 0, 0]], 1, 0)).toBeNull();
    });
});

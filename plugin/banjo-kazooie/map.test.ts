import fs from 'node:fs';
import zlib from 'node:zlib';
import { isValidAssetOutput, LocationMetaSchema, selectMapLayer, worldToMapPoint, type AssetOutput, type MapLandmark } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { flatLayers, shadedHeights } from '../shaded-drawing.testing.js';
import { projectionFor, svgAt } from '../topdown.js';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { assetReader, unzipAsset, US_ASSETS, type AssetSegment } from './asset-table.js';
import { bkExtractor } from './assets.js';
import { readModelBounds, readModelCollision, surfaceKind, surfaceOf, type BkSurface, type Vec3 } from './collision.js';
import { mapReader, type BkMap } from './map-reader.js';
import { mapToLocation } from './map.js';
import { cubeGrid, inCubeGrid, MAP_MODELS } from './map-models.js';
import { BK_LOCATIONS, NOTE_LEVELS } from './maps.js';
import { PLACE_HOLDINGS } from './collectible-places.js';
import { HONEYCOMBS, JIGGIES } from './collectibles.js';
import { GIVEN } from './given.js';
import { BK_WARPS } from './warps.js';
import { placeVertex, propSurfaces } from './props.js';
import { CAULDRON_PAIRS } from './progress.js';
import { EXIT_ACTORS, readSetup, SETUP_ASSET_BASE, type BkExit, type BkModelProp } from './setup.js';

/* ---------- hand-made bytes ---------- */

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

const concat = (parts: readonly Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
};

const s32s = (...ws: number[]) => {
    const out = new Uint8Array(ws.length * 4);
    ws.forEach((w, i) => new DataView(out.buffer).setInt32(i * 4, w));
    return out;
};

/** A compressed asset as the game stores it: 0x11 0x72, the unpacked size (BE), raw DEFLATE. */
const zipped = (bytes: Uint8Array) => {
    const head = new Uint8Array(6);
    new DataView(head.buffer).setUint16(0, 0x1172);
    new DataView(head.buffer).setUint32(2, bytes.length);
    return concat([head, new Uint8Array(zlib.deflateRawSync(bytes))]);
};

/** An assets segment: the count, the table (offset, flags) with one entry past the last asset, the data. */
function segmentBytes(assets: ReadonlyArray<{ bytes: Uint8Array; flags?: number }>): Uint8Array {
    const count = assets.length + 1;
    const table = new Uint8Array(SIZES.AssetROMHead + count * SIZES.AssetFileMeta);
    const v = new DataView(table.buffer);
    v.setUint32(O['AssetROMHead.count'], count);
    let offset = 0;
    for (let i = 0; i < count; i++) {
        const at = SIZES.AssetROMHead + i * SIZES.AssetFileMeta;
        v.setUint32(at + O['AssetFileMeta.offset'], offset);
        v.setUint16(at + O['AssetFileMeta.compFlag'], assets[i]?.flags ?? 0);
        offset += assets[i]?.bytes.length ?? 0;
    }
    return concat([table, ...assets.map(a => a.bytes)]);
}

/**
 * A z64 ROM with this game code: the header, then an assets segment where the US 1.0 ROM has
 * it; padded to the US segment's end when `full`, so the extractor can read it there.
 */
function romWith(segment: Uint8Array, code = 'NBKE', version = 0, full = false): { rom: Uint8Array; segment: AssetSegment } {
    const head = new Uint8Array(US_ASSETS.start);
    new DataView(head.buffer).setUint32(0, 0x80371240);
    head.set([...code].map(c => c.charCodeAt(0)), 0x3b);
    head[0x3f] = version;
    const rom = new Uint8Array(full ? US_ASSETS.start + US_ASSETS.size : US_ASSETS.start + segment.length);
    rom.set(concat([head, segment]));
    return { rom, segment: { start: US_ASSETS.start, size: segment.length } };
}

interface TriSpec {
    v: [number, number, number];
    flags?: number;
}

/** A BKModelBin: the header, its vertex list, then a collision list whose cells name these runs of triangles. */
function modelBytes(vertices: readonly Vec3[], cells: ReadonlyArray<readonly TriSpec[]>): Uint8Array {
    const vtx = SIZES.BKModelBin;
    const list = vtx + SIZES.BKVertexList + vertices.length * SIZES.Vtx;
    const cellsAt = list + O['BKCollisionList.data'];
    const tris = cells.flat();
    const trisAt = cellsAt + cells.length * SIZES.BKCollisionGeometry;
    const out = new Uint8Array(trisAt + tris.length * SIZES.BKCollisionTriangle);
    const v = new DataView(out.buffer);
    v.setInt32(O['BKModelBin.vtx_list_offset'], vtx);
    v.setInt32(O['BKModelBin.collision_list_offset'], list);
    v.setInt16(vtx + O['BKVertexList.count'], vertices.length);
    vertices.forEach(([x, y, z], i) => {
        const at = vtx + O['BKVertexList.vertices'] + i * SIZES.Vtx + O['Vtx_t.ob'];
        v.setInt16(at, x);
        v.setInt16(at + 2, y);
        v.setInt16(at + 4, z);
    });
    v.setInt16(list + O['BKCollisionList.geo_count'], cells.length);
    v.setInt16(list + O['BKCollisionList.tri_count'], tris.length);
    let first = 0;
    cells.forEach((cell, i) => {
        const at = cellsAt + i * SIZES.BKCollisionGeometry;
        v.setInt16(at + O['BKCollisionGeometry.start_tri_index'], first);
        v.setInt16(at + O['BKCollisionGeometry.tri_count'], cell.length);
        first += cell.length;
    });
    tris.forEach((t, i) => {
        const at = trisAt + i * SIZES.BKCollisionTriangle;
        t.v.forEach((index, k) => v.setInt16(at + O['BKCollisionTriangle.unk0'] + k * 2, index));
        v.setUint32(at + O['BKCollisionTriangle.flags'], t.flags ?? 0);
    });
    return out;
}

/* a ground square at y 0 from (0, 0) to (1000, 1000), wound to face up, a raised floor and an upright */
const VERTICES: Vec3[] = [
    [0, 0, 0],
    [0, 0, 1000],
    [1000, 0, 0],
    [1000, 0, 1000],
    [0, 200, 0],
    [0, 200, 300],
    [300, 200, 0],
    [0, 300, 0],
];
const UP_A: [number, number, number] = [0, 1, 2];
const UP_B: [number, number, number] = [1, 3, 2];
const RAISED: [number, number, number] = [4, 5, 6];
const UPRIGHT: [number, number, number] = [0, 2, 7];
const DOWN: [number, number, number] = [0, 2, 1];

const WATER_FLAG = 0x20000;
const TWO_SIDED = 0x10000;
const PLAYER_PASSES = 0x400000;

/** A node prop: position, the category in bits 1–6 of the u16 at +6 (under a 9-bit radius), the actor. */
function nodeBytes(category: number, actor: number, xyz: Vec3, radius = 0x1ff): Uint8Array {
    const out = new Uint8Array(SIZES.NodeProp);
    const v = new DataView(out.buffer);
    xyz.forEach((c, i) => v.setInt16(O['NodeProp.position'] + i * 2, c));
    v.setUint16(6, (radius << 7) | (category << 1) | 1);
    v.setUint16(O['NodeProp.actorId'], actor);
    return out;
}

/**
 * A category-3 node: warp `warp` at xyz with this radius, for marker bit `marker` (Banjo's is 0),
 * bit0 clear unless `parked` (the game then puts it past the nodes it tests).
 */
function warpBytes(warp: number, xyz: Vec3, radius: number, opts: { marker?: number; parked?: boolean } = {}): Uint8Array {
    const out = nodeBytes(3, warp, xyz, radius);
    const v = new DataView(out.buffer);
    v.setUint16(6, (radius << 7) | (3 << 1) | (opts.parked ? 1 : 0));
    v.setUint8(O['NodeProp.markerId'], opts.marker ?? 0);
    return out;
}

const bytes = (...parts: ReadonlyArray<number | Uint8Array>) => concat(parts.map(p => (typeof p === 'number' ? new Uint8Array([p]) : p)));

const EXIT_CATEGORY = 6;
/** The cubes section with one cell (bounds 0..0) holding `cell`, then the end. */
const oneCell = (...cell: ReadonlyArray<number | Uint8Array>) => bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), ...cell, 1, 0);
/** A cell's props: these node props, and no other props. */
const props = (...nodes: Uint8Array[]) => bytes(3, 0x0a, nodes.length, 0x0b, ...nodes, 0x08, 0, 0x09);

const SM_SETUP = oneCell(props(nodeBytes(EXIT_CATEGORY, C.ACTOR_1CD_UNKNOWN, [100, 0, 900]), nodeBytes(EXIT_CATEGORY, C.ACTOR_1_UNKNOWN, [500, 20, 400])));

/** A ROM whose Spiral Mountain is the test model (opaque) and a translucent one, every other asset empty. */
function syntheticRom(
    opts: { opaque?: Uint8Array; xlu?: Uint8Array; setup?: Uint8Array; full?: boolean; extra?: ReadonlyArray<[number, Uint8Array]> } = {},
): { rom: Uint8Array; segment: AssetSegment } {
    const opaque = opts.opaque ?? modelBytes(VERTICES, [[{ v: UP_A }, { v: UP_B }]]);
    const xlu = opts.xlu ?? modelBytes(VERTICES, [[{ v: RAISED, flags: WATER_FLAG }]]);
    const assets = new Map<number, { bytes: Uint8Array; flags?: number }>([
        [C.ASSET_14CF_MODEL_SM_SPIRAL_MOUNTAIN_OPA, { bytes: zipped(opaque), flags: 1 }],
        [C.ASSET_14D0_MODEL_SM_SPIRAL_MOUNTAIN_XLU, { bytes: xlu }],
        [SETUP_ASSET_BASE + C.MAP_1_SM_SPIRAL_MOUNTAIN, { bytes: opts.setup ?? SM_SETUP }],
        /* a map with no translucent model */
        [C.ASSET_1473_MODEL_TTC_SHARKFOOD_ISLAND_OPA, { bytes: modelBytes(VERTICES, [[{ v: UP_A }]]) }],
        [SETUP_ASSET_BASE + C.MAP_8F_TTC_SHARKFOOD_ISLAND, { bytes: oneCell(props()) }],
        ...(opts.extra ?? []).map(([id, b]): [number, { bytes: Uint8Array }] => [id, { bytes: b }]),
    ]);
    const last = Math.max(...assets.keys());
    return romWith(segmentBytes(Array.from({ length: last + 1 }, (_, i) => assets.get(i) ?? { bytes: new Uint8Array() })), 'NBKE', 0, opts.full);
}

/* ---------- the readers ---------- */

describe('the assets segment (assetcache_get)', () => {
    it('reads asset i from entry i to i + 1, unpacking a compressed one', () => {
        const { rom, segment } = romWith(segmentBytes([{ bytes: new Uint8Array([1, 2]) }, { bytes: zipped(new Uint8Array([7, 8, 9])), flags: 1 }]));
        const asset = assetReader(rom, segment);
        expect([...asset(0)]).toEqual([1, 2]);
        expect([...asset(1)]).toEqual([7, 8, 9]);
    });

    it('refuses an empty asset, one past the table, and a segment past the ROM', () => {
        const { rom, segment } = romWith(segmentBytes([{ bytes: new Uint8Array() }, { bytes: new Uint8Array([1]) }]));
        const asset = assetReader(rom, segment);
        expect(() => asset(0)).toThrow(/asset 0 is empty/);
        expect(() => asset(2)).toThrow(/no asset 2 \(the table has 2\)/);
        expect(() => assetReader(rom, { ...segment, size: segment.size + 1 })).toThrow(/ends at \d+, past the ROM/);
    });

    it('refuses a table with no asset in it: the segment is elsewhere', () => {
        expect(() => assetReader(...romArgs(segmentBytes([])))).toThrow(/an asset table of 1 entries/);
        expect(() => assetReader(...romArgs(new Uint8Array(SIZES.AssetROMHead)))).toThrow(/an asset table of 0 entries/);
    });

    it('refuses a table going backwards, an unknown flag, and assets or a table past the segment', () => {
        const backwards = segmentBytes([{ bytes: new Uint8Array([1]) }, { bytes: new Uint8Array([2]) }]);
        new DataView(backwards.buffer).setUint32(SIZES.AssetROMHead + SIZES.AssetFileMeta + O['AssetFileMeta.offset'], 5);
        expect(() => assetReader(...romArgs(backwards))).toThrow(/asset 2 starts at 2, before asset 1/);
        expect(() => assetReader(...romArgs(segmentBytes([{ bytes: new Uint8Array([1]), flags: 2 }])))).toThrow(/asset 0 has flags 2/);
        const short = segmentBytes([{ bytes: new Uint8Array([1, 2, 3]) }]);
        expect(() => assetReader(...romArgs(short, short.length - 1))).toThrow(/the assets run past their segment/);
        expect(() => assetReader(...romArgs(short, SIZES.AssetROMHead))).toThrow(/an asset table of 2 entries runs past/);
    });

    it('unpacks a compressed asset, and refuses one without the magic or with another size', () => {
        expect([...unzipAsset(zipped(new Uint8Array([4, 5, 6])), 'it')]).toEqual([4, 5, 6]);
        const wrong = zipped(new Uint8Array([4, 5, 6]));
        wrong[5] = 4;
        expect(() => unzipAsset(wrong, 'it')).toThrow(/it unpacks to 3 bytes, its header says 4/);
        const magic = zipped(new Uint8Array([4]));
        magic[1] = 0x73;
        expect(() => unzipAsset(magic, 'it')).toThrow(/doesn't start with the compression magic/);
        expect(() => unzipAsset(new Uint8Array(3), 'it')).toThrow(/too short/);
    });
});

/** A ROM around a segment, its size cut to `size` when given. */
function romArgs(segment: Uint8Array, size?: number): [Uint8Array, AssetSegment] {
    const { rom, segment: s } = romWith(segment);
    return [rom, { ...s, size: size ?? s.size }];
}

describe('map models (mapModel.c collision)', () => {
    it.each([
        ['wound to face up', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], 0, 'floor'],
        ['the same, with a water bit', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], WATER_FLAG, 'water'],
        ['wound the other way', [[0, 0, 0], [1, 0, 0], [0, 0, 1]], 0, 'ceiling'],
        ['wound the other way, two-sided', [[0, 0, 0], [1, 0, 0], [0, 0, 1]], TWO_SIDED, 'floor'],
        ['upright', [[0, 0, 0], [1, 0, 0], [0, 1, 0]], 0, 'wall'],
        /* ny = 1/hypot(1, 2.1) ≈ 0.43, just under the 0.432 floor normal */
        ['just too steep to stand on', [[0, 0, 0], [0, 0, 10], [10, 21, 0]], 0, 'wall'],
        /* ny = 1/hypot(1, 2.08) ≈ 0.433 */
        ['just shallow enough to stand on', [[0, 0, 0], [0, 0, 100], [100, 208, 0]], 0, 'floor'],
        ['with no area', [[0, 0, 0], [1, 1, 1], [2, 2, 2]], 0, null],
        ['facing up with water bit 0x40000', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], 0x40000, 'water'],
        ['facing up with water bit 0x80000', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], 0x80000, 'water'],
        ['facing up with water bit 0x100000', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], 0x100000, 'water'],
        ['facing up with 0x200000, outside the water bits', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], 0x200000, 'floor'],
        /* Banjo's wall and ceiling queries pass through water: nothing to draw */
        ['upright water', [[0, 0, 0], [1, 0, 0], [0, 1, 0]], WATER_FLAG, null],
        ['water facing down', [[0, 0, 0], [1, 0, 0], [0, 0, 1]], WATER_FLAG, null],
        ['water facing down, two-sided', [[0, 0, 0], [1, 0, 0], [0, 0, 1]], WATER_FLAG | TWO_SIDED, 'water'],
        /* ny ≈ −0.43, just short of a ceiling */
        ['just too steep to be a ceiling', [[0, 0, 0], [10, 21, 0], [0, 0, 10]], 0, 'wall'],
    ])('calls a triangle %s a %s', (_, corners, flags, kind) => {
        const t: readonly [Vec3, Vec3, Vec3] = [
            [corners[0]?.[0] ?? 0, corners[0]?.[1] ?? 0, corners[0]?.[2] ?? 0],
            [corners[1]?.[0] ?? 0, corners[1]?.[1] ?? 0, corners[1]?.[2] ?? 0],
            [corners[2]?.[0] ?? 0, corners[2]?.[1] ?? 0, corners[2]?.[2] ?? 0],
        ];
        expect(surfaceKind(t, flags)).toBe(kind);
    });

    it("reads each triangle once though cells repeat it, and leaves out what the player passes through", () => {
        const model = modelBytes(VERTICES, [
            [{ v: UP_A }, { v: UPRIGHT }],
            [{ v: UP_A }, { v: UP_B, flags: PLAYER_PASSES }, { v: DOWN }, { v: RAISED, flags: WATER_FLAG }],
        ]);
        expect(readModelCollision(model)?.map(s => [s.kind, s.corners[0]])).toEqual([
            ['floor', VERTICES[0]],
            ['wall', VERTICES[0]],
            ['ceiling', VERTICES[0]],
            ['water', VERTICES[4]],
        ]);
    });

    it('HEIGHTS-08: winds a two-sided wall to lean back, and leaves a one-sided overhang as it is', () => {
        /* a normal's y of about 0.37, up or down by the winding */
        const back: BkSurface['corners'] = [[0, 0, 0], [0, 0, 100], [40, 100, 0]];
        const over: BkSurface['corners'] = [back[0], back[2], back[1]];
        for (const t of [back, over]) expect(surfaceOf(t, TWO_SIDED)).toEqual([{ kind: 'wall', corners: back }]);
        expect(surfaceOf(over, 0)).toEqual([{ kind: 'wall', corners: over }]);
    });

    it('keeps two triangles on the same corners with other flags', () => {
        const model = modelBytes(VERTICES, [[{ v: UP_A }, { v: UP_A, flags: WATER_FLAG }]]);
        expect(readModelCollision(model)?.map(s => s.kind)).toEqual(['floor', 'water']);
    });

    it('reads a model with no collision list as none', () => {
        const model = modelBytes(VERTICES, [[{ v: UP_A }]]);
        new DataView(model.buffer).setInt32(O['BKModelBin.collision_list_offset'], 0);
        expect(readModelCollision(model)).toBeNull();
    });

    it('refuses a vertex past the list, a cell naming triangles past the list, and lists past the model', () => {
        expect(() => readModelCollision(modelBytes(VERTICES, [[{ v: [0, 1, 8] }]]))).toThrow(/vertex 8 of 8/);
        const cell = modelBytes(VERTICES, [[{ v: UP_A }]]);
        const list = new DataView(cell.buffer).getInt32(O['BKModelBin.collision_list_offset']);
        new DataView(cell.buffer).setInt16(list + O['BKCollisionList.data'] + O['BKCollisionGeometry.tri_count'], 2);
        expect(() => readModelCollision(cell)).toThrow(/collision cell 0 names triangles 0\.\.2 of 1/);
        const cut = modelBytes(VERTICES, [[{ v: UP_A }]]);
        expect(() => readModelCollision(cut.subarray(0, cut.length - 1))).toThrow(/triangles \(12 bytes at \d+\) runs past the model/);
        expect(() => readModelCollision(new Uint8Array(8))).toThrow(/header/);
    });

    it("reads a model's bounds from its vertex list's corners", () => {
        const model = modelBytes(VERTICES, [[{ v: UP_A }]]);
        const v = new DataView(model.buffer);
        const vtx = v.getInt32(O['BKModelBin.vtx_list_offset']);
        [-1500, 20, 3, 4000, -5, 600].forEach((c, i) => v.setInt16(vtx + (i < 3 ? O['BKVertexList.minCoord'] : O['BKVertexList.maxCoord']) + (i % 3) * 2, c));
        expect(readModelBounds(model)).toEqual({ min: [-1500, 20, 3], max: [4000, -5, 600] });
        expect(() => readModelBounds(model.subarray(0, vtx + 4))).toThrow(/vertex list/);
    });
});

/* mapModel_getCubeBounds: coords_scale's C division, a negative coordinate one cube further down, then the map's offsets */
describe('the cube grid', () => {
    const models = { opa: 0, xlu: null, cubeMinOffset: [1, -2, 0], cubeMaxOffset: [-1, 0, 3] } as const;
    it.each([
        [[0, 999, 1000], [1999, -1, -1000], [1, -2, 1], [0, -1, 1]],
        [[-1, -999, -1001], [0, 2000, 1], [0, -3, -2], [-1, 2, 3]],
        /* -1000 / 1000 is -1 in C, and coords_scale steps every negative one further: -2, as at -2000 */
        [[-1000, -2000, -1999], [1000, 0, 999], [-1, -5, -2], [0, 0, 3]],
    ])('turns model bounds %j..%j into cells %j..%j', (min, max, cellMin, cellMax) => {
        const corner = (c: number[]): Vec3 => [c[0] ?? NaN, c[1] ?? NaN, c[2] ?? NaN];
        expect(cubeGrid(models, { min: corner(min), max: corner(max) })).toEqual({ min: cellMin, max: cellMax });
    });

    it.each([
        [[0, 0, 0], true],
        [[2, 3, 4], true],
        [[-1, 0, 0], false],
        [[0, -1, 0], false],
        [[0, 0, -1], false],
        [[3, 0, 0], false],
        [[0, 4, 0], false],
        [[0, 0, 5], false],
    ] as const)('has cell %j in the grid 0,0,0..2,3,4: %s', (cell, inside) => {
        expect(inCubeGrid({ min: [0, 0, 0], max: [2, 3, 4] }, cell)).toBe(inside);
    });
});

describe('setup files (gsworld_load, the cube code)', () => {
    it('finds exits by category and actor, in file order, across cells and their skipped records', () => {
        const setup = bytes(
            1,
            1,
            /* four cells: 1 in x, 2 in y, 2 in z */
            s32s(0, 0, 0, 0, 1, 1),
            /* cell 0: a 6-word record, a 3-word record, props with no node list and two props */
            0,
            s32s(1, 2, 3, 4, 5, 6),
            2,
            s32s(1, 2, 3),
            3,
            0x08,
            2,
            0x09,
            new Uint8Array(2 * SIZES.Prop),
            1,
            /* cell 1: other nodes: an exit, another category with an exit's actor, and a node of another actor */
            3,
            0x06,
            3,
            0x07,
            nodeBytes(EXIT_CATEGORY, C.ACTOR_15_UNKNOWN, [-5, 6, -7]),
            nodeBytes(EXIT_CATEGORY + 1, C.ACTOR_1_UNKNOWN, [1, 1, 1]),
            nodeBytes(EXIT_CATEGORY, C.ACTOR_2_UNKNOWN + 0x40, [2, 2, 2]),
            1,
            /* cell 2: empty; cell 3: an exit */
            1,
            props(nodeBytes(EXIT_CATEGORY, C.ACTOR_1_UNKNOWN, [8, 9, 10])),
            1,
            0,
        );
        /* the other-node list's exit at z -7 is read at -8: bit0 set and an even scale clear z's low 2 bits (below) */
        expect(readSetup(setup).exits).toEqual([
            { exit: 3, x: -5, y: 6, z: -8 },
            { exit: 1, x: 8, y: 9, z: 10 },
        ]);
        /* every category-6 node in file order, exits or not; the other category's node is left out */
        expect(readSetup(setup).actors).toEqual([
            { actorId: C.ACTOR_15_UNKNOWN, selector: 0x1ff, x: -5, y: 6, z: -8, cell: [0, 0, 1] },
            { actorId: C.ACTOR_2_UNKNOWN + 0x40, selector: 0x1ff, x: 2, y: 2, z: 0, cell: [0, 0, 1] },
            { actorId: C.ACTOR_1_UNKNOWN, selector: 0x1ff, x: 8, y: 9, z: 10, cell: [0, 1, 1] },
        ]);
        /* cell 0's two zeroed props are sprites */
        expect(readSetup(setup).modelProps).toEqual([]);
    });

    /* nodeprop_getExitActorId (gccube.c), case by case: exit, actor */
    it("maps each exit to the actor the game's table gives, one actor per exit", () => {
        expect([...EXIT_ACTORS]).toEqual([
            [0x1, 0x1], [0x2, 0x2], [0x3, 0x15], [0x4, 0x76], [0x5, 0x77], [0x6, 0x78], [0x7, 0x79], [0x8, 0x7a],
            [0x9, 0x7b], [0xa, 0x7c], [0xb, 0x7d], [0xc, 0x7e], [0xd, 0x7f], [0xe, 0x75], [0xf, 0x74], [0x10, 0x73],
            [0x11, 0x72], [0x12, 0x103], [0x13, 0x104], [0x14, 0x105], [0x15, 0x106], [0x16, 0x107], [0x17, 0x158],
            [0x18, 0x15a], [0x19, 0x15c], [0x5b, 0x1cd], [0x5c, 0x1ce], [0x5d, 0x1cf], [0x5e, 0x1d0], [0x5f, 0x1d1],
            [0x60, 0x1d2], [0x61, 0x1d3], [0x62, 0x1d4],
        ]);
        expect(new Set(EXIT_ACTORS.values()).size).toBe(EXIT_ACTORS.size);
    });

    it('reads category as bits 1–6 whatever the radius above it', () => {
        expect(readSetup(oneCell(props(nodeBytes(EXIT_CATEGORY, C.ACTOR_1_UNKNOWN, [0, 0, 0], 0)))).exits).toHaveLength(1);
        expect(readSetup(oneCell(props(nodeBytes(EXIT_CATEGORY | 0x20, C.ACTOR_1_UNKNOWN, [0, 0, 0], 0)))).exits).toHaveLength(0);
    });

    /* player_spawnAtMapExit returns for exit 0x65 before placing the player */
    it("leaves out exit 0x65's marker, which never places Banjo", () => {
        expect(readSetup(oneCell(props(nodeBytes(EXIT_CATEGORY, C.ACTOR_379_UNKNOWN, [0, 0, 0])))).exits).toEqual([]);
    });

    /* func_80307CA0 tests only nodes for the marker's bit, and only those without bit0 */
    it("reads the warp nodes Banjo sets off, in file order, with their radius", () => {
        const setup = oneCell(
            props(
                warpBytes(0x16, [10, -20, 30], 75),
                warpBytes(0x17, [1, 2, 3], 50, { marker: 12 }),
                warpBytes(0x18, [4, 5, 6], 50, { parked: true }),
                nodeBytes(EXIT_CATEGORY, 0x16, [7, 8, 9]),
                warpBytes(0x9f, [-4, 0, 4], 0x1ff),
            ),
        );
        expect(readSetup(setup).warps).toEqual([
            { warp: 0x16, x: 10, y: -20, z: 30, radius: 75 },
            { warp: 0x9f, x: -4, y: 0, z: 4, radius: 0x1ff },
        ]);
        /* and the actor node beside them is no warp */
        expect(readSetup(setup).actors).toEqual([{ actorId: 0x16, selector: 0x1ff, x: 7, y: 8, z: 9, cell: [0, 0, 0] }]);
    });

    /*
     * func_803303B8 files every category-10 node, whatever its bit0 and marker, with its radius; the
     * order of cubes is the file's x, y, z loops (cubeList_fromFile), z innermost
     */
    it('reads the flag nodes with their radius and cell, and the boundary nodes\' cells', () => {
        const flag = (id: number, x: number, radius: number) => nodeBytes(0xa, id, [x, 1, -x], radius);
        const setup = bytes(
            1,
            1,
            /* x 2..3, y 0, z -1..0: cells (2,0,-1), (2,0,0), (3,0,-1), (3,0,0) */
            s32s(2, 0, -1, 3, 0, 0),
            props(flag(10, 1, 40), nodeBytes(7, 0, [0, 0, 0]), nodeBytes(EXIT_CATEGORY, C.ACTOR_1_UNKNOWN, [5, 5, 5])),
            1,
            props(flag(11, 2, 50)),
            1,
            bytes(3, 0x06, 2, 0x07, flag(12, 3, 60), warpBytes(0x16, [0, 0, 0], 40)),
            1,
            props(flag(13, 4, 70), nodeBytes(7, 0, [0, 0, 0])),
            1,
            0,
        );
        /* nodeBytes sets bit0; one with it clear is filed too */
        const bit0Clear = nodeBytes(0xa, 0, [9, 9, 9], 30);
        bit0Clear[7] = (bit0Clear[7] ?? 0) & ~1;
        const clear = oneCell(props(bit0Clear));
        expect(readSetup(setup).flags).toEqual([
            { flag: 10, x: 1, y: 1, z: -1, radius: 40, cell: [2, 0, -1] },
            { flag: 11, x: 2, y: 1, z: -2, radius: 50, cell: [2, 0, 0] },
            { flag: 12, x: 3, y: 1, z: -4, radius: 60, cell: [3, 0, -1] },
            { flag: 13, x: 4, y: 1, z: -4, radius: 70, cell: [3, 0, 0] },
        ]);
        expect(readSetup(setup).boundaries).toEqual([
            [2, 0, -1],
            [3, 0, 0],
        ]);
        expect(readSetup(setup).exits).toHaveLength(1);
        expect(readSetup(setup).warps).toHaveLength(1);
        expect(readSetup(clear).flags).toEqual([{ flag: 0, x: 9, y: 9, z: 9, radius: 30, cell: [0, 0, 0] }]);
    });

    /* code7AF80_initCubeFromFile clears OtherNode.unk4_17 (z's low 2 bits) when unk4_0 (bit0) is set and unkC_0 (scale's low bit) clear */
    /* prop.h: the yaw:9, scale:23 word after markerId and padB, the 20-byte record's fourth word */
    const YAW_SCALE_AT = 0xc;
    it.each([
        ['the other-node list, bit0 set, even scale', 0x06, true, 0, 4],
        ['the other-node list, bit0 set, odd scale', 0x06, true, 1, 7],
        ['the other-node list, bit0 clear', 0x06, false, 0, 7],
        ['the node list', 0x0a, true, 0, 7],
    ])("reads z from %s as the game leaves it", (_, list, bit0, scale, z) => {
        const flag = nodeBytes(0xa, 1, [0, 0, 7], 30);
        const v = new DataView(flag.buffer);
        v.setUint16(6, (30 << 7) | (0xa << 1) | (bit0 ? 1 : 0));
        v.setUint32(YAW_SCALE_AT, scale);
        const negative = nodeBytes(0xa, 2, [0, 0, -7], 30);
        new DataView(negative.buffer).setUint32(YAW_SCALE_AT, scale);
        new DataView(negative.buffer).setUint16(6, (30 << 7) | (0xa << 1) | (bit0 ? 1 : 0));
        const setup = oneCell(bytes(3, list, 2, list + 1, flag, negative, 0x08, 0, 0x09));
        expect(readSetup(setup).flags.map(f => f.z)).toEqual([z, z === 7 ? -7 : -8]);
    });

    /* the other-node list (0x06, 0x07) holds NodeProp-sized records too (the probe's sizeof) */
    it('reads warp nodes from the other-node list at the same stride', () => {
        expect(SIZES.OtherNode).toBe(SIZES.NodeProp);
        const setup = oneCell(bytes(3, 0x06, 2, 0x07, warpBytes(0x16, [1, 2, 3], 40), warpBytes(0x17, [4, 5, 6], 60), 0x08, 0, 0x09));
        expect(readSetup(setup).warps).toEqual([
            { warp: 0x16, x: 1, y: 2, z: 3, radius: 40 },
            { warp: 0x17, x: 4, y: 5, z: 6, radius: 60 },
        ]);
    });

    it('skips sections 2 before the cubes, and allows a missing list indicator only for an empty list', () => {
        const empty = bytes(2, 1, 1, s32s(0, 0, 0, 0, 0, 0), 3, 0x0a, 0, 0x08, 0, 1, 0);
        expect(readSetup(empty).exits).toEqual([]);
        expect(() => readSetup(bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), 3, 0x0a, 1, 0x08, 0, 1, 0))).toThrow(/1 node props without their list/);
        expect(() => readSetup(bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), 3, 0x08, 2, 1, 0))).toThrow(/2 props without their list/);
    });

    it("refuses a count past a cell's 6-bit field", () => {
        expect(() => readSetup(bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), 3, 0x0a, 64, 0x0b))).toThrow(/64 node props in a cell, more than its 63 hold/);
        expect(() => readSetup(bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), 3, 0x08, 64, 0x09))).toThrow(/64 props in a cell/);
        const full = bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), 3, 0x08, 63, 0x09, new Uint8Array(63 * SIZES.Prop), 1, 0);
        expect(readSetup(full).exits).toEqual([]);
    });

    it('refuses a file with no cubes, a stray byte, cubes without bounds, and one cut short', () => {
        expect(() => readSetup(bytes(0))).toThrow(/no cubes section/);
        expect(() => readSetup(bytes(4))).toThrow(/a section before the cubes starts with byte 4/);
        expect(() => readSetup(bytes(1, 2))).toThrow(/the cubes have no bounds/);
        expect(() => readSetup(bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), 9))).toThrow(/a cell record starts with byte 9/);
        /* code7AF80_initCubeFromFile frees the cube first, so a second props record would replace the first */
        expect(() => readSetup(bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), 3, 0x08, 0, 0x09, 3, 0x08, 0, 0x09, 1, 0))).toThrow(/cell 0,0,0 has a second props record/);
        expect(() => readSetup(bytes(1, 1, s32s(0, 0, 0, -1, 0, 0)))).toThrow(/cubes from 0,0,0 to -1,0,0/);
        expect(() => readSetup(bytes(1, 1, s32s(0, 0, 0, 0, 0, 0), 1, 5))).toThrow(/the cubes don't end where they should/);
        expect(() => readSetup(SM_SETUP.subarray(0, 40))).toThrow(/run past its end|mid-record/);
    });
});

describe('maps from the ROM (mapModel_init, gsworld_load)', () => {
    it("collides with both of the map's models and reads its exits", () => {
        const { rom, segment } = syntheticRom();
        const map = mapReader(rom, segment)(C.MAP_1_SM_SPIRAL_MOUNTAIN);
        expect(map.surfaces.map(s => s.kind)).toEqual(['floor', 'floor', 'water']);
        expect(map.exits).toEqual([
            { exit: 0x5b, x: 100, y: 0, z: 900 },
            { exit: 1, x: 500, y: 20, z: 400 },
        ]);
    });

    const noCollision = () => {
        const none = modelBytes(VERTICES, [[{ v: UP_A }]]);
        new DataView(none.buffer).setInt32(O['BKModelBin.collision_list_offset'], 0);
        return none;
    };

    it('takes a translucent model without collision as nothing', () => {
        const { rom, segment } = syntheticRom({ xlu: noCollision() });
        expect(mapReader(rom, segment)(C.MAP_1_SM_SPIRAL_MOUNTAIN).surfaces).toHaveLength(2);
    });

    it('refuses an opaque model without collision', () => {
        const { rom, segment } = syntheticRom({ opaque: noCollision() });
        expect(() => mapReader(rom, segment)(C.MAP_1_SM_SPIRAL_MOUNTAIN)).toThrow(/map 1's model \d+ has no collision/);
    });

    it('refuses a map with no model, and one whose model asset is empty', () => {
        const { rom, segment } = syntheticRom();
        expect(() => mapReader(rom, segment)(C.MAP_91_FILE_SELECT)).toThrow(/map 145 has no map model/);
        expect(() => mapReader(rom, segment)(C.MAP_2_MM_MUMBOS_MOUNTAIN)).toThrow(/is empty/);
    });

    it('reads a map with no translucent model from its opaque one', () => {
        const { rom, segment } = syntheticRom();
        expect(mapReader(rom, segment)(C.MAP_8F_TTC_SHARKFOOD_ISLAND)).toEqual({ surfaces: [{ kind: 'floor', corners: UP_A.map(i => VERTICES[i]) }], props: [], exits: [], warps: [], collectibles: [] });
    });

    it('has the models of every place the extractor lists', () => {
        for (const p of BK_LOCATIONS) expect([p.slug, MAP_MODELS.has(p.mapId)]).toEqual([p.slug, true]);
    });
});

/* ---------- the map ---------- */

const MAP: BkMap = {
    /* the raised floor first, so only sorting draws it last */
    surfaces: [RAISED, UP_A, UP_B, UPRIGHT, DOWN].flatMap(v => readModelCollision(modelBytes(VERTICES, [[{ v }]])) ?? []),
    props: [],
    exits: [
        { exit: 0x5b, x: 100, y: 0, z: 900 },
        { exit: 1, x: 500, y: 20, z: 400 },
        { exit: 0x5b, x: 900, y: 0, z: 100 },
    ],
    warps: [],
    collectibles: [],
};

/* the direction a projected heading points, clockwise from up, as the drawing shows it */
const drawnAngle = (du: number, dv: number) => ((((Math.atan2(du, -dv) * 180) / Math.PI) % 360) + 360) % 360;

/** A flat triangle at height y, `at` along x. */
const flat = (kind: BkSurface['kind'], y: number, at = 0): BkSurface => ({
    kind,
    corners: [
        [at, y, 0],
        [at, y, 100],
        [at + 100, y, 0],
    ],
});

const BANDS = ['#33402c', '#46583b', '#5c714c', '#768d61'];
const WATER = '#2f6f9f';

/* ---------- model props ---------- */

interface PropSpec {
    modelId?: number;
    yaw?: number;
    roll?: number;
    position?: Vec3;
    scale?: number;
    /* the low byte of the word at +8: bit 0 actor prop, bit 1 model prop */
    flags?: number;
}

/** A prop as the setup file stores it (12 bytes); a model prop unless the flags say otherwise. */
function propBytes({ modelId = 0, yaw = 0, roll = 0, position = [0, 0, 0], scale = 100, flags = IS_MODEL }: PropSpec = {}): Uint8Array {
    const out = new Uint8Array(SIZES.Prop);
    const v = new DataView(out.buffer);
    v.setUint16(0, (modelId << 4) | 0xf);
    v.setUint8(O['ModelProp.yaw'], yaw);
    v.setUint8(O['ModelProp.roll'], roll);
    position.forEach((c, i) => v.setInt16(O['ModelProp.position'] + i * 2, c));
    v.setUint8(O['ModelProp.scale'], scale);
    v.setUint8(SIZES.Prop - 1, flags);
    return out;
}

const IS_MODEL = 0x2;
/** A cell holding these props and no node props. */
const propCell = (...ps: Uint8Array[]) => oneCell(bytes(3, 0x08, ps.length, 0x09, ...ps));

/* where func_80252C08's matrix puts a vertex: translate · yaw · pitch (0) · roll · scale, on row vectors */
const near = (v: Vec3) => v.map(n => Math.round(n * 1000) / 1000 + 0);
type Placing = Partial<Pick<BkModelProp, 'yaw' | 'roll' | 'position' | 'scale'>>;
const placed = (p: Placing, v: Vec3) => near(placeVertex({ yaw: 0, roll: 0, position: [0, 0, 0], scale: 100, ...p }, v));
/*
 * Expected values from the game's own steps (mlMtxTranslate, mlMtxRotYaw, mlMtxRotRoll,
 * mlMtxScale_xyz, mlMtx_apply_vec3f) run one by one on a 4×3 matrix in a scratch script.
 */
/*
 * The rows, from mlmtx.c, for a vertex (x, y, z) and an angle θ (they apply scale, then roll, then yaw):
 *   mlMtxRotRoll: x' = x·cos θ − y·sin θ, y' = x·sin θ + y·cos θ
 *   mlMtxRotYaw:  x' = x·cos θ + z·sin θ, z' = −x·sin θ + z·cos θ
 */
const PLACES: [string, Placing, Vec3, Vec3][] = [
    ['unturned: scaled by hundredths, then moved', { position: [10, 20, 30], scale: 250 }, [1, 1, 1], [12.5, 22.5, 32.5]],
    ['yaw 45 (90°): x turns to −z', { yaw: 45 }, [100, 0, 0], [0, 0, -100]],
    ['yaw 45 (90°): z turns to x', { yaw: 45 }, [0, 0, 100], [100, 0, 0]],
    ['yaw 45 (90°): y stays', { yaw: 45 }, [0, 100, 0], [0, 100, 0]],
    ['roll 45 (90°): x turns to y', { roll: 45 }, [100, 0, 0], [0, 100, 0]],
    ['roll 45 (90°): y turns to −x', { roll: 45 }, [0, 100, 0], [-100, 0, 0]],
    /* the roll turns first, then the yaw: y → −x by the roll, then −x → z by the yaw */
    ['roll, then yaw', { yaw: 45, roll: 45 }, [0, 100, 0], [0, 0, 100]],
    ['scaled before it turns', { yaw: 45, scale: 200 }, [100, 0, 0], [0, 0, -200]],
    ['turned, then moved', { yaw: 45, position: [1000, 0, 0] }, [100, 0, 0], [1000, 0, -100]],
    /* every term at once, none of them 0 or 1 */
    ['yaw 15 (30°), roll 30 (60°), scale 150', { yaw: 15, roll: 30, scale: 150 }, [100, 100, 100], [27.452, 204.904, 157.356]],
    ['yaw 100 (200°), roll 7 (14°), scale 80, moved', { yaw: 100, roll: 7, scale: 80, position: [1000, -50, 2000] }, [30, -40, 70], [951.69, -75.243, 1957.99]],
];

describe("a model prop's place (collisionList_intersectLineGlobal, func_80252C08)", () => {
    it.each(PLACES)('%s', (_, p, v, want) => {
        expect(placed(p, v)).toEqual(want);
    });
});

describe('model props in the setup file (code7AF80_initCubeFromFile)', () => {
    it("reads a model prop's model, angles, place and scale, and passes over sprites", () => {
        const setup = propCell(
            propBytes({ modelId: 0x2a1, yaw: 200, roll: 7, position: [-300, 40, 5000], scale: 255 }),
            propBytes({ modelId: 3, flags: 0 }),
            /* the other bits (isNotFeatherEggOrNote among them, which the game sets on load) don't matter */
            propBytes({ modelId: 5, flags: 0xfe }),
        );
        expect(readSetup(setup).modelProps).toEqual([
            { modelId: 0x2a1, yaw: 200, roll: 7, position: [-300, 40, 5000], scale: 255 },
            { modelId: 5, yaw: 0, roll: 0, position: [0, 0, 0], scale: 100 },
        ]);
    });

    /* SpriteProp: the sprite is the top 12 bits of the first word, as a model prop's model is */
    it("reads a sprite prop's sprite and place", () => {
        const setup = propCell(propBytes({ modelId: 0x164, position: [-7, 8, 900], flags: 0 }), propBytes({ modelId: 0x2a1 }), propBytes({ modelId: 0xfff, position: [1, 2, 3], flags: 0xfc }));
        expect(readSetup(setup).sprites).toEqual([
            { spriteId: 0x164, position: [-7, 8, 900], cell: [0, 0, 0] },
            { spriteId: 0xfff, position: [1, 2, 3], cell: [0, 0, 0] },
        ]);
    });

    it('refuses an actor prop, which only the running game makes', () => {
        expect(() => readSetup(propCell(propBytes({ flags: IS_MODEL | 1 })))).toThrow(/is an actor prop/);
        expect(() => readSetup(propCell(propBytes({ flags: 1 })))).toThrow(/is an actor prop/);
    });

    /* the selector is the 9 bits above the category, which the spawned actor keeps (code_A5BC0.c) */
    it('reads the actor markers alongside the exits, with their selector', () => {
        const setup = oneCell(props(nodeBytes(EXIT_CATEGORY, C.ACTOR_1_UNKNOWN, [1, 2, 3], 1), nodeBytes(EXIT_CATEGORY, 0x46, [4, 5, 6], 0x108), nodeBytes(EXIT_CATEGORY + 1, 0x46, [7, 8, 9])));
        expect(readSetup(setup).actors).toEqual([
            { actorId: C.ACTOR_1_UNKNOWN, selector: 1, x: 1, y: 2, z: 3, cell: [0, 0, 0] },
            { actorId: 0x46, selector: 0x108, x: 4, y: 5, z: 6, cell: [0, 0, 0] },
        ]);
    });
});

/* a floor square of 100 at y 0 around the model's origin, wound to face up */
const PAD: Vec3[] = [
    [-50, 0, -50],
    [-50, 0, 50],
    [50, 0, -50],
    [50, 0, 50],
];
const padModel = (flags = 0) => modelBytes(PAD, [[{ v: [0, 1, 2], flags }, { v: [1, 3, 2], flags }]]);
const PROP: BkModelProp = { modelId: 7, yaw: 0, roll: 0, position: [1000, 300, -2000], scale: 100 };

describe('model prop collision (func_803311D4)', () => {
    const models = (bytesFor: Readonly<Record<number, Uint8Array>>) => {
        const asked: number[] = [];
        const read = (id: number) => {
            asked.push(id);
            const b = bytesFor[id];
            if (!b) throw new Error(`no asset ${id}`);
            return b;
        };
        return { asked, read };
    };

    it("places its model's triangles and reads each model once, from asset 0x2D1 + its id", () => {
        const { asked, read } = models({ [0x2d1 + 7]: padModel() });
        const out = propSurfaces([PROP, { ...PROP, position: [0, 0, 0], scale: 200 }], read);
        expect(asked).toEqual([0x2d1 + 7]);
        expect(out.map(s => s.kind)).toEqual(['floor', 'floor', 'floor', 'floor']);
        expect(out[0]?.corners).toEqual([
            [950, 300, -2050],
            [950, 300, -1950],
            [1050, 300, -2050],
        ]);
        expect(out[2]?.corners[0]).toEqual([-100, 0, -100]);
    });

    it('decides floor, wall and ceiling after the prop is turned', () => {
        const { read } = models({ [0x2d1 + 7]: padModel() });
        /* roll 90 (180°) turns the floor over, roll 45 (90°) stands it up */
        expect(propSurfaces([{ ...PROP, roll: 90 }], read).map(s => s.kind)).toEqual(['ceiling', 'ceiling']);
        expect(propSurfaces([{ ...PROP, roll: 45 }], read).map(s => s.kind)).toEqual(['wall', 'wall']);
        expect(propSurfaces([{ ...PROP, yaw: 100 }], read).map(s => s.kind)).toEqual(['floor', 'floor']);
    });

    it("keeps the model's flags: water faces up, and what the player passes through is left out", () => {
        const { read } = models({ [0x2d1 + 7]: padModel(WATER_FLAG), [0x2d1 + 8]: padModel(PLAYER_PASSES) });
        expect(propSurfaces([PROP], read).map(s => s.kind)).toEqual(['water', 'water']);
        expect(propSurfaces([{ ...PROP, roll: 90 }], read)).toEqual([]);
        expect(propSurfaces([{ ...PROP, modelId: 8 }], read)).toEqual([]);
    });

    it('passes over a model without a collision list', () => {
        const none = padModel();
        new DataView(none.buffer).setInt32(O['BKModelBin.collision_list_offset'], 0);
        const { asked, read } = models({ [0x2d1 + 7]: none });
        /* the missing list is remembered: two props of the model ask for it once */
        expect(propSurfaces([PROP, { ...PROP, position: [0, 0, 0] }], read)).toEqual([]);
        expect(asked).toEqual([0x2d1 + 7]);
    });

    it("refuses a model past the game's prop model table, and a scale of 0", () => {
        const { read } = models({ [0x2d1 + 7]: padModel() });
        expect(() => propSurfaces([{ ...PROP, modelId: 0x2a2 }], read)).toThrow(/model 674, past the 674 the game holds/);
        expect(propSurfaces([{ ...PROP, modelId: 0x2a1 }], models({ [0x2d1 + 0x2a1]: padModel() }).read)).toHaveLength(2);
        expect(() => propSurfaces([{ ...PROP, scale: 0 }], read)).toThrow(/scale 0/);
    });

    it("draws a map's model props with its models", () => {
        const { rom, segment } = syntheticRom({ setup: propCell(propBytes({ modelId: 7, position: [500, 900, 500] })), extra: [[0x2d1 + 7, padModel()]] });
        const map = mapReader(rom, segment)(C.MAP_1_SM_SPIRAL_MOUNTAIN);
        expect(map.props.map(s => [s.kind, s.corners[0]])).toEqual([
            ['floor', [450, 900, 450]],
            ['floor', [450, 900, 550]],
        ]);
        const { drawing } = mapToLocation({ id: 'sm', name: 'SM' }, map);
        /* the ground, the water at 200, then the prop's two triangles at 900, highest and so drawn last */
        expect(flatLayers(drawing).filter(l => l.fill !== undefined).map(l => [l.fill, l.paths.length])).toEqual([
            [BANDS[0], 2],
            [WATER, 1],
            [BANDS[2], 1],
            [BANDS[3], 1],
        ]);
    });
});


describe('the Banjo-Kazooie map (map.ts)', () => {
    const { drawing, location } = mapToLocation({ id: 'sm-spiral-mountain', name: 'Spiral Mountain' }, MAP);
    const map = location.map;
    const layer = map?.layers[0];
    if (!map || !layer) throw new Error('no map');

    it('draws the map on one layer, whatever room is reported', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(map.layers.map(l => [l.id, l.rooms, l.svg])).toEqual([['sm-spiral-mountain', [], 'maps/sm-spiral-mountain.svg']]);
        expect(selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0 }, null, 0).layerId).toBe('sm-spiral-mountain');
        for (const roomId of [0, 7]) expect(selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0, roomId }, null, 0).layerId).toBe('sm-spiral-mountain');
    });

    /* Banjo at yaw θ moves along (sin θ, cos θ): the drawn heading must point where he goes */
    it.each([0, 30, 90, 183, 315])('points the arrow where Banjo at %i° walks', deg => {
        const rad = (deg * Math.PI) / 180;
        const from = { x: 500, y: 0, z: 500, headingDeg: deg };
        const to = { ...from, x: from.x + 100 * Math.sin(rad), z: from.z + 100 * Math.cos(rad) };
        const a = worldToMapPoint(layer, from);
        const b = worldToMapPoint(layer, to);
        expect(a.screenHeadingDeg).toBeCloseTo(drawnAngle(b.u - a.u, b.v - a.v) % 360, 6);
    });

    it("pins the setup file's collectibles after the exits and the warps, as pins.ts builds them", () => {
        const jiggy: MapLandmark = { id: 'jiggy-mm-hill', label: 'Jiggy: Hill', world: [300, 0, 300], kind: 'poi', collectedBy: { flag: 'jiggy_mm-hill' } };
        const pinned = mapToLocation({ id: 'x', name: 'X' }, { ...MAP, collectibles: [jiggy] }).location.map?.layers[0]?.landmarks ?? [];
        expect(pinned.filter(l => l.kind === 'poi')).toEqual([jiggy]);
        expect(pinned.at(-1)).toEqual(jiggy);
    });

    it('pins every exit node by exit, a repeated exit included, on the drawing', () => {
        expect(layer.landmarks.map(l => [l.id, l.label, l.world])).toEqual([
            ['exit-1', 'Entrance 1', [500, 20, 400]],
            ['exit-91', 'Entrance 91', [100, 0, 900]],
            ['exit-91-2', 'Entrance 91', [900, 0, 100]],
        ]);
        for (const l of layer.landmarks) {
            const p = worldToMapPoint(layer, { x: l.world[0], y: l.world[1], z: l.world[2], headingDeg: 0 });
            expect([p.u >= 0 && p.u <= map.viewBox[0] + 1e-6, p.v >= 0 && p.v <= map.viewBox[1] + 1e-6]).toEqual([true, true]);
        }
    });

    /* warps.ts names each warp; overlapping boxes of one warp are one doorway */
    it('pins each doorway of a warp with where it leads, after the exits, by warp', () => {
        const warps = [
            { warp: 0x9f, x: 600, y: 0, z: 100, radius: 30 },
            { warp: 0x16, x: 100, y: 0, z: 100, radius: 50 },
            { warp: 0x01, x: 500, y: 0, z: 500, radius: 50 },
            { warp: 0x16, x: 180, y: 10, z: 100, radius: 50 },
            { warp: 0x9f, x: 700, y: 0, z: 100, radius: 30 },
            { warp: 0x16, x: 800, y: 0, z: 800, radius: 50 },
            { warp: 0x66, x: 300, y: 0, z: 300, radius: 10 },
            /* joins the two 0x9f boxes above, which don't touch each other */
            { warp: 0x9f, x: 650, y: 0, z: 100, radius: 30 },
        ];
        const landmarks = mapToLocation({ id: 'x', name: 'X' }, { ...MAP, warps }).location.map?.layers[0]?.landmarks;
        expect(landmarks?.map(l => l.id)).toEqual(['exit-1', 'exit-91', 'exit-91-2', 'warp-22', 'warp-22-2', 'warp-102', 'warp-159']);
        const pins = landmarks?.filter(l => l.kind === 'exit');
        expect(pins?.map(l => [l.id, l.label, l.world])).toEqual([
            ['warp-22', "To Mumbo's Skull", [140, 5, 100]],
            ['warp-22-2', "To Mumbo's Skull", [800, 0, 800]],
            ['warp-102', "To Mr. Vile's lair, as the crocodile", [300, 0, 300]],
            ['warp-159', "To Mumbo's Mountain", [650, 0, 100]],
        ]);
    });

    it('keeps boxes that only touch as two doorways', () => {
        const warps = [
            { warp: 0x16, x: 0, y: 0, z: 0, radius: 50 },
            { warp: 0x16, x: 100, y: 0, z: 0, radius: 50 },
        ];
        const pins = mapToLocation({ id: 'x', name: 'X' }, { ...MAP, warps }).location.map?.layers[0]?.landmarks.filter(l => l.kind === 'exit');
        expect(pins?.map(l => l.id)).toEqual(['warp-22', 'warp-22-2']);
    });

    it('keeps boxes apart in height or depth as two doorways', () => {
        for (const [dy, dz] of [[200, 0], [0, 200]] as const) {
            const warps = [
                { warp: 0x16, x: 0, y: 0, z: 0, radius: 50 },
                { warp: 0x16, x: 0, y: dy, z: dz, radius: 50 },
            ];
            const pins = mapToLocation({ id: 'x', name: 'X' }, { ...MAP, warps }).location.map?.layers[0]?.landmarks.filter(l => l.kind === 'exit');
            expect([dy, dz, pins?.map(l => l.id)]).toEqual([dy, dz, ['warp-22', 'warp-22-2']]);
        }
    });

    /* a small room's way out often sits past its walls: the drawing is framed on it */
    it('frames the drawing on a warp pin outside the drawn surfaces', () => {
        const location = mapToLocation({ id: 'x', name: 'X' }, { ...MAP, warps: [{ warp: 0x16, x: 500, y: 0, z: 1600, radius: 50 }] }).location.map;
        const only = location?.layers[0];
        const pin = only?.landmarks.find(l => l.id === 'warp-22');
        if (!location || !only || !pin) throw new Error('no pin');
        const p = worldToMapPoint(only, { x: pin.world[0], y: pin.world[1], z: pin.world[2], headingDeg: 0 });
        expect([p.u > 0 && p.u < location.viewBox[0], p.v > 0 && p.v < location.viewBox[1]]).toEqual([true, true]);
    });

    it('refuses a warp past the table and one to a cut map', () => {
        const cut = BK_WARPS.findIndex(w => w.kind === 'cut');
        for (const warp of [BK_WARPS.length, cut]) {
            expect(() => mapToLocation({ id: 'x', name: 'X' }, { ...MAP, warps: [{ warp, x: 0, y: 0, z: 0, radius: 1 }] })).toThrow(/past sWarpFunctions|cut test map/);
        }
    });

    it('adds corners on the drawing to a map with fewer than three exits', () => {
        const one = mapToLocation({ id: 'x', name: 'X' }, { ...MAP, exits: [{ exit: 2, x: 500, y: 0, z: 500 }] }).location.map?.layers[0];
        expect(one?.landmarks.map(l => l.id)).toEqual(['exit-2', 'corner_0', 'corner_1']);
    });

    it('draws ground low to high, walls as lines over it, and leaves ceilings out of the drawing', () => {
        const fills = flatLayers(drawing).filter(l => l.fill);
        expect(fills.map(l => [l.fill, l.paths.length])).toEqual([
            [BANDS[0], 1],
            [BANDS[1], 1],
            [BANDS[2], 1],
        ]);
        const plane = (v: Vec3): [number, number, number] => [v[0], v[1], v[2]];
        const p = projectionFor(MAP.surfaces.filter(t => t.kind !== 'ceiling').flatMap(t => t.corners.map(plane)));
        const raised = `M${RAISED.map(i => svgAt(p, plane(VERTICES[i] ?? [0, 0, 0]))).join('L')}Z`;
        expect(fills.at(-1)?.paths).toEqual([raised]);
        const upright = `M${UPRIGHT.map(i => svgAt(p, plane(VERTICES[i] ?? [0, 0, 0]))).join('L')}Z`;
        expect(flatLayers(drawing).at(-1)).toMatchObject({ stroke: expect.any(String), paths: [upright] });
        expect(flatLayers(drawing)).toHaveLength(fills.length + 1);
    });

    it('draws water in its own colour among the floors by height, under ground at the same height', () => {
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces: [flat('floor', 200, 300), flat('water', 200), flat('floor', 0)], props: [], exits: [], warps: [], collectibles: [] });
        expect(flatLayers(d).map(l => l.fill)).toEqual([BANDS[0], WATER, BANDS[2]]);
    });

    it('HEIGHTS-06, HEIGHTS-07, HEIGHTS-08: shades the floors by their own heights, none under the water, with the walls where they stand', () => {
        const wall: BkSurface = { kind: 'wall', corners: [[0, 20, 0], [100, 20, 0], [0, 90, 0]] };
        const surfaces = [flat('floor', 300), flat('water', 200), flat('floor', 100), flat('floor', -50, 200), flat('ceiling', 400), wall];
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces, props: [flat('floor', 250)], exits: [], warps: [], collectibles: [] });
        expect(shadedHeights(d)).toEqual({ ground: [-50, 250, 300], walls: [[20, 90]], reach: 2000 });
        expect(d.layers[0]).toMatchObject({ fill: WATER, paths: [expect.any(String)] });
        expect(d.layers[0]?.ground).toBeUndefined();
    });

    it('draws a run of one colour as one layer', () => {
        const surfaces = [flat('floor', 0), flat('water', 100), flat('water', 150, 300), flat('floor', 200)];
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces, props: [], exits: [], warps: [], collectibles: [] });
        expect(flatLayers(d).map(l => [l.fill, l.paths.length])).toEqual([
            [BANDS[0], 1],
            [WATER, 2],
            [BANDS[3], 1],
        ]);
    });

    it('draws as many colour runs as a drawing holds, with the walls', () => {
        const striped = Array.from({ length: 97 }, (_, i) => flat(i % 2 === 0 ? 'water' : 'floor', i));
        const wall: BkSurface = { kind: 'wall', corners: [[0, 0, 0], [100, 0, 0], [0, 100, 0]] };
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces: [...striped, wall], props: [], exits: [], warps: [], collectibles: [] });
        expect(isValidAssetOutput({ kind: 'floorplan', id: 'x', drawing: d })).toBe(true);
        expect(flatLayers(d)).toHaveLength(98);
        /* and the water and the ground's edge, for the shading */
        expect(d.layers).toHaveLength(100);
    });

    it('refuses more colour runs than a drawing holds, and a map with nothing but ceilings', () => {
        const striped = Array.from({ length: 100 }, (_, i) => flat(i % 2 === 0 ? 'water' : 'floor', i));
        expect(() => mapToLocation({ id: 'x', name: 'X' }, { surfaces: striped, props: [], exits: [], warps: [], collectibles: [] })).toThrow(/100 floor layers: more than the drawing holds/);
        expect(() => mapToLocation({ id: 'x', name: 'X' }, { surfaces: [{ ...flat('ceiling', 0) }], props: [], exits: [], warps: [], collectibles: [] })).toThrow(/x: nothing to draw/);
    });
});

describe('the Banjo-Kazooie extractor', () => {
    const rom = () => file('bk.z64', syntheticRom({ full: true }).rom);

    it('lists every place the game draws and the HUD icons, and builds one from the ROM', () => {
        const extractor = bkExtractor();
        expect(extractor.listAssets([rom()], 'files').assets.map(a => a.id)).toEqual([...BK_LOCATIONS.map(p => p.slug), 'hud-icons']);
        const outputs = extractor.buildAsset('sm-spiral-mountain', [rom()]);
        for (const o of outputs) expect(isValidAssetOutput(o)).toBe(true);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'sm-spiral-mountain'],
            ['location', 'sm-spiral-mountain'],
        ]);
    });

    it('reads a second ROM given to the same extractor, not the first one again', () => {
        const extractor = bkExtractor();
        const exitsOf = (outputs: AssetOutput[]) => locationOf(outputs).layers[0]?.landmarks.filter(l => l.kind === 'entry').map(l => l.id);
        expect(exitsOf(extractor.buildAsset('sm-spiral-mountain', [rom()]))).toEqual(['exit-1', 'exit-91']);
        const other = file('other.z64', syntheticRom({ full: true, setup: oneCell(props(nodeBytes(EXIT_CATEGORY, C.ACTOR_2_UNKNOWN, [1, 2, 3]))) }).rom);
        expect(exitsOf(extractor.buildAsset('sm-spiral-mountain', [other]))).toEqual(['exit-2']);
    });

    it('refuses a ROM too short to hold the assets segment', () => {
        expect(() => bkExtractor().buildAsset('sm-spiral-mountain', [file('bk.z64', syntheticRom().rom)])).toThrow(/past the ROM/);
    });

    it('says why it has nothing to build without the US 1.0 ROM, and refuses a place it does not map', () => {
        const extractor = bkExtractor();
        expect(extractor.listAssets([file('pal.z64', romWith(new Uint8Array(), 'NBKP', 0).rom)], 'files').notes[0]).toMatch(/NBKP\.0; maps are built from the US 1\.0 ROM/);
        expect(extractor.listAssets([], 'files').notes[0]).toMatch(/No Banjo-Kazooie ROM found/);
        expect(extractor.listAssets([file('sm64.z64', romWith(new Uint8Array(), 'NSME', 0).rom)], 'files').notes[0]).toMatch(/No Banjo-Kazooie ROM found/);
        expect(() => extractor.buildAsset('file-select', [rom()])).toThrow(/no Banjo-Kazooie place file-select/);
        expect(() => extractor.buildAsset('sm-spiral-mountain', [file('pal.z64', romWith(new Uint8Array(), 'NBKP', 0).rom)])).toThrow(/no Banjo-Kazooie \(US 1\.0\) ROM/);
    });
});

/* ---------- the player's ROM ---------- */

/*
 * Against the player's own US 1.0 ROM, when given: BK_ROM=<.z64>. Nothing read from it is
 * committed: the exits and heights below are read from the ROM in the test.
 */
const ROM_PATH = process.env.BK_ROM;
/* inside Clanker, exit 7 has nothing drawn under it (README, Known Gaps) */
const NOTHING_UNDER: ReadonlySet<string> = new Set(['cc-inside-clanker:7']);
/*
 * Most exits stand on the ground, a few units into it at most (Banjo is put on the floor he is
 * over); some are drop-ins well above it (MMM's rooms, RBB's cabins), so only most are held to this.
 */
const EXIT_INTO_GROUND = 10;
const EXIT_ABOVE_GROUND = 60;
/* the 2026-12-03 live read in Spiral Mountain (README, Verification): Banjo standing */
const LIVE_SM = { x: 3955, y: -490, z: 6484 };
/* a marker within this of a floor stands on it (a Mumbo token on a Click Clock Wood leaf sits 1.2 above) */
const MARKER_ON_FLOOR = 2;
/* a reward the code spawns this far into the floor still stands over it */
const REWARD_INTO_GROUND = 10;

/* warp pins per place in the US 1.0 ROM: places without one are left out */
// prettier-ignore
const WARP_PINS: Readonly<Record<string, number>> = { 'sm-spiral-mountain': 2, 'mm-mumbos-mountain': 3, 'ttc-blubbers-ship': 2, 'ttc-nippers-shell': 1, 'ttc-treasure-trove-cove': 8, 'ttc-sharkfood-island': 1, 'ttc-sandcastle': 1, 'mm-tickers-tower': 2, 'bgs-bubblegloop-swamp': 4, 'mm-mumbos-skull': 1, 'bgs-mr-vile': 2, 'bgs-tiptup': 1, 'gv-gobis-valley': 7, 'gv-memory-game': 1, 'gv-sandybutts-maze': 2, 'gv-water-pyramid': 1, 'gv-rubees-chamber': 1, 'gv-inside-jinxy': 1, 'gv-sns-chamber': 1, 'mmm-mad-monster-mansion': 19, 'mmm-church': 1, 'mmm-cellar': 1, 'cc-witch-switch-room': 2, 'cc-inside-clanker': 5, 'cc-goldfeather-room': 1, 'mmm-tumblars-shed': 1, 'mmm-well': 2, 'mmm-nappers-room': 1, 'mmm-egg-room': 1, 'mmm-note-room': 1, 'mmm-feather-room': 1, 'mmm-secret-church-room': 1, 'mmm-bathroom': 1, 'mmm-bedroom': 1, 'mmm-honeycomb-room': 1, 'mmm-waterdrain-barrel': 1, 'mmm-mumbos-skull': 1, 'mmm-inside-loggo': 1, 'rbb-rusty-bucket-bay': 17, 'rbb-anchor-room': 1, 'rbb-engine-room': 2, 'rbb-warehouse': 1, 'rbb-boathouse': 1, 'rbb-container-1': 1, 'rbb-container-3': 1, 'rbb-crew-cabin': 1, 'rbb-boss-boom-box': 1, 'rbb-storage-room': 1, 'rbb-kitchen': 1, 'rbb-navigation-room': 1, 'rbb-container-2': 1, 'rbb-captains-cabin': 2, 'ccw-hub': 4, 'ccw-spring': 6, 'ccw-summer': 6, 'ccw-autumn': 7, 'ccw-winter': 6, 'bgs-mumbos-skull': 1, 'ccw-spring-mumbos-skull': 1, 'ccw-summer-mumbos-skull': 1, 'ccw-autumn-mumbos-skull': 1, 'ccw-winter-mumbos-skull': 1, 'fp-christmas-tree': 1, 'fp-boggys-igloo': 1, 'fp-freezeezy-peak': 4, 'fp-mumbos-skull': 1, 'ccw-summer-zubba-hive': 1, 'ccw-spring-zubba-hive': 1, 'ccw-autumn-zubba-hive': 1, 'ccw-spring-nabnuts-house': 2, 'ccw-summer-nabnuts-house': 2, 'ccw-autumn-nabnuts-house': 2, 'ccw-winter-nabnuts-house': 1, 'ccw-winter-honeycomb-room': 1, 'ccw-autumn-nabnuts-water-supply': 1, 'ccw-winter-nabnuts-water-supply': 1, 'ccw-spring-whipcrack-room': 1, 'ccw-summer-whipcrack-room': 1, 'ccw-autumn-whipcrack-room': 1, 'ccw-winter-whipcrack-room': 1, 'gl-mm-lobby': 3, 'gl-ttc-and-cc-puzzle': 2, 'gl-180-note-door': 5, 'gl-red-cauldron-room': 1, 'gl-ttc-lobby': 2, 'gl-cc-lobby': 2, 'gl-statue-room': 3, 'gl-bgs-lobby': 2, 'gl-gv-lobby': 4, 'gl-fp-lobby': 4, 'gl-gv-puzzle': 2, 'gl-mmm-lobby': 3, 'gl-crypt': 1, 'gl-640-note-door': 4, 'gl-rbb-lobby': 4, 'gl-rbb-and-mmm-puzzle': 2, 'gl-ccw-lobby': 4, 'gl-ff-entrance': 1, 'gl-furnace-fun': 1, 'gl-dingpot': 2, 'fp-wozzas-cave': 1, 'sm-banjos-house': 1 };

describe.runIf(ROM_PATH)('a US 1.0 ROM', () => {
    let built = new Map<string, AssetOutput[]>();
    let read: (mapId: number) => BkMap = () => {
        throw new Error('not read');
    };
    let asset: (id: number) => Uint8Array = () => {
        throw new Error('not read');
    };
    beforeAll(() => {
        const rom = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const extractor = bkExtractor();
        built = new Map(BK_LOCATIONS.map(p => [p.slug, extractor.buildAsset(p.slug, [file('bk', rom)])]));
        read = mapReader(readRom(file('bk', rom)).bytes, US_ASSETS);
        asset = assetReader(readRom(file('bk', rom)).bytes, US_ASSETS);
    }, 120_000);

    it('builds every place, schema-valid, with water where Banjo swims', () => {
        expect(built.size).toBe(BK_LOCATIONS.length);
        for (const outputs of built.values()) for (const o of outputs) expect(isValidAssetOutput(o)).toBe(true);
        for (const lake of ['sm-spiral-mountain', 'ttc-treasure-trove-cove', 'cc-clankers-cavern']) {
            const floorplan = built.get(lake)?.find(o => o.kind === 'floorplan');
            const fills = floorplan?.kind === 'floorplan' ? floorplan.drawing.layers.map(l => l.fill) : [];
            expect([lake, fills.includes(WATER)]).toEqual([lake, true]);
        }
    });

    it('puts the live Spiral Mountain read on the drawing, standing on a drawn floor', () => {
        const map = locationOf(built.get('sm-spiral-mountain') ?? []);
        const only = map.layers[0];
        if (!only) throw new Error('no layer');
        const p = worldToMapPoint(only, { ...LIVE_SM, headingDeg: 0 });
        expect(p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]).toBe(true);
        expect(groundDrops(read(C.MAP_1_SM_SPIRAL_MOUNTAIN).surfaces, LIVE_SM).some(dy => Math.abs(dy) <= 1)).toBe(true);
    });

    /*
     * The projection check: each exit, read from its map's setup file, lands inside the drawing over
     * a drawn floor or water; most stand on it (some are drop-ins well above it).
     */
    it('puts every exit on the drawing, over a drawn floor or water, and most on it', () => {
        let checked = 0;
        let grounded = 0;
        for (const place of BK_LOCATIONS) {
            const m = read(place.mapId);
            const map = locationOf(built.get(place.slug) ?? []);
            const only = map.layers[0];
            if (!only) throw new Error(`${place.slug}: no layer`);
            for (const e of m.exits) {
                const p = worldToMapPoint(only, { ...e, headingDeg: 0 });
                expect([place.slug, p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]]).toEqual([place.slug, true]);
                const drops = groundDrops(m.surfaces, e);
                const key = `${place.slug}:${e.exit}`;
                expect([key, drops.length > 0]).toEqual([key, !NOTHING_UNDER.has(key)]);
                if (drops.some(dy => dy >= -EXIT_INTO_GROUND && dy <= EXIT_ABOVE_GROUND)) grounded++;
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(BK_LOCATIONS.length);
        expect(grounded / checked).toBeGreaterThan(0.7);
    });

    /*
     * Where the ways out lead: every warp node Banjo sets off names a known place (warps.ts), and
     * its pin lands on the drawing. The counts are the US 1.0 ROM's (2026-12-06): 361 nodes make
     * 229 doorways in 102 places; a doorway merged wrongly, a node of another marker or a parked
     * node read as Banjo's, or a warp left unnamed changes them.
     */
    it('pins every doorway of every warp Banjo sets off, on the drawing, by place', () => {
        const pins = new Map<string, number>();
        let nodes = 0;
        for (const place of BK_LOCATIONS) {
            nodes += read(place.mapId).warps.length;
            const map = locationOf(built.get(place.slug) ?? []);
            const only = map.layers[0];
            if (!only) throw new Error(`${place.slug}: no layer`);
            for (const l of only.landmarks.filter(x => x.kind === 'exit')) {
                expect([l.id, l.label.startsWith('To ')]).toEqual([l.id, true]);
                const p = worldToMapPoint(only, { x: l.world[0], y: l.world[1], z: l.world[2], headingDeg: 0 });
                expect([place.slug, l.id, p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]]).toEqual([place.slug, l.id, true]);
                pins.set(place.slug, (pins.get(place.slug) ?? 0) + 1);
            }
        }
        expect(nodes).toBe(361);
        expect(Object.fromEntries(pins)).toEqual(WARP_PINS);
        expect([...pins.values()].reduce((a, b) => a + b, 0)).toBe(229);
    });

    /*
     * The model props' check: every actor marker the setup files place (enemies, collectibles,
     * exits, the markers code_C9F00.c hands props to), standing on a drawn floor or water to within
     * MARKER_ON_FLOOR, with the map's models only and with its model props too. The counts are the
     * US 1.0 ROM's (2026-12-06); a prop turned the other way, by half its angle, or unscaled
     * stands fewer. The three markers inside Clanker are the ones that set its moving props going.
     */
    /*
     * The Jinjo mask's bound (source.ts): each world has one Jinjo of each colour, so a visit can
     * add `1 << colour` up to 0x1f at most. Mumbo's Mountain's green one isn't placed: a smashed
     * hut spawns it (BUNDLE_3_MM_HUT_JINJO_GREEN, code_41FB0.c), once a visit (mm_resetHuts).
     */
    /*
     * The warp cauldrons (progress.ts): each wakes FILEPROG_49 + selector - 1 (cauldron.c), and
     * cauldron.c's tint table has a fifth row, for selectors 7 and 8. No setup file places a
     * cauldron with either, so their bits (FILEPROG_4F, FILEPROG_50) are never set, and the pack
     * has four pairs. Each placed selector is the one its pair's bit takes.
     */
    it('places each warp cauldron once, none with selector 7 or 8', () => {
        const placed: Array<[string, number]> = [];
        for (const place of BK_LOCATIONS) {
            for (const a of readSetup(asset(SETUP_ASSET_BASE + place.mapId)).actors) if (a.actorId === C.ACTOR_23B_WARP_CAULDRON) placed.push([place.slug, a.selector]);
        }
        expect(placed.sort((a, b) => a[1] - b[1])).toEqual([
            ['gl-ttc-and-cc-puzzle', 1],
            ['gl-fp-lobby', 2],
            ['gl-fp-lobby', 3],
            ['gl-rbb-lobby', 4],
            ['gl-red-cauldron-room', 5],
            ['gl-ccw-lobby', 6],
            ['gl-furnace-fun', 9],
            ['gl-dingpot', 10],
        ]);
        expect(CAULDRON_PAIRS.flatMap(p => p.progressFlags)).toEqual(placed.map(([, selector]) => C.FILEPROG_49_PINK_CAULDRON_1_ACTIVE + selector - 1));
    });

    it('places one Jinjo of each colour in each Jinjo world, and none elsewhere', () => {
        const colours: readonly number[] = [C.ACTOR_60_JINJO_BLUE, C.ACTOR_62_JINJO_GREEN, C.ACTOR_5F_JINJO_ORANGE, C.ACTOR_61_JINJO_PINK, C.ACTOR_5E_JINJO_YELLOW];
        const perLevel = new Map<number, number[]>();
        for (const place of BK_LOCATIONS) {
            for (const a of readSetup(asset(SETUP_ASSET_BASE + place.mapId)).actors) {
                const colour = colours.indexOf(a.actorId);
                if (colour < 0) continue;
                const counts = perLevel.get(place.level) ?? [0, 0, 0, 0, 0];
                counts[colour] = (counts[colour] ?? 0) + 1;
                perLevel.set(place.level, counts);
            }
        }
        expect(new Set(perLevel.keys())).toEqual(new Set(NOTE_LEVELS.map(l => l.id)));
        for (const [level, counts] of perLevel) {
            expect([level, counts]).toEqual([level, level === C.LEVEL_1_MUMBOS_MOUNTAIN ? [1, 0, 1, 1, 1] : [1, 1, 1, 1, 1]]);
        }
    });

    /*
     * The rewards handed out (given.ts): each over a drawn floor or water of the map its giver's
     * code runs in (props included); a giver's map put wrong lands it over nothing, as Clanker's
     * tooth jiggy did in Clanker's Cavern before it was moved inside Clanker. Many hang well above
     * the floor, where the code spawns them (the Click Clock Wood flower's tops the grown
     * beanstalk, an actor the map doesn't draw).
     */
    it('puts every reward handed out over a drawn floor or water of its own map', () => {
        for (const g of GIVEN) {
            const m = read(g.mapId);
            const slug = (g.kind === 'jiggy' ? JIGGIES : HONEYCOMBS).find(c => c.id === g.id)?.slug;
            const pin = m.collectibles.find(p => p.id === `${g.kind}-${slug}`);
            if (!pin) throw new Error(`map ${g.mapId}: no pin for ${g.kind} ${g.id}`);
            const drops = groundDrops([...m.surfaces, ...m.props], { x: pin.world[0], y: pin.world[1], z: pin.world[2] }).filter(dy => dy >= -REWARD_INTO_GROUND);
            expect([pin.id, drops.length > 0]).toEqual([pin.id, true]);
        }
    });

    /* the checklists' Where lines (collectible-places.ts) name the place each pin is in, no more and no fewer */
    it('places every jiggy, honeycomb piece, Mumbo token and Jinjo where its checklist row says', () => {
        const pinned = BK_LOCATIONS.map(p => {
            const ids = read(p.mapId).collectibles.map(c => c.id.replace(/^(token-\d+)-\d+$/, '$1'));
            return [p.slug, [...new Set(ids)].filter(id => /^(jiggy|honeycomb|token|jinjo)-/.test(id)).sort()] as const;
        });
        const listed = (slug: string) => {
            const h = PLACE_HOLDINGS[slug];
            return [
                ...(h?.jiggies ?? []).map(j => `jiggy-${j}`),
                ...(h?.honeycombs ?? []).map(j => `honeycomb-${j}`),
                ...(h?.tokens ?? []).map(j => `token-${j}`),
                ...(h?.jinjos ?? []).map(j => `jinjo-${j}`),
            ].sort();
        };
        expect(pinned.flatMap(([, ids]) => ids).length).toBeGreaterThan(200);
        for (const [slug, ids] of pinned) expect([slug, listed(slug)]).toEqual([slug, ids]);
        expect(Object.keys(PLACE_HOLDINGS).filter(slug => !BK_LOCATIONS.some(p => p.slug === slug))).toEqual([]);
    });

    it('stands more actor markers on a drawn floor with the model props', () => {
        let without = 0;
        let withProps = 0;
        const gained = new Map<string, number>();
        for (const place of BK_LOCATIONS) {
            const m = read(place.mapId);
            const all = [...m.surfaces, ...m.props];
            for (const a of readSetup(asset(SETUP_ASSET_BASE + place.mapId)).actors) {
                const before = groundDrops(m.surfaces, a).some(dy => Math.abs(dy) <= MARKER_ON_FLOOR);
                const after = groundDrops(all, a).some(dy => Math.abs(dy) <= MARKER_ON_FLOOR);
                if (before) without++;
                if (after) withProps++;
                if (after && !before) gained.set(place.slug, (gained.get(place.slug) ?? 0) + 1);
            }
        }
        expect({ without, withProps }).toEqual({ without: 1957, withProps: 1978 });
        expect(Object.fromEntries(gained)).toEqual({
            'mm-mumbos-mountain': 1,
            'ttc-blubbers-ship': 1,
            'cc-clankers-cavern': 2,
            'bgs-bubblegloop-swamp': 1,
            'gv-gobis-valley': 1,
            'mmm-church': 1,
            'cc-inside-clanker': 3,
            'mmm-tumblars-shed': 1,
            'mmm-bedroom': 1,
            'rbb-rusty-bucket-bay': 1,
            'rbb-warehouse': 1,
            'ccw-summer': 2,
            'ccw-autumn': 3,
            'gl-fp-lobby': 1,
            'gl-ccw-lobby': 1,
        });
    });
});

function locationOf(outputs: readonly AssetOutput[]) {
    const location = outputs.find(o => o.kind === 'location');
    if (location?.kind !== 'location' || !location.location.map) throw new Error('no location map');
    return location.location.map;
}

/** How far a point is above each floor or water triangle under it. */
function groundDrops(surfaces: readonly BkSurface[], s: Pick<BkExit, 'x' | 'y' | 'z'>): number[] {
    return surfaces
        .filter(t => t.kind === 'floor' || t.kind === 'water')
        .flatMap(({ corners: [a, b, c] }) => {
            const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
            if (d === 0) return [];
            const u = ((s.x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (s.z - a[2])) / d;
            const v = ((b[0] - a[0]) * (s.z - a[2]) - (s.x - a[0]) * (b[2] - a[2])) / d;
            if (u < 0 || v < 0 || u + v > 1) return [];
            return [s.y - (a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))];
        });
}

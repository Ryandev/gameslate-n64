import fs from 'node:fs';
import zlib from 'node:zlib';
import { AssetOutputSchema, LocationMetaSchema, selectMapLayer, worldToMapPoint, type AssetOutput } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { OFFSETS as O, SIZES } from './addresses.js';
import { assetReader, gunzipAsset, US_ASSETS, type AssetSegment } from './asset-table.js';
import { DK64_US, dk64Extractor, MAPPED_MAPS } from './assets.js';
import { floorKind, readFloors, readMapHeader, readSpawnPoints, readWalls, readWaterSurfaces, triangleOffsets, type Surface, type Vec3 } from './collision.js';
import { mapReader, type DkMapData } from './map-reader.js';
import { mapToLocation } from './map.js';
import { ID_SLUG, MAP_COUNT, MAPS } from './maps.js';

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

const words = (...ws: number[]) => {
    const out = new Uint8Array(ws.length * 4);
    ws.forEach((w, i) => new DataView(out.buffer).setUint32(i * 4, w >>> 0));
    return out;
};

const s16s = (...vs: number[]) => {
    const out = new Uint8Array(vs.length * 2);
    vs.forEach((v, i) => new DataView(out.buffer).setInt16(i * 2, v));
    return out;
};

/** An asset table entry: stored bytes, no asset, or a redirect to another asset's index. */
type Entry = Uint8Array | null | { redirect: number };

/** A gzip member as node's zlib writes it (FLG 0). */
const gzipped = (bytes: Uint8Array): Uint8Array => new Uint8Array(zlib.gzipSync(bytes));

/** A gzip member with FNAME set and this name, the form most of the game's streams take. */
const gzippedNamed = (bytes: Uint8Array, name = 'asset.bin'): Uint8Array =>
    concat([new Uint8Array([0x1f, 0x8b, 8, 0x08, 0, 0, 0, 0, 0, 3]), new TextEncoder().encode(name), new Uint8Array([0]), new Uint8Array(zlib.deflateRawSync(bytes))]);

function segmentBytes(tables: ReadonlyMap<number, readonly Entry[]>): Uint8Array {
    const dir = new Uint8Array(0x80);
    const parts: Uint8Array[] = [dir];
    let at = dir.length;
    for (const [table, entries] of tables) {
        new DataView(dir.buffer).setUint32(table * 4, at);
        const dataStart = at + (entries.length + 1) * 4;
        const list: number[] = [];
        const data: Uint8Array[] = [];
        let offset = dataStart;
        for (const e of entries) {
            if (e === null) list.push(offset);
            else if (e instanceof Uint8Array) {
                list.push(offset);
                data.push(e);
                offset += e.length;
            } else {
                list.push((offset | 0x80000000) >>> 0);
                data.push(concat([s16s(e.redirect), new Uint8Array(6)]));
                offset += 8;
            }
        }
        list.push(offset);
        parts.push(words(...list), ...data);
        at = offset;
    }
    return concat(parts);
}

const at0 = (segment: Uint8Array): AssetSegment => ({ start: 0, end: segment.length });

/** A floor or wall list: the count, then each cell's end offset and its 24-byte triangles. */
function triangleList(cells: ReadonlyArray<readonly Uint8Array[]>): Uint8Array {
    const parts: Uint8Array[] = [words(cells.flat().length)];
    let at = 4;
    for (const cell of cells) {
        at += 4 + cell.length * 0x18;
        parts.push(words(at), ...cell);
    }
    return concat(parts);
}

/** A floor triangle as stored: x[3], y[3], z[3] in world units × 6, the flags, then four bytes. */
const floorTri = (corners: readonly Vec3[], flags = 0) =>
    concat([s16s(...[0, 1, 2].flatMap(axis => corners.map(c => c[axis] ?? 0).map(v => v * 6))), s16s(flags), new Uint8Array(4)]);

/** A wall triangle as stored: each corner's x, y, z in world units, then six bytes. */
const wallTri = (corners: readonly Vec3[]) => concat([s16s(...corners.flat()), new Uint8Array(6)]);

interface WaterSpec {
    x: [number, number];
    z: [number, number];
    y: number;
    kind: number;
}

/** A map file: the header (one cell per list), then the water surfaces. */
function mapFile(opts: { gzip?: number; water?: readonly WaterSpec[]; wallBytes?: number; floorBytes?: number } = {}): Uint8Array {
    const water = opts.water ?? [];
    const out = new Uint8Array(SIZES.MapFileHeader + 4 + water.length * SIZES.WaterSurfaceDef);
    const v = new DataView(out.buffer);
    v.setInt32(O['MapFileHeader.staticCollisionSize'], opts.wallBytes ?? 0);
    v.setUint32(O['MapFileHeader.collisionMeshSize'], opts.floorBytes ?? 0);
    v.setUint8(O['MapFileHeader.gzipFlags'], opts.gzip ?? 0);
    for (const f of ['staticCellsX', 'staticCellsZ', 'meshCellsX', 'meshCellsZ'] as const) v.setInt16(O[`MapFileHeader.${f}`], 1);
    v.setInt32(O['MapFileHeader.waterSurfacesOff'], SIZES.MapFileHeader);
    v.setUint32(SIZES.MapFileHeader, water.length);
    water.forEach((w, i) => {
        const def = SIZES.MapFileHeader + 4 + i * SIZES.WaterSurfaceDef;
        v.setInt16(def + O['WaterSurfaceDef.minX'], w.x[0]);
        v.setInt16(def + O['WaterSurfaceDef.maxX'], w.x[1]);
        v.setInt16(def + O['WaterSurfaceDef.minZ'], w.z[0]);
        v.setInt16(def + O['WaterSurfaceDef.maxZ'], w.z[1]);
        v.setInt16(def + O['WaterSurfaceDef.surfaceY'], w.y);
        v.setUint8(def + O['WaterSurfaceDef.collisionKind'], w.kind);
    });
    return out;
}

const spawn = (x: number, y: number, z: number, kind = 0) => {
    const out = new Uint8Array(SIZES.SpawnPoint);
    const v = new DataView(out.buffer);
    v.setInt16(O['SpawnPoint.x'], x);
    v.setInt16(O['SpawnPoint.y'], y);
    v.setInt16(O['SpawnPoint.z'], z);
    v.setUint8(O['SpawnPoint.spawnKind'], kind);
    return out;
};

/* a ground square at y 0 from (0, 0) to (1000, 1000), wound to face up as the game's floors are */
const GROUND: Vec3[][] = [
    [
        [0, 0, 0],
        [0, 0, 1000],
        [1000, 0, 0],
    ],
    [
        [1000, 0, 0],
        [0, 0, 1000],
        [1000, 0, 1000],
    ],
];
const LEDGE: Vec3[] = [
    [100, 200, 100],
    [100, 200, 300],
    [300, 200, 100],
];
const WALL: Vec3[] = [
    [0, 0, 0],
    [1000, 0, 0],
    [0, 200, 0],
];

/** A ROM's asset tables for two maps: map 0 with these lists, map 1 redirecting to map 0. */
function mapTables(opts: { gzip?: number; spawns?: Uint8Array | null } = {}): Map<number, Entry[]> {
    const floors = triangleList([[...GROUND.map(t => floorTri(t)), floorTri(LEDGE)]]);
    const walls = triangleList([[wallTri(WALL)]]);
    const gzip = opts.gzip ?? 3;
    const header = mapFile({ gzip, wallBytes: walls.length, floorBytes: floors.length, water: [{ x: [600, 900], z: [600, 900], y: -10, kind: 1 }] });
    return new Map<number, Entry[]>([
        [1, [gzipped(header), { redirect: 0 }]],
        [2, [gzip & 1 ? gzipped(walls) : walls, { redirect: 0 }]],
        [3, [gzip & 2 ? gzippedNamed(floors) : floors, { redirect: 0 }]],
        [0x17, [opts.spawns === undefined ? concat([spawn(500, 0, 500), spawn(200, 200, 200, 1)]) : opts.spawns, { redirect: 0 }]],
        [0x1a, [null, words(header.length, header.length)]],
    ]);
}

/** A z64 ROM with this game code, the segment at the US ROM's place, padded to its end when `full`. */
function romWith(segment: Uint8Array, code = 'NDOE', full = false): Uint8Array {
    const rom = new Uint8Array(full ? US_ASSETS.end : US_ASSETS.start + segment.length);
    new DataView(rom.buffer).setUint32(0, 0x80371240);
    rom.set([...code].map(c => c.charCodeAt(0)), 0x3b);
    rom.set(segment, US_ASSETS.start);
    return rom;
}

/* ---------- the asset tables ---------- */

describe('the asset tables (asset-table.ts)', () => {
    const a = new Uint8Array([1, 2, 3]);
    const b = new Uint8Array([4, 5]);
    const seg = segmentBytes(new Map([[3, [a, null, { redirect: 0 }, b]]]));
    const read = assetReader(seg, at0(seg));

    it('reads each asset by index, an empty one as none, and a redirect as the asset it names', () => {
        expect([...(read(3, 0) ?? [])]).toEqual([1, 2, 3]);
        expect(read(3, 1)).toBeNull();
        expect([...(read(3, 2) ?? [])]).toEqual([1, 2, 3]);
        expect([...(read(3, 3) ?? [])]).toEqual([4, 5]);
    });

    it('refuses an index past the table, a table past 32, and a segment past the ROM', () => {
        expect(() => read(3, 4)).toThrow(/no asset 4 in table 3 \(it has 4\)/);
        expect(() => read(3, -1)).toThrow(/no asset -1/);
        expect(() => read(32, 0)).toThrow(/no asset table 32/);
        expect(() => assetReader(seg, { start: 0, end: seg.length + 1 })).toThrow(/past the ROM/);
    });

    it('refuses a redirect loop', () => {
        const loop = segmentBytes(new Map([[2, [{ redirect: 1 }, { redirect: 0 }]]]));
        expect(() => assetReader(loop, at0(loop))(2, 0)).toThrow(/redirects more than 4 times/);
    });

    it('refuses a table whose first asset starts before its words end, and one past the segment', () => {
        const bad = new Uint8Array(0x90);
        new DataView(bad.buffer).setUint32(0, 0x80);
        new DataView(bad.buffer).setUint32(0x80, 0x80);
        expect(() => assetReader(bad, at0(bad))(0, 0)).toThrow(/isn't a list of words/);
        new DataView(bad.buffer).setUint32(4, 0x8e);
        expect(() => assetReader(bad, at0(bad))(1, 0)).toThrow(/starts past the asset segment/);
        new DataView(bad.buffer).setUint32(0x80, 0x94);
        expect(() => assetReader(bad, at0(bad))(0, 0)).toThrow(/isn't a list of words/);
        new DataView(bad.buffer).setUint32(0x80, 0x8a);
        expect(() => assetReader(bad, at0(bad))(0, 0)).toThrow(/isn't a list of words/);
    });

    it('refuses a redirect from past the asset segment', () => {
        const seg2 = concat([new Uint8Array(0x80), words(0x8c, 0, 0x8c)]);
        const v = new DataView(seg2.buffer);
        v.setUint32(0, 0x80);
        v.setUint32(0x84, (0x80000000 | (seg2.length - 1)) >>> 0);
        expect(() => assetReader(seg2, at0(seg2))(0, 1)).toThrow(/redirects from past the asset segment/);
    });

    it('refuses an asset that ends before it starts', () => {
        const seg2 = concat([new Uint8Array(0x80), words(0x8c, 0x90, 0x8c)]);
        new DataView(seg2.buffer).setUint32(0, 0x80);
        expect(() => assetReader(seg2, at0(seg2))(0, 1)).toThrow(/runs from 0x90 to 0x8c/);
    });

    it('refuses an asset that ends past the asset segment', () => {
        const seg2 = concat([new Uint8Array(0x80), words(0x88, 0x94)]);
        new DataView(seg2.buffer).setUint32(0, 0x80);
        expect(() => assetReader(seg2, at0(seg2))(0, 0)).toThrow(/runs from 0x88 to 0x94/);
    });
});

describe('gunzipping an asset (asset-table.ts)', () => {
    const plain = new Uint8Array(Array.from({ length: 300 }, (_, i) => (i * 7) % 251));
    const withFlags = (flags: number) => {
        const stream = gzipped(plain);
        stream[3] = flags;
        return stream;
    };

    it('unpacks a member with no flags and one with FNAME', () => {
        expect([...gunzipAsset(gzipped(plain), plain.length, 'x')]).toEqual([...plain]);
        expect([...gunzipAsset(gzippedNamed(plain), plain.length, 'x')]).toEqual([...plain]);
        expect([...gunzipAsset(gzippedNamed(plain, ''), plain.length, 'x')]).toEqual([...plain]);
    });

    it.each([0x01, 0x02, 0x04, 0x10, 0x20].map(flag => [flag.toString(16), flag] as const))('refuses flag 0x%s, never seen in the game', (_hex, flag) => {
        expect(() => gunzipAsset(withFlags(flag), plain.length, 'asset 7')).toThrow(`asset 7 has gzip flags 0x${flag.toString(16)}`);
        expect(() => gunzipAsset(withFlags(flag | 0x08), plain.length, 'asset 7')).toThrow(`gzip flags 0x${(flag | 0x08).toString(16)}`);
    });

    it('refuses a wrong magic, a method other than deflate and a short stream', () => {
        const badMagic = gzipped(plain);
        badMagic[1] = 0x8c;
        expect(() => gunzipAsset(badMagic, plain.length, 'asset 7')).toThrow(/asset 7 .*gzip magic/);
        const notDeflate = gzipped(plain);
        notDeflate[2] = 7;
        expect(() => gunzipAsset(notDeflate, plain.length, 'asset 7')).toThrow(/asset 7 isn't deflated/);
        expect(() => gunzipAsset(gzipped(plain).subarray(0, 9), plain.length, 'asset 7')).toThrow(/asset 7 is 9 bytes/);
    });

    it('refuses a name with no zero byte before the end', () => {
        const unterminated = concat([new Uint8Array([0x1f, 0x8b, 8, 0x08, 0, 0, 0, 0, 0, 3]), new TextEncoder().encode('asset.bin')]);
        expect(() => gunzipAsset(unterminated, plain.length, 'asset 7')).toThrow(/asset 7.*runs past its end/);
    });

    it('refuses a stream that unpacks to another size', () => {
        expect(() => gunzipAsset(gzipped(plain), plain.length + 1, 'asset 7')).toThrow(`asset 7 unpacks to ${plain.length} bytes, not ${plain.length + 1}`);
    });
});

describe('the map header (collision.ts)', () => {
    it('reads the grids, and the gzipped sizes only for the lists the flags gzip', () => {
        expect(readMapHeader(mapFile({ gzip: 3, wallBytes: 10, floorBytes: 20 }))).toEqual({ wallBytes: 10, floorBytes: 20, wallCells: 1, floorCells: 1 });
        expect(readMapHeader(mapFile({ gzip: 2, wallBytes: 10, floorBytes: 20 }))).toMatchObject({ wallBytes: null, floorBytes: 20 });
        expect(readMapHeader(mapFile({ gzip: 1, wallBytes: 10, floorBytes: 20 }))).toMatchObject({ wallBytes: 10, floorBytes: null });
    });

    it('refuses a short header, an unknown gzip flag and an empty grid', () => {
        expect(() => readMapHeader(new Uint8Array(SIZES.MapFileHeader - 1))).toThrow(/shorter than its header/);
        expect(() => readMapHeader(mapFile({ gzip: 4 }))).toThrow(/gzip flags 0x4/);
        const flat = mapFile();
        new DataView(flat.buffer).setInt16(O['MapFileHeader.meshCellsZ'], 0);
        expect(() => readMapHeader(flat)).toThrow(/a collision grid of 1 × 0 cells/);
    });
});

describe('the collision lists (collision.ts)', () => {
    const list = triangleList([[floorTri(LEDGE)], [], [floorTri(LEDGE), floorTri(LEDGE)]]);

    it('finds every triangle across the cells', () => {
        expect(triangleOffsets(list, 3, 'x')).toEqual([8, 40, 64]);
    });

    it('refuses a count that disagrees, bytes after the last cell, and a cell of part triangles', () => {
        const miscounted = list.slice();
        new DataView(miscounted.buffer).setInt32(0, 4);
        expect(() => triangleOffsets(miscounted, 3, 'x')).toThrow(/x: 3 triangles in the cells, 4 counted/);
        expect(() => triangleOffsets(list, 2, 'x')).toThrow(/x: 52 bytes after the last cell/);
        expect(() => triangleOffsets(list, 4, 'x')).toThrow(/x: cell 3 starts past the end/);
        const torn = list.slice();
        new DataView(torn.buffer).setUint32(4, 30);
        expect(() => triangleOffsets(torn, 3, 'x')).toThrow(/x: cell 0 runs from 8 to 30/);
        const past = list.slice();
        /* whole triangles, but past the list's end */
        new DataView(past.buffer).setUint32(4, 8 + 4 * 0x18);
        expect(() => triangleOffsets(past, 3, 'x')).toThrow(/x: cell 0 runs from 8 to 104/);
        /* whole triangles, but backwards: cell 2 (after the empty cell 1) starts at 40 */
        const back = list.slice();
        new DataView(back.buffer).setUint32(36, 40 - 0x18);
        expect(() => triangleOffsets(back, 3, 'x')).toThrow(/x: cell 2 runs from 40 to 16/);
        expect(() => triangleOffsets(new Uint8Array(2), 1, 'x')).toThrow(/too short/);
    });

    const UP: [Vec3, Vec3, Vec3] = [
        [0, 0, 0],
        [0, 0, 10],
        [10, 0, 0],
    ];
    const DOWN: [Vec3, Vec3, Vec3] = [UP[0], UP[2], UP[1]];
    const UPRIGHT: [Vec3, Vec3, Vec3] = [
        [0, 0, 0],
        [10, 0, 0],
        [0, 10, 0],
    ];
    /* one row per branch of collisionTestStaticMeshFloor */
    it.each([
        ['a floor wound up', UP, 0, 'floor'],
        ['an underside', DOWN, 0, null],
        ['an upright triangle, even as water', UPRIGHT, 1, null],
        ['water wound up', UP, 1, 'water'],
        ['water wound down', DOWN, 1, 'water'],
        ['a void plane', UP, 0x4000, null],
        ['a void plane with a hazard bit', UP, 0x4010, null],
        ['a contact hazard', UP, 0x10, 'hazard'],
        ['a damaging floor, wound down', DOWN, 0x40, 'hazard'],
        ['a player-state marker', UP, 0x800, null],
        ['a hazard flagged water', UP, 0x11, 'hazard'],
        ['a floor with flags the query ignores', UP, 0x2 | 0x4 | 0x8 | 0x20 | 0x100 | 0x200 | 0x400 | 0x1000 | 0x2000, 'floor'],
    ] as const)('sorts %s', (_, corners, flags, kind) => {
        expect(floorKind(corners, flags)).toBe(kind);
    });

    it('reads floors in world units (stored × 6), keeping what is drawn', () => {
        const floors = triangleList([[floorTri(LEDGE), floorTri([LEDGE[0], LEDGE[2], LEDGE[1]] as Vec3[]), floorTri(LEDGE, 1)]]);
        expect(readFloors(floors, 1)).toEqual([
            { kind: 'floor', corners: LEDGE },
            { kind: 'water', corners: LEDGE },
        ]);
    });

    it('skips a floor with no footprint in the stored units, whatever dividing by 6 leaves', () => {
        /*
         * Corners collinear in x/z, so the stored cross product is exactly 0. Divided by 6 first, the
         * water row's cross product is non-zero (water skips the winding test, so any sign draws it),
         * and the floor row's rounds to about -3e-17, wound up, so it was drawn as a floor.
         */
        const wet = concat([s16s(7, 14, 21, 0, 0, 0, 13, 26, 39), s16s(1), new Uint8Array(4)]);
        const edgeOn = concat([s16s(1, 2, 4, 0, 0, 0, 1, 3, 7), s16s(0), new Uint8Array(4)]);
        expect(readFloors(triangleList([[wet]]), 1)).toEqual([]);
        expect(readFloors(triangleList([[edgeOn]]), 1)).toEqual([]);
    });

    it('reads walls in world units, corner by corner', () => {
        expect(readWalls(triangleList([[wallTri(WALL)]]), 1)).toEqual([{ kind: 'wall', corners: WALL }]);
    });

    it('reads each wall coordinate from its own probed offset', () => {
        /* nine different values, so a field read from a neighbour's offset shows */
        const distinct: Vec3[] = [
            [1, 2, 3],
            [4, 5, 6],
            [7, 8, 9],
        ];
        expect(readWalls(triangleList([[wallTri(distinct)]]), 1)).toEqual([{ kind: 'wall', corners: distinct }]);
    });

    it('reads each floor coordinate from its own probed offset', () => {
        /* nine different values (stored × 6), wound to face up as UP is, so a field read from a neighbour's offset shows */
        const distinct: Vec3[] = [
            [1, 2, 3],
            [4, 5, 9],
            [8, 6, 7],
        ];
        expect(readFloors(triangleList([[floorTri(distinct)]]), 1)).toEqual([{ kind: 'floor', corners: distinct }]);
    });
});

describe('the water surfaces (collision.ts)', () => {
    const rect = (kind: number): WaterSpec => ({ x: [10, 20], z: [30, 50], y: 7, kind });

    it('draws each as two triangles, by its collision kind', () => {
        const surfaces = readWaterSurfaces(mapFile({ water: [rect(0), rect(1), rect(2), rect(3)] }));
        expect(surfaces.map(s => s.kind)).toEqual(['floor', 'floor', 'water', 'water', 'hazard', 'hazard', 'hazard', 'hazard']);
        expect(surfaces.slice(0, 2).map(s => s.corners)).toEqual([
            [
                [10, 7, 30],
                [20, 7, 30],
                [20, 7, 50],
            ],
            [
                [10, 7, 30],
                [20, 7, 50],
                [10, 7, 50],
            ],
        ]);
        expect(readWaterSurfaces(mapFile())).toEqual([]);
    });

    it('refuses an unknown kind, an empty rectangle, a list outside the file and a count past its byte', () => {
        expect(() => readWaterSurfaces(mapFile({ water: [rect(4)] }))).toThrow(/collision kind 4, past enum SurfaceKind/);
        expect(() => readWaterSurfaces(mapFile({ water: [{ ...rect(1), x: [20, 20] }] }))).toThrow(/spans x 20..20/);
        const outside = mapFile();
        new DataView(outside.buffer).setInt32(O['MapFileHeader.waterSurfacesOff'], outside.length);
        expect(() => readWaterSurfaces(outside)).toThrow(/outside the map file/);
        new DataView(outside.buffer).setInt32(O['MapFileHeader.waterSurfacesOff'], 0);
        expect(() => readWaterSurfaces(outside)).toThrow(/water surfaces at 0, outside the map file/);
        const wide = mapFile();
        new DataView(wide.buffer).setUint32(SIZES.MapFileHeader, 0x100);
        expect(() => readWaterSurfaces(wide)).toThrow(/more than its low byte/);
        const long = mapFile({ water: [rect(1)] });
        new DataView(long.buffer).setUint32(SIZES.MapFileHeader, 2);
        expect(() => readWaterSurfaces(long)).toThrow(/2 water surfaces run past the map file/);
    });
});

describe('the spawn points (collision.ts)', () => {
    it('reads every kind as a point the kong starts at, numbered by exit', () => {
        expect(readSpawnPoints(concat([spawn(1, 2, 3), spawn(4, 5, 6, 1), spawn(-7, 8, 9, 2)]))).toEqual([
            { exit: 0, x: 1, y: 2, z: 3 },
            { exit: 1, x: 4, y: 5, z: 6 },
            { exit: 2, x: -7, y: 8, z: 9 },
        ]);
        expect(readSpawnPoints(null)).toEqual([]);
    });

    it('refuses a kind playerWarpToSpawnPoint has no case for, and a part record', () => {
        expect(() => readSpawnPoints(concat([spawn(1, 2, 3), spawn(1, 2, 3, 3)]))).toThrow(/spawn point 1 has kind 3/);
        expect(() => readSpawnPoints(new Uint8Array(15))).toThrow(/15 bytes aren't whole 10-byte records/);
    });
});

/* ---------- the map reader ---------- */

describe('the map reader (map-reader.ts)', () => {
    const readerFor = (tables: Map<number, Entry[]>) => {
        const seg = segmentBytes(tables);
        return mapReader(seg, at0(seg));
    };

    it.each([0, 1, 2, 3])('reads floors, water, walls and spawns, with gzip flags %i', gzip => {
        const map = readerFor(mapTables({ gzip }))(0);
        expect(map.surfaces.map(s => s.kind)).toEqual(['floor', 'floor', 'floor', 'water', 'water', 'wall']);
        expect(map.exits).toEqual([
            { exit: 0, x: 500, y: 0, z: 500 },
            { exit: 1, x: 200, y: 200, z: 200 },
        ]);
    });

    it('reads a map whose entries redirect to another, and one with no spawn points', () => {
        expect(readerFor(mapTables())(1).surfaces).toHaveLength(6);
        expect(readerFor(mapTables({ spawns: null }))(0).exits).toEqual([]);
    });

    it('refuses a map with no file, one past the table of sizes, and a file of the wrong size', () => {
        const tables = mapTables();
        tables.set(1, [null, { redirect: 0 }]);
        expect(() => readerFor(tables)(0)).toThrow(/map 0 has no map file/);
        expect(() => readerFor(mapTables())(2)).toThrow(/map 2 is past the table of unpacked sizes/);
        const sized = mapTables();
        sized.set(0x1a, [null, words(1, 1)]);
        expect(() => readerFor(sized)(0)).toThrow(/map 0's file unpacks to \d+ bytes, not 1/);
        const unsized = mapTables();
        unsized.set(0x1a, [null, null]);
        expect(() => readerFor(unsized)).toThrow(/no table of unpacked sizes/);
    });
});

/* ---------- the drawing ---------- */

const drawnAngle = (du: number, dv: number) => ((Math.atan2(du, -dv) * 180) / Math.PI + 360) % 360;
const flat = (kind: Surface['kind'], y: number, at = 0): Surface => ({
    kind,
    corners: [
        [at, y, 0],
        [at, y, 100],
        [at + 100, y, 0],
    ],
});

const GROUND_BANDS = ['#3d3a24', '#565232', '#706b42', '#8c8656'];
const WATER = '#2f6f9f';
const HAZARD = '#a8452f';
const MAP: DkMapData = {
    surfaces: [flat('floor', 0, 0), flat('floor', 0, 1000), { kind: 'wall', corners: [WALL[0] ?? [0, 0, 0], WALL[1] ?? [0, 0, 0], WALL[2] ?? [0, 0, 0]] }],
    exits: [
        { exit: 0, x: 50, y: 0, z: 50 },
        { exit: 1, x: 1050, y: 0, z: 20 },
        { exit: 2, x: 500, y: 10, z: 0 },
    ],
};

describe('the Donkey Kong 64 map (map.ts)', () => {
    const { drawing, location } = mapToLocation({ id: 'jungle-japes', name: 'Jungle Japes' }, MAP);
    const map = location.map;
    const layer = map?.layers[0];
    if (!map || !layer) throw new Error('no map');

    it('draws the map on one layer, whatever room is reported', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(map.layers.map(l => [l.id, l.rooms, l.svg])).toEqual([['jungle-japes', [], 'maps/jungle-japes.svg']]);
        for (const roomId of [undefined, 0, 7]) expect(selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0, ...(roomId === undefined ? {} : { roomId }) }, null, 0).layerId).toBe('jungle-japes');
    });

    /* a kong at yaw θ moves along (sin θ, cos θ): the drawn heading must point where he goes */
    it.each([0, 30, 90, 183, 315])('points the arrow where a kong at %i° walks', deg => {
        const rad = (deg * Math.PI) / 180;
        const from = { x: 500, y: 0, z: 50, headingDeg: deg };
        const to = { ...from, x: from.x + 100 * Math.sin(rad), z: from.z + 100 * Math.cos(rad) };
        const a = worldToMapPoint(layer, from);
        const b = worldToMapPoint(layer, to);
        expect(a.screenHeadingDeg).toBeCloseTo(drawnAngle(b.u - a.u, b.v - a.v) % 360, 6);
    });

    it('pins every spawn point by exit number, on the drawing', () => {
        expect(layer.landmarks.map(l => [l.id, l.label, l.world, l.kind])).toEqual([
            ['exit-0', 'Entrance 0', [50, 0, 50], 'entry'],
            ['exit-1', 'Entrance 1', [1050, 0, 20], 'entry'],
            ['exit-2', 'Entrance 2', [500, 10, 0], 'entry'],
        ]);
        for (const l of layer.landmarks) {
            const p = worldToMapPoint(layer, { x: l.world[0], y: l.world[1], z: l.world[2], headingDeg: 0 });
            expect([p.u >= 0 && p.u <= map.viewBox[0] + 1e-6, p.v >= 0 && p.v <= map.viewBox[1] + 1e-6]).toEqual([true, true]);
        }
    });

    it('adds corners to a map with fewer than three spawn points', () => {
        const one = mapToLocation({ id: 'x', name: 'X' }, { ...MAP, exits: [{ exit: 4, x: 50, y: 0, z: 50 }] }).location.map?.layers[0];
        expect(one?.landmarks.map(l => l.id)).toEqual(['exit-4', 'corner_0', 'corner_1']);
    });

    it('draws ground, then walls as lines over it', () => {
        expect(drawing.layers.map(l => [l.fill, l.stroke, l.paths.length])).toEqual([
            [GROUND_BANDS[0], undefined, 1],
            [GROUND_BANDS[2], undefined, 1],
            [undefined, '#e2e8f0', 1],
        ]);
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'x', drawing }).success).toBe(true);
    });

    it('draws eight bands of height rank low to high, water then ground then hazards in each', () => {
        const surfaces = [flat('floor', 50), flat('hazard', 50), flat('water', 50), ...Array.from({ length: 13 }, (_, i) => flat(i % 2 ? 'water' : 'floor', 100 + i))];
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces, exits: [] });
        expect(d.layers.map(l => [l.fill, l.paths.length])).toEqual([
            [WATER, 1],
            [GROUND_BANDS[0], 1],
            [GROUND_BANDS[0], 1],
            [HAZARD, 1],
            ...[1, 1, 2, 2, 3, 3].flatMap(band => [
                [WATER, 1],
                [GROUND_BANDS[band], 1],
            ]),
        ]);
    });

    it('stays within the drawing schema however the colours interleave', () => {
        const striped = Array.from({ length: 400 }, (_, i) => flat((['floor', 'water', 'hazard'] as const)[i % 3] ?? 'floor', i));
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces: [...striped, ...MAP.surfaces], exits: [] });
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'x', drawing: d }).success).toBe(true);
        expect(d.layers).toHaveLength(25);
    });

    it('frames on the walls too, so a spawn point past every floor but inside a wall stays on the drawing', () => {
        const floor: Surface = { kind: 'floor', corners: [[0, 0, 0], [0, 0, 100], [100, 0, 0]] };
        const wall: Surface = { kind: 'wall', corners: [[0, 0, 0], [0, 0, 500], [0, 100, 500]] };
        const framed = mapToLocation({ id: 'x', name: 'X' }, { surfaces: [floor, wall], exits: [{ exit: 0, x: 50, y: 0, z: 400 }, { exit: 1, x: 50, y: 0, z: 50 }, { exit: 2, x: 0, y: 0, z: 0 }] }).location.map;
        const only = framed?.layers[0];
        if (!framed || !only) throw new Error('no map');
        const p = worldToMapPoint(only, { x: 50, y: 0, z: 400, headingDeg: 0 });
        expect([p.u > 0 && p.u < framed.viewBox[0], p.v > 0 && p.v < framed.viewBox[1]]).toEqual([true, true]);
    });

    it('refuses a map with only walls', () => {
        expect(() => mapToLocation({ id: 'x', name: 'X' }, { surfaces: MAP.surfaces.filter(s => s.kind === 'wall'), exits: [] })).toThrow(/x: no floor to draw/);
    });
});

/* ---------- the extractor ---------- */

describe('the Donkey Kong 64 extractor', () => {
    /* Funky's Store is map 1, which mapTables redirects to map 0; 0x0C is a map the enum doesn't name */
    const UNNAMED = 0x0c;
    const romFor = (tables: Map<number, Entry[]>) => file('dk64.z64', romWith(segmentBytes(tables), 'NDOE', true));

    it('lists every map the kong walks on, and builds one from the ROM', () => {
        const extractor = dk64Extractor();
        const rom = romFor(mapTables());
        expect(extractor.listAssets([rom], 'files').assets.map(a => a.id)).toEqual(MAPPED_MAPS.map(m => m.slug));
        const slugs = MAPPED_MAPS.map(m => m.slug);
        /* maps the enum doesn't name are drawn too; menus, cutscenes and flat screens aren't */
        expect(slugs).toEqual(expect.arrayContaining(['map-0c', 'map-14', 'map-03', 'map-ac', 'map-d0']));
        for (const left of ['startup', 'main-menu', 'map-51', 'intro-story', 'map-98', 'dk-rap', 'level-intros', 'arcade', 'jetpac', 'map-00']) expect(slugs).not.toContain(left);
        expect(MAPPED_MAPS).toHaveLength(MAPS.length - 10);
        expect(() => extractor.buildAsset('map-98', [rom])).toThrow(/no Donkey Kong 64 place map-98/);
        /* a map the enum doesn't name builds as any other: map 0x0C here shares map 0's data */
        const upTo = (entries: readonly Entry[]) => [...entries, ...Array.from({ length: UNNAMED + 1 - entries.length }, (): Entry => ({ redirect: 0 }))];
        const tables = new Map([...mapTables()].map(([t, entries]) => [t, t === 0x1a ? entries : upTo(entries)]));
        const header = tables.get(1)?.[0];
        if (!(header instanceof Uint8Array)) throw new Error('no map file');
        tables.set(0x1a, [null, words(...Array.from({ length: UNNAMED + 1 }, () => zlib.gunzipSync(header).length))]);
        const unnamed = extractor.buildAsset(`map-0${UNNAMED.toString(16)}`, [romFor(tables)]);
        for (const o of unnamed) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        expect(unnamed.map(o => o.id)).toEqual(['map-0c', 'map-0c']);
        const outputs = extractor.buildAsset('funkys-store', [rom]);
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'funkys-store'],
            ['location', 'funkys-store'],
        ]);
    });

    it('reads a second ROM given to the same extractor, not the first one again', () => {
        const extractor = dk64Extractor();
        const exitsOf = (outputs: AssetOutput[]) => locationOf(outputs).layers[0]?.landmarks.filter(l => l.kind === 'entry').map(l => l.id);
        expect(exitsOf(extractor.buildAsset('funkys-store', [romFor(mapTables())]))).toEqual(['exit-0', 'exit-1']);
        expect(exitsOf(extractor.buildAsset('funkys-store', [romFor(mapTables({ spawns: spawn(1, 2, 3) }))]))).toEqual(['exit-0']);
    });

    it('says why it has nothing to build without the US ROM, and refuses a place it does not map', () => {
        const extractor = dk64Extractor();
        const pal = file('pal.z64', romWith(new Uint8Array(), 'NDOP'));
        expect(extractor.listAssets([pal], 'files').notes[0]).toMatch(/NDOP\.0; maps are built from the US ROM \(NDOE\.0\) only/);
        expect(extractor.listAssets([], 'files').notes[0]).toMatch(/No Donkey Kong 64 ROM found/);
        expect(extractor.listAssets([file('bk.z64', romWith(new Uint8Array(), 'NBKE'))], 'files').notes[0]).toMatch(/No Donkey Kong 64 ROM found/);
        expect(() => extractor.buildAsset('dk-rap', [romFor(mapTables())])).toThrow(/no Donkey Kong 64 place dk-rap/);
        expect(() => extractor.buildAsset('funkys-store', [pal])).toThrow(/no Donkey Kong 64 \(US\) ROM/);
        expect(DK64_US).toBe('NDOE.0');
    });

    it('refuses a ROM too short to hold the asset segment', () => {
        expect(() => dk64Extractor().buildAsset('funkys-store', [file('dk.z64', romWith(new Uint8Array(0x80)))])).toThrow(/past the ROM/);
    });
});

/* ---------- the player's ROM ---------- */

/*
 * Against the player's own US ROM, when given: DK64_ROM=<.z64>. Nothing read from it is
 * committed: which maps have files, the spawn points and the heights are all read in the test,
 * and only bounds are asserted.
 */
const ROM_PATH = process.env.DK64_ROM;
/*
 * Spawn points allowed to have no drawn floor or water under them: the kong arrives on an object
 * (a model's or an actor's floor, which the map's collision doesn't hold; README, Known Gaps).
 * The maps the enum names keep their old cap; over every place, a share no larger than that cap
 * allowed them.
 */
const MAX_NOTHING_UNDER_NAMED = 10;
/* our own tolerance for the maps slugged by id, as tight as the named maps' */
const MAX_NOTHING_UNDER_BY_ID = 5;
const MAX_NOTHING_UNDER_SHARE = 0.03;

/* most spawns stand on the ground; some drop in from above or start under water */
const ON_GROUND = 20;

describe.runIf(ROM_PATH)('a US ROM', () => {
    let built = new Map<string, AssetOutput[]>();
    let read: (mapId: number) => DkMapData = () => {
        throw new Error('not read');
    };
    beforeAll(() => {
        const rom = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const extractor = dk64Extractor();
        built = new Map(MAPPED_MAPS.map(m => [m.slug, extractor.buildAsset(m.slug, [file('dk64', rom)])]));
        read = mapReader(readRom(file('dk64', rom)).bytes, US_ASSETS);
    }, 120_000);

    it('reads every map that has a file, and builds every mapped place schema-valid', () => {
        /*
         * Every map reads with surfaces up to the first with no file; from there to the last id
         * none has one (an unbroken run at the end), and nothing else fails.
         */
        const errors = Array.from({ length: MAP_COUNT }, (_, m) => {
            try {
                expect([m, read(m).surfaces.length > 0]).toEqual([m, true]);
                return null;
            } catch (e) {
                return String(e);
            }
        });
        const firstMissing = errors.findIndex(e => e !== null);
        expect(firstMissing).toBeGreaterThan(Math.max(...MAPPED_MAPS.map(m => m.id)));
        errors.slice(firstMissing).forEach((e, i) => expect([firstMissing + i, e]).toEqual([firstMissing + i, expect.stringMatching(/has no map file/)]));
        expect(built.size).toBe(MAPPED_MAPS.length);
        for (const outputs of built.values()) for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        for (const wet of ['dk-isles', 'gloomy-galleon', 'training-grounds']) {
            const floorplan = built.get(wet)?.find(o => o.kind === 'floorplan');
            const fills = floorplan?.kind === 'floorplan' ? floorplan.drawing.layers.map(l => l.fill) : [];
            expect([wet, fills.includes(WATER)]).toEqual([wet, true]);
        }
    });

    /*
     * The projection check: each spawn point lands inside the drawing, over a drawn floor or water
     * but for a few that arrive on objects; most stand on it.
     */
    it('puts every spawn point on the drawing, over a drawn floor or water, and most on it', () => {
        let checked = 0;
        let grounded = 0;
        let nothingUnder = 0;
        let nothingUnderNamed = 0;
        let nothingUnderById = 0;
        for (const place of MAPPED_MAPS) {
            const m = read(place.id);
            const map = locationOf(built.get(place.slug) ?? []);
            const only = map.layers[0];
            if (!only) throw new Error(`${place.slug}: no layer`);
            for (const e of m.exits) {
                const p = worldToMapPoint(only, { ...e, headingDeg: 0 });
                expect([place.slug, p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]]).toEqual([place.slug, true]);
                const drops = groundDrops(m.surfaces, e);
                if (drops.length === 0) nothingUnder++;
                if (drops.length === 0 && !ID_SLUG.test(place.slug)) nothingUnderNamed++;
                if (drops.length === 0 && ID_SLUG.test(place.slug)) nothingUnderById++;
                if (drops.some(dy => Math.abs(dy) <= ON_GROUND)) grounded++;
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(300);
        expect(nothingUnderNamed).toBeLessThanOrEqual(MAX_NOTHING_UNDER_NAMED);
        expect(nothingUnderById).toBeLessThanOrEqual(MAX_NOTHING_UNDER_BY_ID);
        expect(nothingUnder / checked).toBeLessThanOrEqual(MAX_NOTHING_UNDER_SHARE);
        expect(grounded / checked).toBeGreaterThan(0.8);
    });
});

function locationOf(outputs: readonly AssetOutput[]) {
    const location = outputs.find(o => o.kind === 'location');
    if (location?.kind !== 'location' || !location.location.map) throw new Error('no location map');
    return location.location.map;
}

/** How far a point is above each floor, water or hazard triangle under it. */
function groundDrops(surfaces: readonly Surface[], s: { x: number; y: number; z: number }): number[] {
    return surfaces
        .filter(t => t.kind !== 'wall')
        .flatMap(({ corners: [a, b, c] }) => {
            const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
            if (d === 0) return [];
            const u = ((s.x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (s.z - a[2])) / d;
            const v = ((b[0] - a[0]) * (s.z - a[2]) - (s.x - a[0]) * (b[2] - a[2])) / d;
            if (u < 0 || v < 0 || u + v > 1) return [];
            return [s.y - (a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))];
        });
}

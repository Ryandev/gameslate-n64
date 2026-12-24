import fs from 'node:fs';
import zlib from 'node:zlib';
import { isValidAssetOutput, LocationMetaSchema, selectMapLayer, worldToMapPoint, type AssetOutput, type MapLandmark } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { flatLayers, shadedHeights } from '../shaded-drawing.testing.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { assetReader, gunzipAsset, US_ASSETS, type AssetSegment } from './asset-table.js';
import { DK64_US, dk64ExtractorIndexedBy, HUD_ICON_ASSET, MAPPED_MAPS } from './assets.js';
import { floorKind, readFloors, readMapHeader, readSpawnPoints, readWalls, readWaterSurfaces, triangleOffsets, type Surface, type Vec3 } from './collision.js';
import { MAP_HOLDINGS, type GoldenHow } from './collectible-places.js';
import { collectibleWorld } from './collectibles.js';
import { readGlobalData, readGlobalTables, type GlobalTables } from './global-data.js';
import { BOSS_KONGS, goldenFor, goldenTotal } from './levels.js';
import { mapReader, readMapIndex, type DkMapData, type MapIndex } from './map-reader.js';
import { mapToLocation } from './map.js';
import { getWorld, ID_SLUG, LOBBY_MAPS, MAP_COUNT, MAPS } from './maps.js';
import { isObjectFloor, objectFloors, placer, readModelCollision, readPlacements, type ModelCollision, type Placement } from './objects.js';
import { BANANA_LEVELS, CROWN_FLAGS, KEY_FLAGS, KONGS, MEDAL_LEVELS } from './save.js';
import { validOutput } from '../valid-output.js';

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

const spawn = (x: number, y: number, z: number, kind = 0, yaw = 0) => {
    const out = new Uint8Array(SIZES.SpawnPoint);
    const v = new DataView(out.buffer);
    v.setInt16(O['SpawnPoint.x'], x);
    v.setInt16(O['SpawnPoint.y'], y);
    v.setInt16(O['SpawnPoint.z'], z);
    v.setUint8(O['SpawnPoint.yaw'], yaw);
    v.setUint8(O['SpawnPoint.spawnKind'], kind);
    return out;
};

/** One placed model of a setup, every field its own value. */
const placed = (p: Placement) => {
    const out = new Uint8Array(SIZES.ModelAssetEntry);
    const v = new DataView(out.buffer);
    const f32s: Array<[Extract<keyof typeof O, `ModelAssetEntry.${string}`>, number]> = [
        ['ModelAssetEntry.x', p.position[0]],
        ['ModelAssetEntry.y', p.position[1]],
        ['ModelAssetEntry.z', p.position[2]],
        ['ModelAssetEntry.rotX', p.rotation[0]],
        ['ModelAssetEntry.rotY', p.rotation[1]],
        ['ModelAssetEntry.rotZ', p.rotation[2]],
        ['ModelAssetEntry.scale', p.scale],
    ];
    for (const [field, value] of f32s) v.setFloat32(O[field], value);
    v.setInt16(O['ModelAssetEntry.modelType'], p.modelType);
    v.setInt16(O['ModelAssetEntry.mapObjectId'], p.mapObjectId);
    return out;
};

/** A map's setup: the count, the placed models, then the next list's count (0). */
const setupOf = (placements: readonly Placement[]) => concat([words(placements.length), ...placements.map(placed), words(0)]);

interface ModelTri {
    corners: readonly Vec3[];
    bone?: number;
}

/* where the hand-made models keep their triangles: past the probed header fields */
const TRIS_AT = 0x80;

/** A model file: its kind, then at TRIS_AT the triangle count, the box, and each triangle (corner by corner). */
function modelOf(tris: readonly ModelTri[], opts: { kind?: number; box?: readonly [Vec3, Vec3] } = {}): Uint8Array {
    const out = new Uint8Array(TRIS_AT + 0x10 + tris.length * SIZES.ModelAssetTri);
    const v = new DataView(out.buffer);
    v.setUint8(O['ModelAssetHeader.modelKind'], opts.kind ?? C.RENDER_OBJ_MODEL);
    v.setInt32(O['ModelAssetHeader.trisOff'], TRIS_AT);
    v.setInt32(TRIS_AT, tris.length);
    const [min, max] = opts.box ?? [
        [-1000, -1000, -1000],
        [1000, 1000, 1000],
    ];
    [...min, ...max].forEach((b, i) => v.setInt16(TRIS_AT + 4 + i * 2, b));
    tris.forEach((t, i) => {
        const at = TRIS_AT + 0x10 + i * SIZES.ModelAssetTri;
        t.corners.flat().forEach((c, j) => v.setInt16(at + O['ModelAssetTri.v'] + j * 2, c));
        v.setInt8(at + O['ModelAssetTri.bone'], t.bone ?? -1);
        /* the bytes after the bone (surface, part) set, so a misread bone or corner shows */
        v.setUint8(at + 0x12, 0x0f);
        v.setUint8(at + 0x14, 0xe8);
        v.setUint8(at + 0x15, 0x40);
    });
    return out;
}

/* a platform 100 across at the model's origin, wound to face up, and its underside */
const PLATFORM: readonly [Vec3, Vec3, Vec3] = [
    [0, 0, 0],
    [0, 0, 100],
    [100, 0, 0],
];
const UNDERSIDE: readonly [Vec3, Vec3, Vec3] = [
    [0, 0, 0],
    [100, 0, 0],
    [0, 0, 100],
];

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

/* the setup mapTables gives map 0: a platform (model 0) raised to y 50, a sprite (model 1) and a platform turned upside down */
const SETUP: Placement[] = [
    { modelType: 0, mapObjectId: 7, position: [200, 50, 600], rotation: [0, 0, 0], scale: 2 },
    { modelType: 1, mapObjectId: 8, position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 },
    { modelType: 0, mapObjectId: 9, position: [700, 80, 100], rotation: [180, 0, 0], scale: 1 },
];

/** A ROM's asset tables for two maps: map 0 with these lists, map 1 redirecting to map 0. */
function mapTables(opts: { gzip?: number; spawns?: Uint8Array | null; setup?: Uint8Array | null } = {}): Map<number, Entry[]> {
    const floors = triangleList([[...GROUND.map(t => floorTri(t)), floorTri(LEDGE)]]);
    const walls = triangleList([[wallTri(WALL)]]);
    const gzip = opts.gzip ?? 3;
    const header = mapFile({ gzip, wallBytes: walls.length, floorBytes: floors.length, water: [{ x: [600, 900], z: [600, 900], y: -10, kind: 1 }] });
    const setup = opts.setup === undefined ? setupOf(SETUP) : opts.setup;
    const models = [modelOf([{ corners: PLATFORM }, { corners: UNDERSIDE }, { corners: PLATFORM, bone: 2 }]), modelOf([{ corners: PLATFORM }], { kind: C.RENDER_OBJ_QUAD })];
    const sizes = (...bytes: Array<Uint8Array | null>) => words(...bytes.map(b => b?.length ?? 0));
    return new Map<number, Entry[]>([
        [1, [gzipped(header), { redirect: 0 }]],
        [2, [gzip & 1 ? gzipped(walls) : walls, { redirect: 0 }]],
        [3, [gzip & 2 ? gzippedNamed(floors) : floors, { redirect: 0 }]],
        [4, models.map(m => gzippedNamed(m))],
        [9, [setup && gzipped(setup), { redirect: 0 }]],
        [0x17, [opts.spawns === undefined ? concat([spawn(500, 0, 500), spawn(200, 200, 200, 1)]) : opts.spawns, { redirect: 0 }]],
        [0x1a, [null, sizes(header, header), null, null, sizes(...models), null, null, null, null, sizes(setup, setup)]],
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
        /* only the walk-in one walks: the others keep the kong at the point, whatever their yaw */
        expect(readSpawnPoints(concat([spawn(1, 2, 3, 0, 64), spawn(4, 5, 6, 1), spawn(-7, 8, 9, 2, 64)]))).toEqual([
            { exit: 0, x: 1, y: 2, z: 3, walksTo: null },
            { exit: 1, x: 4, y: 5, z: 6, walksTo: [4, 56] },
            { exit: 2, x: -7, y: 8, z: 9, walksTo: null },
        ]);
        expect(readSpawnPoints(null)).toEqual([]);
    });

    /* playerWaypointPathStartLineFromPoint: 50 units along yaw / 255 × 4095 steps of 4096 a turn, truncated */
    it.each([
        [0, 0],
        [64, 1027],
        [128, 2055],
        [200, 3211],
        [255, 4095],
    ])('walks a walk-in spawn with yaw %i in 50 units, along step %i of the turn', (yaw, steps) => {
        const [point] = readSpawnPoints(spawn(100, 7, -300, 1, yaw));
        const turn = (steps / 4096) * 2 * Math.PI;
        expect(point?.walksTo).toEqual([Math.trunc(100 + 50 * Math.sin(turn)), Math.trunc(-300 + 50 * Math.cos(turn))]);
    });

    it('refuses a kind playerWarpToSpawnPoint has no case for, and a part record', () => {
        expect(() => readSpawnPoints(concat([spawn(1, 2, 3), spawn(1, 2, 3, 3)]))).toThrow(/spawn point 1 has kind 3/);
        expect(() => readSpawnPoints(new Uint8Array(15))).toThrow(/15 bytes aren't whole 10-byte records/);
    });
});

/* ---------- the objects ---------- */

/*
 * The placement as 4 × 4 matrices, independently of objects.ts: scale, then a right-handed turn
 * about x, y and z in degrees, then the move, chained left to right and applied to a row vector,
 * the conventions the N64 SDK documents for guScaleF, guRotateF, guTranslateF, guMtxCatF and
 * guMtxXFMF.
 */
function matrixPlace(p: Placement, v: Vec3): Vec3 {
    type M = number[][];
    const cat = (a: M, b: M): M => a.map(row => [0, 1, 2, 3].map(c => row.reduce((sum, x, k) => sum + x * (b[k]?.[c] ?? 0), 0)));
    const turn = (axis: 0 | 1 | 2, deg: number): M => {
        const [sn, cs] = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
        if (axis === 0) return [[1, 0, 0, 0], [0, cs, sn, 0], [0, -sn, cs, 0], [0, 0, 0, 1]];
        if (axis === 1) return [[cs, 0, -sn, 0], [0, 1, 0, 0], [sn, 0, cs, 0], [0, 0, 0, 1]];
        return [[cs, sn, 0, 0], [-sn, cs, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    };
    const k = p.scale;
    const scale: M = [[k, 0, 0, 0], [0, k, 0, 0], [0, 0, k, 0], [0, 0, 0, 1]];
    const move: M = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [...p.position, 1]];
    const m = [turn(0, p.rotation[0]), turn(1, p.rotation[1]), turn(2, p.rotation[2]), move].reduce(cat, scale);
    const [out] = cat([[...v, 1]], m);
    return [out?.[0] ?? Number.NaN, out?.[1] ?? Number.NaN, out?.[2] ?? Number.NaN];
}

describe('the placed models (objects.ts)', () => {
    const at = (position: Vec3, rotation: Vec3 = [0, 0, 0], scale = 1, modelType = 0): Placement => ({ modelType, mapObjectId: modelType + 3, position, rotation, scale });

    it('reads each placed model from its own probed offsets, and none without a setup', () => {
        const ps = [at([1.5, -2.25, 3], [10, 20, 30], 0.75, 7), at([-400, 50, 1e4], [0, 270, 0], 3, 0x2ac)];
        expect(readPlacements(setupOf(ps))).toEqual(ps);
        /* modelType is an s16 (model.h): 0x8000 and up read negative */
        const high = setupOf([at([0, 0, 0])]);
        new DataView(high.buffer).setUint16(4 + O['ModelAssetEntry.modelType'], 0x8001);
        expect(readPlacements(high)[0]?.modelType).toBe(-0x7fff);
        expect(readPlacements(null)).toEqual([]);
        expect(readPlacements(words(0, 0))).toEqual([]);
    });

    it('refuses a setup too short for its count, its records or the count after them, and one with a value that is not a number', () => {
        expect(() => readPlacements(new Uint8Array(3))).toThrow(/a setup of 3 bytes is too short for its count/);
        expect(() => readPlacements(words(-1, 0))).toThrow(/can't hold -1 placed models/);
        const one = setupOf([at([1, 2, 3])]);
        expect(() => readPlacements(one.subarray(0, one.length - 4))).toThrow(/a setup of 52 bytes can't hold 1 placed models/);
        expect(readPlacements(one)).toHaveLength(1);
        for (const field of ['ModelAssetEntry.x', 'ModelAssetEntry.rotZ', 'ModelAssetEntry.scale'] as const) {
            const bad = setupOf([at([1, 2, 3])]);
            new DataView(bad.buffer).setFloat32(4 + O[field], Number.NaN);
            expect(() => readPlacements(bad)).toThrow(/placed model 0 has a value that isn't a number/);
        }
    });

    it('reads a model\'s still triangles corner by corner, leaves the boned ones out, and gives a sprite none', () => {
        const tri: Vec3[] = [
            [1, 2, 3],
            [-4, 5, -6],
            [7, -8, 9],
        ];
        const model = readModelCollision(modelOf([{ corners: tri }, { corners: PLATFORM, bone: 0 }, { corners: UNDERSIDE, bone: 5 }, { corners: PLATFORM }]), 'm');
        expect(model).toEqual({ still: [tri, PLATFORM] });
        expect(readModelCollision(modelOf([]), 'm')).toEqual({ still: [] });
        expect(readModelCollision(modelOf([{ corners: PLATFORM }], { kind: C.RENDER_OBJ_QUAD }), 'm')).toBeNull();
    });

    it('refuses an unknown kind, triangles outside the model, and a corner outside the box', () => {
        expect(() => readModelCollision(modelOf([], { kind: 3 }), 'model 9')).toThrow(/model 9: model kind 3, neither a model nor a quad/);
        expect(() => readModelCollision(new Uint8Array(O['ModelAssetHeader.trisOff'] + 3), 'm')).toThrow(/m: \d+ bytes is too short for a model/);
        /* just long enough for the header fields, its triangles past them: refused for where they start, not its length */
        const header = new Uint8Array(O['ModelAssetHeader.trisOff'] + 4);
        new DataView(header.buffer).setUint8(O['ModelAssetHeader.modelKind'], C.RENDER_OBJ_MODEL);
        new DataView(header.buffer).setInt32(O['ModelAssetHeader.trisOff'], header.length);
        expect(() => readModelCollision(header, 'm')).toThrow(/its triangles start at \d+, outside the model/);
        const outside = modelOf([]);
        new DataView(outside.buffer).setInt32(O['ModelAssetHeader.trisOff'], outside.length - 0xf);
        expect(() => readModelCollision(outside, 'm')).toThrow(/its triangles start at \d+, outside the model/);
        new DataView(outside.buffer).setInt32(O['ModelAssetHeader.trisOff'], -4);
        expect(() => readModelCollision(outside, 'm')).toThrow(/its triangles start at -4, outside the model/);
        const long = modelOf([{ corners: PLATFORM }]);
        new DataView(long.buffer).setInt32(TRIS_AT, 2);
        expect(() => readModelCollision(long, 'm')).toThrow(/m: 2 triangles run past the model/);
        new DataView(long.buffer).setInt32(TRIS_AT, -1);
        expect(() => readModelCollision(long, 'm')).toThrow(/m: -1 triangles run past the model/);
        /* each bound of the box on its own: the corner (0, 0, 0) or (100, 0, 100) just past it */
        const boxes: Array<readonly [Vec3, Vec3]> = [
            [[1, 0, 0], [100, 0, 100]],
            [[0, 1, 0], [100, 1, 100]],
            [[0, 0, 1], [100, 0, 100]],
            [[0, 0, 0], [99, 0, 100]],
            [[0, -1, 0], [100, -1, 100]],
            [[0, 0, 0], [100, 0, 99]],
        ];
        for (const box of boxes) expect(() => readModelCollision(modelOf([{ corners: PLATFORM }], { box }), 'm')).toThrow(/m: triangle 0 has a corner outside its box/);
        expect(readModelCollision(modelOf([{ corners: PLATFORM }], { box: [[0, 0, 0], [100, 0, 100]] }), 'm')?.still).toHaveLength(1);
        /* a boned triangle moves with its bone, so its box isn't the still one's */
        expect(readModelCollision(modelOf([{ corners: PLATFORM, bone: 1 }], { box: [[1, 1, 1], [2, 2, 2]] }), 'm')).toEqual({ still: [] });
    });

    it.each<[string, Placement, Vec3, Vec3]>([
        ['scales about the origin, then moves', at([10, 20, 30], [0, 0, 0], 2.5), [1, -2, 3], [12.5, 15, 37.5]],
        ['turns about x right-handed: y towards z', at([0, 0, 0], [90, 0, 0]), [0, 1, 0], [0, 0, 1]],
        ['turns about y right-handed: z towards x', at([0, 0, 0], [0, 90, 0]), [0, 0, 1], [1, 0, 0]],
        ['turns about z right-handed: x towards y', at([0, 0, 0], [0, 0, 90]), [1, 0, 0], [0, 1, 0]],
        /* x first: (2, 4, 6) → (2, −6, 4) → (4, −6, −2); y first would give (16, 22, 34) */
        ['turns about x before y', at([10, 20, 30], [90, 90, 0], 2), [1, 2, 3], [14, 14, 28]],
        /* y before z: (1, 0, 0) → (0, 0, −1) → stays; z first would give (0, 1, 0) */
        ['turns about y before z', at([0, 0, 0], [0, 90, 90]), [1, 0, 0], [0, 0, -1]],
        /* scaled before turning: the turn doesn't scale the position */
        ['scales before it turns and moves after', at([100, 0, 0], [0, 0, 90], 3), [1, 0, 0], [100, 3, 0]],
    ])('%s', (_, p, v, want) => {
        const got = placer(p)(v);
        got.forEach((g, i) => expect(g).toBeCloseTo(want[i] ?? Number.NaN, 9));
    });

    it('places a point as the chained matrices do, for distinct angles, scales and positions', () => {
        const cases: Placement[] = [at([12.5, -40, 7], [30, 45, 60], 1.7), at([-300, 5, 900], [-15, 200, 85], 0.25), at([0, 0, 0], [359, 1, 181], 4)];
        const points: Vec3[] = [
            [3, -7, 11],
            [-20, 4, 0.5],
            [100, 100, -100],
        ];
        for (const p of cases) {
            for (const v of points) {
                const got = placer(p)(v);
                matrixPlace(p, v).forEach((want, i) => expect(got[i]).toBeCloseTo(want, 6));
            }
        }
    });

    it.each<[string, readonly [Vec3, Vec3, Vec3], boolean]>([
        ['a triangle wound to face up', PLATFORM, true],
        ['its underside', UNDERSIDE, false],
        [
            'a sloped one wound to face up',
            [
                [0, 0, 0],
                [0, 80, 100],
                [100, 10, 0],
            ],
            true,
        ],
        [
            'an upright one, with no footprint',
            [
                [0, 0, 0],
                [100, 0, 0],
                [0, 100, 0],
            ],
            false,
        ],
        /* the plane's y term at ±0.01 / 2000 is no footprint; just past it is */
        [
            'one whose footprint is the floor test\'s limit',
            [
                [0, 0, 0],
                [0, 0, 0.01 / 2000],
                [1, 0, 0],
            ],
            false,
        ],
        [
            'one whose footprint is just past the limit',
            [
                [0, 0, 0],
                [0, 0, 0.011 / 2000],
                [1, 0, 0],
            ],
            true,
        ],
    ])('stands on %s: %s', (_, corners, want) => {
        expect(isObjectFloor(corners)).toBe(want);
    });

    it('draws the still floors of each placed model where it is placed, and nothing of a sprite', () => {
        const models = new Map<number, ModelCollision | null>([
            [0, { still: [PLATFORM, UNDERSIDE] }],
            [1, null],
        ]);
        const floors = objectFloors([at([5, 6, 7], [0, 90, 0], 0.5), at([0, 0, 0], [0, 0, 0], 1, 1)], t => models.get(t) ?? null);
        expect(floors.map(f => [f.kind, f.corners.map(c => c.map(v => Math.round(v * 1e9) / 1e9 + 0))])).toEqual([
            [
                'floor',
                [
                    [5, 6, 7],
                    [55, 6, 7],
                    [5, 6, -43],
                ],
            ],
        ]);
    });
});

/* ---------- the map reader ---------- */

/* a hand-made ROM has no global segment to look collectibles up in: every map pins nothing */
const NO_INDEX: MapIndex = { pins: new Map(Array.from({ length: MAP_COUNT }, (_, m) => [m, []])), zones: [] };

describe('the map reader (map-reader.ts)', () => {
    const readerFor = (tables: Map<number, Entry[]>) => {
        const seg = segmentBytes(tables);
        return mapReader(seg, at0(seg), () => NO_INDEX);
    };

    it.each([0, 1, 2, 3])('reads floors, water, walls and spawns, with gzip flags %i', gzip => {
        const map = readerFor(mapTables({ gzip }))(0);
        expect(map.surfaces.map(s => s.kind)).toEqual(['floor', 'floor', 'floor', 'water', 'water', 'wall']);
        expect(map.exits).toEqual([
            { exit: 0, x: 500, y: 0, z: 500, walksTo: null },
            { exit: 1, x: 200, y: 200, z: 200, walksTo: [200, 250] },
        ]);
    });

    it("gives a map its own pins from the index and names its exits by the zones that lead there", () => {
        const seg = segmentBytes(mapTables());
        const pin: MapLandmark = { id: 'gb-41', label: 'Golden banana (Diddy Kong)', category: 'golden-bananas', kind: 'poi', world: [1, 2, 3] };
        /* map 0x26 (Angry Aztec) drops the kong at map 0's exit 1, with no zone back */
        const index: MapIndex = { pins: new Map([...NO_INDEX.pins, [0, [pin]]]), zones: [{ from: 0x26, to: 0, exit: 1, position: [0, 0, 0] }] };
        const read = mapReader(seg, at0(seg), () => index);
        expect(read(0).collectibles).toEqual([pin]);
        expect(read(0).exitLabels.get(1)).toMatch(/^From /);
        expect(read(0).exitLabels.has(0)).toBe(false);
        expect(read(1).collectibles).toEqual([]);
        /* a map the index left out is a misread, not a map with nothing */
        const gap: MapIndex = { pins: new Map([[0, []]]), zones: [] };
        expect(() => mapReader(seg, at0(seg), () => gap)(1)).toThrow(/map 1 is missing from the collectibles' index/);
    });

    it('reads a map whose entries redirect to another, and one with no spawn points', () => {
        expect(readerFor(mapTables())(1).surfaces).toHaveLength(6);
        expect(readerFor(mapTables())(1).objects).toHaveLength(2);
        expect(readerFor(mapTables({ spawns: null }))(0).exits).toEqual([]);
    });

    /* -0 and float noise from a half turn read as 0 */
    const tidy = (surfaces: readonly Surface[]) => surfaces.map(s => [s.kind, s.corners.map(c => c.map(v => Math.round(v * 1e9) / 1e9 + 0))]);

    it('draws the floors of the models the setup places, where it places them, and nothing of a sprite', () => {
        expect(tidy(readerFor(mapTables())(0).objects)).toEqual([
            /* the platform, doubled and raised: its underside and its boned triangle aren't floors */
            [
                'floor',
                [
                    [200, 50, 600],
                    [200, 50, 800],
                    [400, 50, 600],
                ],
            ],
            /* turned over about x, the underside faces up and the platform down */
            [
                'floor',
                [
                    [700, 80, 100],
                    [800, 80, 100],
                    [700, 80, 0],
                ],
            ],
        ]);
    });

    it('takes a map with no setup as one placing nothing', () => {
        expect(readerFor(mapTables({ setup: null }))(0).objects).toEqual([]);
    });

    it('refuses a placed model with no file, and a model or a setup of the wrong size', () => {
        const noModel = mapTables();
        noModel.set(4, [null, modelOf([])]);
        expect(() => readerFor(noModel)(0)).toThrow(/model 0 has no file/);
        const sized = mapTables();
        const sizes = sized.get(0x1a) ?? [];
        sized.set(0x1a, sizes.map((e, i) => (i === 4 ? words(1, 1) : e)));
        expect(() => readerFor(sized)(0)).toThrow(/model 0 unpacks to \d+ bytes, not 1/);
        const setupSized = mapTables();
        setupSized.set(0x1a, sizes.map((e, i) => (i === 9 ? words(1, 1) : e)));
        expect(() => readerFor(setupSized)(0)).toThrow(/map 0's setup unpacks to \d+ bytes, not 1/);
        const past = mapTables();
        const modelSizes = sizes[4];
        if (!(modelSizes instanceof Uint8Array)) throw new Error('no model sizes');
        past.set(0x1a, sizes.map((e, i) => (i === 4 ? modelSizes.subarray(0, 4) : e)));
        expect(() => readerFor(past)(0)).toThrow(/model 1 is past the table of unpacked sizes/);
        /* the setups' own table of sizes, cut to map 0's: map 1 (which shares map 0's files) is past it */
        const setupSizes = sizes[9];
        if (!(setupSizes instanceof Uint8Array)) throw new Error('no setup sizes');
        const setupPast = mapTables();
        setupPast.set(0x1a, sizes.map((e, i) => (i === 9 ? setupSizes.subarray(0, 4) : e)));
        expect(readerFor(setupPast)(0).objects).toHaveLength(2);
        expect(() => readerFor(setupPast)(1)).toThrow(/the setup of map 1 is past the table of unpacked sizes/);
        /* a placed model type that reads negative (an s16 of 0x8000 or more) has no asset */
        const negative = mapTables({ setup: setupOf([{ modelType: -0x7fff, mapObjectId: -2, position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 }]) });
        expect(() => readerFor(negative)(0)).toThrow(/no asset -32767 in table 4/);
    });

    it('refuses a map with no file, one past the table of sizes, and a file of the wrong size', () => {
        const tables = mapTables();
        tables.set(1, [null, { redirect: 0 }]);
        expect(() => readerFor(tables)(0)).toThrow(/map 0 has no map file/);
        expect(() => readerFor(mapTables())(2)).toThrow(/map 2 is past the table of unpacked sizes/);
        const sized = mapTables();
        sized.set(0x1a, (sized.get(0x1a) ?? []).map((e, i) => (i === 1 ? words(1, 1) : e)));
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
    objects: [],
    exits: [
        { exit: 0, x: 50, y: 0, z: 50, walksTo: null },
        { exit: 1, x: 1050, y: 0, z: 20, walksTo: null },
        { exit: 2, x: 500, y: 10, z: 0, walksTo: null },
    ],
    exitLabels: new Map(),
    collectibles: [],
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

    it('names an exit by where its loading zones lead, and pins the map\'s collectibles beside the exits', () => {
        const gb = { id: 'gb-41', label: 'Golden banana (Diddy Kong)', world: [500, 0, 50] as [number, number, number], kind: 'poi' as const, category: 'golden-bananas', collectedBy: { bit: { set: 'file', index: 8, mask: 2 } } };
        const named = mapToLocation({ id: 'jungle-japes', name: 'Jungle Japes' }, { ...MAP, exitLabels: new Map([[1, 'To DK Isles']]), collectibles: [gb] });
        const landmarks = named.location.map?.layers[0]?.landmarks ?? [];
        expect(landmarks.map(l => [l.id, l.label])).toEqual([
            ['exit-0', 'Entrance 0'],
            ['exit-1', 'To DK Isles'],
            ['exit-2', 'Entrance 2'],
            ['gb-41', 'Golden banana (Diddy Kong)'],
        ]);
        expect(landmarks[3]).toEqual(gb);
    });

    it('adds corners to a map with fewer than three spawn points', () => {
        const one = mapToLocation({ id: 'x', name: 'X' }, { ...MAP, exits: [{ exit: 4, x: 50, y: 0, z: 50, walksTo: null }] }).location.map?.layers[0];
        expect(one?.landmarks.map(l => l.id)).toEqual(['exit-4', 'corner_0', 'corner_1']);
    });

    it('draws ground, then walls as lines over it', () => {
        expect(flatLayers(drawing).map(l => [l.fill, l.stroke, l.paths.length])).toEqual([
            [GROUND_BANDS[0], undefined, 1],
            [GROUND_BANDS[2], undefined, 1],
            [undefined, '#e2e8f0', 1],
        ]);
        expect(isValidAssetOutput({ kind: 'floorplan', id: 'x', drawing })).toBe(true);
    });

    it('draws eight bands of height rank low to high, water then ground then hazards in each', () => {
        const surfaces = [flat('floor', 50), flat('hazard', 50), flat('water', 50), ...Array.from({ length: 13 }, (_, i) => flat(i % 2 ? 'water' : 'floor', 100 + i))];
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces, objects: [], exits: [], exitLabels: new Map(), collectibles: [] });
        expect(flatLayers(d).map(l => [l.fill, l.paths.length])).toEqual([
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

    it('HEIGHTS-06, HEIGHTS-07, HEIGHTS-08: shades the floors by their own heights, none under water or a hazard, with the walls where they stand', () => {
        const wall: Surface = { kind: 'wall', corners: [[0, 20, 0], [100, 20, 0], [0, 90, 0]] };
        const surfaces = [flat('floor', 300), flat('water', 200), flat('floor', 100), flat('hazard', 60, 200), flat('floor', 50, 200), flat('floor', 60, 200), flat('floor', -50, 400), wall];
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces, objects: [{ kind: 'floor', corners: flat('floor', 250).corners }], exits: [], exitLabels: new Map(), collectibles: [] });
        expect(shadedHeights(d)).toEqual({ ground: [-50, 250, 300], walls: [[20, 90]], reach: 600 });
        expect(d.layers.slice(0, 2).map(l => [l.fill, l.paths.length, l.ground])).toEqual([
            [WATER, 1, undefined],
            [HAZARD, 1, undefined],
        ]);
    });

    it('stays within the drawing schema however the colours interleave', () => {
        const striped = Array.from({ length: 400 }, (_, i) => flat((['floor', 'water', 'hazard'] as const)[i % 3] ?? 'floor', i));
        const { drawing: d } = mapToLocation({ id: 'x', name: 'X' }, { surfaces: [...striped, ...MAP.surfaces], objects: [], exits: [], exitLabels: new Map(), collectibles: [] });
        expect(isValidAssetOutput({ kind: 'floorplan', id: 'x', drawing: d })).toBe(true);
        expect(flatLayers(d)).toHaveLength(25);
    });

    it('frames on the walls too, so a spawn point past every floor but inside a wall stays on the drawing', () => {
        const floor: Surface = { kind: 'floor', corners: [[0, 0, 0], [0, 0, 100], [100, 0, 0]] };
        const wall: Surface = { kind: 'wall', corners: [[0, 0, 0], [0, 0, 500], [0, 100, 500]] };
        const framed = mapToLocation({ id: 'x', name: 'X' }, {
            surfaces: [floor, wall],
            objects: [],
            exits: [
                { exit: 0, x: 50, y: 0, z: 400, walksTo: null },
                { exit: 1, x: 50, y: 0, z: 50, walksTo: null },
                { exit: 2, x: 0, y: 0, z: 0, walksTo: null },
            ],
            exitLabels: new Map(),
            collectibles: [],
        }).location.map;
        const only = framed?.layers[0];
        if (!framed || !only) throw new Error('no map');
        const p = worldToMapPoint(only, { x: 50, y: 0, z: 400, headingDeg: 0 });
        expect([p.u > 0 && p.u < framed.viewBox[0], p.v > 0 && p.v < framed.viewBox[1]]).toEqual([true, true]);
    });

    it('refuses a map with only walls', () => {
        expect(() => mapToLocation({ id: 'x', name: 'X' }, { surfaces: MAP.surfaces.filter(s => s.kind === 'wall'), objects: [], exits: [], exitLabels: new Map(), collectibles: [] })).toThrow(/x: no floor to draw/);
    });

    it('draws object floors among the map\'s own by height, and frames on them', () => {
        const walls = MAP.surfaces.filter(s => s.kind === 'wall');
        /* a platform between the map's two floors in height, far off to the side */
        const platform = { kind: 'floor' as const, corners: flat('floor', 50, 3000).corners };
        const withObject = mapToLocation({ id: 'x', name: 'X' }, { surfaces: [flat('floor', 100, 0), flat('floor', 0, 0), ...walls], objects: [platform], exits: [], exitLabels: new Map(), collectibles: [] });
        expect(flatLayers(withObject.drawing).map(l => [l.fill ?? l.stroke, l.paths.length])).toEqual([
            [GROUND_BANDS[0], 1],
            [GROUND_BANDS[1], 1],
            [GROUND_BANDS[2], 1],
            ['#e2e8f0', 1],
        ]);
        const only = withObject.location.map?.layers[0];
        if (!only) throw new Error('no layer');
        /* ranked between them: the middle band, drawn before the higher floor */
        expect(flatLayers(withObject.drawing)[1]?.paths[0]).toMatch(/^M\d{3}/);
        const p = worldToMapPoint(only, { x: 3100, y: 50, z: 100, headingDeg: 0 });
        expect(p.u).toBeLessThanOrEqual(withObject.drawing.width);
        expect(p.u).toBeGreaterThan(withObject.drawing.width * 0.9);
        /* a map with none of its own floors is a misread, whatever objects it places */
        expect(() => mapToLocation({ id: 'x', name: 'X' }, { surfaces: walls, objects: [platform], exits: [], exitLabels: new Map(), collectibles: [] })).toThrow(/x: no floor to draw/);
    });
});

/* ---------- the extractor ---------- */

describe('the Donkey Kong 64 extractor', () => {
    /* Funky's Store is map 1, which mapTables redirects to map 0; 0x0C is a map the enum doesn't name */
    const UNNAMED = 0x0c;
    const romFor = (tables: Map<number, Entry[]>) => file('dk64.z64', romWith(segmentBytes(tables), 'NDOE', true));

    it('lists every map the kong walks on, and builds one from the ROM', () => {
        const extractor = dk64ExtractorIndexedBy(() => NO_INDEX);
        const rom = romFor(mapTables());
        expect(extractor.listAssets([rom], 'files').assets.map(a => a.id)).toEqual([...MAPPED_MAPS.map(m => m.slug), HUD_ICON_ASSET]);
        const slugs = MAPPED_MAPS.map(m => m.slug);
        /* maps the enum doesn't name are drawn too; menus, cutscenes and flat screens aren't */
        expect(slugs).toEqual(expect.arrayContaining(['map-0c', 'map-14', 'map-03', 'map-ac', 'map-d0']));
        for (const left of ['startup', 'main-menu', 'map-51', 'intro-story', 'map-98', 'dk-rap', 'level-intros', 'arcade', 'jetpac', 'map-00']) expect(slugs).not.toContain(left);
        expect(MAPPED_MAPS).toHaveLength(MAPS.length - 10);
        expect(() => extractor.buildAsset('map-98', [rom])).toThrow(/no Donkey Kong 64 place map-98/);
        /* a map the enum doesn't name builds as any other: map 0x0C here shares map 0's data */
        const upTo = (entries: readonly Entry[]) => [...entries, ...Array.from({ length: UNNAMED + 1 - entries.length }, (): Entry => ({ redirect: 0 }))];
        /* the maps' tables run up to it; the models' don't, nor the tables of sizes, past the maps' files and setups */
        const tables = new Map([...mapTables()].map(([t, entries]) => [t, t === 0x1a || t === 4 ? entries : upTo(entries)]));
        const sizedAsMap0 = (table: number) => {
            const first = tables.get(table)?.[0];
            if (!(first instanceof Uint8Array)) throw new Error(`no table ${table} asset 0`);
            return words(...Array.from({ length: UNNAMED + 1 }, () => zlib.gunzipSync(first).length));
        };
        tables.set(0x1a, (tables.get(0x1a) ?? []).map((e, i) => (i === 1 || i === 9 ? sizedAsMap0(i) : e)));
        const unnamed = extractor.buildAsset(`map-0${UNNAMED.toString(16)}`, [romFor(tables)]);
        for (const o of unnamed) expect(isValidAssetOutput(o)).toBe(true);
        expect(unnamed.map(o => o.id)).toEqual(['map-0c', 'map-0c']);
        const outputs = extractor.buildAsset('funkys-store', [rom]);
        for (const o of outputs) expect(isValidAssetOutput(o)).toBe(true);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'funkys-store'],
            ['location', 'funkys-store'],
        ]);
    });

    it('reads a second ROM given to the same extractor, not the first one again', () => {
        const extractor = dk64ExtractorIndexedBy(() => NO_INDEX);
        const exitsOf = (outputs: AssetOutput[]) => locationOf(outputs).layers[0]?.landmarks.filter(l => l.kind === 'entry').map(l => l.id);
        expect(exitsOf(extractor.buildAsset('funkys-store', [romFor(mapTables())]))).toEqual(['exit-0', 'exit-1']);
        expect(exitsOf(extractor.buildAsset('funkys-store', [romFor(mapTables({ spawns: spawn(1, 2, 3) }))]))).toEqual(['exit-0']);
    });

    it('says why it has nothing to build without the US ROM, and refuses a place it does not map', () => {
        const extractor = dk64ExtractorIndexedBy(() => NO_INDEX);
        const pal = file('pal.z64', romWith(new Uint8Array(), 'NDOP'));
        expect(extractor.listAssets([pal], 'files').notes[0]).toMatch(/NDOP\.0; maps are built from the US ROM \(NDOE\.0\) only/);
        expect(extractor.listAssets([], 'files').notes[0]).toMatch(/No Donkey Kong 64 ROM found/);
        expect(extractor.listAssets([file('bk.z64', romWith(new Uint8Array(), 'NBKE'))], 'files').notes[0]).toMatch(/No Donkey Kong 64 ROM found/);
        expect(() => extractor.buildAsset('dk-rap', [romFor(mapTables())])).toThrow(/no Donkey Kong 64 place dk-rap/);
        expect(() => extractor.buildAsset('funkys-store', [pal])).toThrow(/no Donkey Kong 64 \(US\) ROM/);
        expect(() => extractor.buildAsset(HUD_ICON_ASSET, [pal])).toThrow(/no Donkey Kong 64 \(US\) ROM/);
        expect(DK64_US).toBe('NDOE.0');
    });

    it('refuses a ROM too short to hold the asset segment', () => {
        expect(() => dk64ExtractorIndexedBy(() => NO_INDEX).buildAsset('funkys-store', [file('dk.z64', romWith(new Uint8Array(0x80)))])).toThrow(/past the ROM/);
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
 * Spawn points allowed to have no drawn floor or water under them. Each must be a walk-in start
 * (in a doorway past the floor's edge) whose walk ends over a drawn floor, which the test checks;
 * the caps bound how many there are. The maps the enum names keep their old cap; over every
 * place, a share no larger than that cap allowed them.
 */
const MAX_NOTHING_UNDER_NAMED = 10;
/* our own tolerance for the maps slugged by id, as tight as the named maps' */
const MAX_NOTHING_UNDER_BY_ID = 5;
const MAX_NOTHING_UNDER_SHARE = 0.03;

/* the game's totals: 201 golden bananas, and gModelCountTotal counted models in the US ROM */
const US_GOLDEN_BANANAS = 201;
const US_MODELS = 1700;
/* Snide's golden banana for each level's blueprint of each kong (menu/0_main_state.c) */
const SNIDE_PER_LEVEL_KONG = 1;
/* the first flag of each run: blueprints (kongItemEnemyUpdate), fairies, Helm's medals, the counted models' bits and the actor list's */
const BLUEPRINT_FLAGS = 0x1d5;
const FAIRY_FLAGS = 0x24d;
const HELM_MEDAL_FLAGS = 0x248;
const MODEL_BITS = 0x320;
const ACTOR_LIST_FLAGS = 0x26b;
/* a census (2026-12-06): 7 of 2034 pins, all coloured bananas and coins, have no floor drawn under them */
const MAX_COLLECTIBLES_OVER_NOTHING = 10;

/* most spawns stand on the ground; some drop in from above or start under water */
const ON_GROUND = 20;

describe.runIf(ROM_PATH)('a US ROM', () => {
    let built = new Map<string, AssetOutput[]>();
    let index: MapIndex = NO_INDEX;
    let tables: GlobalTables | null = null;
    let bossDoorKongs: number[] = [];
    let read: (mapId: number) => DkMapData = () => {
        throw new Error('not read');
    };
    beforeAll(() => {
        const rom = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const bytes = readRom(file('dk64', rom)).bytes;
        index = readMapIndex(bytes, US_ASSETS);
        tables = readGlobalTables(bytes);
        const data = readGlobalData(bytes);
        bossDoorKongs = BOSS_KONGS.map((_, world) => data.view.getUint8(S.gWorldRequiredKongs - data.base + world));
        const extractor = dk64ExtractorIndexedBy(() => index);
        built = new Map([...MAPPED_MAPS.map(m => m.slug), HUD_ICON_ASSET].map(id => [id, extractor.buildAsset(id, [file('dk64', rom)])]));
        read = mapReader(bytes, US_ASSETS, () => index);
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
        expect(built.size).toBe(MAPPED_MAPS.length + 1);
        for (const outputs of built.values()) for (const o of outputs) expect([o.id, validOutput(o)]).toEqual([o.id, true]);
        for (const wet of ['dk-isles', 'gloomy-galleon', 'training-grounds']) {
            const floorplan = built.get(wet)?.find(o => o.kind === 'floorplan');
            const fills = floorplan?.kind === 'floorplan' ? floorplan.drawing.layers.map(l => l.fill) : [];
            expect([wet, fills.includes(WATER)]).toEqual([wet, true]);
        }
    });

    /*
     * The projection check: each spawn point lands inside the drawing, over a drawn floor or water
     * but for a few walk-in starts in doorways, and each walk-in ends over one; most stand on it.
     */
    it('puts every spawn point on the drawing, over a drawn floor or water, and most on it', () => {
        let checked = 0;
        let grounded = 0;
        let nothingUnder = 0;
        let nothingUnderNamed = 0;
        let nothingUnderById = 0;
        let walkIns = 0;
        for (const place of MAPPED_MAPS) {
            const m = read(place.id);
            const drawn = [...m.surfaces, ...m.objects];
            const map = locationOf(built.get(place.slug) ?? []);
            const only = map.layers[0];
            if (!only) throw new Error(`${place.slug}: no layer`);
            for (const e of m.exits) {
                const p = worldToMapPoint(only, { ...e, headingDeg: 0 });
                expect([place.slug, p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]]).toEqual([place.slug, true]);
                const drops = groundDrops(drawn, e);
                /* a walk-in's walk ends over a drawn floor or water; a spawn with nothing under it is a walk-in */
                if (e.walksTo) {
                    walkIns++;
                    expect([place.slug, e.exit, groundDrops(drawn, { x: e.walksTo[0], y: e.y, z: e.walksTo[1] }).length > 0]).toEqual([place.slug, e.exit, true]);
                }
                if (drops.length === 0) expect([place.slug, e.exit, e.walksTo !== null]).toEqual([place.slug, e.exit, true]);
                if (drops.length === 0) nothingUnder++;
                if (drops.length === 0 && !ID_SLUG.test(place.slug)) nothingUnderNamed++;
                if (drops.length === 0 && ID_SLUG.test(place.slug)) nothingUnderById++;
                if (drops.some(dy => Math.abs(dy) <= ON_GROUND)) grounded++;
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(300);
        expect(walkIns).toBeGreaterThan(100);
        expect(nothingUnderNamed).toBeLessThanOrEqual(MAX_NOTHING_UNDER_NAMED);
        expect(nothingUnderById).toBeLessThanOrEqual(MAX_NOTHING_UNDER_BY_ID);
        expect(nothingUnder / checked).toBeLessThanOrEqual(MAX_NOTHING_UNDER_SHARE);
        expect(grounded / checked).toBeGreaterThan(0.8);
    });

    /*
     * The collectibles' census: what the pins hold against what the game counts. Golden bananas:
     * each level's five a kong (DK Isles' six for Tiny) are the ones placed or won in barrels,
     * Snide's one for the blueprint (given in his menu, so no pin), and the ones a script or the
     * code hands out (races, minecarts, cutscenes, the vulture), pinned where they're won. A few
     * any kong can take count toward no kong's five.
     */
    it('pins every collectible the save counts, each once, against the game\'s totals', () => {
        if (!tables) throw new Error('no tables');
        const pins = [...index.pins].flatMap(([map, list]) => list.map(p => ({ map, p })));
        const of = (prefix: string) => pins.filter(x => x.p.id.startsWith(`${prefix}-`));
        const flagsOf = (prefix: string) => of(prefix).map(x => parseInt(x.p.id.slice(prefix.length + 1), 16)).sort((a, b) => a - b);
        const run = (first: number, count: number) => Array.from({ length: count }, (_, i) => first + i);
        /* golden bananas: distinct flags; each level and kong's pins and Snide's make its count, the any-kong ones its level's rest */
        const golden = of('gb');
        expect(new Set(golden.map(x => x.p.id)).size).toBe(golden.length);
        const LEVEL_IDS = ['jungle-japes', 'angry-aztec', 'frantic-factory', 'gloomy-galleon', 'fungi-forest', 'crystal-caves', 'creepy-castle', 'dk-isles'];
        const KONGS = ['dk', 'diddy', 'lanky', 'tiny', 'chunky'];
        const perLevelKong = new Map<string, number>();
        for (const { map, p } of golden) {
            const kong = /\((\w+) [Kk]ong\)$/.exec(p.label)?.[1]?.toLowerCase();
            expect([p.id, kong]).toEqual([p.id, expect.stringMatching(/^(donkey|diddy|lanky|tiny|chunky|any)$/)]);
            const key = `${collectibleWorld(tables, map)} ${kong === 'donkey' ? 'dk' : kong}`;
            perLevelKong.set(key, (perLevelKong.get(key) ?? 0) + 1);
        }
        LEVEL_IDS.forEach((level, world) => {
            const anyKong = perLevelKong.get(`${world} any`) ?? 0;
            const short = KONGS.map(kong => goldenFor(level, kong) - SNIDE_PER_LEVEL_KONG - (perLevelKong.get(`${world} ${kong}`) ?? 0));
            expect([level, short.every(n => n >= 0), short.reduce((a, b) => a + b, 0)]).toEqual([level, true, anyKong]);
        });
        expect(LEVEL_IDS.reduce((n, l) => n + goldenTotal(l), 0)).toBe(US_GOLDEN_BANANAS);
        expect(golden.length + LEVEL_IDS.length * KONGS.length * SNIDE_PER_LEVEL_KONG).toBe(US_GOLDEN_BANANAS);
        /* every battle crown at its arena's pad, every boss key */
        expect(flagsOf('crown')).toEqual([...CROWN_FLAGS].sort((a, b) => a - b));
        expect(flagsOf('key')).toEqual([...KEY_FLAGS].sort((a, b) => a - b));
        /* one blueprint a level and kong, every fairy, Helm's five medals */
        expect(flagsOf('bp')).toEqual(run(BLUEPRINT_FLAGS, 40));
        expect(flagsOf('fairy')).toEqual(run(FAIRY_FLAGS, 20));
        expect(flagsOf('medal')).toEqual(run(HELM_MEDAL_FLAGS, 5));
        /* every counted model's bit, each once: gModelCountTotal of them, from the file flags' end */
        expect([...flagsOf('banana'), ...flagsOf('bunch'), ...flagsOf('coin')].sort((a, b) => a - b)).toEqual(run(MODEL_BITS, US_MODELS));
        /* the balloons and dirt piles: one flag each, in a run */
        expect([...flagsOf('balloon'), ...flagsOf('rainbow')].sort((a, b) => a - b)).toEqual(run(ACTOR_LIST_FLAGS, 121));
    });

    it('puts every collectible pin on its drawing, and all but a few bananas over a drawn floor or water', () => {
        let checked = 0;
        const nothingUnder: string[] = [];
        for (const place of MAPPED_MAPS) {
            const pins = index.pins.get(place.id) ?? [];
            if (pins.length === 0) continue;
            const m = read(place.id);
            const drawn = [...m.surfaces, ...m.objects];
            const map = locationOf(built.get(place.slug) ?? []);
            const only = map.layers[0];
            if (!only) throw new Error(`${place.slug}: no layer`);
            const shown = new Set(only.landmarks.map(l => l.id));
            for (const pin of pins) {
                expect([place.slug, pin.id, shown.has(pin.id)]).toEqual([place.slug, pin.id, true]);
                const [x, y, z] = pin.world ?? [NaN, NaN, NaN];
                const p = worldToMapPoint(only, { x, y, z, headingDeg: 0 });
                expect([place.slug, pin.id, p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]]).toEqual([place.slug, pin.id, true]);
                if (groundDrops(drawn, { x, y, z }).length === 0) nothingUnder.push(pin.id);
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(2000);
        /* a few coloured bananas and coins float over gaps; nothing a player hunts one by one */
        expect(nothingUnder.filter(id => !/^(banana|bunch|coin)-/.test(id))).toEqual([]);
        expect(nothingUnder.length).toBeLessThanOrEqual(MAX_COLLECTIBLES_OVER_NOTHING);
    });

    /* the id tables the pack commits (data-licensing.md: ids commit, values don't), against the ROM's own */
    it("holds the game's lobbies and the kong each boss door takes", () => {
        if (!tables) throw new Error('no tables');
        expect([...new Set(tables.lobbies)].sort((a, b) => a - b)).toEqual([...LOBBY_MAPS].sort((a, b) => a - b));
        expect(bossDoorKongs).toEqual(BOSS_KONGS);
    });

    /* the checklists' Where lines (collectible-places.ts) name the map each pin is on, no more and no fewer */
    it('places every golden banana, Kasplat, fairy and crown pad where its checklist row says', () => {
        if (!tables) throw new Error('no tables');
        const world = tables;
        const HOW: Readonly<Record<GoldenHow, RegExp>> = { barrel: /bonus barrel/, minecart: /minecart ride/, race: /^.*Win this race/, boulder: /boulder/, bird: /bird/, cutscene: /cutscene/ };
        const kongIn = (label: string) => KONGS.find(k => label.includes(`(${k.name})`))?.id ?? (label.includes('(any kong)') ? 'any' : label);
        const howIn = (context: string) => (Object.keys(HOW) as GoldenHow[]).find(h => HOW[h].test(context));
        const pinned = [...index.pins].flatMap(([map, pins]) => pins.filter(p => /^(gb|bp|fairy|crown)-/.test(p.id)).map(p => {
            const level = getWorld(collectibleWorld(world, map)).name;
            return p.id.startsWith('gb-') ? [map, level, p.id, kongIn(p.label), howIn(p.context ?? '')] : [map, level, p.id];
        }));
        const levelName = (id: string) => [...BANANA_LEVELS, ...MEDAL_LEVELS].find(l => l.id === id)?.name;
        const listed = [...MAP_HOLDINGS].flatMap(([map, h]) => {
            const of = (prefix: string, flags: readonly number[] = []) => flags.map(f => [map, levelName(h.level), `${prefix}-${f.toString(16)}`]);
            return [
                ...(h.golden ?? []).map(([f, kong, how]) => [map, levelName(h.level), `gb-${f.toString(16)}`, kong, how]),
                ...of('bp', h.kasplats),
                ...of('fairy', h.fairies),
                ...of('crown', h.crown === undefined ? [] : [h.crown]),
            ];
        });
        const sorted = (rows: ReadonlyArray<ReadonlyArray<string | number | undefined>>) => rows.map(r => r.join(' ')).sort();
        expect(pinned.length).toBeGreaterThan(200);
        expect(sorted(listed)).toEqual(sorted(pinned));
    });

    it('names the exits the loading zones lead to, by where they lead', () => {
        let to = 0;
        let from = 0;
        for (const place of MAPPED_MAPS) {
            for (const label of read(place.id).exitLabels.values()) {
                if (label.startsWith('To ')) to++;
                else if (label.startsWith('From ')) from++;
                else throw new Error(`${place.slug}: exit label ${label}`);
            }
        }
        expect(index.zones.length).toBeGreaterThan(200);
        /* a census (2026-12-06): no zone warps within its own map, which exitLabels would leave out */
        expect(index.zones.filter(z => z.from === z.to)).toEqual([]);
        /* a census (2026-12-06): 150 doorways both ways, 38 one-way arrivals */
        expect(to).toBeGreaterThan(140);
        expect(from).toBeGreaterThan(30);
        expect(to + from).toBeLessThanOrEqual(MAPPED_MAPS.length * 20);
    });

    /*
     * The object floors' own check: some spawn points stand on a placed model's floor, nearer than
     * on any floor of the map's own. It shows the floors are placed and scaled where the game puts
     * them, but it can't tell a turn's sign: a census (2026-12-06) found the spawns on objects stand
     * on unturned or symmetric models, and every turned model's floor inside its map's extent
     * whichever way it turns, so neither makes a ROM check. The signs and the order of the turns
     * rest on the placer goldens and the matrix oracle above, and on reading the decomp's
     * modelSlotBuildTriangleBuffer with the gu conventions the N64 SDK documents (checked against
     * the decomp's own copy of guRotateF in review).
     */
    it('draws object floors, and some spawn points stand on one rather than on the map\'s own floors', () => {
        let objectFloorCount = 0;
        let onObjects = 0;
        for (const place of MAPPED_MAPS) {
            const m = read(place.id);
            objectFloorCount += m.objects.length;
            for (const e of m.exits) {
                const nearest = (surfaces: readonly Surface[]) => Math.min(...groundDrops(surfaces, e).map(Math.abs));
                /* on an object's floor: the spawn at or above it (a top face, not an underside), nearer than the map's own */
                const onTop = groundDrops(m.objects, e).some(dy => dy >= -1 && dy <= ON_GROUND);
                if (onTop && nearest(m.objects) < nearest(m.surfaces)) onObjects++;
            }
        }
        expect(objectFloorCount).toBeGreaterThan(1000);
        expect(onObjects).toBeGreaterThan(0);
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

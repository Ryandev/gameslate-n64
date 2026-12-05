import fs from 'node:fs';
import zlib from 'node:zlib';
import { AssetOutputSchema, LocationMetaSchema, selectMapLayer, worldToMapPoint, type AssetOutput, type MapLayer } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { assetSection, findAssetTable, offsetTable, tableItem, unzipAsset } from './asset-table.js';
import { dkrExtractor, MAPPED_PLACES } from './assets.js';
import { levelReader, type DkrLevel } from './level.js';
import { readLevelModel, surfaceKind, type DkrSurface, type Vec3 } from './level-model.js';
import { levelToLocation } from './map.js';
import { behaviourLookup, readSetupPoints } from './object-map.js';
import { ROOM_AS_BUILT, ROOM_MIRRORED } from './tracks.js';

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

/** A compressed item as the game stores it: the unpacked size (LE), one more byte, raw DEFLATE. */
const zipped = (bytes: Uint8Array) => {
    const head = new Uint8Array(5);
    new DataView(head.buffer).setUint32(0, bytes.length, true);
    head[4] = 9;
    return concat([head, new Uint8Array(zlib.deflateRawSync(bytes))]);
};

/** A table section for these items: their offsets, the end, then -1. */
const tableFor = (items: readonly Uint8Array[]) => {
    const offsets = [0];
    for (const item of items) offsets.push((offsets.at(-1) ?? 0) + item.length);
    return s32s(...offsets, -1);
};

/** An asset lookup table with these sections (the rest empty), as asset_table_load reads it. */
function lut(sections: ReadonlyMap<number, Uint8Array>): Uint8Array {
    const count = C.ASSET_SECTIONS_COUNT;
    const bodies = Array.from({ length: count }, (_, i) => sections.get(i) ?? new Uint8Array());
    const offsets = [0];
    for (const b of bodies) offsets.push((offsets.at(-1) ?? 0) + b.length);
    return concat([s32s(count, ...offsets), ...bodies]);
}

/** A z64 ROM: the PI word, the US 1.1 header, padding, then `body` at 0x1000. */
function romWith(body: Uint8Array, code = 'NDYE', version = 1): Uint8Array {
    const head = new Uint8Array(0x1000);
    new DataView(head.buffer).setUint32(0, 0x80371240);
    head.set([...code].map(c => c.charCodeAt(0)), 0x3b);
    head[0x3f] = version;
    /* a word that equals the section count but starts no table */
    new DataView(head.buffer).setUint32(0x800, C.ASSET_SECTIONS_COUNT);
    return concat([head, body]);
}

interface BatchSpec {
    texture?: number;
    flags?: number;
    /** [triangle flags, v0, v1, v2], indices into the segment's vertices from the batch's first */
    tris: Array<[number, number, number, number]>;
}

/** An unpacked LevelModel with one segment. */
function modelBytes(vertices: readonly Vec3[], batches: readonly BatchSpec[], surfaceTypes: readonly number[] = []): Uint8Array {
    const header = SIZES['struct LevelModel'];
    const textures = header;
    const segment = textures + surfaceTypes.length * SIZES['struct TextureInfo'];
    const verts = segment + SIZES['struct LevelModelSegment'];
    const tris = verts + vertices.length * SIZES['struct Vertex'];
    const triCount = batches.reduce((n, b) => n + b.tris.length, 0);
    const batchAt = tris + triCount * SIZES['struct Triangle'];
    const out = new Uint8Array(batchAt + (batches.length + 1) * SIZES['struct TriangleBatchInfo']);
    const v = new DataView(out.buffer);
    const M = 'struct LevelModel';
    const SEG = 'struct LevelModelSegment';
    v.setUint32(O[`${M}.textures`], textures);
    v.setInt16(O[`${M}.numberOfTextures`], surfaceTypes.length);
    v.setUint32(O[`${M}.segments`], segment);
    v.setInt16(O[`${M}.numberOfSegments`], 1);
    surfaceTypes.forEach((t, i) => v.setInt8(textures + i * SIZES['struct TextureInfo'] + O['struct TextureInfo.surfaceType'], t));
    v.setUint32(segment + O[`${SEG}.vertices`], verts);
    v.setUint32(segment + O[`${SEG}.triangles`], tris);
    v.setUint32(segment + O[`${SEG}.batches`], batchAt);
    v.setInt16(segment + O[`${SEG}.numberOfVertices`], vertices.length);
    v.setInt16(segment + O[`${SEG}.numberOfTriangles`], triCount);
    v.setInt16(segment + O[`${SEG}.numberOfBatches`], batches.length);
    vertices.forEach(([x, y, z], i) => {
        const at = verts + i * SIZES['struct Vertex'];
        v.setInt16(at + O['struct Vertex.x'], x);
        v.setInt16(at + O['struct Vertex.y'], y);
        v.setInt16(at + O['struct Vertex.z'], z);
    });
    let face = 0;
    const B = 'struct TriangleBatchInfo';
    batches.forEach((b, i) => {
        const at = batchAt + i * SIZES[B];
        v.setUint8(at + O[`${B}.textureIndex`], b.texture ?? 0xff);
        v.setInt16(at + O[`${B}.verticesOffset`], 0);
        v.setInt16(at + O[`${B}.facesOffset`], face);
        v.setUint32(at + O[`${B}.flags`], b.flags ?? 0);
        for (const [flags, a, c, d] of b.tris) {
            const t = tris + face * SIZES['struct Triangle'];
            v.setUint8(t + O['struct Triangle.flags'], flags);
            v.setUint8(t + O['struct Triangle.vi0'], a);
            v.setUint8(t + O['struct Triangle.vi1'], c);
            v.setUint8(t + O['struct Triangle.vi2'], d);
            face++;
        }
    });
    const end = batchAt + batches.length * SIZES[B];
    v.setInt16(end + O[`${B}.verticesOffset`], vertices.length);
    v.setInt16(end + O[`${B}.facesOffset`], face);
    return out;
}

/* a ground square at y 0 from (0, 0) to (1000, 1000), wound to face up, and a raised floor */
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

const SCENERY = 2;
const SETUP_ID = 0x12c; /* a nine-bit object id: the size byte carries its top bit */
const OTHER_ID = 7;

/** An object map: the byte count, twelve zero bytes, then entries (id, size byte, x, y, z, …). */
function objectMapBytes(entries: ReadonlyArray<{ id: number; length?: number; xyz: Vec3; extra?: number[] }>): Uint8Array {
    const body = entries.map(e => {
        const length = e.length ?? 8 + (e.extra?.length ?? 0);
        const out = new Uint8Array(Math.max(length, 8 + (e.extra?.length ?? 0)));
        const v = new DataView(out.buffer);
        out[0] = e.id & 0xff;
        out[1] = (length & 0x3f) | ((e.id >> 1) & 0x80);
        v.setInt16(2, e.xyz[0]);
        v.setInt16(4, e.xyz[1]);
        v.setInt16(6, e.xyz[2]);
        (e.extra ?? []).forEach((b, i) => (out[8 + i] = b));
        return out;
    });
    const entriesBytes = concat(body);
    const head = new Uint8Array(16);
    new DataView(head.buffer).setInt32(0, entriesBytes.length);
    return concat([head, entriesBytes]);
}

/* translation: SETUP_ID → header 1 (a setup point), everything else header 0 (scenery) */
function objectTables() {
    const translation = new Uint8Array(512 * 2);
    new DataView(translation.buffer).setInt16(SETUP_ID * 2, 1);
    const header = (behaviour: number) => {
        const h = new Uint8Array(SIZES['struct ObjectHeader']);
        new DataView(h.buffer).setInt8(O['struct ObjectHeader.behaviorId'], behaviour);
        return h;
    };
    const headers = [header(SCENERY), header(C.BHV_SETUP_POINT)];
    return { translation, headerTable: tableFor(headers), headers: concat(headers) };
}

const START_ENTRY = { id: SETUP_ID, xyz: [500, 20, 400] as Vec3, extra: [0, 0, 0, 0] };

/** A ROM whose level `mapId` is a race on the test model with one start; every other level is level 0's blank. */
function syntheticRom(opts: { mapId: number; raceType?: number; headerCount?: number; geometry?: number; model?: Uint8Array } = { mapId: C.ASSET_LEVEL_ANCIENTLAKE }): Uint8Array {
    const blankModel = modelBytes([[0, 0, 0], [0, 0, 10], [10, 0, 0]], [{ tris: [[0, ...UP_A]] }]);
    const model = opts.model ?? modelBytes(VERTICES, [{ tris: [[0, ...UP_A], [0, ...UP_B], [0, ...RAISED]] }]);
    const models = [zipped(blankModel), zipped(model)];
    const maps = [new Uint8Array(), zipped(objectMapBytes([START_ENTRY, { id: SETUP_ID, xyz: [1, 2, 3], extra: [1, 0, 0, 0] }, { id: OTHER_ID, xyz: [9, 9, 9] }]))];
    const count = opts.headerCount ?? C.ASSET_LEVEL_HEADERS_COUNT;
    const headers = Array.from({ length: count }, (_, i) => {
        const h = new Uint8Array(SIZES['struct LevelHeader']);
        const v = new DataView(h.buffer);
        /* level 0 is a hub: not a race */
        v.setInt8(O['struct LevelHeader.race_type'], i === opts.mapId ? (opts.raceType ?? C.RACETYPE_DEFAULT) : 5);
        v.setInt16(O['struct LevelHeader.geometry'], i === opts.mapId ? (opts.geometry ?? 1) : 0);
        v.setInt16(O['struct LevelHeader.unkBA'], i === opts.mapId ? 1 : 0);
        return h;
    });
    const objects = objectTables();
    return romWith(
        lut(
            new Map([
                [C.ASSET_LEVEL_HEADERS_TABLE, tableFor(headers)],
                [C.ASSET_LEVEL_HEADERS, concat(headers)],
                [C.ASSET_LEVEL_MODELS_TABLE, tableFor(models)],
                [C.ASSET_LEVEL_MODELS, concat(models)],
                [C.ASSET_LEVEL_OBJECT_MAPS_TABLE, tableFor(maps)],
                [C.ASSET_LEVEL_OBJECT_MAPS, concat(maps)],
                [C.ASSET_OBJECT_HEADERS_TABLE, objects.headerTable],
                [C.ASSET_OBJECTS, objects.headers],
                [C.ASSET_LEVEL_OBJECT_TRANSLATION_TABLE, objects.translation],
            ]),
        ),
    );
}

/* ---------- the readers ---------- */

describe('the asset table (asset_loading.c)', () => {
    it('finds the lookup table by its shape and reads a section from its end', () => {
        const rom = romWith(lut(new Map([[3, new Uint8Array([1, 2, 3])], [7, new Uint8Array([9])]])));
        const table = findAssetTable(rom);
        expect([...assetSection(table, 3)]).toEqual([1, 2, 3]);
        expect([...assetSection(table, 7)]).toEqual([9]);
        expect(assetSection(table, 4)).toHaveLength(0);
    });

    it('refuses a ROM with no table, or with two', () => {
        /* romWith puts a stray count word before zeros: that is no table */
        expect(() => findAssetTable(romWith(new Uint8Array(64)))).toThrow(/no Diddy Kong Racing asset table/);
        const one = lut(new Map([[0, new Uint8Array(4)]]));
        expect(() => findAssetTable(romWith(concat([one, one])))).toThrow(/2 places in the ROM look like the asset table/);
    });

    it('refuses a table whose last section ends past the ROM', () => {
        const table = lut(new Map([[0, new Uint8Array(8)]]));
        expect(() => findAssetTable(romWith(table.subarray(0, table.length - 4)))).toThrow(/no Diddy Kong Racing asset table/);
    });

    it('reads a table section up to its -1, and refuses one without it or going backwards', () => {
        expect(offsetTable(s32s(0, 10, 30, -1, 0))).toEqual([0, 10, 30]);
        expect(() => offsetTable(s32s(0, 10, 30))).toThrow(/without its -1/);
        expect(() => offsetTable(s32s(0, 30, 10, -1))).toThrow(/before the one it follows/);
        expect(() => offsetTable(s32s(-1))).toThrow(/no entries/);
    });

    it('takes item i from entry i to i + 1, and refuses one past the table', () => {
        const data = new Uint8Array([5, 6, 7, 8]);
        expect([...tableItem(data, [0, 1, 4], 1, 'thing')]).toEqual([6, 7, 8]);
        expect(() => tableItem(data, [0, 1, 4], 2, 'thing')).toThrow(/no thing 2 \(the table has 2\)/);
        expect(() => tableItem(data, [0, 1, 9], 1, 'thing')).toThrow(/runs past its section/);
    });

    it('unpacks a compressed item, and refuses one whose header says another size', () => {
        const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect([...unzipAsset(zipped(bytes), 'it')]).toEqual([...bytes]);
        const wrong = zipped(bytes);
        wrong[0] = 11;
        expect(() => unzipAsset(wrong, 'it')).toThrow(/unpacks to 10 bytes, its header says 11/);
    });
});

describe('level models (generate_track, track_init_collision)', () => {
    it.each([
        ['wound to face up by the game normal', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], false, 'floor'],
        ['the same, in a water batch', [[0, 0, 0], [0, 0, 1], [1, 0, 0]], true, 'water'],
        ['the other way', [[0, 0, 0], [1, 0, 0], [0, 0, 1]], false, 'ceiling'],
        ['upright', [[0, 0, 0], [1, 0, 0], [0, 1, 0]], false, 'wall'],
        ['steeper than the 0.5 normal', [[0, 0, 0], [0, 0, 1], [1, 2, 0]], false, 'wall'],
        ['a slope inside it', [[0, 0, 0], [0, 0, 1], [1, 1, 0]], false, 'floor'],
        ['with no area', [[0, 0, 0], [1, 1, 1], [2, 2, 2]], false, null],
    ])('calls a triangle %s a %s', (_, corners, water, kind) => {
        const t: readonly [Vec3, Vec3, Vec3] = [
            [corners[0]?.[0] ?? 0, corners[0]?.[1] ?? 0, corners[0]?.[2] ?? 0],
            [corners[1]?.[0] ?? 0, corners[1]?.[1] ?? 0, corners[1]?.[2] ?? 0],
            [corners[2]?.[0] ?? 0, corners[2]?.[1] ?? 0, corners[2]?.[2] ?? 0],
        ];
        expect(surfaceKind(t, water)).toBe(kind);
    });

    it('keeps what the racers collide with: ground batches, water by flag or surface, and drops TRI_FLAG_80 and no-collision ground', () => {
        const model = modelBytes(
            VERTICES,
            [
                { tris: [[0, ...UP_A], [C.TRI_FLAG_80, ...UP_B], [0, ...UPRIGHT], [0, ...DOWN]] },
                { flags: C.RENDER_NO_COLLISION, tris: [[0, ...UP_B]] },
                { flags: C.RENDER_NO_COLLISION | C.RENDER_HIDDEN, texture: 1, tris: [[0, ...RAISED]] },
                { flags: C.RENDER_WATER | C.RENDER_NO_COLLISION, texture: 0, tris: [[0, ...UP_B]] },
                { flags: C.RENDER_HIDDEN, texture: 0, tris: [[0, ...RAISED]] },
            ],
            [0, C.SURFACE_WATER_CALM],
        );
        const kinds = readLevelModel(model).map(s => [s.kind, s.corners[0]]);
        expect(kinds).toEqual([
            ['floor', VERTICES[0]],
            ['wall', VERTICES[0]],
            ['ceiling', VERTICES[0]],
            ['water', VERTICES[4]],
            ['water', VERTICES[1]],
            ['floor', VERTICES[4]],
        ]);
    });

    it('counts vertices from the batch offset', () => {
        const model = modelBytes(VERTICES, [{ tris: [[0, 0, 1, 2]] }]);
        const view = new DataView(model.buffer);
        const batches = view.getUint32(SIZES['struct LevelModel'] + O['struct LevelModelSegment.batches']);
        view.setInt16(batches + O['struct TriangleBatchInfo.verticesOffset'], 4);
        expect(readLevelModel(model)[0]?.corners).toEqual([VERTICES[4], VERTICES[5], VERTICES[6]]);
    });

    it('refuses a vertex past the segment, batches that end elsewhere than its triangles, and an unknown texture', () => {
        expect(() => readLevelModel(modelBytes(VERTICES, [{ tris: [[0, 0, 1, 8]] }]))).toThrow(/vertex 8 of 8/);
        const model = modelBytes(VERTICES, [{ tris: [[0, ...UP_A]] }]);
        const view = new DataView(model.buffer);
        view.setInt16(SIZES['struct LevelModel'] + O['struct LevelModelSegment.numberOfTriangles'], 2);
        expect(() => readLevelModel(model)).toThrow(/batches end at triangle 1, the segment has 2/);
        expect(() => readLevelModel(modelBytes(VERTICES, [{ texture: 3, tris: [[0, ...UP_A]] }], [0]))).toThrow(/texture 3 of 1/);
    });

    it('refuses a model whose segments run past its end', () => {
        const model = modelBytes(VERTICES, [{ tris: [[0, ...UP_A]] }]);
        new DataView(model.buffer).setInt16(O['struct LevelModel.numberOfSegments'], 40);
        expect(() => readLevelModel(model)).toThrow(/segments \(40 at \d+\) runs past the model/);
    });
});

describe('object maps (track_spawn_objects, spawn_object)', () => {
    const { translation, headerTable, headers } = objectTables();
    const behaviourOf = behaviourLookup(translation, offsetTable(headerTable), headers);

    it("finds setup points by their header's behaviour, nine-bit ids included", () => {
        const map = objectMapBytes([{ id: OTHER_ID, xyz: [1, 1, 1] }, { ...START_ENTRY, extra: [3, 2, 0, 0] }]);
        expect(readSetupPoints(map, behaviourOf)).toEqual([{ racer: 3, entrance: 2, x: 500, y: 20, z: 400 }]);
        /* the same id without its ninth bit is another object */
        expect(behaviourOf(SETUP_ID & 0xff)).toBe(SCENERY);
    });

    it('stops after the byte count, as the spawn loop does', () => {
        const map = objectMapBytes([START_ENTRY, START_ENTRY]);
        new DataView(map.buffer).setInt32(0, 12);
        expect(readSetupPoints(map, behaviourOf)).toHaveLength(1);
    });

    it('reads a header index past the table as header 0, as spawn_object does', () => {
        const far = new Uint8Array(translation);
        new DataView(far.buffer).setInt16(OTHER_ID * 2, 99);
        expect(behaviourLookup(far, offsetTable(headerTable), headers)(OTHER_ID)).toBe(SCENERY);
    });

    it('refuses an entry too short to be one, one past the map, and a negative header index', () => {
        expect(() => readSetupPoints(objectMapBytes([{ id: OTHER_ID, length: 0, xyz: [0, 0, 0] }]), behaviourOf)).toThrow(/is 0 bytes long/);
        const cut = objectMapBytes([START_ENTRY]);
        new DataView(cut.buffer).setInt32(0, 40);
        expect(() => readSetupPoints(cut, behaviourOf)).toThrow(/runs past the map/);
        const negative = new Uint8Array(translation);
        new DataView(negative.buffer).setInt16(OTHER_ID * 2, -2);
        expect(() => behaviourLookup(negative, offsetTable(headerTable), headers)(OTHER_ID)).toThrow(/translates to header -2/);
    });
});

describe('levels from the ROM (level_load, init_track)', () => {
    it("follows the header to its model and first object map, and keeps player 1's starts", () => {
        const level = levelReader(syntheticRom())(C.ASSET_LEVEL_ANCIENTLAKE);
        expect(level.race).toBe(true);
        expect(level.surfaces.map(s => s.kind)).toEqual(['floor', 'floor', 'floor']);
        expect(level.starts).toEqual([{ racer: 0, entrance: 0, x: 500, y: 20, z: 400 }]);
    });

    it('reads an empty object map as no objects', () => {
        expect(levelReader(syntheticRom())(C.ASSET_LEVEL_CENTRALAREAHUB)).toMatchObject({ race: false, starts: [] });
    });

    it.each([
        ['a plain race', C.RACETYPE_DEFAULT, true],
        ['a boss race', C.RACETYPE_BOSS, true],
        ['a challenge', 64, false],
        ['a hub', 5, false],
    ])('calls %s a race (gIsInRace) or not', (_, raceType, race) => {
        expect(levelReader(syntheticRom({ mapId: C.ASSET_LEVEL_FIREMOUNTAIN, raceType }))(C.ASSET_LEVEL_FIREMOUNTAIN).race).toBe(race);
    });

    it("refuses a ROM with another number of level headers, and a header naming a model the table lacks", () => {
        expect(() => levelReader(syntheticRom({ mapId: 0, headerCount: 64 }))).toThrow(/64 level headers, not 65/);
        expect(() => levelReader(syntheticRom({ mapId: C.ASSET_LEVEL_WHALEBAY, geometry: 7 }))(C.ASSET_LEVEL_WHALEBAY)).toThrow(/no level model 7/);
    });
});

/* ---------- the map ---------- */

const RACE: DkrLevel = {
    surfaces: readLevelModel(modelBytes(VERTICES, [{ tris: [[0, ...UP_A], [0, ...UP_B], [0, ...RAISED], [0, ...UPRIGHT], [0, ...DOWN]] }])),
    race: true,
    starts: [
        { racer: 0, entrance: 0, x: 500, y: 20, z: 400 },
        { racer: 0, entrance: 2, x: 100, y: 0, z: 900 },
    ],
};

const layerOf = (map: { layers: MapLayer[] }, roomId: number) => {
    const { layerId } = selectMapLayer({ viewBox: [1, 1], hysteresisMs: 0, layers: map.layers }, { x: 0, y: 0, z: 0, headingDeg: 0, roomId }, null, 0);
    const layer = map.layers.find(l => l.id === layerId);
    if (!layer) throw new Error(`no layer ${layerId}`);
    return layer;
};

/* the direction a projected heading points, clockwise from up, as the drawing shows it */
const drawnAngle = (du: number, dv: number) => (((Math.atan2(du, -dv) * 180) / Math.PI) % 360 + 360) % 360;

describe('the Diddy Kong Racing map (map.ts)', () => {
    const { drawings, location } = levelToLocation({ id: 'ancient-lake', name: 'Ancient Lake' }, RACE);
    const map = location.map;
    if (!map) throw new Error('no map');

    it('gives a race a layer as built and a mirrored one, each picked by the room the reader reports', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(map.layers.map(l => [l.id, l.rooms, l.svg])).toEqual([
            ['ancient-lake', [ROOM_AS_BUILT], 'maps/ancient-lake.svg'],
            ['ancient-lake-mirrored', [ROOM_MIRRORED], 'maps/ancient-lake-mirrored.svg'],
        ]);
        expect(drawings.map(d => d.id)).toEqual(['ancient-lake', 'ancient-lake-mirrored']);
        expect(layerOf(map, ROOM_AS_BUILT).id).toBe('ancient-lake');
        expect(layerOf(map, ROOM_MIRRORED).id).toBe('ancient-lake-mirrored');
    });

    it('gives a level the game never mirrors one layer', () => {
        const hub = levelToLocation({ id: 'dino-domain', name: 'Dino Domain' }, { ...RACE, race: false });
        expect(hub.location.map?.layers.map(l => l.id)).toEqual(['dino-domain']);
        expect(hub.drawings).toHaveLength(1);
    });

    it('puts a point on the mirrored layer where the as-built one puts it, flipped left to right', () => {
        const built = worldToMapPoint(layerOf(map, ROOM_AS_BUILT), { x: 500, y: 20, z: 400, headingDeg: 0 });
        const mirrored = worldToMapPoint(layerOf(map, ROOM_MIRRORED), { x: 500, y: 20, z: 400, headingDeg: 0 });
        expect(mirrored.u).toBeCloseTo(map.viewBox[0] - built.u, 6);
        expect(mirrored.v).toBeCloseTo(built.v, 6);
        /* x grows to the right as built, to the left mirrored */
        const east = worldToMapPoint(layerOf(map, ROOM_AS_BUILT), { x: 600, y: 20, z: 400, headingDeg: 0 });
        const eastMirrored = worldToMapPoint(layerOf(map, ROOM_MIRRORED), { x: 600, y: 20, z: 400, headingDeg: 0 });
        expect([east.u > built.u, eastMirrored.u < mirrored.u]).toEqual([true, true]);
    });

    /* a racer at yaw θ moves along −(sin θ, cos θ): the drawn heading must point where it goes */
    it.each([0, 30, 90, 200, 315])('points the arrow where a racer at %i° drives, on both layers', deg => {
        const rad = (deg * Math.PI) / 180;
        const from = { x: 500, y: 0, z: 500, headingDeg: deg };
        const to = { ...from, x: from.x - 100 * Math.sin(rad), z: from.z - 100 * Math.cos(rad) };
        for (const room of [ROOM_AS_BUILT, ROOM_MIRRORED]) {
            const layer = layerOf(map, room);
            const a = worldToMapPoint(layer, from);
            const b = worldToMapPoint(layer, to);
            expect(a.screenHeadingDeg).toBeCloseTo(drawnAngle(b.u - a.u, b.v - a.v) % 360, 6);
        }
    });

    it("pins each of player 1's starts, and frames the rest with corners that land on each drawing", () => {
        for (const room of [ROOM_AS_BUILT, ROOM_MIRRORED]) {
            const layer = layerOf(map, room);
            expect(layer.landmarks.map(l => [l.id, l.label])).toEqual([
                ['start-0', 'Start'],
                ['start-2', 'Start from entrance 2'],
                ['corner_0', 'Map corner'],
            ]);
            for (const l of layer.landmarks) {
                const p = worldToMapPoint(layer, { x: l.world[0], y: l.world[1], z: l.world[2], headingDeg: 0 });
                expect([p.u >= 0 && p.u <= map.viewBox[0] + 1e-6, p.v >= 0 && p.v <= map.viewBox[1] + 1e-6]).toEqual([true, true]);
            }
        }
    });

    it('draws ground low to high, walls as lines over it, and leaves ceilings out of the drawing', () => {
        const drawing = drawings[0]?.drawing;
        if (!drawing) throw new Error('no drawing');
        const fills = drawing.layers.filter(l => l.fill);
        expect(fills.flatMap(l => l.paths)).toHaveLength(3);
        /* the raised floor is drawn last, in the highest band's colour */
        expect(fills.at(-1)?.paths).toHaveLength(1);
        expect(drawing.layers.at(-1)).toMatchObject({ stroke: expect.any(String), paths: [expect.any(String)] });
        expect(drawing.layers).toHaveLength(fills.length + 1);
    });

    it('draws water in its own colour among the floors, by height', () => {
        const surfaces: DkrSurface[] = [
            { kind: 'floor', corners: [VERTICES[0] ?? [0, 0, 0], VERTICES[1] ?? [0, 0, 0], VERTICES[2] ?? [0, 0, 0]] },
            { kind: 'water', corners: [VERTICES[4] ?? [0, 0, 0], VERTICES[5] ?? [0, 0, 0], VERTICES[6] ?? [0, 0, 0]] },
        ];
        const { drawings: [water] } = levelToLocation({ id: 'x', name: 'X' }, { surfaces, race: false, starts: [] });
        const fills = water?.drawing.layers.map(l => l.fill) ?? [];
        expect(fills).toHaveLength(2);
        expect(fills[1]).toBe('#2f6f9f');
        expect(fills[0]).not.toBe('#2f6f9f');
    });

    it('refuses a level with nothing but ceilings', () => {
        const ceiling: DkrSurface = { kind: 'ceiling', corners: [VERTICES[0] ?? [0, 0, 0], VERTICES[2] ?? [0, 0, 0], VERTICES[1] ?? [0, 0, 0]] };
        expect(() => levelToLocation({ id: 'x', name: 'X' }, { surfaces: [ceiling], race: true, starts: [] })).toThrow(/x: nothing to draw/);
    });
});

describe('the Diddy Kong Racing extractor', () => {
    it('lists every place the reader reports, and builds one from the ROM', () => {
        const rom = file('dkr.z64', syntheticRom());
        const extractor = dkrExtractor();
        expect(extractor.listAssets([rom], 'files').assets.map(a => a.id)).toEqual(MAPPED_PLACES.map(p => p.slug));
        const outputs = extractor.buildAsset('ancient-lake', [rom]);
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'ancient-lake'],
            ['floorplan', 'ancient-lake-mirrored'],
            ['location', 'ancient-lake'],
        ]);
    });

    it('says why it has nothing to build without the US 1.1 ROM, and refuses a place it does not map', () => {
        const extractor = dkrExtractor();
        expect(extractor.listAssets([file('pal.z64', romWith(new Uint8Array(), 'NDYP', 0))], 'files').notes[0]).toMatch(/NDYP\.0; maps are built from the US 1\.1 ROM/);
        expect(extractor.listAssets([], 'files').notes[0]).toMatch(/No Diddy Kong Racing ROM found/);
        expect(() => extractor.buildAsset('scene-ending', [file('dkr.z64', syntheticRom())])).toThrow(/no Diddy Kong Racing place scene-ending/);
    });
});

/* ---------- the player's ROM ---------- */

/*
 * Against the player's own US 1.1 ROM, when given: DKR_ROM=<.z64>. Nothing read from it is
 * committed: the starts and heights below are read from the ROM in the test.
 */
const ROM_PATH = process.env.DKR_ROM;
/* Smokey's boss races start him in the air over the castle: nothing is drawn under the start */
const AIRBORNE_STARTS: ReadonlySet<string> = new Set(['smokey-1', 'smokey-2']);
/* setup points sit on or just above the ground (their racers drop onto it) */
const START_ABOVE_GROUND = 50;

describe.runIf(ROM_PATH)('a US 1.1 ROM', () => {
    let built = new Map<string, AssetOutput[]>();
    let level: (mapId: number) => DkrLevel = () => {
        throw new Error('not read');
    };
    beforeAll(() => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const extractor = dkrExtractor();
        built = new Map(MAPPED_PLACES.map(p => [p.slug, extractor.buildAsset(p.slug, [file('dkr', bytes)])]));
        level = levelReader(readRom(file('dkr', bytes)).bytes);
    });

    it('builds every place, schema-valid, with a mirrored layer for each race', () => {
        expect(built.size).toBe(MAPPED_PLACES.length);
        for (const outputs of built.values()) for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        const mirroredPlaces = [...built.entries()].filter(([, outputs]) => outputs.some(o => o.kind === 'floorplan' && o.id.endsWith('-mirrored'))).map(([id]) => id);
        const races = MAPPED_PLACES.filter(p => p.kind === 'race' && p.world !== undefined).map(p => p.slug);
        expect(races.every(r => mirroredPlaces.includes(r))).toBe(true);
        expect(mirroredPlaces).not.toContain('central-area');
    });

    /*
     * The projection check: each place's start for player 1, read from its object map, must land
     * inside the drawing on the layer each room picks, over a drawn floor or water triangle at
     * most START_ABOVE_GROUND below it.
     */
    it("puts every start for player 1 on the drawing, just above a drawn floor or water", () => {
        let checked = 0;
        for (const place of MAPPED_PLACES) {
            const l = level(place.mapId);
            const map = locationOf(built.get(place.slug) ?? []);
            for (const s of l.starts) {
                for (const room of l.race ? [ROOM_AS_BUILT, ROOM_MIRRORED] : [ROOM_AS_BUILT]) {
                    const p = worldToMapPoint(layerOf(map, room), { x: s.x, y: s.y, z: s.z, headingDeg: 0 });
                    expect([place.slug, p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]]).toEqual([place.slug, true]);
                }
                const drops = groundDrops(l.surfaces, s);
                const onGround = drops.some(dy => dy >= -1 && dy <= START_ABOVE_GROUND);
                expect([place.slug, s.entrance, onGround]).toEqual([place.slug, s.entrance, !AIRBORNE_STARTS.has(place.slug)]);
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(MAPPED_PLACES.length);
    });
});

function locationOf(outputs: readonly AssetOutput[]) {
    const location = outputs.find(o => o.kind === 'location');
    if (location?.kind !== 'location' || !location.location.map) throw new Error('no location map');
    return location.location.map;
}

/** How far a point is above each floor or water triangle under it. */
function groundDrops(surfaces: readonly DkrSurface[], s: { x: number; y: number; z: number }): number[] {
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

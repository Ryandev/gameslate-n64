import fs from 'node:fs';
import zlib from 'node:zlib';
import { AssetOutputSchema, LocationMetaSchema, selectMapLayer, worldToMapPoint, type AssetOutput } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { affineOf, projectionFor, svgAt } from '../topdown.js';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { assetSection, findAssetTable, offsetTable, tableItem, unzipAsset } from './asset-table.js';
import { dkrExtractor, MAPPED_PLACES } from './assets.js';
import { levelReader, type DkrLevel } from './level.js';
import { readLevelModel, surfaceKind, type DkrSurface, type Vec3 } from './level-model.js';
import { levelToLocation } from './map.js';
import { PAD, PAD_TRIS, concat, objectMapBytes, objectModelBytes } from './fixtures/bytes.js';
import { headerLookup, readGoldenBalloons, readMapEntries, readSetupPoints } from './object-map.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import type { SolidObject } from './solid-objects.js';
import { balloonFlag, HUB_BALLOONS, TAJ_CHALLENGES } from './source.js';

/* ---------- hand-made bytes ---------- */

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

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
const CABINET_ID = 9;
const BALLOON_ID = 11;

/* translation: SETUP_ID → header 1 (a setup point), CABINET_ID → header 2 (a trophy cabinet, object model 1), BALLOON_ID → header 3 (a golden balloon), everything else header 0 (scenery) */
function objectTables() {
    const translation = new Uint8Array(512 * 2);
    new DataView(translation.buffer).setInt16(SETUP_ID * 2, 1);
    new DataView(translation.buffer).setInt16(CABINET_ID * 2, 2);
    new DataView(translation.buffer).setInt16(BALLOON_ID * 2, 3);
    const header = (behaviour: number, models: number[] = []) => {
        const h = new Uint8Array(SIZES['struct ObjectHeader'] + models.length * 4);
        const v = new DataView(h.buffer);
        v.setInt8(O['struct ObjectHeader.behaviorId'], behaviour);
        v.setFloat32(O['struct ObjectHeader.scale'], 1);
        v.setInt8(O['struct ObjectHeader.numberOfModelIds'], models.length);
        v.setUint32(O['struct ObjectHeader.modelIds'], SIZES['struct ObjectHeader']);
        models.forEach((m, i) => v.setInt32(SIZES['struct ObjectHeader'] + i * 4, m));
        return h;
    };
    const headers = [header(SCENERY), header(C.BHV_SETUP_POINT), header(C.BHV_TROPHY_CABINET, [1]), header(C.BHV_GOLDEN_BALLOON)];
    return { translation, headerTable: tableFor(headers), headers: concat(headers) };
}

const START_ENTRY = { id: SETUP_ID, xyz: [500, 20, 400] as Vec3, extra: [0, 0, 0, 0] };

/** A ROM whose level `mapId` is the test model with player 1's starts; every other level is level 0's blank. */
function syntheticRom(opts: { mapId: number; headerCount?: number; geometry?: number; model?: Uint8Array } = { mapId: C.ASSET_LEVEL_ANCIENTLAKE }): Uint8Array {
    const blankModel = modelBytes([[0, 0, 0], [0, 0, 10], [10, 0, 0]], [{ tris: [[0, ...UP_A]] }]);
    const model = opts.model ?? modelBytes(VERTICES, [{ tris: [[0, ...UP_A], [0, ...UP_B], [0, ...RAISED]] }]);
    const models = [zipped(blankModel), zipped(model)];
    /* entrance 2 before entrance 0, and racer 1's start, which are left out */
    const maps = [
        new Uint8Array(),
        zipped(objectMapBytes([{ ...START_ENTRY, xyz: [7, 8, 9], extra: [0, 2, 0, 0] }, START_ENTRY, { id: SETUP_ID, xyz: [1, 2, 3], extra: [1, 0, 0, 0] }, { id: OTHER_ID, xyz: [9, 9, 9] }, { id: BALLOON_ID, xyz: [70, 80, 90], extra: [14, 64, 0, 0] }])),
        /* the second map: a trophy cabinet turned a quarter (16 of 64), and a setup point, which only the first map's count */
        zipped(objectMapBytes([{ id: CABINET_ID, xyz: [500, 400, 500], extra: [16, 0] }, { ...START_ENTRY, xyz: [5, 5, 5] }, { id: BALLOON_ID, xyz: [1, 1, 1], extra: [3, 64, 1, 0] }, { id: BALLOON_ID, xyz: [10, 20, 30], extra: [2, 64, 0, 0] }])),
    ];
    const objectModels = [zipped(objectModelBytes([[0, 0, 0], [0, 0, 10], [10, 0, 0]], [{ tris: [[0, 0, 1, 2]] }])), zipped(objectModelBytes(PAD, [{ tris: PAD_TRIS }]))];
    const count = opts.headerCount ?? C.ASSET_LEVEL_HEADERS_COUNT;
    const headers = Array.from({ length: count }, (_, i) => {
        const h = new Uint8Array(SIZES['struct LevelHeader']);
        const v = new DataView(h.buffer);
        v.setInt16(O['struct LevelHeader.geometry'], i === opts.mapId ? (opts.geometry ?? 1) : 0);
        v.setInt16(O['struct LevelHeader.unkBA'], i === opts.mapId ? 1 : 0);
        v.setInt16(O['struct LevelHeader.collectables'], i === opts.mapId ? 2 : 0);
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
                [C.ASSET_OBJECT_MODELS_TABLE, tableFor(objectModels)],
                [C.ASSET_OBJECT_MODELS, concat(objectModels)],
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

    it('refuses a table whose sections go backwards', () => {
        const table = lut(new Map([[0, new Uint8Array(8)], [1, new Uint8Array(8)]]));
        /* section 1 starts before section 0 */
        new DataView(table.buffer).setUint32(4 * 3, 0);
        new DataView(table.buffer).setUint32(4 * 2, 4);
        expect(() => findAssetTable(romWith(table))).toThrow(/no Diddy Kong Racing asset table/);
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

    it.each([
        ['wavy water a racer can touch', C.SURFACE_WATER_WAVY, 0, 'water'],
        ['wavy water without collision (get_level_segment_waves skips it)', C.SURFACE_WATER_WAVY, C.RENDER_NO_COLLISION, null],
        ['the course-height cap, hidden without collision', C.SURFACE_WATER_UNK_F, C.RENDER_NO_COLLISION | C.RENDER_HIDDEN, null],
        ['the course-height cap with collision, as ground', C.SURFACE_WATER_UNK_F, 0, 'floor'],
        ['calm water without collision', C.SURFACE_WATER_CALM, C.RENDER_NO_COLLISION, 'water'],
    ])('reads a batch of %s', (_, surface, flags, kind) => {
        const model = modelBytes(VERTICES, [{ flags, texture: 0, tris: [[0, ...UP_A]] }], [surface]);
        expect(readLevelModel(model).map(t => t.kind)).toEqual(kind ? [kind] : []);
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
    const headerOf = headerLookup(translation, offsetTable(headerTable), headers);
    const setupPoints = (map: Uint8Array) => readSetupPoints(readMapEntries(map), headerOf);

    it("finds setup points by their header's behaviour, nine-bit ids included", () => {
        const map = objectMapBytes([{ id: OTHER_ID, xyz: [1, 1, 1] }, { ...START_ENTRY, extra: [3, 2, 0, 0] }]);
        expect(setupPoints(map)).toEqual([{ racer: 3, entrance: 2, x: 500, y: 20, z: 400 }]);
        /* the same id without its ninth bit is another object */
        expect(headerOf(SETUP_ID & 0xff).behaviour).toBe(SCENERY);
    });

    it('stops after the byte count, as the spawn loop does', () => {
        const map = objectMapBytes([START_ENTRY, START_ENTRY]);
        new DataView(map.buffer).setInt32(0, 12);
        expect(setupPoints(map)).toHaveLength(1);
    });

    it('refuses a header index past the table, which spawn_object would read as header 0', () => {
        const far = new Uint8Array(translation);
        new DataView(far.buffer).setInt16(OTHER_ID * 2, 4);
        expect(() => headerLookup(far, offsetTable(headerTable), headers)(OTHER_ID)).toThrow(/translates to header 4 of 4/);
    });

    it('refuses an entry too short to be one, a setup point too short for its racer, one past the map, and a negative header index', () => {
        expect(() => setupPoints(objectMapBytes([{ id: OTHER_ID, length: 0, xyz: [0, 0, 0] }]))).toThrow(/is 0 bytes long/);
        expect(() => setupPoints(objectMapBytes([{ id: SETUP_ID, length: 8, xyz: [0, 0, 0] }]))).toThrow(/setup point at 16 is 8 bytes long/);
        expect(() => readGoldenBalloons(readMapEntries(objectMapBytes([{ id: BALLOON_ID, length: 8, xyz: [0, 0, 0] }])), headerOf)).toThrow(/golden balloon at 16 is 8 bytes long/);
        const cut = objectMapBytes([START_ENTRY]);
        new DataView(cut.buffer).setInt32(0, 40);
        expect(() => setupPoints(cut)).toThrow(/runs past the map/);
        const negative = new Uint8Array(translation);
        new DataView(negative.buffer).setInt16(OTHER_ID * 2, -2);
        expect(() => headerLookup(negative, offsetTable(headerTable), headers)(OTHER_ID)).toThrow(/translates to header -2/);
    });
});

describe('levels from the ROM (level_load, init_track)', () => {
    it("follows the header to its model and first object map, and keeps player 1's starts", () => {
        const level = levelReader(syntheticRom())(C.ASSET_LEVEL_ANCIENTLAKE);
        expect(level.surfaces.map(s => s.kind)).toEqual(['floor', 'floor', 'floor']);
        expect(level.starts).toEqual([
            { racer: 0, entrance: 0, x: 500, y: 20, z: 400 },
            { racer: 0, entrance: 2, x: 7, y: 8, z: 9 },
        ]);
    });

    it("keeps both object maps' golden balloons, without the ones Taj leaves", () => {
        expect(levelReader(syntheticRom())(C.ASSET_LEVEL_ANCIENTLAKE).balloons).toEqual([
            { id: 2, x: 10, y: 20, z: 30 },
            { id: 14, x: 70, y: 80, z: 90 },
        ]);
    });

    it("places the second object map's collidable objects with their model, turned and moved", () => {
        const level = levelReader(syntheticRom())(C.ASSET_LEVEL_ANCIENTLAKE);
        expect(level.objects.map(o => [o.solid.objectId, o.solid.modelId, o.solid.placement.yaw])).toEqual([[CABINET_ID, 1, 0x4000]]);
        /* a quarter turn takes model (x, z) to (z, −x): the triangles' first corners (−50, −50) and (−50, 50) to (−50, 50) and (50, 50) */
        expect(level.objects[0]?.surfaces.map(s => [s.kind, s.corners[0].map(Math.round)])).toEqual([
            ['floor', [450, 400, 550]],
            ['floor', [550, 400, 550]],
        ]);
    });

    it('reads an empty object map as no objects', () => {
        const level = levelReader(syntheticRom())(C.ASSET_LEVEL_CENTRALAREAHUB);
        expect([level.starts, level.objects]).toEqual([[], []]);
    });

    it("refuses a ROM with another number of level headers, and a header naming a model the table lacks", () => {
        expect(() => levelReader(syntheticRom({ mapId: 0, headerCount: 64 }))).toThrow(/64 level headers, not 65/);
        expect(() => levelReader(syntheticRom({ mapId: C.ASSET_LEVEL_WHALEBAY, geometry: 7 }))(C.ASSET_LEVEL_WHALEBAY)).toThrow(/no level model 7/);
    });
});

/* ---------- the map ---------- */

const LEVEL: DkrLevel = {
    /* the raised floor first, so only sorting draws it last */
    surfaces: readLevelModel(modelBytes(VERTICES, [{ tris: [[0, ...RAISED], [0, ...UP_A], [0, ...UP_B], [0, ...UPRIGHT], [0, ...DOWN]] }])),
    starts: [
        { racer: 0, entrance: 0, x: 500, y: 20, z: 400 },
        { racer: 0, entrance: 2, x: 100, y: 0, z: 900 },
    ],
    objects: [],
    balloons: [{ id: 6, x: 300, y: 10, z: 200 }],
};

/* the direction a projected heading points, clockwise from up, as the drawing shows it */
const drawnAngle = (du: number, dv: number) => (((Math.atan2(du, -dv) * 180) / Math.PI) % 360 + 360) % 360;

/** A flat triangle at height y, `at` along x. */
const flat = (kind: DkrSurface['kind'], y: number, at = 0): DkrSurface => ({ kind, corners: [[at, y, 0], [at, y, 100], [at + 100, y, 0]] });

const BANDS = ['#3a3328', '#4f4535', '#675a43', '#827255'];
const WATER = '#2f6f9f';

describe('the Diddy Kong Racing map (map.ts)', () => {
    const { drawing, location } = levelToLocation({ id: 'ancient-lake', name: 'Ancient Lake' }, LEVEL);
    const map = location.map;
    const layer = map?.layers[0];
    if (!map || !layer) throw new Error('no map');

    it('draws the level as built on one layer, for every room (a mirrored race included)', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(map.layers.map(l => [l.id, l.rooms, l.svg])).toEqual([['ancient-lake', [], 'maps/ancient-lake.svg']]);
        const picked = selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0 }, null, 0);
        expect(picked.layerId).toBe('ancient-lake');
    });

    /* a racer at yaw θ moves along −(sin θ, cos θ): the drawn heading must point where it goes */
    it.each([0, 30, 90, 200, 315])('points the arrow where a racer at %i° drives', deg => {
        const rad = (deg * Math.PI) / 180;
        const from = { x: 500, y: 0, z: 500, headingDeg: deg };
        const to = { ...from, x: from.x - 100 * Math.sin(rad), z: from.z - 100 * Math.cos(rad) };
        const a = worldToMapPoint(layer, from);
        const b = worldToMapPoint(layer, to);
        expect(a.screenHeadingDeg).toBeCloseTo(drawnAngle(b.u - a.u, b.v - a.v) % 360, 6);
    });

    it("pins each of player 1's starts, and frames the rest with corners that land on the drawing", () => {
        expect(layer.landmarks.map(l => [l.id, l.label])).toEqual([
            ['start-0', 'Start'],
            ['start-2', 'Start from entrance 2'],
            ['corner_0', 'Map corner'],
        ]);
        for (const l of layer.landmarks) {
            const p = worldToMapPoint(layer, { x: l.world[0], y: l.world[1], z: l.world[2], headingDeg: 0 });
            expect([p.u >= 0 && p.u <= map.viewBox[0] + 1e-6, p.v >= 0 && p.v <= map.viewBox[1] + 1e-6]).toEqual([true, true]);
        }
    });

    it("DKRREF-06: pins Central Area's golden balloons until the save says they're picked up, and no other place's", () => {
        const balloonsOf = (id: string) => (levelToLocation({ id, name: 'X' }, LEVEL).location.map?.layers[0]?.landmarks ?? []).filter(l => l.id.startsWith('balloon'));
        expect(balloonsOf('central-area')).toEqual([
            { id: 'balloon-6', label: 'Golden Balloon', category: 'golden-balloons', world: [300, 10, 200], kind: 'poi', collectedBy: { flag: 'balloon_6' } },
        ]);
        expect(balloonsOf('smokey-1')).toEqual([]);
    });

    it('draws ground low to high, walls as lines over it, and leaves ceilings out of the drawing', () => {
        const fills = drawing.layers.filter(l => l.fill);
        expect(fills.map(l => [l.fill, l.paths.length])).toEqual([
            [BANDS[0], 1],
            [BANDS[1], 1],
            [BANDS[2], 1],
        ]);
        /* the raised floor, given first, is drawn last */
        const plane = (v: Vec3): [number, number, number] => [v[0], v[1], v[2]];
        const p = projectionFor(LEVEL.surfaces.filter(t => t.kind !== 'ceiling').flatMap(t => t.corners.map(plane)));
        const raised = `M${RAISED.map(i => svgAt(p, plane(VERTICES[i] ?? [0, 0, 0]))).join('L')}Z`;
        expect(fills.at(-1)?.paths).toEqual([raised]);
        expect(drawing.layers.at(-1)).toMatchObject({ stroke: expect.any(String), paths: [expect.any(String)] });
        expect(drawing.layers).toHaveLength(fills.length + 1);
    });

    it('draws water in its own colour among the floors by height, under ground at the same height', () => {
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X' }, { surfaces: [flat('water', 200), flat('floor', 0), flat('floor', 200, 300)], objects: [], starts: [], balloons: [] });
        expect(d.layers.map(l => l.fill)).toEqual([BANDS[0], WATER, BANDS[2]]);
    });

    it("draws a level's objects like its model: framed by their corners, a raised floor in its own band", () => {
        const solid: SolidObject = { objectId: 1, behaviour: C.BHV_TROPHY_CABINET, modelId: 0, placement: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 } };
        const raised = flat('floor', 300, 2000);
        const wall: DkrSurface = { kind: 'wall', corners: [[2000, 300, 900], [2100, 300, 900], [2000, 400, 900]] };
        const plane = (v: Vec3): [number, number, number] => [v[0], v[1], v[2]];
        const path = (p: ReturnType<typeof projectionFor>, t: DkrSurface) => `M${t.corners.map(v => svgAt(p, plane(v))).join('L')}Z`;

        /* a level with nothing of its own is drawn from its objects alone */
        const alone = levelToLocation({ id: 'x', name: 'X' }, { surfaces: [], objects: [{ solid, surfaces: [raised] }], starts: [], balloons: [] });
        const p = projectionFor(raised.corners.map(plane));
        expect(alone.drawing.layers).toEqual([{ fill: BANDS[0], paths: [path(p, raised)] }]);
        expect(alone.location.map?.layers[0]?.affine).toEqual(affineOf(p));

        /* with the level's ground: the object's raised floor ranks above it, its wall is a line, and the frame takes in both */
        const low = flat('floor', 0);
        const both = levelToLocation({ id: 'x', name: 'X' }, { surfaces: [low], objects: [{ solid, surfaces: [raised, wall] }], starts: [], balloons: [] });
        const q = projectionFor([...low.corners, ...raised.corners, ...wall.corners].map(plane));
        expect(both.drawing.layers.map(l => [l.fill ?? 'walls', l.paths])).toEqual([
            [BANDS[0], [path(q, low)]],
            [BANDS[2], [path(q, raised)]],
            ['walls', [path(q, wall)]],
        ]);
        expect(both.location.map?.layers[0]?.affine).toEqual(affineOf(q));
    });

    it('draws a run of one colour as one layer', () => {
        const surfaces = [flat('floor', 0), flat('water', 100), flat('water', 150, 300), flat('floor', 200)];
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X' }, { surfaces, objects: [], starts: [], balloons: [] });
        expect(d.layers.map(l => [l.fill, l.paths.length])).toEqual([
            [BANDS[0], 1],
            [WATER, 2],
            [BANDS[3], 1],
        ]);
    });

    it('refuses more colour runs than a drawing holds, and a level with nothing but ceilings', () => {
        const striped = Array.from({ length: 100 }, (_, i) => flat(i % 2 === 0 ? 'water' : 'floor', i));
        expect(() => levelToLocation({ id: 'x', name: 'X' }, { surfaces: striped, objects: [], starts: [], balloons: [] })).toThrow(/100 floor layers: more than the drawing holds/);
        const ceiling: DkrSurface = { kind: 'ceiling', corners: [VERTICES[0] ?? [0, 0, 0], VERTICES[2] ?? [0, 0, 0], VERTICES[1] ?? [0, 0, 0]] };
        expect(() => levelToLocation({ id: 'x', name: 'X' }, { surfaces: [ceiling], objects: [], starts: [], balloons: [] })).toThrow(/x: nothing to draw/);
    });
});

describe('the Diddy Kong Racing extractor', () => {
    it('lists every place the reader reports and the HUD icons, and builds one from the ROM', () => {
        const rom = file('dkr.z64', syntheticRom());
        const extractor = dkrExtractor();
        expect(extractor.listAssets([rom], 'files').assets.map(a => a.id)).toEqual([...MAPPED_PLACES.map(p => p.slug), 'hud-icons']);
        const outputs = extractor.buildAsset('ancient-lake', [rom]);
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'ancient-lake'],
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
/* lakes whose water is the segments' wave level (RENDER_WATER batches without collision) */
const LAKES = ['ancient-lake', 'whale-bay', 'crescent-island'];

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

    it('builds every place, schema-valid, with water on the lakes', () => {
        expect(built.size).toBe(MAPPED_PLACES.length);
        for (const outputs of built.values()) for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        for (const lake of LAKES) {
            const floorplan = built.get(lake)?.find(o => o.kind === 'floorplan');
            const fills = floorplan?.kind === 'floorplan' ? floorplan.drawing.layers.map(l => l.fill) : [];
            expect([lake, fills.includes(WATER)]).toEqual([lake, true]);
        }
    });

    /*
     * The projection check: each place's start for player 1, read from its object map, must land
     * inside the drawing, over a drawn floor or water triangle at most START_ABOVE_GROUND below it.
     */
    it("puts every start for player 1 on the drawing, just above a drawn floor or water", () => {
        let checked = 0;
        for (const place of MAPPED_PLACES) {
            const l = level(place.mapId);
            const map = locationOf(built.get(place.slug) ?? []);
            const only = map.layers[0];
            if (!only) throw new Error(`${place.slug}: no layer`);
            for (const s of l.starts) {
                const p = worldToMapPoint(only, { x: s.x, y: s.y, z: s.z, headingDeg: 0 });
                expect([place.slug, p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]]).toEqual([place.slug, true]);
                const drops = groundDrops(l.surfaces, s);
                const onGround = drops.some(dy => dy >= -1 && dy <= START_ABOVE_GROUND);
                expect([place.slug, s.entrance, onGround]).toEqual([place.slug, s.entrance, !AIRBORNE_STARTS.has(place.slug)]);
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(MAPPED_PLACES.length);
    });

    /* the id table behind the checklist (source.ts) against the object maps, Taj's by their challenge */
    it("holds the golden balloons the checklist lists in Central Area, each pinned on the drawing", () => {
        const map = locationOf(built.get('central-area') ?? []);
        const layer = map.layers[0];
        if (!layer) throw new Error('no layer');
        expect(level(C.ASSET_LEVEL_CENTRALAREAHUB).balloons.map(b => b.id)).toEqual(HUB_BALLOONS);
        const pins = layer.landmarks.filter(l => l.category === PIN_CATEGORIES.balloons);
        expect(pins.map(p => p.collectedBy)).toEqual(HUB_BALLOONS.map(id => ({ flag: balloonFlag(id) })));
        for (const { world } of pins) {
            const p = worldToMapPoint(layer, { x: world[0], y: world[1], z: world[2], headingDeg: 0 });
            expect([p.u > 0 && p.u < map.viewBox[0], p.v > 0 && p.v < map.viewBox[1]]).toEqual([true, true]);
        }
        const rom = readRom(file('dkr', new Uint8Array(fs.readFileSync(ROM_PATH ?? '')))).bytes;
        expect(tajBalloons(rom)).toEqual(TAJ_CHALLENGES.map((t, i) => [i + 1, t.balloon]));
        expect(MAPPED_PLACES.filter(p => level(p.mapId).balloons.length > 0).map(p => p.slug).sort()).toEqual(['central-area', 'smokey-1', 'smokey-2']);
    });
});

/** Central Area's balloons that wait on a challenge: [challengeID, balloonID], by challenge. */
function tajBalloons(rom: Uint8Array): number[][] {
    const table = findAssetTable(rom);
    const section = (i: number) => assetSection(table, i);
    const header = tableItem(section(C.ASSET_LEVEL_HEADERS), offsetTable(section(C.ASSET_LEVEL_HEADERS_TABLE)), C.ASSET_LEVEL_CENTRALAREAHUB, 'level header');
    const mapId = new DataView(header.buffer, header.byteOffset).getInt16(O['struct LevelHeader.collectables']);
    const packed = tableItem(section(C.ASSET_LEVEL_OBJECT_MAPS), offsetTable(section(C.ASSET_LEVEL_OBJECT_MAPS_TABLE)), mapId, 'object map');
    const headerOf = headerLookup(section(C.ASSET_LEVEL_OBJECT_TRANSLATION_TABLE), offsetTable(section(C.ASSET_OBJECT_HEADERS_TABLE)), section(C.ASSET_OBJECTS));
    const B = 'struct LevelObjectEntry_GoldenBalloon';
    return readMapEntries(unzipAsset(packed, 'object map'))
        .filter(e => headerOf(e.id).behaviour === C.BHV_GOLDEN_BALLOON && e.view.getInt8(O[`${B}.challengeID`]) > 0)
        .map(e => [e.view.getInt8(O[`${B}.challengeID`]), e.view.getInt8(O[`${B}.balloonID`])])
        .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
}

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

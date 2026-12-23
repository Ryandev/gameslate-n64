import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { MAPPED_PLACES } from './assets.js';
import { PAD, PAD_TRIS, objectMapBytes, objectModelBytes } from './fixtures/bytes.js';
import { levelReader, objectToSurfaces, type DkrLevel } from './level.js';
import { levelToLocation } from './map.js';
import type { Vec3 } from './level-model.js';
import { headerLookup, readMapEntries, type DkrObjectHeader } from './object-map.js';
import { readObjectCollision } from './object-model.js';
import { placementMatrix, placePoint, readSolidObjects, type Matrix, type Placement, type SolidObject } from './solid-objects.js';

/* ---------- the matrix (mtxf_from_transform) ---------- */

const QUARTER = 0x4000;
const AT: Placement = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };
const rounded = (m: Matrix) => m.map(r => r.map(v => Math.round(v * 1e6) / 1e6 + 0));
const turn = (angle: number) => (2 * Math.PI * angle) / 0x10000;

/* an independent oracle: the elementary rotations as row-vector matrices, multiplied roll · pitch · yaw */
type M3 = number[][];
const mul = (a: M3, b: M3): M3 => a.map(row => [0, 1, 2].map(j => row.reduce((n, v, k) => n + v * (b[k]?.[j] ?? 0), 0)));
const rollM = (a: number): M3 => [[Math.cos(turn(a)), Math.sin(turn(a)), 0], [-Math.sin(turn(a)), Math.cos(turn(a)), 0], [0, 0, 1]];
const pitchM = (a: number): M3 => [[1, 0, 0], [0, Math.cos(turn(a)), Math.sin(turn(a))], [0, -Math.sin(turn(a)), Math.cos(turn(a))]];
const yawM = (a: number): M3 => [[Math.cos(turn(a)), 0, -Math.sin(turn(a))], [0, 1, 0], [Math.sin(turn(a)), 0, Math.cos(turn(a))]];

describe("an object's matrix (mtxf_from_transform, obj_collision_transform)", () => {
    it.each([
        /* yaw: model +x goes to world −z, +z to +x */
        ['yaw', { yaw: QUARTER }, [[0, 0, -1], [0, 1, 0], [1, 0, 0]]],
        /* pitch: model +y goes to world +z, +z to −y */
        ['pitch', { pitch: QUARTER }, [[1, 0, 0], [0, 0, 1], [0, -1, 0]]],
        /* roll: model +x goes to world +y, +y to −x */
        ['roll', { roll: QUARTER }, [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]],
    ])('turns a quarter of %s as the game does', (_, angles, rows) => {
        expect(rounded(placementMatrix({ ...AT, ...angles, x: 7, y: 8, z: 9 }))).toEqual([...rows, [7, 8, 9]]);
    });

    it('scales and turns an eighth of yaw', () => {
        const r = Math.SQRT2;
        expect(rounded(placementMatrix({ ...AT, yaw: 0x2000, scale: 2 }))).toEqual(rounded([[r, 0, -r], [0, 2, 0], [r, 0, r], [0, 0, 0]]));
    });

    it.each([
        [0x1500, 0x0b00, 0x2d00],
        [0xf000, 0x3400, 0x9a00],
        [0x7c00, 0xe800, 0x0600],
    ])('composes yaw %i, pitch %i and roll %i as roll, then pitch, then yaw', (yaw, pitch, roll) => {
        const m = placementMatrix({ ...AT, yaw, pitch, roll, scale: 1.5 });
        const oracle = mul(mul(rollM(roll), pitchM(pitch)), yawM(yaw)).map(row => row.map(v => v * 1.5));
        expect(rounded(m).slice(0, 3)).toEqual(oracle.map(row => row.map(v => Math.round(v * 1e6) / 1e6 + 0)));
    });

    it('moves a model point as a row vector times the matrix, then by the position', () => {
        const m = placementMatrix({ ...AT, yaw: QUARTER, x: 100, y: 10, z: -100 });
        expect(placePoint(m, [5, 1, 2]).map(v => Math.round(v * 1e9) / 1e9)).toEqual([102, 11, -105]);
    });
});

/* ---------- object models (object_model_init, model_init_collision) ---------- */

describe('object model collision (model_init_collision)', () => {
    it('keeps every batch without RENDER_NO_COLLISION, whatever its triangle flags, from its first vertex', () => {
        const model = objectModelBytes(
            [...PAD, [0, 0, 0], [0, 0, 9], [9, 0, 0]],
            [
                { tris: [[C.TRI_FLAG_80, 0, 1, 2]] },
                { flags: C.RENDER_NO_COLLISION, tris: [[0, 1, 3, 2]] },
                { flags: C.RENDER_HIDDEN, vertexBase: 4, tris: [[0, 0, 1, 2]] },
            ],
        );
        expect(readObjectCollision(model)).toEqual([
            [PAD[0], PAD[1], PAD[2]],
            [[0, 0, 0], [0, 0, 9], [9, 0, 0]],
        ]);
    });

    it('refuses a vertex past the model, batches that end elsewhere than its triangles, and tables past its end', () => {
        expect(() => readObjectCollision(objectModelBytes(PAD, [{ tris: [[0, 0, 1, 4]] }]))).toThrow(/vertex 4 of 4/);
        const short = objectModelBytes(PAD, [{ tris: PAD_TRIS }]);
        new DataView(short.buffer).setInt16(O['struct ObjectModel.numberOfTriangles'], 1);
        expect(() => readObjectCollision(short)).toThrow(/batches end at triangle 2, the model has 1/);
        const long = objectModelBytes(PAD, [{ tris: PAD_TRIS }]);
        new DataView(long.buffer).setInt16(O['struct ObjectModel.numberOfVertices'], 400);
        expect(() => readObjectCollision(long)).toThrow(/vertices \(400 at \d+\) runs past the model/);
        expect(() => readObjectCollision(new Uint8Array(8))).toThrow(/header/);
        const tris = objectModelBytes(PAD, [{ tris: PAD_TRIS }]);
        new DataView(tris.buffer).setInt16(O['struct ObjectModel.numberOfTriangles'], 400);
        expect(() => readObjectCollision(tris)).toThrow(/triangles \(400 at \d+\) runs past the model/);
        const batches = objectModelBytes(PAD, [{ tris: PAD_TRIS }]);
        new DataView(batches.buffer).setInt16(O['struct ObjectModel.numberOfBatches'], 40);
        expect(() => readObjectCollision(batches)).toThrow(/batches \(41 at \d+\) runs past the model/);
    });

    /* a model of a skipped no-collision batch of one triangle, then a kept batch of one */
    const twoBatches = (firstStarts: number, secondStarts: number) => {
        const model = objectModelBytes(PAD, [{ flags: C.RENDER_NO_COLLISION, tris: [PAD_TRIS[0] ?? [0, 0, 1, 2]] }, { tris: [PAD_TRIS[1] ?? [0, 1, 3, 2]] }]);
        const view = new DataView(model.buffer);
        const at = view.getUint32(O['struct ObjectModel.batches']);
        const B = 'struct TriangleBatchInfo';
        view.setInt16(at + O[`${B}.facesOffset`], firstStarts);
        view.setInt16(at + SIZES[B] + O[`${B}.facesOffset`], secondStarts);
        return model;
    };

    it.each([
        ['going backwards, in a batch it skips', 1, 0, /batch 1 starts at triangle 0, after 1 of 2/],
        ['starting past the triangles', 0, 3, /batch 1 starts at triangle 3, after 0 of 2/],
        ['starting before triangle 0', -1, 1, /batch 0 starts at triangle -1, after 0 of 2/],
    ])('refuses batches %s', (_, first, second, message) => {
        expect(readObjectCollision(twoBatches(0, 1))).toEqual([[PAD[1], PAD[3], PAD[2]]]);
        expect(() => readObjectCollision(twoBatches(first, second))).toThrow(message);
    });

    it('sorts the placed triangles by their turned normal', () => {
        const pad = readObjectCollision(objectModelBytes(PAD, [{ tris: PAD_TRIS }]));
        const solid = (p: Partial<Placement>): SolidObject => ({ objectId: 1, behaviour: C.BHV_LOG, modelId: 0, placement: { ...AT, ...p } });
        expect(objectToSurfaces(solid({ yaw: 0x2a00 }), pad).map(s => s.kind)).toEqual(['floor', 'floor']);
        expect(objectToSurfaces(solid({ roll: 0x8000 }), pad).map(s => s.kind)).toEqual(['ceiling', 'ceiling']);
        expect(objectToSurfaces(solid({ pitch: QUARTER }), pad).map(s => s.kind)).toEqual(['wall', 'wall']);
    });
});

/* ---------- which objects, where (spawn_object, the init functions) ---------- */

const header = (behaviour: number, modelIds: number[], scale = 1, modelType: number = C.OBJECT_MODEL_TYPE_3D_MODEL): DkrObjectHeader => ({ behaviour, scale, modelType, modelIds });
const ID = { door: 1, log: 3, cabinet: 4, scenery: 5, node: 6, snowball: 7, sprite: 8, bridge: 10, ttDoor: 11, signpost: 12, rocketSign: 13, wizpigHead: 14, hitTester: 15 } as const;
const HEADERS = new Map<number, DkrObjectHeader>([
    [ID.door, header(C.BHV_DOOR, [10, 11, 12], 2)],
    [C.ASSET_OBJECT_ID_LEVELDOOR, header(C.BHV_DOOR, [20, 21, 22, 23, 24, 25, 26, 27, 28, 29], 2)],
    [ID.log, header(C.BHV_LOG, [30])],
    [ID.cabinet, header(C.BHV_TROPHY_CABINET, [40])],
    [ID.scenery, header(2, [50])],
    [ID.node, header(C.BHV_ANIMATION, [])],
    [ID.snowball, header(C.BHV_SNOWBALL_2, [70], 0.5)],
    [ID.sprite, header(C.BHV_SNOWBALL, [80], 1, 1)],
    [ID.bridge, header(C.BHV_BRIDGE_WHALE_RAMP, [100, 101])],
    [ID.ttDoor, header(C.BHV_TT_DOOR, [110, 111], 1.5)],
    [ID.signpost, header(C.BHV_ROCKET_SIGNPOST, [120])],
    [ID.rocketSign, header(C.BHV_ROCKET_SIGNPOST_2, [130, 131, 132])],
    [ID.wizpigHead, header(C.BHV_DYNAMIC_LIGHT_OBJECT_2, [140, 141, 142])],
    [ID.hitTester, header(C.BHV_HIT_TESTER_3, [150])],
]);
const headerOf = (id: number): DkrObjectHeader => {
    const h = HEADERS.get(id);
    if (!h) throw new Error(`no header ${id}`);
    return h;
};

/** An entry's bytes after the common eight, by field offset. */
const fields = (struct: keyof typeof SIZES, set: ReadonlyArray<[keyof typeof O, number]>) => {
    const extra = new Array<number>(SIZES[struct] - SIZES['struct LevelObjectEntryCommon']).fill(0);
    for (const [field, value] of set) extra[O[field] - SIZES['struct LevelObjectEntryCommon']] = value;
    return extra;
};
const POS: Vec3 = [100, 20, -300];
/* a nine-bit object id: the entry's size byte carries its top bit */
const NINE_BIT_SNOWBALL = 0x100 | ID.snowball;
const solidsOf = (entries: ReadonlyArray<{ id: number; extra?: number[]; length?: number }>) =>
    readSolidObjects(readMapEntries(objectMapBytes(entries.map(e => ({ xyz: POS, ...e })))), headerOf);
const one = (id: number, extra: number[] = []) => {
    const [solid, ...rest] = solidsOf([{ id, extra }]);
    if (!solid || rest.length > 0) throw new Error('not one object');
    return { modelId: solid.modelId, yaw: solid.placement.yaw, scale: solid.placement.scale };
};
const door = (closed: number, model: number, scale: number) =>
    fields('struct LevelObjectEntry_Door', [
        ['struct LevelObjectEntry_Door.closedRotation', closed],
        ['struct LevelObjectEntry_Door.modelIndex', model],
        ['struct LevelObjectEntry_Door.scale', scale],
    ]);
const node = (spawn: number, opts: { channel?: number; order?: number; y?: number; x?: number; z?: number; scale?: number } = {}) => {
    const extra = fields('struct LevelObjectEntry_Animation', [
        ['struct LevelObjectEntry_Animation.y_rotation', opts.y ?? 0],
        ['struct LevelObjectEntry_Animation.x_rotation', opts.x ?? 0],
        ['struct LevelObjectEntry_Animation.z_rotation', opts.z ?? 0],
        ['struct LevelObjectEntry_Animation.scale', opts.scale ?? 64],
        ['struct LevelObjectEntry_Animation.order', opts.order ?? 0],
        ['struct LevelObjectEntry_Animation.channel', opts.channel ?? 20],
    ]);
    const at = O['struct LevelObjectEntry_Animation.objectIdToSpawn'] - SIZES['struct LevelObjectEntryCommon'];
    extra[at] = (spawn >> 8) & 0xff;
    extra[at + 1] = spawn & 0xff;
    return extra;
};

describe('collidable objects (spawn_object, obj_init_property_flags, the init functions)', () => {
    it('counts the collidable behaviours, wherever they are placed, and nothing else', () => {
        const solids = solidsOf([
            { id: ID.scenery },
            { id: ID.cabinet, extra: [0, 0] },
            { id: ID.node, extra: node(ID.scenery) },
            { id: ID.node, extra: node(-1) },
            { id: ID.node, extra: node(ID.snowball) },
            { id: ID.hitTester },
            { id: ID.wizpigHead },
        ]);
        expect(solids.map(s => [s.objectId, s.behaviour])).toEqual([
            [ID.cabinet, C.BHV_TROPHY_CABINET],
            [ID.snowball, C.BHV_SNOWBALL_2],
            [ID.hitTester, C.BHV_HIT_TESTER_3],
            [ID.wizpigHead, C.BHV_DYNAMIC_LIGHT_OBJECT_2],
        ]);
        expect(solids[0]?.placement).toMatchObject({ x: 100, y: 20, z: -300 });
    });

    it.each([
        /* 64 steps a turn: 0x47 keeps its low six bits, 7 */
        ['a door: its model, closed angle and size byte', ID.door, door(0x47, 2, 32), { modelId: 12, yaw: 7 << 10, scale: 1 }],
        ['a door whose size byte is under 10', ID.door, door(1, 0, 5), { modelId: 10, yaw: 1 << 10, scale: (2 * 10) / 64 }],
        ['a door whose model is past its list, as model 0', ID.door, door(0, 3, 64), { modelId: 10, yaw: 0, scale: 2 }],
        ['a level door, from its first five models', C.ASSET_OBJECT_ID_LEVELDOOR, door(0, 4, 64), { modelId: 24, yaw: 0, scale: 2 }],
        ['a level door whose model is past the five, as model 0', C.ASSET_OBJECT_ID_LEVELDOOR, door(0, 5, 64), { modelId: 20, yaw: 0, scale: 2 }],
        [
            "T.T.'s door: model 0 and its own size byte",
            ID.ttDoor,
            fields('struct LevelObjectEntry_TTDoor', [
                ['struct LevelObjectEntry_TTDoor.angleY', 48],
                ['struct LevelObjectEntry_TTDoor.scale', 128],
            ]),
            { modelId: 110, yaw: 48 << 10, scale: 3 },
        ],
        [
            'a bridge: its model at the header scale',
            ID.bridge,
            fields('struct LevelObjectEntry_Bridge_WhaleRamp', [
                ['struct LevelObjectEntry_Bridge_WhaleRamp.modelIndex', 1],
                ['struct LevelObjectEntry_Bridge_WhaleRamp.angleY', 20],
            ]),
            { modelId: 101, yaw: 20 << 10, scale: 1 },
        ],
        [
            'a log, sized by its radius',
            ID.log,
            fields('struct LevelObjectEntry_Log', [
                ['struct LevelObjectEntry_Log.radius', 96],
                ['struct LevelObjectEntry_Log.angleY', 63],
            ]),
            { modelId: 30, yaw: 63 << 10, scale: 1.5 },
        ],
        ['the trophy cabinet, turned', ID.cabinet, fields('struct LevelObjectEntry_TrophyCab', [['struct LevelObjectEntry_TrophyCab.angleY', 0xd0]]), { modelId: 40, yaw: 16 << 10, scale: 1 }],
        [
            'the lighthouse signpost, sized by its radius',
            ID.signpost,
            fields('struct LevelObjectEntry_Lighthouse_RocketSignpost', [
                ['struct LevelObjectEntry_Lighthouse_RocketSignpost.radius', 32],
                ['struct LevelObjectEntry_Lighthouse_RocketSignpost.angleY', 0xe3],
            ]),
            { modelId: 120, yaw: 35 << 10, scale: 0.5 },
        ],
        ['the rocket signpost, as on a new file (no gold trophies)', ID.rocketSign, fields('struct LevelObjectEntry_Lighthouse_RocketSignpost', []), { modelId: 130, yaw: 0, scale: 10 / 64 }],
        ['the Wizpig head, as on a new file (no amulet pieces)', ID.wizpigHead, [], { modelId: 140, yaw: 0, scale: 1 }],
    ])('places %s', (_, id, extra, expected) => {
        expect(one(id, extra)).toEqual(expected);
    });

    it("spawns an animation node's object where the node is, with the node's turn and size", () => {
        const [s] = solidsOf([{ id: ID.node, extra: node(ID.snowball, { y: 0x15, x: 0xf0, z: 0x02, scale: 0 }) }]);
        expect(s).toEqual({
            objectId: ID.snowball,
            behaviour: C.BHV_SNOWBALL_2,
            modelId: 70,
            /* bytes << 8, and a size byte floored at 1, in 64ths of the header's 0.5 */
            placement: { x: 100, y: 20, z: -300, yaw: 0x1500, pitch: 0xf000, roll: 0x0200, scale: 0.5 / 64 },
        });
    });

    it('refuses what the game would read as something else', () => {
        const log = (model: number) => fields('struct LevelObjectEntry_Log', [['struct LevelObjectEntry_Log.modelIndex', model]]);
        expect(() => solidsOf([{ id: ID.log, extra: log(1) }])).toThrow(/object 3: model 1 of 1/);
        expect(() => solidsOf([{ id: ID.sprite }])).toThrow(/object 8 collides but is not a 3D model \(type 1\)/);
        expect(() => solidsOf([{ id: ID.door, extra: [0, 0, 0] }])).toThrow(/struct LevelObjectEntry_Door at 16 is 11 bytes long/);
        expect(() => solidsOf(Array.from({ length: 21 }, () => ({ id: ID.hitTester })))).toThrow(/21 collidable objects: more than the 20/);
        expect(solidsOf(Array.from({ length: 20 }, () => ({ id: ID.hitTester })))).toHaveLength(20);
    });

    it("refuses an animation node whose spawn hangs on the cutscene or the nodes' order, or whose object reads an entry", () => {
        expect(() => solidsOf([{ id: ID.node, extra: node(ID.snowball, { channel: 3 }) }])).toThrow(/channel 3, order 0\) spawns collidable object 7/);
        expect(() => solidsOf([{ id: ID.node, extra: node(ID.snowball, { order: -2 }) }])).toThrow(/channel 20, order -2\)/);
        expect(() => solidsOf([{ id: ID.node, extra: node(ID.door) }])).toThrow(/spawns object 1, whose init reads an entry the node doesn't give it/);
        /* a node that spawns nothing solid needs neither */
        expect(solidsOf([{ id: ID.node, extra: node(ID.scenery, { channel: 3, order: 2 }) }])).toEqual([]);
        expect(() => solidsOf([{ id: ID.node, extra: node(ID.sprite) }])).toThrow(/object 8 collides but is not a 3D model \(type 1\)/);
    });

    it.each([
        ['a nine-bit id, its top bit kept', NINE_BIT_SNOWBALL, [NINE_BIT_SNOWBALL]],
        /* obj_init_animation frees a child whose objectID (the id's low nine bits) isn't the node's id */
        ['an id with a bit above nine, whose low bits are a snowball', 0x200 | ID.snowball, []],
        ['-2, whose low bits are a snowball', -2, []],
    ])("spawns from a node %s, as the game keeps or frees it", (_, spawn, ids) => {
        const headers = (id: number) => (id === NINE_BIT_SNOWBALL || id === (-2 & 0x1ff) ? headerOf(ID.snowball) : headerOf(id));
        const solids = readSolidObjects(readMapEntries(objectMapBytes([{ id: ID.node, xyz: POS, extra: node(spawn) }])), headers);
        expect(solids.map(s => s.objectId)).toEqual(ids);
    });

    /* each collidable behaviour, from an entry of its init's size; the ones whose init reads none from a bare 8 bytes */
    const ENTRY_OF: ReadonlyMap<number, keyof typeof SIZES> = new Map([
        [C.BHV_DOOR, 'struct LevelObjectEntry_Door'],
        [C.BHV_TT_DOOR, 'struct LevelObjectEntry_TTDoor'],
        [C.BHV_BRIDGE_WHALE_RAMP, 'struct LevelObjectEntry_Bridge_WhaleRamp'],
        [C.BHV_LOG, 'struct LevelObjectEntry_Log'],
        [C.BHV_TROPHY_CABINET, 'struct LevelObjectEntry_TrophyCab'],
        [C.BHV_ROCKET_SIGNPOST, 'struct LevelObjectEntry_Lighthouse_RocketSignpost'],
        [C.BHV_ROCKET_SIGNPOST_2, 'struct LevelObjectEntry_Lighthouse_RocketSignpost'],
    ]);
    it.each([
        C.BHV_DOOR,
        C.BHV_TT_DOOR,
        C.BHV_BRIDGE_WHALE_RAMP,
        C.BHV_LOG,
        C.BHV_TROPHY_CABINET,
        C.BHV_ROCKET_SIGNPOST,
        C.BHV_ROCKET_SIGNPOST_2,
        C.BHV_DYNAMIC_LIGHT_OBJECT_2,
        C.BHV_HIT_TESTER,
        C.BHV_HIT_TESTER_2,
        C.BHV_HIT_TESTER_3,
        C.BHV_HIT_TESTER_4,
        C.BHV_SNOWBALL,
        C.BHV_SNOWBALL_2,
        C.BHV_SNOWBALL_3,
        C.BHV_SNOWBALL_4,
    ])('counts behaviour %i as collidable', behaviour => {
        const struct = ENTRY_OF.get(behaviour);
        const extra = struct ? fields(struct, []) : [];
        const solids = readSolidObjects(readMapEntries(objectMapBytes([{ id: 1, xyz: POS, extra }])), () => header(behaviour, [5]));
        expect(solids.map(s => [s.behaviour, s.modelId])).toEqual([[behaviour, 5]]);
    });

    it.each([2, C.BHV_SETUP_POINT, C.BHV_ANIMATION])('counts behaviour %i as nothing solid', behaviour => {
        expect(readSolidObjects(readMapEntries(objectMapBytes([{ id: 1, xyz: POS, extra: new Array<number>(48).fill(0xff) }])), () => header(behaviour, [5]))).toEqual([]);
    });
});

describe('object headers (load_object_header)', () => {
    const bytes = (models: number[], at: number = SIZES['struct ObjectHeader']) => {
        const h = new Uint8Array(SIZES['struct ObjectHeader'] + models.length * 4);
        const v = new DataView(h.buffer);
        v.setInt8(O['struct ObjectHeader.behaviorId'], C.BHV_LOG);
        v.setFloat32(O['struct ObjectHeader.scale'], 1.25);
        v.setInt8(O['struct ObjectHeader.modelType'], 0);
        v.setInt8(O['struct ObjectHeader.numberOfModelIds'], models.length);
        v.setUint32(O['struct ObjectHeader.modelIds'], at);
        models.forEach((m, i) => v.setInt32(SIZES['struct ObjectHeader'] + i * 4, m));
        return h;
    };
    const lookup = (h: Uint8Array) => headerLookup(new Uint8Array([0, 0]), [0, h.length], h)(0);

    it('reads the behaviour, scale, model type and model ids, from an offset into the header', () => {
        expect(lookup(bytes([258, 7]))).toEqual({ behaviour: C.BHV_LOG, scale: 1.25, modelType: 0, modelIds: [258, 7] });
    });

    it('refuses model ids past the header, and a header shorter than ObjectHeader', () => {
        expect(() => lookup(bytes([1, 2], SIZES['struct ObjectHeader'] + 4))).toThrow(/2 model ids at 124 run past it/);
        expect(() => lookup(new Uint8Array(0x40))).toThrow(/object header 0 is 64 bytes, not 120/);
        const h = bytes([1]);
        expect(() => headerLookup(new Uint8Array([0, 0]), [0, h.length + 4], h)(0)).toThrow(/object header 0 runs past its section/);
    });
});

/* ---------- the player's ROM ---------- */

/*
 * Against the player's own US 1.1 ROM, when given: DKR_ROM=<.z64>. Nothing read from it is
 * committed. The counts are the US 1.1 ROM's (2026-12-06).
 */
const ROM_PATH = process.env.DKR_ROM;
const NO_LEVEL: DkrLevel = { surfaces: [], objects: [], starts: [], balloons: [] };
/* the halves of a closed double door meet: their nearest corners, across, are this close */
const HALVES_MEET = 10;
/* the centres of a door's halves are closer than this (a world gate's are up to 750 apart) */
const DOUBLE_DOOR_SPAN = 800;

describe.runIf(ROM_PATH)('collidable objects in a US 1.1 ROM', () => {
    const levels = new Map<string, DkrLevel>();
    const drawn = (surfaces: DkrLevel['surfaces']) => surfaces.filter(s => s.kind !== 'ceiling').length;
    beforeAll(() => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const read = levelReader(readRom({ name: 'dkr', size: bytes.length, read: (offset, length) => bytes.subarray(offset, offset + length) }).bytes);
        for (const p of MAPPED_PLACES) levels.set(p.slug, read(p.mapId));
    });

    /*
     * The per-place golden: the objects each place spawns and their triangles by kind. A model
     * read from the wrong index, a batch flag ignored, a map or node left out moves these.
     */
    it('draws the same level triangles, and these objects on top', () => {
        let without = 0;
        let withObjects = 0;
        const gains: Record<string, [number, number, number, number]> = {};
        for (const [slug, l] of levels) {
            const objects = l.objects.flatMap(o => o.surfaces);
            without += drawn(l.surfaces);
            withObjects += drawn([...l.surfaces, ...objects]);
            const by = (kind: string) => objects.filter(s => s.kind === kind).length;
            if (l.objects.length > 0) gains[slug] = [l.objects.length, by('floor'), by('wall'), by('ceiling')];
        }
        expect({ without, withObjects }).toEqual({ without: 56442, withObjects: 60428 });
        /* and the drawings carry them: one path per drawn triangle */
        const paths = MAPPED_PLACES.reduce((n, p) => n + levelToLocation({ id: p.slug, name: p.name }, levels.get(p.slug) ?? NO_LEVEL).drawing.layers.reduce((m, l) => m + l.paths.length, 0), 0);
        expect(paths).toBe(withObjects);
        /* [objects, floor, wall and ceiling triangles] */
        expect(gains).toEqual({
            'central-area': [11, 80, 406, 44],
            'dragon-forest': [11, 50, 268, 8],
            'dino-domain': [11, 50, 268, 8],
            'sherbet-island': [11, 50, 268, 8],
            'snowflake-mountain': [11, 50, 268, 8],
            'future-fun-land': [11, 46, 280, 8],
            'whale-bay': [1, 11, 20, 5],
            'snowball-valley': [2, 48, 64, 48],
            'spacedust-alley': [2, 12, 48, 12],
            'boulder-canyon': [8, 42, 120, 34],
            'windmill-plains': [11, 210, 224, 66],
            'darkwater-beach': [3, 12, 48, 12],
            'wizpig-1': [1, 6, 32, 6],
            'tricky-1': [2, 12, 48, 12],
            'bubbler-1': [3, 12, 48, 12],
            'smokey-1': [1, 6, 32, 6],
            'tricky-2': [7, 147, 254, 121],
            'bluey-2': [3, 72, 96, 72],
            'bubbler-2': [3, 12, 48, 12],
            'smokey-2': [1, 6, 32, 6],
            'wizpig-2': [6, 36, 144, 36],
        });
    });

    /*
     * The rotation check: a closed double door's two halves (same object, side by side) meet in
     * the middle. Door angles are 64ths of a turn, few of them quarters, so a turn the wrong way,
     * a wrong angle unit or a wrong size leaves a gap.
     */
    it('closes every double door: its halves meet', () => {
        const gaps: string[] = [];
        let pairs = 0;
        for (const [slug, l] of levels) {
            const doors = l.objects.filter(o => o.solid.behaviour === C.BHV_DOOR || o.solid.behaviour === C.BHV_TT_DOOR);
            doors.forEach((a, i) =>
                doors.slice(i + 1).forEach(b => {
                    const [pa, pb] = [a.solid.placement, b.solid.placement];
                    /* a level door (a track's door) is a single door */
                    if (a.solid.objectId !== b.solid.objectId || a.solid.objectId === C.ASSET_OBJECT_ID_LEVELDOOR) return;
                    if (Math.hypot(pa.x - pb.x, pa.z - pb.z) > DOUBLE_DOOR_SPAN) return;
                    pairs++;
                    const gap = nearest(a.surfaces, b.surfaces);
                    if (gap > HALVES_MEET) gaps.push(`${slug}: object ${a.solid.objectId} at (${pa.x}, ${pa.z}) is ${gap.toFixed(1)} from its other half`);
                }),
            );
        }
        expect(gaps).toEqual([]);
        expect(pairs).toBe(19);
    });
});

/** The nearest two corners of two sets of triangles, seen from above. */
function nearest(a: DkrLevel['surfaces'], b: DkrLevel['surfaces']): number {
    let best = Infinity;
    for (const s of a) for (const p of s.corners) for (const t of b) for (const q of t.corners) best = Math.min(best, Math.hypot(p[0] - q[0], p[2] - q[2]));
    return best;
}

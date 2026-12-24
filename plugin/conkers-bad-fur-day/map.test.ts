import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { extent, isValidAssetOutput, LocationMetaSchema, selectMapLayer, worldToMapPoint, type AssetOutput } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { flatLayers, shadedHeights } from '../shaded-drawing.testing.js';
import { PADDING } from '../topdown.js';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { conkerExtractor, fileRead, mappedLevels } from './assets.js';
import { displayListTriangles, modelTriangles, type ConkerTriangle, type Vec3 } from './collision.js';
import { levelReader, readLevelTasks, readSpawnPoints, type ConkerLevelData, type SpawnPoint } from './level-reader.js';
import { LEVELS } from './levels.js';
import { taskDone } from './chapters.js';
import { levelSurfaces, levelToLocation, surfaceKind, type ConkerSurface } from './map.js';
import { groupedDefaults, objectTriangles, type GroupedDefaults } from './objects.js';
import { assetTree, fileEntries, US_BANK_COUNT, US_ROOT_TABLE, type AssetTree } from './rom-table.js';
import { readObjectSpawns, type WaterSurface } from './water.js';
import { concat, ENDDL, modelBytes, objectModelBytes, OTHER, readOf, rzip, tri1, tri2, u32s, vtx } from './model-bytes.js';
import { OBJECT, objectBytes, ZONE, zoneBytes } from './water-bytes.js';
import { command, fn, task } from './script-bytes.js';

const ZONE_BOX = (C.ZONE_TYPE_CHAR_FLAGS << 2) | C.ZONE_AREA_BOX;

/* ---------- hand-made bytes ---------- */

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

const STORED = 0;
const RZIP = 1 << 28;
const LAST = 0x80000000;

/** A table node: data (stored or packed), a sub-table, or a missing entry. */
type Node = Uint8Array | { packed: Uint8Array; info?: number } | Node[] | null;

/** A RomTableEntry table: the entries, then each one's data, offsets from the table's start. */
function tableBytes(entries: readonly Node[]): Uint8Array {
    const datas = entries.map(e => (e === null ? new Uint8Array() : e instanceof Uint8Array ? e : Array.isArray(e) ? tableBytes(e) : e.packed));
    const head = new Uint8Array(entries.length * SIZES.RomTableEntry);
    const v = new DataView(head.buffer);
    let offset = head.length;
    entries.forEach((e, i) => {
        const data = datas[i] ?? new Uint8Array();
        const info = e === null ? 0 : e instanceof Uint8Array || Array.isArray(e) ? data.length | STORED : (e.info ?? data.length | RZIP);
        v.setInt32(i * 8, offset);
        v.setUint32(i * 8 + 4, info >>> 0);
        offset += data.length;
    });
    return concat([head, ...datas]);
}

/** A file that is a table (a level's models): the entries, the last marked, then the data. */
function fileTableBytes(entries: readonly (Uint8Array | null)[]): Uint8Array {
    const head = new Uint8Array(entries.length * SIZES.RomTableEntry);
    const v = new DataView(head.buffer);
    let offset = head.length;
    entries.forEach((e, i) => {
        v.setInt32(i * 8, e ? offset : -1);
        v.setUint32(i * 8 + 4, ((e?.length ?? 0) | (i === entries.length - 1 ? LAST : 0)) >>> 0);
        offset += e?.length ?? 0;
    });
    return concat([head, ...entries.map(e => e ?? new Uint8Array())]);
}

/* ---------- the asset tree (rom-table.ts) ---------- */

describe('the asset table tree (rom_loadPath)', () => {
    const stored = new Uint8Array([1, 2, 3, 4, 5]);
    const packed = new Uint8Array(Array.from({ length: 300 }, (_, i) => i % 7));
    const root = (banks: Node[]) => tableBytes(banks);
    const read = readOf(root([stored, [null, { packed: rzip(packed) }, [stored]], null]));

    it('follows a path through sub-tables, unpacking an rzip', () => {
        const tree = assetTree(read, 0, 3);
        expect(Array.from(tree.file(0) ?? [])).toEqual([1, 2, 3, 4, 5]);
        expect(Array.from(tree.file(1, 1) ?? [])).toEqual(Array.from(packed));
        expect(Array.from(tree.file(1, 2, 0) ?? [])).toEqual([1, 2, 3, 4, 5]);
        expect([tree.has(1, 1), tree.has(1, 0), tree.has(2)]).toEqual([true, false, false]);
    });

    /*
     * A level whose placement table is missing (size 0) still has an offset: following it reads the
     * next level's table, as the first cut of this reader did for the intro cutscene's spawn points.
     */
    it('gives nothing for a path through a missing entry, as the game gets NULL', () => {
        const next = tableBytes([stored]);
        const tree = assetTree(readOf(tableBytes([[{ packed: next, info: 0 }, next]])), 0, 1);
        expect(tree.file(0, 0, 0)).toBeNull();
        expect(tree.has(0, 0, 0)).toBe(false);
        expect(Array.from(tree.file(0, 1, 0) ?? [])).toEqual([1, 2, 3, 4, 5]);
    });

    it('refuses a root that gives another bank count, and an index past a table', () => {
        expect(() => assetTree(read, 0, US_BANK_COUNT)).toThrow(/gives 3 banks, not 30/);
        expect(() => assetTree(read, 0, 3).file(3)).toThrow(/has 3 entries, not 4/);
        expect(() => assetTree(read, 0, 3).file(1, -1)).toThrow(/not 0/);
    });

    it('refuses a packing that is neither stored nor rzip, an rzip of another size, and data past the ROM', () => {
        expect(() => assetTree(readOf(root([{ packed: stored, info: 5 | (2 << 28) }])), 0, 1).file(0)).toThrow(/packing 2 is neither stored nor rzip/);
        expect(() => assetTree(readOf(root([{ packed: rzip(packed, 299) }])), 0, 1).file(0)).toThrow(/unpacked 300 bytes, its header says 299/);
        expect(() => assetTree(readOf(root([{ packed: u32s(0).subarray(0, 3), info: 3 | RZIP }])), 0, 1).file(0)).toThrow(/no size word/);
        const short = root([stored]);
        expect(() => assetTree(readOf(short.subarray(0, short.length - 1)), 0, 1).file(0)).toThrow(/past the ROM/);
    });

    it('takes the size word of an rzip without its bit 31', () => {
        const tree = assetTree(readOf(root([{ packed: rzip(packed, 300 | 0x80000000) }])), 0, 1);
        expect(tree.file(0)?.length).toBe(300);
    });

    it('reads a file that is a table, up to its last entry, a missing one as null', () => {
        const a = new Uint8Array([9, 9]);
        const entries = fileEntries(concat([fileTableBytes([a, null, new Uint8Array([7])]), new Uint8Array([0xee])]));
        expect(entries.map(e => (e ? Array.from(e) : null))).toEqual([[9, 9], null, [7]]);
    });

    it('refuses a file table with no last entry, and an entry past the file', () => {
        const noLast = fileTableBytes([new Uint8Array([1])]);
        new DataView(noLast.buffer).setUint32(4, 1);
        expect(() => fileEntries(noLast)).toThrow(/no last entry/);
        const past = fileTableBytes([new Uint8Array([1])]);
        new DataView(past.buffer).setUint32(4, (5 | LAST) >>> 0);
        expect(() => fileEntries(past)).toThrow(/entry 0 \(5 bytes at 8\) runs past/);
    });
});

/* ---------- display lists (collision.ts) ---------- */

const GRID: Vec3[] = Array.from({ length: 42 }, (_, i) => [i, 0, i * 2]);

describe('collision triangles from display lists (collision_addDlTris)', () => {
    it('reads G_TRI1, G_TRI2 and every field of G_TRI4, skipping other commands', () => {
        /* G_TRI4 by hand: (1 2 3) (4 5 6) in w1, (25 8 9) in w0, (17 10 30) split across both */
        const tri4 = u32s(0x18abe509, 0x822190a6);
        const asset = modelBytes(GRID, [vtx(0, 32, 0), OTHER, tri1(7, 8, 9), tri2(1, 2, 3, 4, 5, 6), tri4, ENDDL]);
        expect(displayListTriangles(asset)).toEqual([
            [7, 8, 9],
            [1, 2, 3],
            [4, 5, 6],
            [1, 2, 3],
            [4, 5, 6],
            [25, 8, 9],
            [17, 10, 30],
        ]);
    });

    /* collision_addDlTris fills slots from the first up to the count, not first + count */
    it('fills slots as the game does: from the first slot up to the count', () => {
        const asset = modelBytes(GRID, [vtx(0, 8, 0), vtx(2, 3, 40), tri1(2, 3, 4), vtx(4, 2, 30), tri1(4, 5, 6), ENDDL]);
        expect(displayListTriangles(asset)).toEqual([
            [40, 3, 4],
            [4, 5, 6],
        ]);
    });

    it('takes the vertices up to the display list, and the corners from each vertex', () => {
        const asset = modelBytes(GRID, [vtx(0, 3, 39), tri1(0, 1, 2), ENDDL]);
        expect(modelTriangles(asset, 'hidden')).toEqual([{ corners: [[39, 0, 78], [40, 0, 80], [41, 0, 82]], material: null }]);
    });

    it('gives a mesh triangle its material, after the two words the game skips', () => {
        const asset = modelBytes(GRID, [vtx(0, 4, 0), tri2(0, 1, 2, 1, 2, 3), ENDDL], [0x2e, 0x01]);
        expect(modelTriangles(asset, 'mesh').map(t => t.material)).toEqual([0x2e, 0x01]);
    });

    it('refuses a mesh without materials or with too few for its triangles', () => {
        expect(() => modelTriangles(modelBytes(GRID, [vtx(0, 3, 0), tri1(0, 1, 2), ENDDL]), 'mesh')).toThrow(/no materials/);
        const few = modelBytes(GRID, [vtx(0, 4, 0), tri2(0, 1, 2, 1, 2, 3), ENDDL], [1]);
        expect(() => modelTriangles(few, 'mesh')).toThrow(/2 materials from .* run past/);
    });

    it('refuses a list without G_ENDDL, a load from another segment or between vertices, and past the vertices', () => {
        expect(() => displayListTriangles(modelBytes(GRID, [vtx(0, 3, 0), tri1(0, 1, 2)]))).toThrow(/without G_ENDDL/);
        const segment = vtx(0, 3, 0);
        segment[4] = 0x02;
        expect(() => displayListTriangles(modelBytes(GRID, [segment, ENDDL]))).toThrow(/segment 2, not 1/);
        const between = vtx(0, 3, 0);
        between[7] = 0x08;
        expect(() => displayListTriangles(modelBytes(GRID, [between, ENDDL]))).toThrow(/between vertices/);
        expect(() => displayListTriangles(modelBytes(GRID, [vtx(0, 3, 40), ENDDL]))).toThrow(/vertex 42 of 42/);
    });

    it('refuses a triangle naming a slot no G_VTX filled, and a load before slot 0', () => {
        expect(() => displayListTriangles(modelBytes(GRID, [vtx(0, 3, 0), tri1(0, 1, 3), ENDDL]))).toThrow(/slot 3, which no G_VTX filled/);
        /* G_TRI1's slots are whole bytes halved: 33 is past the buffer, not slot 1 */
        for (const t of [tri1(33, 0, 1), tri1(0, 33, 1), tri1(0, 1, 33)]) expect(() => displayListTriangles(modelBytes(GRID, [vtx(0, 32, 0), t, ENDDL]))).toThrow(/slot 33, which no G_VTX filled/);
        const before = u32s((0x01 << 24) | (4 << 12) | 2, 0x01000000);
        expect(() => displayListTriangles(modelBytes(GRID, [before, ENDDL]))).toThrow(/fills slots -3\.\.4/);
    });

    it('refuses a display list that does not follow whole vertices', () => {
        const asset = modelBytes(GRID, [ENDDL]);
        new DataView(asset.buffer).setInt32(0, 0x28 + 8);
        expect(() => displayListTriangles(asset)).toThrow(/doesn't follow whole vertices/);
    });
});

/* ---------- levels (level-reader.ts) ---------- */

/* a 1000-unit ground square at y 0, wound to face up, and one hidden step at y 100 */
const SQUARE: Vec3[] = [
    [0, 0, 0],
    [0, 0, 1000],
    [1000, 0, 0],
    [1000, 0, 1000],
];
const groundMesh = (materials = [0, 0]) => modelBytes(SQUARE, [vtx(0, 4, 0), tri2(0, 1, 2, 2, 1, 3), ENDDL], materials);
const STEP: Vec3[] = [
    [0, 100, 0],
    [0, 100, 300],
    [300, 100, 0],
];
const hiddenStep = () => modelBytes(STEP, [vtx(0, 3, 0), tri1(0, 1, 2), ENDDL]);

const spawnBytes = (points: readonly Vec3[]) => {
    const out = new Uint8Array(points.length * SIZES.SpawnPoint);
    points.forEach(([x, y, z], i) => {
        const v = new DataView(out.buffer);
        v.setInt16(i * SIZES.SpawnPoint, x);
        v.setInt16(i * SIZES.SpawnPoint + 2, y);
        v.setInt16(i * SIZES.SpawnPoint + 4, z);
        out[i * SIZES.SpawnPoint + 7] = 0x40;
    });
    return out;
};

interface LevelSpec {
    models: (Uint8Array | null)[] | null;
    spawns?: Uint8Array | null;
    /** bank 0x0B's object list, and bank 0x0C's entries 2 (grouped objects) and 5 (zones) */
    objects?: Uint8Array;
    grouped?: Uint8Array;
    zones?: Uint8Array;
    /** bank 0x15's settings file: the LevelHeader, then the task ids */
    settings?: Uint8Array;
}

/** The root table's banks for these levels: object models in bank 0x03, level models in 0x04, objects in 0x0B, placement in 0x0C (entries 2, 5 and 6), task scripts by id in 0x14, settings in 0x15. */
function rootBanks(levels: ReadonlyMap<number, LevelSpec>, objectModels: readonly (Uint8Array | null)[], scripts: readonly (Uint8Array | null)[] = [null]): Node[] {
    const count = C.LEVEL_COUNT;
    const models: Node[] = Array.from({ length: count }, (_, id) => {
        const m = levels.get(id)?.models;
        return m ? { packed: rzip(fileTableBytes(m)) } : null;
    });
    const placement: Node[] = Array.from({ length: count }, (_, id) => {
        const spec = levels.get(id);
        if (spec?.spawns === undefined) return null;
        const entries: Readonly<Record<number, Node>> = { 2: spec.grouped ?? null, 5: spec.zones ?? null, 6: spec.spawns };
        return Array.from({ length: 12 }, (_, entry): Node => entries[entry] ?? null);
    });
    const objects: Node[] = Array.from({ length: count }, (_, id) => levels.get(id)?.objects ?? null);
    const settings: Node[] = Array.from({ length: count }, (_, id) => levels.get(id)?.settings ?? null);
    const banks: Readonly<Record<number, Node[]>> = { [C.ROM_BANK_03]: [...objectModels], [C.ROM_BANK_04]: models, [C.ROM_BANK_0B]: objects, [C.ROM_BANK_0C]: placement, [C.ROM_BANK_14]: [...scripts], [C.ROM_BANK_15]: settings };
    return Array.from({ length: US_BANK_COUNT }, (_, bank): Node => banks[bank] ?? null);
}

/* grouped objects' defaults with status 0x20, which level_buildCollisionTris leaves out of map 2 */
const NO_GROUPED: GroupedDefaults = () => 0x21;

const treeOf = (levels: ReadonlyMap<number, LevelSpec>, objectModels: readonly (Uint8Array | null)[] = [null], scripts: readonly (Uint8Array | null)[] = [null]) =>
    assetTree(readOf(tableBytes(rootBanks(levels, objectModels, scripts))), 0);

/** A settings file: a LevelHeader with this taskCount (`headerBytes` long), then these u16 ids. */
function settingsBytes(count: number, ids: readonly number[], headerBytes: number = SIZES.LevelHeader): Uint8Array {
    const header = new Uint8Array(headerBytes);
    if (headerBytes > O['LevelHeader.taskCount']) header[O['LevelHeader.taskCount']] = count;
    /* the byte past a u8 count, which a wider read would take in */
    if (headerBytes > O['LevelHeader.taskCount'] + 1) header[O['LevelHeader.taskCount'] + 1] = 0xff;
    const list = new Uint8Array(ids.length * 2);
    ids.forEach((id, k) => new DataView(list.buffer).setUint16(k * 2, id));
    return fileTableBytes([header, list]);
}

describe('levels from the ROM (level_loadModels, player_loadSpawnPoints)', () => {
    const PADDOCK = C.LEVEL_W1_BULL_PADDOCK;

    it("collides with the mesh (model 0) and the hidden collision (model 3), and reads the spawn points", () => {
        const read = levelReader(treeOf(new Map([[PADDOCK, { models: [groundMesh([0x0e, 0x01]), null, groundMesh(), hiddenStep()], spawns: spawnBytes([[500, 0, 500], [10, 100, 10]]) }]])), NO_GROUPED);
        const level = read(PADDOCK);
        expect(level.triangles.map(t => [t.corners[0][1], t.material])).toEqual([
            [0, 0x0e],
            [0, 0x01],
            [100, null],
        ]);
        expect(level.spawns).toEqual([
            { index: 0, x: 500, y: 0, z: 500 },
            { index: 1, x: 10, y: 100, z: 10 },
        ]);
    });

    it('reads a level with no model 3 as the mesh alone', () => {
        const spawns = spawnBytes([[500, 0, 500]]);
        expect(levelReader(treeOf(new Map([[PADDOCK, { models: [groundMesh()], spawns }]])), NO_GROUPED)(PADDOCK).triangles).toHaveLength(2);
        expect(levelReader(treeOf(new Map([[PADDOCK, { models: [groundMesh(), null, null, null], spawns }]])), NO_GROUPED)(PADDOCK).triangles).toHaveLength(2);
    });

    it("refuses a level without spawn points: the game's fallback isn't the level's own", () => {
        expect(() => levelReader(treeOf(new Map([[PADDOCK, { models: [groundMesh()] }]])), NO_GROUPED)(PADDOCK)).toThrow(/level 0 has no spawn points \(bank 0x0C entry 6\)/);
        expect(() => levelReader(treeOf(new Map([[PADDOCK, { models: [groundMesh()], spawns: null }]])), NO_GROUPED)(PADDOCK)).toThrow(/level 0 has no spawn points/);
    });

    it('refuses a level without models or without a mesh', () => {
        const read = levelReader(treeOf(new Map([[PADDOCK, { models: [null, groundMesh()] }]])), NO_GROUPED);
        expect(() => read(C.LEVEL_W1_BARN_INSIDE)).toThrow(/level 1 has no level models/);
        expect(() => read(PADDOCK)).toThrow(/level 0 has no level mesh/);
    });

    it('reads the water props of both object lists and the water zones, none from files the level lacks, and none from a grouped record with no display list', () => {
        const water = { ...OBJECT, modelId: 1 };
        const read = levelReader(
            treeOf(
                new Map([
                    [PADDOCK, { models: [groundMesh(), groundMesh()], spawns: spawnBytes([[500, 0, 500]]), objects: objectBytes({ ...water, pos: [0, 10, 0] }), grouped: objectBytes({ ...water, pos: [0, 20, 0] }), zones: zoneBytes(ZONE) }],
                    [C.LEVEL_W1_BARN_INSIDE, { models: [groundMesh()], spawns: spawnBytes([[500, 0, 500]]), grouped: objectBytes({ ...water, displayList: 0 }) }],
                ]),
            ),
            NO_GROUPED,
        );
        expect(read(PADDOCK).water.map(w => [w.source, w.source === 'prop' ? w.outline[0][1] : w.surface])).toEqual([
            ['prop', 10],
            ['prop', 10],
            ['prop', 20],
            ['prop', 20],
            ['zone', -100],
        ]);
        expect(read(C.LEVEL_W1_BARN_INSIDE).water).toEqual([]);
    });

    it("reads the solid objects of both lists, placed, with level models from bank 0x04's file and object models from bank 0x03", () => {
        const pad = (y: number) =>
            objectModelBytes(
                [
                    [0, y, 0],
                    [0, y, 100],
                    [100, y, 0],
                ],
                [vtx(0, 3, 0), tri1(0, 1, 2), ENDDL],
            );
        const solid = { ...OBJECT, flags: 0x01 };
        const grouped = (id: number) => (id === 1 ? 0x01 : 0x21);
        const read = levelReader(
            treeOf(
                new Map([
                    [
                        PADDOCK,
                        {
                            models: [groundMesh(), null, null, null, pad(5)],
                            spawns: spawnBytes([[500, 0, 500]]),
                            objects: concat([objectBytes({ ...solid, modelId: 4, pos: [0, 10, 0] }), objectBytes({ ...solid, modelId: 4, flags: 0x21 })]),
                            grouped: concat([objectBytes({ ...solid, displayList: 0, modelId: 1, pos: [0, 20, 0] }), objectBytes({ ...solid, displayList: 0, modelId: 0 }), objectBytes({ ...solid, displayList: 2, modelId: 4, pos: [0, 30, 0] })]),
                        },
                    ],
                ]),
                [pad(0), pad(7)],
            ),
            grouped,
        );
        const level = read(PADDOCK);
        expect(level.objects.map(t => t.corners[0][1])).toEqual([15, 27, 35]);
        expect(level.triangles).toHaveLength(2);
    });

    it("reads the ids of the tasks a level loads, in order, none without a settings file or with a count of 0", () => {
        const spawns = spawnBytes([[500, 0, 500]]);
        const tree = treeOf(
            new Map([
                [PADDOCK, { models: [groundMesh()], spawns, settings: settingsBytes(2, [0x1c2, 7]) }],
                [C.LEVEL_W1_BARN_INSIDE, { models: [groundMesh()], spawns, settings: settingsBytes(0, []) }],
            ]),
        );
        expect(readLevelTasks(tree, PADDOCK)).toEqual([0x1c2, 7]);
        expect(readLevelTasks(tree, C.LEVEL_W1_BARN_INSIDE)).toEqual([]);
        expect(readLevelTasks(tree, C.LEVEL_W1_BULL_PADDOCK + 2)).toEqual([]);
    });

    it('refuses settings with a short header, and an id list shorter than its count', () => {
        const spawns = spawnBytes([[500, 0, 500]]);
        const tree = treeOf(
            new Map([
                [PADDOCK, { models: [groundMesh()], spawns, settings: settingsBytes(1, [], SIZES.LevelHeader - 1) }],
                [C.LEVEL_W1_BARN_INSIDE, { models: [groundMesh()], spawns, settings: settingsBytes(3, [1, 2]) }],
                [C.LEVEL_W1_BULL_PADDOCK + 2, { models: [groundMesh()], spawns, settings: settingsBytes(1, [1], 0) }],
            ]),
        );
        expect(() => readLevelTasks(tree, C.LEVEL_W1_BULL_PADDOCK + 2)).toThrow(/level 2: settings with a header of 0 bytes, not 76/);
        expect(() => readLevelTasks(tree, PADDOCK)).toThrow(/level 0: settings with a header of 75 bytes, not 76/);
        expect(() => readLevelTasks(tree, C.LEVEL_W1_BARN_INSIDE)).toThrow(/level 1: 3 tasks and an id list of 4 bytes/);
    });

    it("reads the water a task's DONE entry turns on, tracing the tasks only for a level with water off at load", () => {
        const off = { ...OBJECT, modelId: 1, pos: [0, 10, 0] as Vec3, inactive: 1, id: 5 };
        const turnsOn = task({ start: fn([]), done: command(0x3005, C.OBJECT_CMD_ACTIVATE) });
        const spawns = spawnBytes([[500, 0, 500]]);
        const level = (objects: Uint8Array, ids: number[]): LevelSpec => ({ models: [groundMesh(), groundMesh()], spawns, objects, settings: settingsBytes(ids.length, ids) });
        const read = levelReader(
            treeOf(
                new Map([
                    [PADDOCK, level(objectBytes(off), [3, 1])],
                    /* task 2 has no script: nothing reads it, as no water is off */
                    [C.LEVEL_W1_BARN_INSIDE, level(objectBytes({ ...off, inactive: 0 }), [2])],
                    [C.LEVEL_W1_BULL_PADDOCK + 2, level(objectBytes(off), [2])],
                ]),
                [null],
                [null, turnsOn, null, task({ start: fn([]) })],
            ),
            NO_GROUPED,
        );
        expect(read(PADDOCK).laterWater.map(w => [w.task, w.surfaces.map(s => s.source)])).toEqual([[1, ['prop', 'prop']]]);
        expect(read(C.LEVEL_W1_BARN_INSIDE).laterWater).toEqual([]);
        expect(() => read(C.LEVEL_W1_BULL_PADDOCK + 2)).toThrow(/level 2: task 2 has no script/);
    });

    it('refuses a spawn file of part of a record', () => {
        expect(() => readSpawnPoints(new Uint8Array(SIZES.SpawnPoint + 1))).toThrow(/25 bytes is not whole 24-byte records/);
    });
});

/* ---------- the drawing (map.ts) ---------- */

const tri = (corners: [Vec3, Vec3, Vec3], material: number | null = 0): ConkerTriangle => ({ corners, material });
const UP: [Vec3, Vec3, Vec3] = [
    [0, 0, 0],
    [0, 0, 100],
    [100, 0, 0],
];
const DOWN: [Vec3, Vec3, Vec3] = [UP[0], UP[2], UP[1]];

describe('what each triangle is on the map', () => {
    /* a face down and tilted by `deg` from upright */
    const tilted = (deg: number): [Vec3, Vec3, Vec3] => {
        const r = (deg * Math.PI) / 180;
        return [
            [0, 0, 0],
            [100, 0, 0],
            [0, 100 * Math.cos(r), 100 * Math.sin(r)],
        ];
    };
    it.each([
        ['a floor facing up', tri(UP), 'floor'],
        ['a floor of surface type 0xE', tri(UP, 0x0e), 'hazard'],
        ['type 0xE under other material bits', tri(UP, 0x2e), 'hazard'],
        ['another surface type', tri(UP, 0x0f), 'floor'],
        ['type 0x1E, which shares 0xE in its low four bits', tri(UP, 0x1e), 'floor'],
        ['a hidden floor, which has no material', tri(UP, null), 'floor'],
        ['an upright face', tri([[0, 0, 0], [100, 0, 0], [0, 100, 0]]), 'wall'],
        ['a face down 29° from upright', tri(tilted(29)), 'wall'],
        ['a face down 31° from upright', tri(tilted(31)), 'ceiling'],
        ['a face down', tri(DOWN), 'ceiling'],
        ['a face down of type 0xE', tri(DOWN, 0x0e), 'ceiling'],
        ['a triangle with no area', tri([[0, 0, 0], [1, 1, 1], [2, 2, 2]]), null],
    ])('%s', (_, t, kind) => {
        expect(surfaceKind(t)).toBe(kind);
    });

    it('leaves out triangles with no area', () => {
        expect(levelSurfaces([tri(UP), tri([[0, 0, 0], [0, 0, 0], [5, 0, 0]])], [], []).map(s => s.kind)).toEqual(['floor']);
    });
});

const flat = (y: number, at = 0, material = 0): ConkerTriangle =>
    tri(
        [
            [at, y, 0],
            [at, y, 100],
            [at + 100, y, 0],
        ],
        material,
    );
const level = (triangles: ConkerTriangle[], spawns: SpawnPoint[] = [], water: WaterSurface[] = [], objects: ConkerTriangle[] = []): ConkerLevelData => ({ triangles, objects, spawns, water, laterWater: [], cash: [], contextPads: [] });
const BANDS = ['#3b3a2e', '#545240', '#6e6b52', '#8a8667'];
const HAZARD = '#b4432f';
const WATER_FILL = '#2f6f9f';
const LATER_WATER_FILL = '#7fa9c9';
const drawnAngle = (du: number, dv: number) => ((((Math.atan2(du, -dv) * 180) / Math.PI) % 360) + 360) % 360;

describe("a Conker level's map (map.ts)", () => {
    const LEVEL = level(
        [flat(0), flat(0, 900), tri([[0, 0, 0], [100, 0, 0], [0, 100, 0]])],
        [
            { index: 0, x: 50, y: 0, z: 50 },
            { index: 1, x: 950, y: 0, z: 50 },
            { index: 2, x: 500, y: 0, z: 2000 },
        ],
    );
    const { drawing, location } = levelToLocation({ id: 'training', name: 'the training area', level: C.LEVEL__W3_ED_TEST }, LEVEL);
    const map = location.map;
    const layer = map?.layers[0];
    if (!map || !layer) throw new Error('no map');

    it('draws the level on one layer, whatever room is reported', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(isValidAssetOutput({ kind: 'floorplan', id: 'training', drawing })).toBe(true);
        expect(map.layers.map(l => [l.id, l.rooms, l.svg])).toEqual([['training', [], 'maps/training.svg']]);
        for (const roomId of [undefined, 0, 7]) expect(selectMapLayer(map, { x: 0, y: 0, z: 0, headingDeg: 0, roomId }, null, 0).layerId).toBe('training');
    });

    /* Conker at binary angle θ moves along (cos θ, −sin θ) in x/z: the drawn heading must point where he goes */
    it.each([0, 30, 90, 183, 315])('points the arrow where Conker at %i° walks', deg => {
        const rad = (deg * Math.PI) / 180;
        const from = { x: 500, y: 0, z: 500, headingDeg: deg };
        const to = { ...from, x: from.x + 100 * Math.cos(rad), z: from.z - 100 * Math.sin(rad) };
        const a = worldToMapPoint(layer, from);
        const b = worldToMapPoint(layer, to);
        expect(a.screenHeadingDeg).toBeCloseTo(drawnAngle(b.u - a.u, b.v - a.v) % 360, 6);
    });

    it('pins every spawn point as an entrance, inside the drawing, one off the floor included', () => {
        expect(layer.landmarks.map(l => [l.id, l.label, l.world, l.kind])).toEqual([
            ['entrance-0', 'Entrance 0', [50, 0, 50], 'entry'],
            ['entrance-1', 'Entrance 1', [950, 0, 50], 'entry'],
            ['entrance-2', 'Entrance 2', [500, 0, 2000], 'entry'],
        ]);
        for (const l of layer.landmarks) {
            const p = worldToMapPoint(layer, { x: l.world[0], y: l.world[1], z: l.world[2], headingDeg: 0 });
            expect([l.id, p.u >= 0 && p.u <= map.viewBox[0] + 1e-6 && p.v >= 0 && p.v <= map.viewBox[1] + 1e-6]).toEqual([l.id, true]);
        }
    });

    it('adds corners on the drawing to a level with fewer than three spawn points', () => {
        const { location: few } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0)], [{ index: 0, x: 10, y: 0, z: 10 }]));
        expect(few.map?.layers[0]?.landmarks.map(l => l.kind)).toEqual(['entry', 'calibration', 'calibration']);
    });

    it('draws floors low to high in four bands, hazards over their band, walls as lines, and no ceilings', () => {
        const triangles = [flat(300), flat(0), tri(DOWN), flat(100, 0, 0x0e), flat(200), flat(100), tri([[0, 0, 0], [100, 0, 0], [0, 100, 0]])];
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level(triangles));
        expect(flatLayers(d).map(l => [l.fill ?? l.stroke, l.paths.length])).toEqual([
            [BANDS[0], 1],
            [HAZARD, 1],
            [BANDS[1], 1],
            [BANDS[2], 1],
            [BANDS[3], 1],
            ['#e2e8f0', 1],
        ]);
    });

    it('HEIGHTS-06, HEIGHTS-07, HEIGHTS-08: shades the floors by their own heights, none under water or a hazard, with the walls where they stand', () => {
        const outline = (y: number, at: number): WaterSurface => ({ source: 'prop', outline: flat(y, at).corners });
        const triangles = [flat(300), flat(100), flat(60, 200, 0x0e), flat(50, 200), flat(60, 200), flat(-50, 400), flat(-80, 600), tri([[0, 20, 0], [100, 20, 0], [0, 90, 0]])];
        const now = level(triangles, [], [outline(200, 0)], [flat(250)]);
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, { ...now, laterWater: [{ task: 1, pin: [0, 0, 0], surfaces: [outline(-70, 600)] }] });
        expect(shadedHeights(d)).toEqual({ ground: [-50, 250, 300], walls: [[20, 90]], reach: 2000 });
        expect(d.layers.slice(0, 3).map(l => [l.fill, l.paths.length, l.ground])).toEqual([
            [WATER_FILL, 1, undefined],
            [LATER_WATER_FILL, 1, undefined],
            [HAZARD, 1, undefined],
        ]);
    });

    it('HEIGHTS-06, HEIGHTS-07: cuts a beach along a water prop, whichever side its middle is; a floor a zone holds is water whole', () => {
        /* 100 along, from 50 under the water's height up to `to` over it */
        const beach = (to: number) => tri([[0, -50, 0], [0, -50, 100], [100, to, 0]]);
        const sea: WaterSurface = { source: 'prop', outline: [[-500, 0, -500], [-500, 0, 900], [900, 0, -500]] };
        const shadedOf = (l: ConkerLevelData) => shadedHeights(levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, l).drawing).ground.map(y => Math.round(y));
        for (const to of [90, 300]) expect([to, shadedOf(level([beach(to)], [], [sea]))]).toEqual([to, [0, to]]);
        const zone: WaterSurface = { source: 'zone', zone: { ...ZONE, kind: ZONE_BOX, pos: [0, -100, 0], size: [200, 200, 200] }, surface: 100 };
        expect(shadedOf(level([beach(90), flat(500, 400)], [], [zone]))).toEqual([500]);
    });

    it('keeps to two layers a band however hazards and floors interleave', () => {
        const striped = Array.from({ length: 400 }, (_, i) => flat(i, 0, i % 2 === 0 ? 0x0e : 0));
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level(striped));
        expect(flatLayers(d).map(l => [l.fill, l.paths.length])).toEqual(BANDS.flatMap(b => [[b, 50], [HAZARD, 50]]));
    });

    it('bounds the drawing by what it draws and the spawn points, not by ceilings or zones', () => {
        const far: [Vec3, Vec3, Vec3] = [
            [0, 0, 5000],
            [100, 0, 5000],
            [0, 0, 5100],
        ];
        const alone = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0)])).drawing;
        expect(levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0), tri(far)])).drawing.height).toBe(alone.height);
        /* a water prop's surface is drawn, so it widens the frame; a zone isn't */
        const props = level([flat(0)], [], [{ source: 'prop', outline: far }]);
        expect(levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, props).drawing.height).toBeGreaterThan(alone.height);
        const zones = level([flat(0)], [], [{ source: 'zone', zone: { ...ZONE, kind: ZONE_BOX, pos: [50, -100, 5050], size: [50, 100, 50] }, surface: 0 }]);
        expect(levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, zones).drawing.height).toBe(alone.height);
    });

    it('draws a floor under water as water, under the ground of its band, and a water prop at its surface', () => {
        const surface: WaterSurface = { source: 'prop', outline: [[0, 50, 0], [0, 50, 100], [100, 50, 0]] };
        const dry = [10, 60, 100, 110, 200, 210].map(y => flat(y, 900));
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0), ...dry], [], [surface]));
        /* eight fills, two a band: the floor under the surface (water) and ground at 10, the surface and ground at 60, … */
        expect(flatLayers(d).map(l => [l.fill, l.paths.length])).toEqual([
            [WATER_FILL, 1],
            [BANDS[0], 1],
            [WATER_FILL, 1],
            [BANDS[1], 1],
            [BANDS[2], 2],
            [BANDS[3], 2],
        ]);
    });

    it('draws a floor over a water prop as ground, and one under it as water, unless a ceiling between shuts the prop out', () => {
        const surface: WaterSurface = { source: 'prop', outline: [[0, 50, 0], [0, 50, 100], [100, 50, 0]] };
        const kinds = (triangles: ConkerTriangle[]) => levelSurfaces(triangles, [surface], []).map(s => s.kind);
        expect(kinds([flat(100)])).toEqual(['floor']);
        expect(kinds([flat(0)])).toEqual(['water']);
        /* facesDown: a face down at 60 is over the floor and under nothing; at 40 it shuts out the prop at 50 */
        expect(kinds([flat(0), tri(DOWN.map(([x, , z]): Vec3 => [x, 60, z]) as [Vec3, Vec3, Vec3])])).toEqual(['water', 'ceiling']);
        expect(kinds([flat(0), tri(DOWN.map(([x, , z]): Vec3 => [x, 40, z]) as [Vec3, Vec3, Vec3])])).toEqual(['floor', 'ceiling']);
        /* a face up over the floor is no ceiling */
        expect(kinds([flat(0), flat(40, 0, 8)])).toEqual(['water', 'water']);
    });

    it('keeps a hazard under water a hazard', () => {
        const surface: WaterSurface = { source: 'prop', outline: [[0, 50, 0], [0, 50, 100], [100, 50, 0]] };
        expect(levelSurfaces([flat(0, 0, 0xe)], [surface], []).map(s => s.kind)).toEqual(['hazard']);
    });

    it('draws a level whose only floor is water', () => {
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0, 0, 8)]));
        expect(flatLayers(d).map(l => l.fill)).toEqual([WATER_FILL]);
    });

        it("draws a type 8 floor as water, and a zone only through the floors it holds: it's a volume, not a surface", () => {
        const deep: WaterSurface = { source: 'zone', zone: { ...ZONE, kind: ZONE_BOX, pos: [50, -100, 50], size: [200, 170, 200] }, surface: 70 };
        const kinds = (water: WaterSurface[], material = 0) => levelSurfaces([flat(0, 0, material), flat(0, 900)], water, []).map(s => s.kind);
        expect(kinds([], 8)).toEqual(['water', 'floor']);
        expect(kinds([deep])).toEqual(['water', 'floor']);
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0, 900)], [], [deep]));
        expect(flatLayers(d).map(l => l.fill)).toEqual([BANDS[0]]);
    });

    it("draws the objects' floors with the mesh's, by height, hazards and walls alike, and bounds the drawing by them", () => {
        const objects = [flat(300, 0, 0x0e), flat(200), tri([[0, 0, 0], [100, 0, 0], [0, 100, 0]]), tri(DOWN)];
        const { drawing: d } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0), flat(100)], [], [], objects));
        expect(flatLayers(d).map(l => [l.fill ?? l.stroke, l.paths.length])).toEqual([
            [BANDS[0], 1],
            [BANDS[1], 1],
            [BANDS[2], 1],
            [HAZARD, 1],
            ['#e2e8f0', 1],
        ]);
        const alone = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0)])).drawing;
        const far = level([flat(0)], [], [], [tri([[0, 0, 5000], [0, 0, 5100], [100, 0, 5000]])]);
        expect(levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, far).drawing.height).toBeGreaterThan(alone.height);
    });

    it("draws an object's floor under water as water, but lets no object ceiling shut a water prop out", () => {
        const surface: WaterSurface = { source: 'prop', outline: [[0, 50, 0], [0, 50, 100], [100, 50, 0]] };
        const lid = tri([[0, 30, 0], [100, 30, 0], [0, 30, 100]]);
        expect(levelSurfaces([], [surface], [flat(0), flat(90)]).map(s => s.kind)).toEqual(['water', 'floor']);
        expect(levelSurfaces([lid], [surface], [flat(0)]).map(s => s.kind)).toEqual(['ceiling', 'floor']);
        expect(levelSurfaces([], [surface], [lid, flat(0)]).map(s => s.kind)).toEqual(['ceiling', 'water']);
    });

    it('draws water a task turns on later paler, only where the floor is not water already, and pins it done by its task', () => {
        const now: WaterSurface = { source: 'prop', outline: [[0, 50, 0], [0, 50, 100], [100, 50, 0]] };
        const later: WaterSurface = { source: 'prop', outline: [[900, 50, 0], [900, 50, 100], [1000, 50, 0]] };
        const deep: WaterSurface = { source: 'prop', outline: [[0, 80, 0], [0, 80, 100], [100, 80, 0]] };
        expect(levelSurfaces([flat(0), flat(0, 900), flat(0, 2000)], [now], [], [later, deep]).map(s => s.kind)).toEqual(['water', 'later-water', 'floor']);
        expect(levelSurfaces([flat(0, 900)], [now], []).map(s => s.kind)).toEqual(['floor']);
        const lvl = { ...level([flat(0), flat(0, 900)], [], [now]), laterWater: [{ task: 0x44, surfaces: [later], pin: [950, 50, 50] as const }] };
        const { drawing: d, location: loc } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, lvl);
        /* by height, a band each: the floors at 0 (water, then later water), then the surfaces at 50, each its own colour */
        expect(flatLayers(d).map(l => [l.fill, l.paths.length])).toEqual([
            [WATER_FILL, 1],
            [LATER_WATER_FILL, 1],
            [WATER_FILL, 1],
            [LATER_WATER_FILL, 1],
        ]);
        const pins = loc.map?.layers[0]?.landmarks.filter(l => l.category === 'later-water');
        expect(pins?.map(l => [l.id, l.label, l.world, l.kind, l.collectedBy])).toEqual([['later-water-68', 'Water, later', [950, 50, 50], 'poi', taskDone(0x44)]]);
        /* its surface widens the frame as a prop's does */
        const far = { ...level([flat(0)]), laterWater: [{ task: 1, surfaces: [{ source: 'prop' as const, outline: [[0, 0, 5000], [0, 0, 5100], [100, 0, 5000]] as [Vec3, Vec3, Vec3] }], pin: [0, 0, 5000] as const }] };
        expect(levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, far).drawing.height).toBeGreaterThan(levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([flat(0)])).drawing.height);
    });

    it("draws the pin of later water that has no outline (a zone's) inside the frame", () => {
        const zone: WaterSurface = { source: 'zone', zone: { ...ZONE, pos: [0, -500, 8000] }, surface: 0 };
        const { location } = levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, { ...level([flat(0)]), laterWater: [{ task: 1, surfaces: [zone], pin: [0, 0, 8000] }] });
        const layer = location.map?.layers[0];
        const pin = layer?.landmarks.find(l => l.category === 'later-water');
        if (!location.map || !layer || !pin) throw new Error('no pin');
        const p = worldToMapPoint(layer, { x: pin.world[0], y: pin.world[1], z: pin.world[2], headingDeg: 0 });
        expect(p.v).toBeLessThanOrEqual(location.map.viewBox[1] + 1e-6);
        expect(p.v).toBeGreaterThanOrEqual(0);
    });

    it('refuses a level with no floor', () => {
        expect(() => levelToLocation({ id: 'x', name: 'X', level: C.LEVEL__W3_ED_TEST }, level([tri(DOWN), tri([[0, 0, 0], [100, 0, 0], [0, 100, 0]])]))).toThrow(/x: no floor to draw/);
    });
});

/* ---------- the extractor (assets.ts) ---------- */

/** A z64 ROM with this header and an asset tree at the US root's place. */
function romWith(levels: ReadonlyMap<number, LevelSpec>, code = 'NFUE', version = 0): Uint8Array {
    const tree = tableBytes(rootBanks(levels, [null]));
    /* a dump is whole words */
    const rom = new Uint8Array(US_ROOT_TABLE + Math.ceil(tree.length / 4) * 4);
    new DataView(rom.buffer).setUint32(0, 0x80371240);
    rom.set([...code].map(c => c.charCodeAt(0)), 0x3b);
    rom[0x3f] = version;
    rom.set(tree, US_ROOT_TABLE);
    return rom;
}

/** The same ROM in .v64 order: each 16-bit half swapped. */
const v64 = (z64: Uint8Array) => {
    const out = new Uint8Array(z64.length);
    for (let i = 0; i + 1 < z64.length; i += 2) {
        out[i] = z64[i + 1] ?? 0;
        out[i + 1] = z64[i] ?? 0;
    }
    return out;
};

/* the Chapters menu starts training scenes at its points 0 and 6 (chapters.ts), so the level has seven */
const TRAINING_SPAWNS: Vec3[] = Array.from({ length: 7 }, (_, i) => [500 + 10 * i, 0, 500]);
const SYNTHETIC = new Map<number, LevelSpec>([
    [C.LEVEL_W1_TRAINING, { models: [groundMesh(), null, null, hiddenStep()], spawns: spawnBytes(TRAINING_SPAWNS) }],
    [C.LEVEL_WMP_BEACH, { models: [groundMesh()] }],
    /* levels with models that are not places: the front end and a cutscene level */
    [C.LEVEL_FRONTEND, { models: [groundMesh()] }],
    [C.LEVEL_INTRO_CUTSCENE, { models: [groundMesh()] }],
]);

function locationOf(outputs: readonly AssetOutput[]) {
    const location = outputs.find(o => o.kind === 'location');
    if (location?.kind !== 'location' || !location.location.map) throw new Error('no location map');
    return location.location.map;
}

describe("the Conker's Bad Fur Day extractor", () => {
    const rom = romWith(SYNTHETIC);

    it('lists the places the source reports that the ROM has models for, in either byte order', () => {
        for (const bytes of [rom, v64(rom)]) expect(conkerExtractor().listAssets([file('conker', bytes)], 'files').assets).toEqual([
            { id: 'training', label: 'the training area map' },
            { id: 'mp-beach', label: 'Beach (multiplayer) map' },
        ]);
    });

    it('builds a place from the ROM, schema-valid, with its entrances', () => {
        const outputs = conkerExtractor().buildAsset('training', [file('conker.z64', rom)]);
        for (const o of outputs) expect(isValidAssetOutput(o)).toBe(true);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'training'],
            ['location', 'training'],
        ]);
        expect(locationOf(outputs).layers[0]?.landmarks.filter(l => l.kind === 'entry').map(l => l.world)).toEqual(TRAINING_SPAWNS);
    });

    it('reads a second ROM given to the same extractor, not the first one again', () => {
        const extractor = conkerExtractor();
        const entrances = (outputs: AssetOutput[]) => locationOf(outputs).layers[0]?.landmarks.filter(l => l.kind === 'entry').length;
        expect(entrances(extractor.buildAsset('training', [file('a', rom)]))).toBe(7);
        const other = romWith(new Map([[C.LEVEL_W1_TRAINING, { models: [groundMesh()], spawns: spawnBytes(Array.from({ length: 8 }, (_, i): Vec3 => [i, 0, i])) }]]));
        expect(entrances(extractor.buildAsset('training', [file('b', other)]))).toBe(8);
    });

    it('says why it has nothing to build without the US ROM, and refuses a place it does not map', () => {
        const extractor = conkerExtractor();
        expect(extractor.listAssets([file('pal.z64', romWith(new Map(), 'NFUP'))], 'files').notes[0]).toMatch(/NFUP\.0; maps are built from the US ROM \(NFUE\.0\) only/);
        expect(extractor.listAssets([], 'files').notes[0]).toMatch(/No Conker's Bad Fur Day ROM found/);
        expect(() => extractor.buildAsset('frontend', [file('c', rom)])).toThrow(/no Conker's Bad Fur Day place frontend/);
        expect(() => extractor.buildAsset('training', [file('pal', romWith(new Map(), 'NFUP'))])).toThrow(/no Conker's Bad Fur Day \(US\) ROM/);
        expect(() => extractor.buildAsset('bull-paddock', [file('c', rom)])).toThrow(/level 0 has no level models/);
    });

    it("reads any span of the file in the console's order, from either byte order", () => {
        const bytes = Uint8Array.from({ length: 64 }, (_, i) => i);
        bytes.set([0x80, 0x37, 0x12, 0x40]);
        for (const dump of [bytes, v64(bytes)]) {
            const read = fileRead(file('c', dump));
            expect([...read(5, 3)]).toEqual([5, 6, 7]);
            expect([...read(7, 6)]).toEqual([7, 8, 9, 10, 11, 12]);
            expect([...read(60, 4)]).toEqual([60, 61, 62, 63]);
            expect(() => read(62, 4)).toThrow(/4 bytes at 0x3e run past its 64/);
            expect(() => read(-1, 1)).toThrow(/run past/);
        }
        expect(() => fileRead(file('junk', new Uint8Array(64)))).toThrow(/junk isn't an N64 ROM/);
    });

    it('refuses a ROM whose asset table is not where the US ROM has it', () => {
        const moved = rom.slice();
        new DataView(moved.buffer).setInt32(US_ROOT_TABLE, 8);
        expect(() => conkerExtractor().listAssets([file('c', moved)], 'files')).toThrow(/gives 1 banks, not 30/);
    });
});

/* ---------- the player's ROM ---------- */

/*
 * Against the player's own US ROM, when given: CONKER_ROM=<.z64>. Nothing read from it is
 * committed: the spawn points and heights below are read from the ROM in the test.
 */
const ROM_PATH = process.env.CONKER_ROM;
/* inside the barn, spawn point 3 has no mesh floor under it: it stands on an object */
const ON_AN_OBJECT = { slug: 'barn-inside', index: 3 };
/* most spawn points stand on the floor, a unit or two into it at most; some drop Conker in from above */
const INTO_GROUND = 2;
const ABOVE_GROUND = 60;
/* levels the ROM has no models for: the cut levels and the multiplayer Arena */
const WITHOUT_MODELS = ['molehole', 'hits-test', 'warzone', 'missile-silo', 'dog-fish-nursery-cut', 'ed-test', 'mark-test', 'present-cutscene', 'mp-arena', 'mp-haunted-house'];
/*
 * Levels with water by two written sources each: the harbour's camera hook (levelhookharbour.c,
 * Conker in water) and prop_animateWaveMesh's harbour mode; outside the molehole, the same wave
 * mode and actor_applyWaterCurrent's current for a swimming actor; the training area, that current
 * and Rare's task name TRAINING_WATERFALL_CASH. Dry: the volcano and the flame tunnel, by Rare's
 * level names and their lava (WITH_HAZARDS).
 */
const WET = ['harbour', 'outside-molehole', 'training'];
/* which source wets each: water props, water zones, or the mesh's own type 8 surfaces */
const WET_BY: Readonly<Record<string, readonly string[]>> = { harbour: ['prop', 'zone'], 'outside-molehole': ['prop'], training: ['prop', 'mesh'] };
const DRY = ['volcano-inside', 'flame-tunnel'];
/* where the game hurts Conker standing on a floor (surface type 0xE) */
const WITH_HAZARDS = ['volcano-inside', 'flame-tunnel', 'volcano-race', 'mp-race', 'u-bend', 'raptor-nest'];

describe.runIf(ROM_PATH)('a US ROM', () => {
    let built = new Map<string, AssetOutput[]>();
    let read: (id: number) => ConkerLevelData = () => {
        throw new Error('not read');
    };
    let places: typeof LEVELS = [];
    let tree: AssetTree | null = null;
    let gameDataDefaults: GroupedDefaults = NO_GROUPED;
    /* the ROM's bytes in the console's order, as the maps were built from them and this file reads them */
    let romBytes = new Uint8Array();
    let romDigest = '';
    const digestOf = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
    beforeAll(() => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const rom = readRom(file('conker', bytes)).bytes;
        romBytes = rom;
        romDigest = digestOf(rom);
        places = mappedLevels(readOf(rom));
        const extractor = conkerExtractor();
        /* the console-order copy, so the maps and this file's reads share one buffer whatever the dump's byte order */
        built = new Map(places.map(p => [p.slug, extractor.buildAsset(p.slug, [file('conker', rom)])]));
        gameDataDefaults = groupedDefaults(readOf(rom));
        /* each level read once: the tests below go over every place several times */
        const reader = levelReader(assetTree(readOf(rom)), gameDataDefaults);
        const levels = new Map<number, ConkerLevelData>();
        read = id => {
            const level = levels.get(id) ?? reader(id);
            levels.set(id, level);
            return level;
        };
        tree = assetTree(readOf(rom));
    }, 120_000);

    it('builds every place the source reports that has models, schema-valid, with hazards where the game hurts Conker', () => {
        const reported = LEVELS.filter(l => l.kind === 'play' || l.kind === 'multiplayer' || l.kind === 'test').map(l => l.slug);
        expect(places.map(p => p.slug)).toEqual(reported.filter(slug => !WITHOUT_MODELS.includes(slug)));
        for (const outputs of built.values()) for (const o of outputs) expect(isValidAssetOutput(o)).toBe(true);
        for (const slug of WITH_HAZARDS) {
            const floorplan = built.get(slug)?.find(o => o.kind === 'floorplan');
            const fills = floorplan?.kind === 'floorplan' ? floorplan.drawing.layers.map(l => l.fill) : [];
            expect([slug, fills.includes(HAZARD)]).toEqual([slug, true]);
        }
    });

    const wetBy = (slug: string) => {
        const place = places.find(p => p.slug === slug);
        if (!place) throw new Error(`${slug}: not a mapped place`);
        const { triangles, water } = read(place.id);
        const count = (w: WaterSurface[]) => levelSurfaces(triangles, w, []).filter(s => s.kind === 'water').length;
        const mesh = count([]);
        return [
            ...(['prop', 'zone'] as const).filter(source => count(water.filter(w => w.source === source)) > mesh),
            ...(mesh > 0 ? ['mesh'] : []),
        ];
    };

    it('draws water where the game has it and none where it has none', () => {
        const water = (slug: string) => {
            const floorplan = built.get(slug)?.find(o => o.kind === 'floorplan');
            if (floorplan?.kind !== 'floorplan') throw new Error(`${slug}: no floorplan`);
            return flatLayers(floorplan.drawing).filter(l => l.fill === WATER_FILL).reduce((n, l) => n + l.paths.length, 0);
        };
        for (const slug of WET) expect([slug, water(slug) > 0]).toEqual([slug, true]);
        /* which source wets each: more water floors with it than with the mesh alone */
        for (const [slug, sources] of Object.entries(WET_BY)) expect([slug, wetBy(slug)]).toEqual([slug, sources]);
        /* each source on its own wets some place's floors: none reads as nothing */
        const all = places.flatMap(p => wetBy(p.slug));
        for (const source of ['prop', 'zone', 'mesh']) expect([source, all.includes(source)]).toEqual([source, true]);
        const read_ = places.flatMap(p => read(p.id).water.map(w => w.source));
        expect([read_.includes('prop'), read_.includes('zone')]).toEqual([true, true]);
        for (const slug of DRY) expect([slug, water(slug)]).toEqual([slug, 0]);
        /* every prop surface read is a real point, and every zone stands taller than its base */
        for (const place of places) {
            for (const w of read(place.id).water) {
                if (w.source === 'zone') expect([place.slug, w.zone.size[1] > 0]).toEqual([place.slug, true]);
                else expect([place.slug, w.outline.flat().every(Number.isFinite)]).toEqual([place.slug, true]);
            }
        }
    });

    /* the water off at load that a task's DONE entry turns on, census of 2026-12-06: the paddock's, the barn arena's flood, the tank tunnel's and the poo cabin's */
    it('draws the water tasks turn on later, by the task that does, paler, and pins it', () => {
        const later = places.flatMap(p => {
            const lw = read(p.id).laterWater;
            return lw.length > 0 ? [[p.id, lw.map(w => w.task), lw.map(w => w.surfaces.filter(s => s.source === 'zone').length)]] : [];
        });
        expect(later).toEqual([
            [C.LEVEL_W1_BULL_PADDOCK, [0x84], [0]],
            [C.LEVEL_W1_BARN_ARENA, [0x44], [1]],
            [C.LEVEL_W2_TANKTUNNEL, [0x9c], [0]],
            [C.LEVEL_W1_POO_CABIN, [0x78], [7]],
        ]);
        for (const p of places.filter(q => later.some(([id]) => id === q.id))) {
            const floorplan = built.get(p.slug)?.find(o => o.kind === 'floorplan');
            const fills = floorplan?.kind === 'floorplan' ? floorplan.drawing.layers.filter(l => l.fill === LATER_WATER_FILL).length : 0;
            const pins = locationOf(built.get(p.slug) ?? []).layers[0]?.landmarks.filter(l => l.category === 'later-water').length;
            expect([p.slug, fills > 0, pins]).toEqual([p.slug, true, 1]);
        }
    });

    /*
     * The projection check: each spawn point, read from its level's placement file, lands inside
     * the drawing over a drawn floor; most stand on it (some drop Conker in from above).
     */
    it('puts every spawn point on the drawing, over a drawn floor, and most on it', () => {
        /* the maps and this test's reads share one copy of the ROM, and the reads are pure: a
         * drawing that disagrees with this test's read (below) needs different bytes, so say
         * first whether they changed in memory since the maps were built */
        expect(digestOf(romBytes), "the ROM's bytes since the maps were built").toBe(romDigest);
        let checked = 0;
        let grounded = 0;
        for (const place of places) {
            const lvl = read(place.id);
            const map = locationOf(built.get(place.slug) ?? []);
            const only = map.layers[0];
            if (!only) throw new Error(`${place.slug}: no layer`);
            /*
             * The drawing frames its own entrances, so one outside it means the extractor and this
             * test read different levels: say so first. Twice in full runs (horror-intro,
             * mp-heist:0 in a 1000x1001 drawing that is 1000x734 otherwise), never reproduced alone,
             * nor in shuffled test orders, under V8 tiering flags or beside 12 busy cores
             * (2026-12-06): no reader keeps state between levels, reads the clock or catches.
             * The frame also comes from the floors, walls and water, so check it against a drawing
             * of this test's own read too. It caught a third (2026-12-07, poo-cabin, once in about
             * 140 shuffled runs of this file; its seed passed on two reruns): the entrances matched,
             * and the drawing's frame was square, its x range the level's z range (the affine's x
             * and z offsets equal). The first two fit the same pattern: a square frame puts
             * mp-heist:0 at the u 1078.5 it failed at. The cause is not found. Nothing in the plugin
             * is known to be wrong; a JIT miscompile is one hypothesis, unproven. So the frame check
             * prints both frames' world extents and the extent of what the drawing drew: drawn x
             * spanning the level's x range says the points arrived right and the framing went wrong;
             * drawn x spanning the z range says the points arrived with x already replaced by z.
             */
            const entrances = only.landmarks.filter(l => l.kind === 'entry').map(l => l.world);
            expect(entrances, `${place.slug}: the drawing's entrances against this test's read`).toEqual(lvl.spawns.map(s => [s.x, s.y, s.z]));
            const own = levelToLocation({ id: place.slug, name: place.name, level: place.id }, lvl).location.map;
            const frames = [map.viewBox, only.affine];
            const ownFrames = [own?.viewBox, own?.layers[0]?.affine];
            const what = `${place.slug}: the drawing's frame against this test's read`;
            const report = () => JSON.stringify({ built: frameExtents(map.viewBox, only.affine), own: own && frameExtents(own.viewBox, own.layers[0]?.affine), drawn: drawnExtents(built.get(place.slug) ?? [], only.affine) });
            expect(frames, JSON.stringify(frames) === JSON.stringify(ownFrames) ? what : `${what}: ${report()}`).toEqual(ownFrames);
            const floors = levelSurfaces(lvl.triangles, lvl.water, lvl.objects).filter(s => s.kind === 'floor' || s.kind === 'hazard' || s.kind === 'water');
            for (const s of lvl.spawns) {
                const p = worldToMapPoint(only, { ...s, headingDeg: 0 });
                /* the message names the point: this failed once in six full runs (2026-12-06) and never alone */
                expect([place.slug, p.u > 0 && p.u < map.viewBox[0] && p.v > 0 && p.v < map.viewBox[1]], `${place.slug}:${s.index} at ${p.u}, ${p.v} in ${map.viewBox.join('x')}`).toEqual([place.slug, true]);
                const drops = groundDrops(floors, s);
                const key = `${place.slug}:${s.index}`;
                expect([key, drops.length > 0]).toEqual([key, true]);
                if (drops.some(dy => dy >= -INTO_GROUND && dy <= ABOVE_GROUND)) grounded++;
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(places.length);
        expect(grounded / checked).toBeGreaterThan(0.8);
    });

    /*
     * The objects (collision map 2): placed where the game puts them, more spawn points stand on a
     * drawn floor than on the mesh alone (the README's 367 and 378), and one stands only on an
     * object. Each list on its own adds some: the ungrouped list (bank 0x0B) and the grouped list,
     * whose US records all name object models (display list 0), solid by the game data's defaults,
     * which collide for some models and not others.
     */
    it("draws the objects' collision, from both lists, under spawn points the mesh alone leaves in the air", () => {
        const standing = (floors: readonly ConkerSurface[], s: SpawnPoint) => groundDrops(floors, s).some(dy => dy >= -INTO_GROUND && dy <= ABOVE_GROUND);
        let onMesh = 0;
        let onBoth = 0;
        const perList = { ungrouped: 0, groupedLevelModels: 0, groupedObjectModels: 0 };
        if (!tree) throw new Error('no tree');
        const rom = tree;
        for (const place of places) {
            const lvl = read(place.id);
            for (const t of lvl.objects) expect([place.slug, t.corners.flat().every(Number.isFinite)]).toEqual([place.slug, true]);
            const models = { level: fileEntries(rom.file(C.ROM_BANK_04, place.id) ?? new Uint8Array()), object: (id: number) => rom.file(C.ROM_BANK_03, id), grouped: gameDataDefaults };
            const listOf = (file: Uint8Array | null) => (file ? readObjectSpawns(file) : []);
            const ungrouped = objectTriangles(listOf(rom.file(C.ROM_BANK_0B, place.id)), 'ungrouped', models).length;
            const grouped = listOf(rom.file(C.ROM_BANK_0C, place.id, 2));
            const groupedLevelModels = objectTriangles(grouped.filter(o => o.displayList !== 0), 'grouped', models).length;
            const groupedObjectModels = objectTriangles(grouped.filter(o => o.displayList === 0), 'grouped', models).length;
            expect([place.slug, ungrouped + groupedLevelModels + groupedObjectModels]).toEqual([place.slug, lvl.objects.length]);
            perList.ungrouped += ungrouped;
            perList.groupedLevelModels += groupedLevelModels;
            perList.groupedObjectModels += groupedObjectModels;
            const shown = (objs: ConkerTriangle[]) => levelSurfaces(lvl.triangles, lvl.water, objs).filter(s => s.kind === 'floor' || s.kind === 'hazard' || s.kind === 'water');
            const [mesh, both] = [shown([]), shown(lvl.objects)];
            for (const s of lvl.spawns) {
                if (standing(mesh, s)) onMesh++;
                if (standing(both, s)) onBoth++;
            }
        }
        expect([onMesh, onBoth]).toEqual([367, 378]);
        expect([perList.ungrouped > 0, perList.groupedLevelModels, perList.groupedObjectModels > 0]).toEqual([true, 0, true]);
        const statuses = Array.from({ length: 114 }, (_, id) => gameDataDefaults(id) & 0x60);
        expect([statuses.includes(0), statuses.includes(0x20)]).toEqual([true, true]);

        const barn = places.find(p => p.slug === ON_AN_OBJECT.slug);
        if (!barn) throw new Error('no barn');
        const lvl = read(barn.id);
        const spawn = lvl.spawns.find(s => s.index === ON_AN_OBJECT.index);
        if (!spawn) throw new Error('no spawn point 3');
        const objectFloors = levelSurfaces([], lvl.water, lvl.objects).filter(s => s.kind === 'floor');
        expect(groundDrops(levelSurfaces(lvl.triangles, lvl.water, []).filter(s => s.kind === 'floor'), spawn)).toEqual([]);
        expect(standing(objectFloors, spawn)).toBe(true);
        /* and the barn's drawing shows them: more floor paths than its mesh alone gives */
        const paths = (d: { layers: { paths: string[] }[] }) => d.layers.reduce((n, l) => n + l.paths.length, 0);
        const floorplan = built.get(barn.slug)?.find(o => o.kind === 'floorplan');
        if (floorplan?.kind !== 'floorplan') throw new Error('no barn floorplan');
        expect(paths(floorplan.drawing)).toBeGreaterThan(paths(levelToLocation({ id: barn.slug, name: barn.name, level: barn.id }, { ...lvl, objects: [] }).drawing));
    });
});

/** The world x and z a frame spans: its viewBox inside the padding, back through its affine. */
function frameExtents(viewBox: readonly number[], affine: readonly number[] | undefined) {
    const [w = 0, h = 0] = viewBox;
    const [sx = 0, , tx = 0, , sz = 0, tz = 0] = affine ?? [];
    return { viewBox, affine, x: [(PADDING - tx) / sx, (w - PADDING - tx) / sx], z: [(PADDING - tz) / sz, (h - PADDING - tz) / sz] };
}

/** The world x and z the floorplan's paths reach, read back through the layer's affine. */
function drawnExtents(outputs: readonly AssetOutput[], affine: readonly number[]) {
    const floorplan = outputs.find(o => o.kind === 'floorplan');
    if (floorplan?.kind !== 'floorplan') return null;
    const [sx = 0, , tx = 0, , sz = 0, tz = 0] = affine;
    const us: number[] = [];
    const vs: number[] = [];
    for (const path of floorplan.drawing.layers.flatMap(l => l.paths)) {
        const numbers = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
        for (let i = 0; i + 1 < numbers.length; i += 2) {
            us.push(numbers[i] ?? 0);
            vs.push(numbers[i + 1] ?? 0);
        }
    }
    const span = (xs: number[], t: number, k: number) => {
        const { min, max } = extent(xs, 'drawn coordinates');
        return [(min - t) / k, (max - t) / k];
    };
    return us.length > 0 ? { x: span(us, tx, sx), z: span(vs, tz, sz) } : null;
}

/** How far a point is above each floor triangle under it. */
function groundDrops(floors: readonly ConkerSurface[], s: Pick<SpawnPoint, 'x' | 'y' | 'z'>): number[] {
    return floors.flatMap(({ corners: [a, b, c] }) => {
        const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        if (d === 0) return [];
        const u = ((s.x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (s.z - a[2])) / d;
        const v = ((b[0] - a[0]) * (s.z - a[2]) - (s.x - a[0]) * (b[2] - a[2])) / d;
        if (u < 0 || v < 0 || u + v > 1) return [];
        return [s.y - (a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))];
    });
}

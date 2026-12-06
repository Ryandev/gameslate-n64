import { describe, expect, it } from 'vitest';
import { OFFSETS as O, SIZES, SYMBOLS } from './addresses.js';
import { objectModelTriangles, type Vec3 } from './collision.js';
import { ENDDL, objectModelBytes, readOf, rzip, tri2, u32s, vtx } from './model-bytes.js';
import { groupedDefaults, objectTriangles, placeVertex, type ObjectModels } from './objects.js';
import { OBJECT } from './water-bytes.js';
import type { ObjectSpawn } from './water.js';

/* ---------- where an object's vertex lands (collision_transformPropTris) ---------- */

const near = (v: Vec3) => v.map(n => Math.round(n * 1000) / 1000 + 0);
type Placing = Partial<Pick<ObjectSpawn, 'pos' | 'rot' | 'scale'>>;
const at = (o: Placing, v: Vec3) => near(placeVertex({ pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1], ...o }, v));
const PLACES: [string, Placing, Vec3, Vec3][] = [
        ['unturned: scaled, then moved', { pos: [10, 20, 30], scale: [2, 3, 4] }, [1, 1, 1], [12, 23, 34]],
        ['t (x) 90°: y turns to z', { rot: [90, 0, 0] }, [0, 100, 0], [0, 0, 100]],
        ['t (x) 90°: z turns to −y', { rot: [90, 0, 0] }, [0, 0, 100], [0, -100, 0]],
        ['u (y) 90°: x turns to −z', { rot: [0, 90, 0] }, [100, 0, 0], [0, 0, -100]],
        ['u (y) 90°: z turns to x', { rot: [0, 90, 0] }, [0, 0, 100], [100, 0, 0]],
        ['v (z) 90°: x turns to y', { rot: [0, 0, 90] }, [100, 0, 0], [0, 100, 0]],
        ['scaled before it turns', { rot: [0, 90, 0], scale: [2, 1, 1] }, [100, 0, 0], [0, 0, -200]],
        /* the pitch turns first, then the yaw: y → z by t, then z → x by u */
        ['t then u', { rot: [90, 90, 0] }, [0, 100, 0], [100, 0, 0]],
        ['v then u', { rot: [0, 90, 90] }, [100, 0, 0], [0, 100, 0]],
        ['turned, then moved', { rot: [0, 90, 0], pos: [1000, 0, 0] }, [100, 0, 0], [1000, 0, -100]],
        /* about x and z together: the roll turns x to y, then the pitch turns y to z */
        ['t and v: x', { rot: [90, 0, 90] }, [100, 0, 0], [0, 100, 0]],
        ['t and v: y', { rot: [90, 0, 90] }, [0, 100, 0], [0, 0, 100]],
        ['t and v: z', { rot: [90, 0, 90] }, [0, 0, 100], [100, 0, 0]],
        /* every term of the header's rows at once, none of them 0 or 1 */
        ['30°, 45°, 60°', { rot: [30, 45, 60] }, [1, 1, 1], [1.095, 1.049, 0.837]],
];

describe("an object's place (collision_transformPropTris)", () => {
    it.each(PLACES)('%s', (_, o, v, want) => {
        expect(at(o, v)).toEqual(want);
    });
});

/* ---------- an object model's triangles ---------- */

const SQUARE: Vec3[] = [
    [0, 0, 0],
    [0, 0, 100],
    [100, 0, 0],
    [100, 0, 100],
];
const square = (materials: number[] | null = null) => objectModelBytes(SQUARE, [vtx(0, 4, 0), tri2(0, 1, 2, 2, 1, 3), ENDDL], materials);

describe("an object model's collision triangles", () => {
    it('gives each triangle its material word from the first, with no header skipped', () => {
        expect(objectModelTriangles(square([0x0e, 0x05]), 7).map(t => t.material)).toEqual([0x0e, 0x05]);
    });

    it("gives a model without materials the object's own", () => {
        expect(objectModelTriangles(square(), 7).map(t => t.material)).toEqual([7, 7]);
    });

    it('refuses too few materials for its triangles, and materials before the model', () => {
        expect(() => objectModelTriangles(square([1]), 0)).toThrow(/2 materials from .* run past/);
        const before = square([1, 2]);
        new DataView(before.buffer).setInt32(O['ModelAsset.materials'], -8);
        expect(() => objectModelTriangles(before, 0)).toThrow(/2 materials from -8 run past/);
    });
});

/* ---------- which objects collide (level_buildCollisionTris, map 2) ---------- */

const SOLID = 0x01;
const NOT_COLLIDED = 0x21;
const WATER = 0x41;
const BOTH_WATER = 0x61;
const HAZARD_MODEL = 0x71;

/* level models 0-3 are the level's display lists; 4 is the first an object may use */
/* level model 6 has its own materials: as an object's, the first word is the first triangle's (only model 0, the mesh, has the two-word header level_setMeshTriMaterials skips) */
const LEVEL: (Uint8Array | null)[] = [null, null, null, null, square(), null, square([0x09, 0x0e])];
const DEFAULT_OBJECT_MODELS: Readonly<Record<number, Uint8Array>> = { 2: square(), [HAZARD_MODEL]: square() };
const models = (grouped: (id: number) => number = () => SOLID, objectModels = DEFAULT_OBJECT_MODELS): ObjectModels => ({
    level: LEVEL,
    object: id => objectModels[id] ?? null,
    grouped,
});
const placed = (o: Partial<ObjectSpawn>): ObjectSpawn => ({ ...OBJECT, displayList: 1, modelId: 4, flags: SOLID, ...o });
const heights = (list: 'ungrouped' | 'grouped', objects: ObjectSpawn[], m = models()) => objectTriangles(objects, list, m).map(t => t.corners[0][1]);

describe('the solid objects (level_buildCollisionTris, map 2)', () => {
    it.each([
        ['status 0: solid', SOLID, 0, 2],
        ['status 0x20: not in map 2', NOT_COLLIDED, 0, 0],
        ['status 0x40: a water prop (water.ts)', WATER, 0, 0],
        ['status 0x60: a water prop (water.ts)', BOTH_WATER, 0, 0],
        ['inactive: turned on later', SOLID, 1, 0],
    ])('%s', (_, flags, inactive, count) => {
        expect(heights('ungrouped', [placed({ flags, inactive })])).toHaveLength(count);
    });

    it('places a level model (display list 1 or 2) where the object stands', () => {
        expect(heights('ungrouped', [placed({ displayList: 1, pos: [0, 50, 0] }), placed({ displayList: 2, pos: [0, 70, 0] })])).toEqual([50, 50, 70, 70]);
    });

    it("takes an object model (display list 0) from bank 0x03, and a grouped one's status from the game data, not its record", () => {
        const grouped = (id: number) => (id === 2 ? SOLID : NOT_COLLIDED);
        const own = (o: Partial<ObjectSpawn>) => placed({ displayList: 0, modelId: 2, ...o });
        expect(heights('grouped', [own({ flags: NOT_COLLIDED, pos: [0, 10, 0] })], models(grouped))).toEqual([10, 10]);
        expect(heights('grouped', [own({ flags: SOLID })], models(() => NOT_COLLIDED))).toEqual([]);
        /* the ungrouped list keeps its record's status */
        expect(heights('ungrouped', [own({ flags: SOLID, pos: [0, 20, 0] })], models(() => NOT_COLLIDED))).toEqual([20, 20]);
        expect(heights('ungrouped', [own({ flags: NOT_COLLIDED })], models(() => SOLID))).toEqual([]);
    });

    it("gives object model 0x71 the hazard material, and every other model the record's", () => {
        const material = (o: Partial<ObjectSpawn>) => objectTriangles([placed({ material: 3, ...o })], 'ungrouped', models()).map(t => t.material);
        expect(material({ displayList: 0, modelId: HAZARD_MODEL })).toEqual([0x0e, 0x0e]);
        expect(material({ displayList: 0, modelId: 2 })).toEqual([3, 3]);
    });

    it("gives a level model's own materials from its first word, with no header, over the record's", () => {
        const material = (displayList: number) => objectTriangles([placed({ displayList, modelId: 6, material: 3 })], 'ungrouped', models()).map(t => t.material);
        expect(material(1)).toEqual([0x09, 0x0e]);
        expect(material(2)).toEqual([0x09, 0x0e]);
    });

    it("lets object model 0x71's own materials win over the hazard: 0xE only replaces floorHitAttrib, which the probe reads when materials is NULL", () => {
        const own = models(() => SOLID, { [HAZARD_MODEL]: square([0x05, 0x01]) });
        expect(objectTriangles([placed({ displayList: 0, modelId: HAZARD_MODEL })], 'ungrouped', own).map(t => t.material)).toEqual([0x05, 0x01]);
    });

    it('refuses another display list, a level display list (models 0-3) and a model the ROM lacks', () => {
        expect(() => heights('ungrouped', [placed({ displayList: 3 })])).toThrow(/ungrouped object 0: display list 3 is neither/);
        expect(() => heights('ungrouped', [placed({ modelId: 3 })])).toThrow(/level model 3 is one of the level's display lists/);
        expect(() => heights('ungrouped', [placed({ modelId: 5 })])).toThrow(/level model 5, which the ROM doesn't have/);
        expect(() => heights('grouped', [placed({ displayList: 0, modelId: 9 })])).toThrow(/grouped object 0: object model 9, which the ROM doesn't have/);
    });

    it('turns a triangle with the object', () => {
        const [first] = objectTriangles([placed({ rot: [0, 90, 0], pos: [1000, 0, 0] })], 'ungrouped', models());
        expect(first?.corners.map(near)).toEqual([
            [1000, 0, 0],
            [1100, 0, 0],
            [1000, 0, -100],
        ]);
    });
});

/* ---------- gGroupedObjectDefaults from the game data segment ---------- */

const GAME_RZIP = 0x42450;
const DATA_BYTES = 0x800b0dc0 - SYMBOLS.gLevelAssetLists;
const TABLE = SYMBOLS.gGroupedObjectDefaults - SYMBOLS.gLevelAssetLists;
const ROM_BYTES = 0x1a0000;

/** A ROM with the game segment's header word and its data rzip, flags at the given models. */
function romWithData(flags: Readonly<Record<number, number>>, size = DATA_BYTES, sizeWord = size): Uint8Array {
    const data = new Uint8Array(size);
    for (const [id, f] of Object.entries(flags)) data[TABLE + Number(id) * SIZES.GroupedObjectDefaults + O['GroupedObjectDefaults.flags']] = f;
    const rom = new Uint8Array(ROM_BYTES);
    const header = 0x1000;
    rom.set(u32s(header), GAME_RZIP);
    rom.set(rzip(data, sizeWord), GAME_RZIP + header);
    return rom;
}

describe('the grouped objects\' defaults (gGroupedObjectDefaults)', () => {
    it("reads each model's status from the game data segment", () => {
        const defaults = groupedDefaults(readOf(romWithData({ 0: 0x21, 2: 0x01, 113: 0x33 })));
        expect([0, 1, 2, 113].map(defaults)).toEqual([0x21, 0, 0x01, 0x33]);
    });

    it('unpacks the segment only when first asked', () => {
        const defaults = groupedDefaults(() => {
            throw new Error('read');
        });
        expect(() => defaults(0)).toThrow(/read/);
    });

    it('refuses a segment that unpacks to another size than its size word says', () => {
        expect(() => groupedDefaults(readOf(romWithData({}, DATA_BYTES - 16, DATA_BYTES)))(0)).toThrow(/unpacked 189072 bytes, its header says 189088/);
    });

    it('refuses a model past the table, a segment of another size and a header past the game segment', () => {
        expect(() => groupedDefaults(readOf(romWithData({})))(114)).toThrow(/grouped object model 114 has no defaults/);
        expect(() => groupedDefaults(readOf(romWithData({}, DATA_BYTES - 16)))(0)).toThrow(/not the 189088 of the US data segment/);
        const far = romWithData({});
        far.set(u32s(0x200000), GAME_RZIP);
        expect(() => groupedDefaults(readOf(far))(0)).toThrow(/past the game segment/);
    });
});

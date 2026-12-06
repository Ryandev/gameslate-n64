/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { OFFSETS as O, SIZES } from './addresses.js';

/*
 * The triangles Conker collides with in a level model, as level_buildCollisionTris builds them
 * (game/Level/LevelModels/levelmodels.c): collision map 0 is every triangle level display list 0
 * draws, map 1 every triangle of display list 3 (drawn by nothing: invisible collision).
 * collision_addDlTris (game/Collision/QuadTree/quadtree.c) walks the list up to G_ENDDL and reads
 * only these commands:
 * - G_VTX (0x01): count in bits 12-19 of w0, first slot + count in bits 1-7, the address in w1 (a
 *   segment 1 offset from the model's first vertex, docs/formats/displaylist.md). It fills slots
 *   from the first slot up to the count, not first + count: as the game does, so is this;
 * - G_TRI1 (0x05): three slots, each byte 1-3 halved;
 * - G_TRI2 (0x06): three slots from bits 17, 9 and 1 of w0, then of w1;
 * - Conker's G_TRI4 (0x10-0x1F): four triangles of 5-bit slots, unused places included.
 *
 * A model asset (include/structs.h ModelAsset) holds offsets from its own start: the display list,
 * which also ends the vertices (Vtx from ModelAsset.vertices on), and for model 0 the materials:
 * one word per triangle in the order the list draws them, after two words level_setMeshTriMaterials
 * skips. The floor probe reads a map 0 floor's material word (gMeshTriMaterials) and gives map 1
 * floors none (collision_findFloorCore).
 */

export type Vec3 = readonly [number, number, number];

export interface ConkerTriangle {
    corners: readonly [Vec3, Vec3, Vec3];
    /** the material word (map 0, or an object's in map 2), or null where the game has none (map 1) */
    material: number | null;
}

const G_VTX = 0x01;
const G_TRI1 = 0x05;
const G_TRI2 = 0x06;
const G_TRI4_HIGH_NIBBLE = 0x1;
const G_ENDDL = 0xdf;
const COMMAND_BYTES = 8;
const VERTEX_SEGMENT = 1;
const SLOTS = 32;
const MESH_MATERIAL_HEADER_WORDS = 2;
const WORD = 4;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const bits = (w: number, shift: number, width = 5) => (w >>> shift) & ((1 << width) - 1);

/** The slots of each triangle one command draws, or null for a command collision skips. */
type Slots = readonly [number, number, number];

function commandTriangles(op: number, w0: number, w1: number): Slots[] | null {
    if (op >> 4 === G_TRI4_HIGH_NIBBLE)
        return [
            [bits(w1, 25), bits(w1, 20), bits(w1, 15)],
            [bits(w1, 10), bits(w1, 5), bits(w1, 0)],
            [bits(w0, 10), bits(w0, 5), bits(w0, 0)],
            [bits(w0, 23), bits(w0, 18), bits(w1, 30, 2) | (bits(w0, 13) & 0x1c)],
        ];
    if (op === G_TRI2)
        return [
            [bits(w0, 17), bits(w0, 9), bits(w0, 1)],
            [bits(w1, 17), bits(w1, 9), bits(w1, 1)],
        ];
    if (op === G_TRI1) return [[bits(w0, 17, 7), bits(w0, 9, 7), bits(w0, 1, 7)]];
    return null;
}

/** Every triangle a model asset's display list draws, as vertex indices, in draw order. */
export function displayListTriangles(asset: Uint8Array): (readonly [number, number, number])[] {
    const v = viewOf(asset);
    const dl = v.getInt32(O['ModelAsset.displayList']);
    const first = O['ModelAsset.vertices'];
    const vertexBytes = dl - first;
    if (dl < first || dl > asset.length || vertexBytes % SIZES.Vtx !== 0) throw new Error(`model: display list at ${dl} doesn't follow whole vertices from ${first}`);
    const vertexCount = vertexBytes / SIZES.Vtx;
    const slots: (number | null)[] = new Array<number | null>(SLOTS).fill(null);
    const out: (readonly [number, number, number])[] = [];
    for (let at = dl; ; at += COMMAND_BYTES) {
        if (at + COMMAND_BYTES > asset.length) throw new Error(`model: display list runs past the model's ${asset.length} bytes without G_ENDDL`);
        const w0 = v.getUint32(at);
        const op = w0 >>> 24;
        const w1 = v.getUint32(at + 4);
        if (op === G_ENDDL) return out;
        if (op === G_VTX) {
            const count = bits(w0, 12, 8);
            const from = bits(w0, 1, 7) - count;
            if (w1 >>> 24 !== VERTEX_SEGMENT) throw new Error(`model: G_VTX at ${at} loads from segment ${w1 >>> 24}, not ${VERTEX_SEGMENT}`);
            const offset = w1 & 0xffffff;
            if (offset % SIZES.Vtx !== 0) throw new Error(`model: G_VTX at ${at} loads from ${offset}, between vertices`);
            if (from < 0 || count > SLOTS) throw new Error(`model: G_VTX at ${at} fills slots ${from}..${count}`);
            for (let slot = from, index = offset / SIZES.Vtx; slot < count; slot++, index++) {
                if (index >= vertexCount) throw new Error(`model: G_VTX at ${at} loads vertex ${index} of ${vertexCount}`);
                slots[slot] = index;
            }
            continue;
        }
        /* collision_addDlTris passes over every other command */
        const triangles = commandTriangles(op, w0, w1);
        if (!triangles) continue;
        for (const t of triangles) {
            const filled = (slot: number) => {
                const index = slots[slot];
                if (index === null || index === undefined) throw new Error(`model: a triangle at ${at} names slot ${slot}, which no G_VTX filled`);
                return index;
            };
            out.push([filled(t[0]), filled(t[1]), filled(t[2])]);
        }
    }
}

function corner(asset: Uint8Array, index: number): Vec3 {
    const v = viewOf(asset);
    const at = O['ModelAsset.vertices'] + index * SIZES.Vtx + O['Vtx_t.ob'];
    return [v.getInt16(at), v.getInt16(at + 2), v.getInt16(at + 4)];
}

/**
 * The collision triangles of a level model: map 0 (`mesh`, with its materials) or map 1. A mesh
 * model without materials or with too few words for its triangles is refused.
 */
export function modelTriangles(asset: Uint8Array, kind: 'mesh' | 'hidden'): ConkerTriangle[] {
    const triangles = displayListTriangles(asset);
    const corners = (t: readonly [number, number, number]) => [corner(asset, t[0]), corner(asset, t[1]), corner(asset, t[2])] as const;
    if (kind === 'hidden') return triangles.map(t => ({ corners: corners(t), material: null }));
    const v = viewOf(asset);
    const materials = v.getInt32(O['ModelAsset.materials']);
    if (materials === 0) throw new Error('model: the level mesh has no materials');
    const first = materials + MESH_MATERIAL_HEADER_WORDS * WORD;
    if (materials < 0 || first + triangles.length * WORD > asset.length) throw new Error(`model: ${triangles.length} materials from ${first} run past the model's ${asset.length} bytes`);
    return triangles.map((t, i) => ({ corners: corners(t), material: v.getUint32(first + i * WORD) }));
}

/**
 * The triangles of an object's model (collision map 2), in the model's own frame, each with the
 * material the floor probe gives it: the model's material word for that triangle, counted from the
 * object's first triangle with no header skipped (`materials[triIndex - firstTri]`,
 * collision_findFloorCore), or the object's own material (`floorHitAttrib`) for a model without
 * materials.
 */
export function objectModelTriangles(asset: Uint8Array, objectMaterial: number): ConkerTriangle[] {
    const triangles = displayListTriangles(asset);
    const corners = (t: readonly [number, number, number]) => [corner(asset, t[0]), corner(asset, t[1]), corner(asset, t[2])] as const;
    const v = viewOf(asset);
    const materials = v.getInt32(O['ModelAsset.materials']);
    if (materials === 0) return triangles.map(t => ({ corners: corners(t), material: objectMaterial }));
    if (materials < 0 || materials + triangles.length * WORD > asset.length) throw new Error(`model: ${triangles.length} materials from ${materials} run past the model's ${asset.length} bytes`);
    return triangles.map((t, i) => ({ corners: corners(t), material: v.getUint32(materials + i * WORD) }));
}

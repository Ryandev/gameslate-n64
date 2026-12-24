/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { OFFSETS as O, SIZES } from './addresses.js';

/*
 * What Banjo touches in a map model (BKModelBin, core2/model.h), as mapModel.c's collision
 * queries read it: the model's collision list (modelbin_getCollisionList; offset 0 means none)
 * is a grid of cells, each naming a run of BKCollisionTriangle entries, three indices into the
 * model's vertex list (Vtx, ob at 0) and the flags. A triangle spanning cells is stored once per
 * cell, so equal entries are read once.
 *
 * The flags, as the player's queries test them:
 * - 0x400000 is in every one of the player's filters (baMarker_8028D694): Banjo never touches
 *   those triangles, so they are left out;
 * - 0x1E0000 marks a water surface (mapModel_getWaterSurfaceY), which the floor and wall queries
 *   always pass through: Banjo swims under it;
 * - 0x10000 is two-sided: the normal is turned to face the tested point, so its winding says
 *   nothing about which way it faces.
 *
 * A triangle faces along cross(v1 − v0, v2 − v0); Banjo stands on one whose unit normal's y is
 * at least 0.432 (func_8029350C snaps him to the floor only then), a ceiling faces as far down,
 * and anything steeper is a wall.
 */

export type Vec3 = readonly [number, number, number];

export type BkSurfaceKind = 'floor' | 'water' | 'wall' | 'ceiling';

export interface BkSurface {
    kind: BkSurfaceKind;
    corners: readonly [Vec3, Vec3, Vec3];
}

const PLAYER_PASSES = 0x400000;
const WATER = 0x1e0000;
const TWO_SIDED = 0x10000;
const FLOOR_NORMAL_Y = 0.432;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The kind of surface a triangle is, or null when it has no area or is water not facing up. */
export function surfaceKind(t: readonly [Vec3, Vec3, Vec3], flags: number): BkSurfaceKind | null {
    const [a, b, c] = t;
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (length === 0) return null;
    const up = (flags & TWO_SIDED) !== 0 ? Math.abs(ny / length) : ny / length;
    const water = (flags & WATER) !== 0;
    if (up >= FLOOR_NORMAL_Y) return water ? 'water' : 'floor';
    /* the player's wall and ceiling queries pass through water too: only its surface is drawn */
    if (water) return null;
    if (up <= -FLOOR_NORMAL_Y) return 'ceiling';
    return 'wall';
}

function inModel(bytes: Uint8Array, offset: number, length: number, what: string): number {
    if (offset < 0 || length < 0 || offset + length > bytes.length) throw new Error(`model: ${what} (${length} bytes at ${offset}) runs past the model`);
    return offset;
}

/** The corners of the box round a model's vertices, as its vertex list records them (vtxList_getBounds_s32, code_654C0.c). */
export function readModelBounds(bytes: Uint8Array): { min: Vec3; max: Vec3 } {
    const view = viewOf(bytes);
    inModel(bytes, 0, SIZES.BKModelBin, 'header');
    const vtx = inModel(bytes, view.getInt32(O['BKModelBin.vtx_list_offset']), SIZES.BKVertexList, 'vertex list');
    const corner = (at: number): Vec3 => [view.getInt16(at), view.getInt16(at + 2), view.getInt16(at + 4)];
    return { min: corner(vtx + O['BKVertexList.minCoord']), max: corner(vtx + O['BKVertexList.maxCoord']) };
}

/** A collision triangle in the model's own space, with its flags. */
export interface BkTriangle {
    corners: readonly [Vec3, Vec3, Vec3];
    flags: number;
}

/**
 * The surface a triangle is, if any. A two-sided wall is wound to lean back, never over: the game
 * turns its normal to whoever touches it, and from above it is seen (HEIGHTS-08).
 */
export function surfaceOf([a, b, c]: BkSurface['corners'], flags: number): BkSurface[] {
    const kind = surfaceKind([a, b, c], flags);
    if (!kind) return [];
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    return [{ kind, corners: kind === 'wall' && (flags & TWO_SIDED) !== 0 && up < 0 ? [a, c, b] : [a, b, c] }];
}

/** Every surface Banjo can touch in a model, or null when the model has no collision list. */
export function readModelCollision(bytes: Uint8Array): BkSurface[] | null {
    return readModelTriangles(bytes)?.flatMap(({ corners, flags }) => surfaceOf(corners, flags)) ?? null;
}

/** Every triangle Banjo can touch in a model, unplaced, or null when the model has no collision list. */
export function readModelTriangles(bytes: Uint8Array): BkTriangle[] | null {
    const view = viewOf(bytes);
    inModel(bytes, 0, SIZES.BKModelBin, 'header');
    const list = view.getInt32(O['BKModelBin.collision_list_offset']);
    if (list === 0) return null;
    const vtx = view.getInt32(O['BKModelBin.vtx_list_offset']);
    inModel(bytes, vtx, SIZES.BKVertexList, 'vertex list');
    const vertexCount = view.getInt16(vtx + O['BKVertexList.count']);
    const vertices = inModel(bytes, vtx + O['BKVertexList.vertices'], vertexCount * SIZES.Vtx, 'vertices');
    inModel(bytes, list, SIZES.BKCollisionList, 'collision list');
    const cells = view.getInt16(list + O['BKCollisionList.geo_count']);
    const entries = view.getInt16(list + O['BKCollisionList.tri_count']);
    const cellsAt = inModel(bytes, list + O['BKCollisionList.data'], cells * SIZES.BKCollisionGeometry, 'cells');
    const trianglesAt = inModel(bytes, cellsAt + cells * SIZES.BKCollisionGeometry, entries * SIZES.BKCollisionTriangle, 'triangles');
    for (let c = 0; c < cells; c++) {
        const cell = cellsAt + c * SIZES.BKCollisionGeometry;
        const first = view.getInt16(cell + O['BKCollisionGeometry.start_tri_index']);
        const count = view.getInt16(cell + O['BKCollisionGeometry.tri_count']);
        if (first < 0 || count < 0 || first + count > entries) throw new Error(`model: collision cell ${c} names triangles ${first}..${first + count} of ${entries}`);
    }
    const corner = (index: number): Vec3 => {
        if (index < 0 || index >= vertexCount) throw new Error(`model: vertex ${index} of ${vertexCount}`);
        const v = vertices + index * SIZES.Vtx + O['Vtx_t.ob'];
        return [view.getInt16(v), view.getInt16(v + 2), view.getInt16(v + 4)];
    };
    const seen = new Set<string>();
    const out: BkTriangle[] = [];
    for (let t = 0; t < entries; t++) {
        const at = trianglesAt + t * SIZES.BKCollisionTriangle;
        const key = Array.from(bytes.subarray(at, at + SIZES.BKCollisionTriangle)).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        const flags = view.getUint32(at + O['BKCollisionTriangle.flags']);
        if ((flags & PLAYER_PASSES) !== 0) continue;
        const index = at + O['BKCollisionTriangle.unk0'];
        out.push({ corners: [corner(view.getInt16(index)), corner(view.getInt16(index + 2)), corner(view.getInt16(index + 4))], flags });
    }
    return out;
}

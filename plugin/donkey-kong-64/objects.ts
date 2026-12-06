/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { FloorSurface, Vec3 } from './collision.js';

/*
 * The floors of the objects a Donkey Kong 64 map places, read as the game builds them (dk64
 * decompilation, CC0):
 *
 * - A map's setup (asset table 9, loaded by mapLoadLevel and handed to actorMapModelsSetup) starts
 *   with a count and that many ModelAssetEntry records (model.h; modelSlotsLoadMap): each places
 *   one model of asset table 4 at x, y, z, turned by rotX, rotY, rotZ degrees and scaled.
 * - A model (ModelAssetHeader, model.h) of kind RENDER_OBJ_MODEL keeps its collision at trisOff:
 *   a count, a box of six s16 (min x, y, z then max x, y, z; boundsTransformToAabb), then from
 *   +0x10 the count's ModelAssetTri records (declared in 36880_model_slot.c, lifted into the
 *   probe): three corners of s16 x, y, z, and the bone a triangle moves with, -1 for none.
 * - modelSlotBuildTriangleBuffer turns each into world space by scale, then rotX about x, rotY
 *   about y, rotZ about z, then the position: guScaleF, guRotateF, guTranslateF chained by
 *   guMtxCatF, whose conventions the N64 SDK documents (a right-handed turn in degrees, row
 *   vectors, chained left to right).
 * - collisionTestDynamicActorFloor, the kong's floor test for these models (through
 *   mapTestModelFloor), skips a triangle whose plane has no footprint and stands on one only when
 *   it is wound to face up (collisionCheckTriangleWindingF32). It tests only models of kind
 *   RENDER_OBJ_MODEL: quads (sprites, collectables) have no floor.
 *
 * A triangle with a bone follows the model's animation, posed each frame from its animation data
 * (modelBuildBoneChainMatrix): it is left out (README, Known Gaps). What the game decides at run
 * time is not followed: every placement is drawn, whatever map-object flags, the skip list, a
 * script's floor switch or a kong's size mask make of it.
 */

export interface Placement {
    modelType: number;
    /** the id the map's flag tables know it by (gMapObjectFlags, the grid nodes' save bits) */
    mapObjectId: number;
    position: Vec3;
    /** degrees about x, y and z, applied in that order */
    rotation: Vec3;
    scale: number;
}

export interface ModelCollision {
    /** triangles in the model's own space, the ones that move with no bone */
    still: Array<readonly [Vec3, Vec3, Vec3]>;
}

/* the header fields read, up to trisOff */
const HEADER_BYTES = O['ModelAssetHeader.trisOff'] + 4;
const TRIS_HEADER_BYTES = 0x10;
const BOX_AT = 4;
const NO_BONE = -1;
const DEGREES = Math.PI / 180;
/* collisionTestDynamicActorFloor's test of the plane's y term (ny × 2000 within ±0.01) */
const FLAT_LIMIT = 0.01 / 2000;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The models a map's setup places, in its order; none when the map has no setup. */
export function readPlacements(setup: Uint8Array | null): Placement[] {
    if (!setup) return [];
    if (setup.length < 4) throw new Error(`a setup of ${setup.length} bytes is too short for its count`);
    const view = viewOf(setup);
    const count = view.getInt32(0);
    /* the count word of the next list must follow the records too (modelSlotsLoadMap reads it) */
    if (count < 0 || 4 + count * SIZES.ModelAssetEntry + 4 > setup.length) throw new Error(`a setup of ${setup.length} bytes can't hold ${count} placed models`);
    return Array.from({ length: count }, (_, i) => {
        const at = 4 + i * SIZES.ModelAssetEntry;
        const f32 = (field: Extract<keyof typeof O, `ModelAssetEntry.${string}`>) => view.getFloat32(at + O[field]);
        const placement: Placement = {
            modelType: view.getInt16(at + O['ModelAssetEntry.modelType']),
            mapObjectId: view.getInt16(at + O['ModelAssetEntry.mapObjectId']),
            position: [f32('ModelAssetEntry.x'), f32('ModelAssetEntry.y'), f32('ModelAssetEntry.z')],
            rotation: [f32('ModelAssetEntry.rotX'), f32('ModelAssetEntry.rotY'), f32('ModelAssetEntry.rotZ')],
            scale: f32('ModelAssetEntry.scale'),
        };
        if (![...placement.position, ...placement.rotation, placement.scale].every(Number.isFinite)) throw new Error(`placed model ${i} has a value that isn't a number`);
        return placement;
    });
}

/** A model's still collision triangles, or null for a model the floor test never reads (a quad). */
export function readModelCollision(model: Uint8Array, what: string): ModelCollision | null {
    if (model.length < HEADER_BYTES) throw new Error(`${what}: ${model.length} bytes is too short for a model`);
    const view = viewOf(model);
    const kind = view.getUint8(O['ModelAssetHeader.modelKind']);
    if (kind === C.RENDER_OBJ_QUAD) return null;
    if (kind !== C.RENDER_OBJ_MODEL) throw new Error(`${what}: model kind ${kind}, neither a model nor a quad`);
    const at = view.getInt32(O['ModelAssetHeader.trisOff']);
    if (at < 0 || at + TRIS_HEADER_BYTES > model.length) throw new Error(`${what}: its triangles start at ${at}, outside the model`);
    const count = view.getInt32(at);
    if (count < 0 || at + TRIS_HEADER_BYTES + count * SIZES.ModelAssetTri > model.length) throw new Error(`${what}: ${count} triangles run past the model`);
    const boxAt = (i: number) => view.getInt16(at + BOX_AT + i * 2);
    const [min, max]: [Vec3, Vec3] = [[boxAt(0), boxAt(1), boxAt(2)], [boxAt(3), boxAt(4), boxAt(5)]];
    const outside = (v: Vec3) => v[0] < min[0] || v[1] < min[1] || v[2] < min[2] || v[0] > max[0] || v[1] > max[1] || v[2] > max[2];
    const still: Array<readonly [Vec3, Vec3, Vec3]> = [];
    for (let i = 0; i < count; i++) {
        const t = at + TRIS_HEADER_BYTES + i * SIZES.ModelAssetTri;
        if (view.getInt8(t + O['ModelAssetTri.bone']) !== NO_BONE) continue;
        const corner = (c: number): Vec3 => {
            const v = (axis: number) => view.getInt16(t + O['ModelAssetTri.v'] + (c * 3 + axis) * 2);
            return [v(0), v(1), v(2)];
        };
        const corners = [corner(0), corner(1), corner(2)] as const;
        /*
         * Stricter than the game, whose floor test first checks the point against the box moved
         * into the world (collisionCheckBoundingBoxXZ), so a corner outside it would be cut off;
         * the census finds every still corner inside.
         */
        if (corners.some(outside)) throw new Error(`${what}: triangle ${i} has a corner outside its box`);
        still.push(corners);
    }
    return { still };
}

/** Moves a model-space point into the world as the placement does: scale, rotate about x, y then z, translate. */
export function placer(p: Placement): (v: Vec3) => Vec3 {
    /* each turn right-handed, applied in the order guMtxCatF chains them */
    const [rx, ry, rz] = p.rotation;
    const [sx, sy, sz] = [Math.sin(rx * DEGREES), Math.sin(ry * DEGREES), Math.sin(rz * DEGREES)];
    const [cx, cy, cz] = [Math.cos(rx * DEGREES), Math.cos(ry * DEGREES), Math.cos(rz * DEGREES)];
    const [px, py, pz] = p.position;
    return ([x0, y0, z0]) => {
        const [x, y, z] = [x0 * p.scale, y0 * p.scale, z0 * p.scale];
        const [y1, z1] = [y * cx - z * sx, y * sx + z * cx];
        const [x2, z2] = [x * cy + z1 * sy, z1 * cy - x * sy];
        const [x3, y3] = [x2 * cz - y1 * sz, x2 * sz + y1 * cz];
        return [x3 + px, y3 + py, z2 + pz];
    };
}

/**
 * Whether the floor test stands on a world-space model triangle: one with a footprint (its plane's
 * y term past ±FLAT_LIMIT), wound to face up. The winding test's cross product
 * (collisionCheckTriangleWindingF32, face up at 0 or less) is that y term negated, so together they
 * ask for a y term past +FLAT_LIMIT.
 */
export function isObjectFloor([a, b, c]: readonly [Vec3, Vec3, Vec3]): boolean {
    const ny = (a[2] - b[2]) * (a[0] - c[0]) - (a[0] - b[0]) * (a[2] - c[2]);
    return ny > FLAT_LIMIT;
}

/** The floors of every placed model, in world units. `modelOf` gives a model's collision by type. */
export function objectFloors(placements: readonly Placement[], modelOf: (modelType: number) => ModelCollision | null): FloorSurface[] {
    return placements.flatMap(p => {
        const model = modelOf(p.modelType);
        if (!model) return [];
        const place = placer(p);
        return model.still.flatMap(t => {
            const corners = [place(t[0]), place(t[1]), place(t[2])] as const;
            return isObjectFloor(corners) ? [{ kind: 'floor' as const, corners }] : [];
        });
    });
}

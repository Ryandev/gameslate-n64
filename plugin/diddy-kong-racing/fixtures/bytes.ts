import { OFFSETS as O, SIZES } from '../addresses.js';
import type { DkrLevel } from '../level.js';
import type { Vec3 } from '../level-model.js';
import type { LevelThings } from '../level-things.js';
import { DKR_PLACES, type DkrPlace } from '../tracks.js';

/* Hand-made bytes for tests: nothing here is read from a ROM. */

export const concat = (parts: readonly Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
};

/** An object map: the byte count, twelve zero bytes, then entries (id, size byte, x, y, z, …). */
export function objectMapBytes(entries: ReadonlyArray<{ id: number; length?: number; xyz: Vec3; extra?: number[] }>): Uint8Array {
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

export interface ObjectBatchSpec {
    flags?: number;
    /** the batch's first vertex */
    vertexBase?: number;
    /** [triangle flags, v0, v1, v2], indices from the batch's first vertex */
    tris: Array<[number, number, number, number]>;
}

/** An unpacked ObjectModel: header, vertices, triangles, then the batches and the end batch. */
export function objectModelBytes(vertices: readonly Vec3[], batches: readonly ObjectBatchSpec[]): Uint8Array {
    const M = 'struct ObjectModel';
    const B = 'struct TriangleBatchInfo';
    const verts = SIZES[M];
    const tris = verts + vertices.length * SIZES['struct Vertex'];
    const triCount = batches.reduce((n, b) => n + b.tris.length, 0);
    const batchAt = tris + triCount * SIZES['struct Triangle'];
    const out = new Uint8Array(batchAt + (batches.length + 1) * SIZES[B]);
    const v = new DataView(out.buffer);
    v.setUint32(O[`${M}.vertices`], verts);
    v.setUint32(O[`${M}.triangles`], tris);
    v.setUint32(O[`${M}.batches`], batchAt);
    v.setInt16(O[`${M}.numberOfVertices`], vertices.length);
    v.setInt16(O[`${M}.numberOfTriangles`], triCount);
    v.setInt16(O[`${M}.numberOfBatches`], batches.length);
    vertices.forEach(([x, y, z], i) => {
        const at = verts + i * SIZES['struct Vertex'];
        v.setInt16(at + O['struct Vertex.x'], x);
        v.setInt16(at + O['struct Vertex.y'], y);
        v.setInt16(at + O['struct Vertex.z'], z);
    });
    let face = 0;
    batches.forEach((b, i) => {
        const at = batchAt + i * SIZES[B];
        v.setInt16(at + O[`${B}.verticesOffset`], b.vertexBase ?? 0);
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

/** A 100-unit square pad at height 0 around the origin, facing up (two floor triangles). */
export const PAD: Vec3[] = [
    [-50, 0, -50],
    [-50, 0, 50],
    [50, 0, -50],
    [50, 0, 50],
];
export const PAD_TRIS: Array<[number, number, number, number]> = [
    [0, 0, 1, 2],
    [0, 1, 3, 2],
];

export const NO_THINGS: LevelThings = { keys: [], silverCoins: [], silverCoinsTwo: [], bananas: [], exits: [], teleports: [], trophyCabinets: [], taj: [] };
export const EMPTY_LEVEL: DkrLevel = { surfaces: [], objects: [], starts: [], balloons: [], tajBalloons: [], things: NO_THINGS };

export function placeOf(slug: string): DkrPlace {
    const place = DKR_PLACES.find(p => p.slug === slug);
    if (!place) throw new Error(`no place ${slug}`);
    return place;
}

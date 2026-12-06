import zlib from 'node:zlib';
import { SIZES } from './addresses.js';
import type { Vec3 } from './collision.js';
import type { RomRead } from './rom-table.js';

/* Hand-made ROM bytes for the tests: tables, rzips, display lists and models. */

export const concat = (parts: readonly Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
};

export const u32s = (...ws: number[]) => {
    const out = new Uint8Array(ws.length * 4);
    ws.forEach((w, i) => new DataView(out.buffer).setUint32(i * 4, w >>> 0));
    return out;
};

export const readOf =
    (bytes: Uint8Array): RomRead =>
    (offset, length) => {
        if (offset < 0 || offset + length > bytes.length) throw new Error(`past the ROM: ${length} at ${offset}`);
        return bytes.subarray(offset, offset + length);
    };

/** An rzip as the game stores it: the unpacked size (BE), then raw DEFLATE. */
export const rzip = (bytes: Uint8Array, size = bytes.length) => concat([u32s(size), new Uint8Array(zlib.deflateRawSync(bytes))]);

/* display list commands, encoded by hand (collision.ts names each field) */
export const vtx = (first: number, count: number, vertex: number) => u32s((0x01 << 24) | (count << 12) | ((first + count) * 2), 0x01000000 | (vertex * SIZES.Vtx));
export const tri1 = (a: number, b: number, c: number) => u32s((0x05 << 24) | (a * 2) << 16 | (b * 2) << 8 | (c * 2), 0);
export const tri2 = (a: number, b: number, c: number, d: number, e: number, f: number) =>
    u32s((0x06 << 24) | ((a * 2) << 16) | ((b * 2) << 8) | (c * 2), ((d * 2) << 16) | ((e * 2) << 8) | (f * 2));
export const ENDDL = u32s(0xdf000000, 0);
export const OTHER = u32s(0xe7000000, 0);

/** A ModelAsset: the 0x28-byte header, the vertices, the display list, then (for a mesh) the materials after their two-word header. */
export function modelBytes(vertices: readonly Vec3[], dl: readonly Uint8Array[], materials: readonly number[] | null = null): Uint8Array {
    return assetBytes(vertices, dl, materials ? u32s(0x3a000000, 5, ...materials) : null);
}

/** An object's ModelAsset: as modelBytes, its materials one word per triangle from the first. */
export function objectModelBytes(vertices: readonly Vec3[], dl: readonly Uint8Array[], materials: readonly number[] | null = null): Uint8Array {
    return assetBytes(vertices, dl, materials ? u32s(...materials) : null);
}

function assetBytes(vertices: readonly Vec3[], dl: readonly Uint8Array[], mats: Uint8Array | null): Uint8Array {
    const head = new Uint8Array(0x28);
    const verts = new Uint8Array(vertices.length * SIZES.Vtx);
    vertices.forEach(([x, y, z], i) => {
        const v = new DataView(verts.buffer);
        v.setInt16(i * SIZES.Vtx, x);
        v.setInt16(i * SIZES.Vtx + 2, y);
        v.setInt16(i * SIZES.Vtx + 4, z);
    });
    const list = concat(dl);
    const dlAt = head.length + verts.length;
    const hv = new DataView(head.buffer);
    hv.setInt32(0, dlAt);
    if (mats) hv.setInt32(0x10, dlAt + list.length);
    return concat([head, verts, list, mats ?? new Uint8Array()]);
}

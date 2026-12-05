/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { inflateRaw } from '../inflate.js';

/*
 * Donkey Kong 64's assets, as the game finds them (src/global/6AD90_collision.c in the dk64
 * decompilation, CC0): the asset segment (seg11, ROM 0x101C50-0x188AF20 in the US build's
 * undefined_syms.us.txt) starts with 32 words, each table's start from the segment's start
 * (assetInitTables reads 0x80 bytes). A table is a list of words, one per asset, running up to
 * where its first asset starts (assetEnsureTableLoaded); asset i runs from word i to word i + 1
 * with bit 31 masked off (assetResolveRomRange). A word with bit 31 set is a redirect: the s16 at
 * its masked offset names the asset whose data it shares. An empty range is no asset (assetLoad
 * returns NULL).
 *
 * Compressed assets are gzip streams with an optional byte before the 1F 8B magic, then the
 * member header of RFC 1952, then raw DEFLATE. Their unpacked size comes from elsewhere (a table
 * of sizes, or a map's header), and is checked.
 */

export interface AssetSegment {
    start: number;
    end: number;
}

export const US_ASSETS: AssetSegment = { start: 0x101c50, end: 0x188af20 };

const TABLE_COUNT = 32;
const REDIRECT = 0x80000000;
/* no chain of redirects in the US ROM is longer than one; a longer one is a loop or a misread */
const MAX_REDIRECTS = 4;

const GZIP_MAGIC = 0x1f8b;
const DEFLATED = 8;
/* RFC 1952's header flags, whose fields follow the fixed bytes in this order; 0x02 is a 2-byte field (FHCRC) */
const CONTINUATION = 0x02;
const EXTRA_FIELD = 0x04;
const ORIG_NAME = 0x08;
const COMMENT = 0x10;
const KNOWN_FLAGS = CONTINUATION | EXTRA_FIELD | ORIG_NAME | COMMENT;
/* magic, method, flags, then a time stamp, extra flags and OS type */
const GZIP_FIXED_BYTES = 10;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** An asset's stored bytes, by table and index, following redirects; null for an empty entry. */
export type AssetReader = (table: number, index: number) => Uint8Array | null;

/** The ROM's asset tables. Each is read as it is first asked for, and checked. */
export function assetReader(rom: Uint8Array, segment: AssetSegment): AssetReader {
    if (segment.end > rom.length) throw new Error(`the asset segment ends at 0x${segment.end.toString(16)}, past the ROM (${rom.length} bytes)`);
    const view = viewOf(rom);
    const size = segment.end - segment.start;
    const tables = new Map<number, number[]>();
    const entriesOf = (table: number): number[] => {
        const known = tables.get(table);
        if (known) return known;
        if (!Number.isInteger(table) || table < 0 || table >= TABLE_COUNT) throw new Error(`no asset table ${table}`);
        const start = view.getUint32(segment.start + table * 4);
        if (start + 4 > size) throw new Error(`asset table ${table} starts past the asset segment`);
        const first = view.getUint32(segment.start + start) & ~REDIRECT;
        const count = (first - start) / 4;
        if (!Number.isInteger(count) || count < 2 || first > size) throw new Error(`asset table ${table} isn't a list of words before its first asset`);
        const entries = Array.from({ length: count }, (_, i) => view.getUint32(segment.start + start + i * 4));
        tables.set(table, entries);
        return entries;
    };
    const read = (table: number, index: number, hops: number): Uint8Array | null => {
        const entries = entriesOf(table);
        const word = entries[index];
        const next = entries[index + 1];
        if (!Number.isInteger(index) || index < 0 || word === undefined || next === undefined) {
            throw new Error(`no asset ${index} in table ${table} (it has ${entries.length - 1})`);
        }
        const start = (word & ~REDIRECT) >>> 0;
        if ((word & REDIRECT) !== 0) {
            if (hops >= MAX_REDIRECTS) throw new Error(`asset ${index} in table ${table} redirects more than ${MAX_REDIRECTS} times`);
            if (start + 2 > size) throw new Error(`asset ${index} in table ${table} redirects from past the asset segment`);
            return read(table, view.getInt16(segment.start + start), hops + 1);
        }
        const end = (next & ~REDIRECT) >>> 0;
        if (end < start || end > size) throw new Error(`asset ${index} in table ${table} runs from 0x${start.toString(16)} to 0x${end.toString(16)}`);
        return end === start ? null : rom.subarray(segment.start + start, segment.start + end);
    };
    return (table, index) => read(table, index, 0);
}

/** A gzip-compressed asset, unpacked; it must unpack to exactly `size` bytes. */
export function gunzipAsset(bytes: Uint8Array, size: number, what: string): Uint8Array {
    /* gunzip steps over one byte before the magic when there is one */
    const at = bytes[0] === GZIP_MAGIC >> 8 ? 0 : 1;
    if (bytes.length < at + GZIP_FIXED_BYTES) throw new Error(`${what} is too short to be gzipped`);
    const view = viewOf(bytes);
    if (view.getUint16(at) !== GZIP_MAGIC) throw new Error(`${what} doesn't start with the gzip magic`);
    if (bytes[at + 2] !== DEFLATED) throw new Error(`${what} isn't deflated`);
    const flags = view.getUint8(at + 3);
    if ((flags & ~KNOWN_FLAGS) !== 0) throw new Error(`${what} has gzip flags 0x${flags.toString(16)}, past the ones gunzip reads`);
    let p = at + GZIP_FIXED_BYTES;
    if (flags & CONTINUATION) p += 2;
    if (flags & EXTRA_FIELD) p += 2 + view.getUint16(p, true);
    const skipString = () => {
        while (p < bytes.length && bytes[p] !== 0) p++;
        p++;
    };
    if (flags & ORIG_NAME) skipString();
    if (flags & COMMENT) skipString();
    if (p > bytes.length) throw new Error(`${what}'s gzip header runs past its end`);
    const out = inflateRaw(bytes.subarray(p));
    if (out.length !== size) throw new Error(`${what} unpacks to ${out.length} bytes, not ${size}`);
    return out;
}

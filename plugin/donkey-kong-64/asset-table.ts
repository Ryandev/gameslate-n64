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
 * Compressed assets are single gzip members (RFC 1952), read from the RFC alone. Their unpacked
 * size comes from elsewhere (a table of sizes, or a map's header), and is checked.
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

/* RFC 1952 section 2.3: ID1 ID2 CM FLG, MTIME (4), XFL, OS */
const GZIP_ID1 = 0x1f;
const GZIP_ID2 = 0x8b;
const GZIP_FIXED_BYTES = 10;
const CM_DEFLATE = 8;
const FTEXT = 0x01;
const FHCRC = 0x02;
const FEXTRA = 0x04;
const FNAME = 0x08;
const FCOMMENT = 0x10;
/* a census of the US ROM's 8,409 compressed streams found FLG 0 or FNAME only; anything else is a
 * stream never seen, so it's refused rather than guessed at (FTEXT, FHCRC, FEXTRA, FCOMMENT and
 * the reserved bits 0xE0) */
const UNSEEN_FLAGS = FTEXT | FHCRC | FEXTRA | FCOMMENT | 0xe0;

/** Where a gzip member's deflate data starts, after its header. */
function gzipDataStart(bytes: Uint8Array, what: string): number {
    if (bytes.length < GZIP_FIXED_BYTES) throw new Error(`${what} is ${bytes.length} bytes, shorter than a gzip header`);
    if (bytes[0] !== GZIP_ID1 || bytes[1] !== GZIP_ID2) throw new Error(`${what} doesn't start with the gzip magic`);
    if (bytes[2] !== CM_DEFLATE) throw new Error(`${what} isn't deflated (gzip CM ${bytes[2]})`);
    const flags = bytes[3] ?? 0;
    if ((flags & UNSEEN_FLAGS) !== 0) throw new Error(`${what} has gzip flags 0x${flags.toString(16)}; only FNAME is known`);
    if ((flags & FNAME) === 0) return GZIP_FIXED_BYTES;
    const nameEnd = bytes.indexOf(0, GZIP_FIXED_BYTES);
    if (nameEnd < 0) throw new Error(`${what}'s gzip name runs past its end`);
    return nameEnd + 1;
}

/** One stored asset, a gzip member, unpacked to the size the game expects of it. */
export function gunzipAsset(bytes: Uint8Array, size: number, what: string): Uint8Array {
    const out = inflateRaw(bytes.subarray(gzipDataStart(bytes, what)));
    if (out.length !== size) throw new Error(`${what} unpacks to ${out.length} bytes, not ${size}`);
    return out;
}

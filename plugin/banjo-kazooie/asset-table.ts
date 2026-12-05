/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { inflateRaw } from '../inflate.js';
import { OFFSETS as O, SIZES } from './addresses.js';

/*
 * Banjo-Kazooie's assets, as assetcache_get finds them (code_B3A80.c): the assets segment starts
 * with an AssetROMHead (a u32 count), then `count` AssetFileMeta entries (a u32 offset and the
 * compFlag), then the data the offsets count from. Asset i runs from entry i to entry i + 1, so
 * the last entry only ends the one before it. A compressed asset (compFlag bit 0) is a 6-byte
 * header, 0x11 0x72 and the unpacked size as a big-endian u32 (rarezip_get_uncompressed_size,
 * COMP_HEADER_SIZE in code_660.c), then raw DEFLATE.
 *
 * The segment is placed by the linker script, which no symbol names: the US 1.0 build's map
 * (build/us.v10/banjo.us.v10.map) has `.assets 0x80009800 0xd7e830 load address 0x00005e90`.
 * What is read is checked (offsets that never go down, data inside the segment, only the one
 * flag bit, the compression magic and size) so another ROM fails loud.
 */

export interface AssetSegment {
    /** ROM offset of the AssetROMHead */
    start: number;
    size: number;
}

export const US_ASSETS: AssetSegment = { start: 0x5e90, size: 0xd7e830 };

const COMPRESSED = 0x1;
const ZIP_MAGIC = 0x1172;
const ZIP_HEADER_BYTES = 6;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The ROM's assets, by asset id, unpacked. */
export function assetReader(rom: Uint8Array, segment: AssetSegment): (id: number) => Uint8Array {
    const view = viewOf(rom);
    const end = segment.start + segment.size;
    if (end > rom.length) throw new Error(`the assets segment ends at ${end}, past the ROM (${rom.length} bytes)`);
    const count = view.getUint32(segment.start + O['AssetROMHead.count']);
    if (count < 2) throw new Error(`an asset table of ${count} entries: the assets segment isn't where it should be`);
    const metaAt = (i: number) => segment.start + SIZES.AssetROMHead + i * SIZES.AssetFileMeta;
    const data = metaAt(count);
    if (data > end) throw new Error(`an asset table of ${count} entries runs past the assets segment`);
    const offsets: number[] = [];
    const compressed: boolean[] = [];
    for (let i = 0; i < count; i++) {
        const offset = view.getUint32(metaAt(i) + O['AssetFileMeta.offset']);
        const flags = view.getUint16(metaAt(i) + O['AssetFileMeta.compFlag']);
        const last = offsets.at(-1);
        if (last !== undefined && offset < last) throw new Error(`asset ${i} starts at ${offset}, before asset ${i - 1}`);
        if ((flags & ~COMPRESSED) !== 0) throw new Error(`asset ${i} has flags ${flags}: only compression is known`);
        offsets.push(offset);
        compressed.push((flags & COMPRESSED) !== 0);
    }
    const dataEnd = offsets.at(-1);
    if (dataEnd === undefined) throw new Error('the asset table has no entries');
    if (data + dataEnd > end) throw new Error('the assets run past their segment');
    return id => {
        const start = offsets[id];
        const next = offsets[id + 1];
        if (!Number.isInteger(id) || id < 0 || start === undefined || next === undefined) throw new Error(`no asset ${id} (the table has ${count - 1})`);
        if (next === start) throw new Error(`asset ${id} is empty`);
        const bytes = rom.subarray(data + start, data + next);
        return compressed[id] ? unzipAsset(bytes, `asset ${id}`) : bytes;
    };
}

/** A compressed asset, unpacked; its header's size must match what it unpacks to. */
export function unzipAsset(bytes: Uint8Array, what: string): Uint8Array {
    if (bytes.length < ZIP_HEADER_BYTES) throw new Error(`${what} is too short to be compressed`);
    const view = viewOf(bytes);
    if (view.getUint16(0) !== ZIP_MAGIC) throw new Error(`${what} doesn't start with the compression magic`);
    const size = view.getUint32(2);
    const out = inflateRaw(bytes.subarray(ZIP_HEADER_BYTES));
    if (out.length !== size) throw new Error(`${what} unpacks to ${out.length} bytes, its header says ${size}`);
    return out;
}

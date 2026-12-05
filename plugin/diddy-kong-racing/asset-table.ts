/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors) */
import { inflateRaw } from '../inflate.js';
import { CONSTANTS as C } from './addresses.js';

/*
 * Diddy Kong Racing's assets, as the game finds them in the ROM (asset_loading.c, gzip.c):
 *
 * - The asset lookup table (__ASSETS_LUT_START, a linker symbol) is a u32 count, then count + 1
 *   offsets; section i runs from offsets[i] to offsets[i + 1], counted from the table's end
 *   (asset_table_load adds __ASSETS_LUT_END). The count is the highest section index the game
 *   accepts, ASSET_SECTIONS_COUNT.
 * - A "table" section (ASSET_LEVEL_MODELS_TABLE, …) is s32 offsets into its data section, ended
 *   by -1; item i runs from entry i to entry i + 1, so the last entry before -1 only ends the
 *   last item (load_level_game counts gNumberOfLevelHeaders that way, game.c).
 * - A compressed item (rzipUncompress) is a 5-byte header, the unpacked size as a little-endian
 *   u32 then one more byte, followed by raw DEFLATE.
 *
 * The table sits at a linker-script address no symbol file names, so it is found by its shape:
 * exactly one place in the ROM must hold the count, a first offset of 0, offsets that never go
 * down, and sections that end past the table but inside the ROM. Another ROM fails loud rather
 * than reading the wrong bytes.
 */

const WORD = 4;
const TABLE_END = -1;
const ZIP_HEADER_BYTES = 5;

export interface AssetTable {
    rom: Uint8Array;
    /** where the offsets count from: __ASSETS_LUT_END */
    base: number;
    /** count + 1 section offsets */
    offsets: readonly number[];
}

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/* the table's offsets when one starts at `at`, else null */
function tableAt(view: DataView, at: number, count: number): number[] | null {
    const end = at + (count + 2) * WORD;
    if (end > view.byteLength || view.getUint32(at + WORD) !== 0) return null;
    const offsets: number[] = [];
    for (let i = 0; i <= count; i++) {
        const offset = view.getUint32(at + (i + 1) * WORD);
        const last = offsets.at(-1);
        if (last !== undefined && offset < last) return null;
        offsets.push(offset);
    }
    /* a run of zeros after a stray count word would pass as a table of empty sections */
    const lastOffset = offsets.at(-1) ?? 0;
    return lastOffset > 0 && end + lastOffset <= view.byteLength ? offsets : null;
}

/** The ROM's asset lookup table. */
export function findAssetTable(rom: Uint8Array): AssetTable {
    const view = viewOf(rom);
    const count = C.ASSET_SECTIONS_COUNT;
    const hits: Array<{ at: number; offsets: number[] }> = [];
    for (let at = 0; at + WORD <= rom.length; at += WORD) {
        if (view.getUint32(at) !== count) continue;
        const offsets = tableAt(view, at, count);
        if (offsets) hits.push({ at, offsets });
    }
    const [hit, ...more] = hits;
    if (!hit) throw new Error('no Diddy Kong Racing asset table in this ROM');
    if (more.length > 0) throw new Error(`${hits.length} places in the ROM look like the asset table`);
    return { rom, base: hit.at + (count + 2) * WORD, offsets: hit.offsets };
}

/** One asset section's bytes. */
export function assetSection(table: AssetTable, index: number): Uint8Array {
    const start = table.offsets[index];
    const end = table.offsets[index + 1];
    if (start === undefined || end === undefined) throw new Error(`no asset section ${index}`);
    return table.rom.subarray(table.base + start, table.base + end);
}

/** A table section's offsets, up to (not including) its -1. */
export function offsetTable(section: Uint8Array): number[] {
    const view = viewOf(section);
    const offsets: number[] = [];
    for (let at = 0; at + WORD <= section.length; at += WORD) {
        const offset = view.getInt32(at);
        if (offset === TABLE_END) {
            if (offsets.length === 0) throw new Error('an asset table with no entries');
            return offsets;
        }
        const last = offsets.at(-1);
        if (offset < 0 || (last !== undefined && offset < last)) throw new Error(`asset table entry ${offsets.length} is ${offset}, before the one it follows`);
        offsets.push(offset);
    }
    throw new Error('an asset table without its -1 end');
}

/** Item `index` of a data section, by its table's offsets. */
export function tableItem(data: Uint8Array, offsets: readonly number[], index: number, what: string): Uint8Array {
    const start = offsets[index];
    const end = offsets[index + 1];
    if (!Number.isInteger(index) || index < 0 || start === undefined || end === undefined) throw new Error(`no ${what} ${index} (the table has ${offsets.length - 1})`);
    if (end > data.length) throw new Error(`${what} ${index} runs past its section`);
    return data.subarray(start, end);
}

/** A compressed item, unpacked; its header's size must match what it unpacks to. */
export function unzipAsset(bytes: Uint8Array, what: string): Uint8Array {
    if (bytes.length < ZIP_HEADER_BYTES) throw new Error(`${what} is too short to be compressed`);
    const size = viewOf(bytes).getUint32(0, true);
    const out = inflateRaw(bytes.subarray(ZIP_HEADER_BYTES));
    if (out.length !== size) throw new Error(`${what} unpacks to ${out.length} bytes, its header says ${size}`);
    return out;
}

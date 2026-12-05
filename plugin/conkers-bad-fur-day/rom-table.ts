/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { inflateRaw } from '../inflate.js';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';

/*
 * Conker's asset table tree, as rom_loadPath reads it (game/Rom/RomTable/romtable.c,
 * include/conker/rom.h): a table is an array of RomTableEntry, each an offset from the table's own
 * start and an info word whose bits 0-27 are the size and bits 28-30 the packing (0 stored,
 * 1 rzip). A path follows one index per level from the root table; an entry of size 0 on the way
 * means the data is missing, and rom_loadPath returns NULL. A table's first offset over the entry
 * size is its entry count.
 *
 * An rzip is a big-endian unpacked size (bit 31 masked off) and a raw DEFLATE stream
 * (boot_decompress). The game's loaders here (rom_loadAlloc) don't check the unpacked size, and
 * rom_findPath doesn't bound an index: both checks are this reader's own, so a misread fails loud.
 *
 * The root's place in the US ROM is a linker symbol, assets_offsets_table_ROM_START =
 * compressed_ROM_START + 0x90E170 (undefined_syms.us.txt), at 0xAB1950: checked by its first
 * entry, which must give the banks of the US `enum RomBank` (include/rombank.h), 0x00 to 0x1D.
 */

export const US_ROOT_TABLE = 0xab1950;
export const US_BANK_COUNT = C.ROM_BANK_1D + 1;

const SIZE_MASK = 0x0fffffff;
const PACKING_SHIFT = 28;
const PACKING_MASK = 0x7;
const STORED = 0;
const RZIP = 1;
const RZIP_SIZE_MASK = 0x7fffffff;
const RZIP_HEADER_BYTES = 4;
/* rom_relocateTable with a count of 0: the table ends at the entry with bit 31 of its info set */
const LAST_ENTRY = 0x80000000;

/** Big-endian bytes of the ROM, `length` from `offset`; throws past its end. */
export type RomRead = (offset: number, length: number) => Uint8Array;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

interface Entry {
    offset: number;
    info: number;
}

function entryOf(read: RomRead, tableAt: number, index: number): Entry {
    const v = viewOf(read(tableAt + index * SIZES.RomTableEntry, SIZES.RomTableEntry));
    return { offset: v.getInt32(O['RomTableEntry.offset']), info: v.getUint32(O['RomTableEntry.info']) };
}

/** The data an entry's info names at `at`, unpacked. */
export function unpackEntry(read: RomRead, at: number, info: number): Uint8Array {
    const size = info & SIZE_MASK;
    const packing = (info >>> PACKING_SHIFT) & PACKING_MASK;
    const stored = read(at, size);
    if (packing === STORED) return stored;
    if (packing !== RZIP) throw new Error(`asset at 0x${at.toString(16)}: packing ${packing} is neither stored nor rzip`);
    if (size < RZIP_HEADER_BYTES) throw new Error(`asset at 0x${at.toString(16)}: an rzip of ${size} bytes has no size word`);
    const unpackedSize = viewOf(stored).getUint32(0) & RZIP_SIZE_MASK;
    const unpacked = inflateRaw(stored.subarray(RZIP_HEADER_BYTES));
    if (unpacked.length !== unpackedSize) throw new Error(`asset at 0x${at.toString(16)}: unpacked ${unpacked.length} bytes, its header says ${unpackedSize}`);
    return unpacked;
}

export interface AssetTree {
    /** the data rom_loadPath gives for a path, unpacked, or null when an entry on the way has size 0 (the game gets NULL too) */
    file: (...path: number[]) => Uint8Array | null;
    /** whether a path reaches data, unpacking nothing */
    has: (...path: number[]) => boolean;
}

/** A reader of the asset tree, its root checked by the bank count. */
export function assetTree(read: RomRead, root = US_ROOT_TABLE, bankCount = US_BANK_COUNT): AssetTree {
    const banks = entryOf(read, root, 0).offset / SIZES.RomTableEntry;
    if (banks !== bankCount) throw new Error(`no asset table at 0x${root.toString(16)}: its first entry gives ${banks} banks, not ${bankCount}`);
    /* where a path's data starts and its info, or null when it's missing */
    const find = (path: readonly number[]): Entry | null => {
        let at = root;
        let info = 0;
        for (const index of path) {
            const count = entryOf(read, at, 0).offset / SIZES.RomTableEntry;
            if (!Number.isInteger(count) || count < 1) throw new Error(`table at 0x${at.toString(16)}: its first offset gives ${count} entries`);
            if (index < 0 || index >= count) throw new Error(`table at 0x${at.toString(16)} has ${count} entries, not ${index + 1}`);
            const entry = entryOf(read, at, index);
            info = entry.info;
            if ((info & SIZE_MASK) === 0) return null;
            at += entry.offset;
        }
        return { offset: at, info };
    };
    return {
        file: (...path) => {
            const found = find(path);
            return found ? unpackEntry(read, found.offset, found.info) : null;
        },
        has: (...path) => find(path) !== null,
    };
}

/**
 * A file that is itself a table (rom_loadPathTable with a count of 0): each entry's bytes,
 * offsets from the file's start, null for a missing one, up to the entry marked last.
 */
export function fileEntries(file: Uint8Array): (Uint8Array | null)[] {
    const v = viewOf(file);
    const out: (Uint8Array | null)[] = [];
    for (let i = 0; ; i++) {
        const at = i * SIZES.RomTableEntry;
        if (at + SIZES.RomTableEntry > file.length) throw new Error(`file table: no last entry in ${file.length} bytes`);
        const offset = v.getInt32(at + O['RomTableEntry.offset']);
        const info = v.getUint32(at + O['RomTableEntry.info']);
        const size = info & SIZE_MASK;
        if (offset === -1 || size === 0) out.push(null);
        else if (offset < 0 || offset + size > file.length) throw new Error(`file table: entry ${i} (${size} bytes at ${offset}) runs past the file's ${file.length}`);
        else out.push(file.subarray(offset, offset + size));
        if ((info & LAST_ENTRY) !== 0) return out;
    }
}

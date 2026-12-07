/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { inflateRawPrefix } from '../inflate.js';
import { SYMBOLS as S } from './addresses.js';

/*
 * A code overlay (core2, or a world's), as overlay.c loads it: from boot_<name>_rzip_ROM_START,
 * two rarezip_uncompress calls, the code and then the data. Each stream is a 6-byte header (0x11
 * 0x72 and the unpacked size, big-endian u32) and raw DEFLATE, and the next one starts right
 * after the bytes the last one took (_rarezip_uncompress, code_660.c: `*srcPtr += D_8027BF18 +
 * COMP_HEADER_SIZE`). The data (.data, then .rodata) unpacks to the code's end rounded up to 16
 * bytes, which is <name>_DATA_START; the map gives that as the first data object's address
 * (`<name>_dataStart` in addresses.ts; core2's first is a binary blob, so its start is that
 * blob's symbol), and an address in the data reads at that distance in.
 *
 * The code unpacks at <name>_TEXT_START, so an instruction reads at its distance from there.
 *
 * Only what is read is unpacked, and every step is checked (the magic, the sizes, the overlay's
 * ROM end, the address inside the stream), so another ROM fails loud.
 */

export type BkOverlay = 'core2' | 'MM' | 'CC' | 'BGS' | 'FP' | 'GV' | 'CCW' | 'RBB' | 'MMM';

/*
 * `codeStart`: where the code stream unpacks (<name>_TEXT_START), given by the overlay's first
 * function's symbol; null for an overlay whose code nothing here reads.
 */
const OVERLAYS: Record<BkOverlay, { romStart: number; romEnd: number; dataStart: number; codeStart: number | null }> = {
    core2: { romStart: S.boot_core2_rzip_ROM_START, romEnd: S.boot_core2_rzip_ROM_END, dataStart: S._binary_bin_core2_data_DC600_bin_start, codeStart: null },
    /* spawnJiggy (orangepad.c) is the first function after MM_TEXT_START */
    MM: { romStart: S.boot_MM_rzip_ROM_START, romEnd: S.boot_MM_rzip_ROM_END, dataStart: S.MM_dataStart, codeStart: S.spawnJiggy },
    CC: { romStart: S.boot_CC_rzip_ROM_START, romEnd: S.boot_CC_rzip_ROM_END, dataStart: S.CC_dataStart, codeStart: null },
    BGS: { romStart: S.boot_BGS_rzip_ROM_START, romEnd: S.boot_BGS_rzip_ROM_END, dataStart: S.BGS_dataStart, codeStart: null },
    FP: { romStart: S.boot_FP_rzip_ROM_START, romEnd: S.boot_FP_rzip_ROM_END, dataStart: S.FP_dataStart, codeStart: null },
    GV: { romStart: S.boot_GV_rzip_ROM_START, romEnd: S.boot_GV_rzip_ROM_END, dataStart: S.GV_dataStart, codeStart: null },
    CCW: { romStart: S.boot_CCW_rzip_ROM_START, romEnd: S.boot_CCW_rzip_ROM_END, dataStart: S.CCW_dataStart, codeStart: null },
    RBB: { romStart: S.boot_RBB_rzip_ROM_START, romEnd: S.boot_RBB_rzip_ROM_END, dataStart: S.RBB_dataStart, codeStart: null },
    MMM: { romStart: S.boot_MMM_rzip_ROM_START, romEnd: S.boot_MMM_rzip_ROM_END, dataStart: S.MMM_dataStart, codeStart: null },
};

const ZIP_MAGIC = 0x1172;
const ZIP_HEADER_BYTES = 6;
const F32_BYTES = 4;
const F64_BYTES = 8;
const WORD_BYTES = 4;

/** One packed stream at `at`: what it unpacks to (its header's size checked) and where the next one starts. */
function unzipAt(rom: Uint8Array, at: number, end: number, what: string): { bytes: Uint8Array; next: number } {
    if (at + ZIP_HEADER_BYTES > end) throw new Error(`${what} starts past its overlay's end`);
    const view = new DataView(rom.buffer, rom.byteOffset + at, ZIP_HEADER_BYTES);
    if (view.getUint16(0) !== ZIP_MAGIC) throw new Error(`${what} doesn't start with the compression magic`);
    const size = view.getUint32(2);
    const { bytes, consumed } = inflateRawPrefix(rom.subarray(at + ZIP_HEADER_BYTES, end));
    if (bytes.length !== size) throw new Error(`${what} unpacks to ${bytes.length} bytes, its header says ${size}`);
    return { bytes, next: at + ZIP_HEADER_BYTES + consumed };
}

/** Reads of the overlays' data and code by address. */
export interface BkOverlayData {
    readF32(overlay: BkOverlay, address: number): number;
    readF64(overlay: BkOverlay, address: number): number;
    readU8(overlay: BkOverlay, address: number): number;
    /** the instruction word at `address` in the overlay's code */
    readCodeWord(overlay: BkOverlay, address: number): number;
}

/** The ROM's overlays, each unpacked once, when first read. */
export function overlayReader(rom: Uint8Array): BkOverlayData {
    const unpacked = new Map<BkOverlay, { code: Uint8Array; data: Uint8Array }>();
    const streamsOf = (overlay: BkOverlay) => {
        const known = unpacked.get(overlay);
        if (known) return known;
        const { romStart, romEnd } = OVERLAYS[overlay];
        if (romEnd > rom.length) throw new Error(`the ${overlay} overlay ends at ${romEnd}, past the ROM (${rom.length} bytes)`);
        const code = unzipAt(rom, romStart, romEnd, `the ${overlay} overlay's code`);
        const data = unzipAt(rom, code.next, romEnd, `the ${overlay} overlay's data`).bytes;
        const streams = { code: code.bytes, data };
        unpacked.set(overlay, streams);
        return streams;
    };
    const viewIn = (bytes: Uint8Array, start: number, address: number, size: number, what: string): DataView => {
        const at = address - start;
        if (at < 0 || at + size > bytes.length) throw new Error(`0x${address.toString(16)} is outside ${what}`);
        return new DataView(bytes.buffer, bytes.byteOffset + at, size);
    };
    const view = (overlay: BkOverlay, address: number, size: number) => viewIn(streamsOf(overlay).data, OVERLAYS[overlay].dataStart, address, size, `the ${overlay} overlay's data`);
    return {
        readF32: (overlay, address) => view(overlay, address, F32_BYTES).getFloat32(0),
        readF64: (overlay, address) => view(overlay, address, F64_BYTES).getFloat64(0),
        readU8: (overlay, address) => view(overlay, address, 1).getUint8(0),
        readCodeWord(overlay, address) {
            const start = OVERLAYS[overlay].codeStart;
            if (start === null) throw new Error(`no code start is known for the ${overlay} overlay`);
            if (address % WORD_BYTES !== 0) throw new Error(`0x${address.toString(16)} isn't an instruction's address`);
            return viewIn(streamsOf(overlay).code, start, address, WORD_BYTES, `the ${overlay} overlay's code`).getUint32(0);
        },
    };
}

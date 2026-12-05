import type { Rom } from './rom.js';
import { huDecodeRecord } from './hudson-lz.js';

/*
 * Hudson's `mainfs` archive, as Mario Party and Mario Party 3 read it (`DataInit`, `DataInfoRead`
 * and `DataRead` in each decomp's `data.c`): a directory count and that many offsets from the
 * archive's start; each directory a file count and that many offsets from the directory's start;
 * each file a big-endian size and codec, then its bytes. Both games' `DecodeFile` handle codec 0
 * (stored) and codec 1 (`hudson-lz.ts`); Mario Party 1's codec-1 routine (`func_800171EC`, still asm)
 * is Mario Party 3's `HuDecodeLZ` instruction for instruction, but for its globals' addresses.
 */

const HEADER_BYTES = 4;
const FILE_HEADER_BYTES = 8;
const CODEC_STORED = 0;
const CODEC_LZ = 1;

export interface MainfsLayout {
    /** where the archive starts in the ROM (the argument boot passes to `DataInit`) */
    romOffset: number;
    /** the directory count the pinned ROM's archive holds: another value means a wrong offset */
    dirCount: number;
}

const u32 = (rom: Rom, at: number, label: string): number => {
    if (at < 0 || at + 4 > rom.bytes.length) throw new Error(`${label}: mainfs read at 0x${at.toString(16)} is outside the ROM`);
    return rom.view.getUint32(at);
};

/** One file's bytes, decoded; throws on anything the game's own reader would not accept. */
export function readMainfsFile(rom: Rom, layout: MainfsLayout, dir: number, file: number, label: string): Uint8Array {
    const dirCount = u32(rom, layout.romOffset, label);
    if (dirCount !== layout.dirCount) throw new Error(`${label}: mainfs has ${dirCount} directories, not ${layout.dirCount}`);
    if (dir >= dirCount) throw new Error(`${label}: mainfs directory ${dir} >= ${dirCount}`);
    const dirBase = layout.romOffset + u32(rom, layout.romOffset + HEADER_BYTES + dir * 4, label);
    const fileCount = u32(rom, dirBase, label);
    if (file >= fileCount) throw new Error(`${label}: file 0x${file.toString(16)} >= ${fileCount} in directory ${dir}`);
    const header = dirBase + u32(rom, dirBase + HEADER_BYTES + file * 4, label);
    const size = u32(rom, header, label);
    const codec = u32(rom, header + 4, label);
    if (codec === CODEC_LZ) {
        try {
            return huDecodeRecord(rom.bytes, header);
        } catch (e) {
            throw new Error(`${label}: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
        }
    }
    if (codec !== CODEC_STORED) throw new Error(`${label}: unsupported mainfs codec ${codec}`);
    const start = header + FILE_HEADER_BYTES;
    if (start + size > rom.bytes.length) throw new Error(`${label}: stored file runs past the ROM`);
    return rom.bytes.subarray(start, start + size);
}

import { CONSTANTS as C } from './addresses.js';
import type { Rom } from '../rom.js';
import type { Vec3 } from '../topdown.js';

/*
 * Mario Party 3's board and duel space graphs (`masu`), read from the player's US ROM (`NMVE.0`)
 * the way `DataRead` (`src/data.c`) and `MBMasuCreate` (`src/overlays/ovl_80_shared_board/FA250.c`)
 * load them from `mainfs` directory 0x13 (`DIR_BOARD_DEFS`), decompressed by `HuDecodeLZ`
 * (`src/decode.c:25-88`).
 */

const MAINFS_ROM = 0x557e20;
const EXPECTED_DIR_COUNT = 104;
const EXPECTED_BOARD_DIR_OFF = 0x4bb924;
const MAX_DECOMPRESSED_BYTES = 0x10000;
const LZ_WINDOW_BYTES = 1024;
const LZ_WINDOW_MASK = 0x3ff;
const LZ_INITIAL_POS = 958;
const STAR_FLAG_HEADER = [6, 7, 8, 9, 10, 11, 12, 13] as const;

export interface Mp3BoardSpec {
    id: string;
    name: string;
    mode: 'party' | 'duel';
    fileIndex: number;
    /** ROM offset of mb*ev_StarMasu[8] (preceded by StarFlag[8] = 6..13) on the 6 Party boards */
    starMasuRom?: number;
    /** Space index where Belltop stands on Duel maps */
    belltopSpace?: number;
}

export const MP3_BOARD_SPECS: readonly Mp3BoardSpec[] = [
    { id: 'chilly-waters', name: 'Chilly Waters', mode: 'party', fileIndex: 0x023a, starMasuRom: 0x332e20 },
    { id: 'deep-bloober-sea', name: 'Deep Bloober Sea', mode: 'party', fileIndex: 0x023b, starMasuRom: 0x34c2d0 },
    { id: 'spiny-desert', name: 'Spiny Desert', mode: 'party', fileIndex: 0x023c, starMasuRom: 0x364fb0 },
    { id: 'woody-woods', name: 'Woody Woods', mode: 'party', fileIndex: 0x023d, starMasuRom: 0x37d700 },
    { id: 'creepy-cavern', name: 'Creepy Cavern', mode: 'party', fileIndex: 0x023e, starMasuRom: 0x397650 },
    { id: 'waluigis-island', name: "Waluigi's Island", mode: 'party', fileIndex: 0x023f, starMasuRom: 0x3b0930 },
    { id: 'tutorial-board', name: 'Tutorial Board', mode: 'party', fileIndex: 0x0240 },
    { id: 'duel-map-1', name: 'Duel Map 1 (Gate Guy)', mode: 'duel', fileIndex: 0x0241, belltopSpace: 30 },
    { id: 'duel-map-2', name: 'Duel Map 2 (Arrowhead)', mode: 'duel', fileIndex: 0x0242, belltopSpace: 42 },
    { id: 'duel-map-3', name: 'Duel Map 3 (Pipesqueak)', mode: 'duel', fileIndex: 0x0243, belltopSpace: 38 },
    { id: 'duel-map-4', name: 'Duel Map 4 (Blowhard)', mode: 'duel', fileIndex: 0x0244, belltopSpace: 32 },
    { id: 'duel-map-5', name: 'Duel Map 5 (Mr. Mover)', mode: 'duel', fileIndex: 0x0245, belltopSpace: 38 },
    { id: 'duel-map-6', name: 'Duel Map 6 (Backtrack)', mode: 'duel', fileIndex: 0x0246, belltopSpace: 23 },
    { id: 'duel-map-10', name: 'Duel Tutorial', mode: 'duel', fileIndex: 0x0247, belltopSpace: 19 },
];

export interface MasuSpace {
    flags: number;
    spaceType: number;
    pos: Vec3;
}

export interface MasuBoard {
    spec: Mp3BoardSpec;
    spaces: MasuSpace[];
    chains: number[][];
    /** Candidate Star path space indices on Party boards (8 on regular boards, 1 static on Tutorial) */
    starSpaces: number[];
}

/** Exact port of `HuDecodeLZ` (`src/decode.c:25-88`). */
export function huDecodeLZ(src: Uint8Array, srcOffset: number, outLen: number): Uint8Array {
    if (outLen <= 0 || outLen > MAX_DECOMPRESSED_BYTES) throw new Error(`HuDecodeLZ: bad output size ${outLen}`);
    const win = new Uint8Array(LZ_WINDOW_BYTES);
    let winPos = LZ_INITIAL_POS;
    let flag = 0;
    let p = srcOffset;
    const out = new Uint8Array(outLen);
    let o = 0;
    const nextByte = () => {
        if (p >= src.length) throw new Error('HuDecodeLZ: truncated stream');
        return src[p++] ?? 0;
    };
    while (o < outLen) {
        flag >>= 1;
        if ((flag & 0x100) === 0) flag = 0xff00 | nextByte();
        if (flag & 1) {
            const v = nextByte();
            out[o++] = v;
            win[winPos] = v;
            winPos = (winPos + 1) & LZ_WINDOW_MASK;
        } else {
            const b1 = nextByte();
            const b2 = nextByte();
            const off = b1 | ((b2 & 0xc0) << 2);
            const len = (b2 & 0x3f) + 3;
            for (let i = 0; i < len && o < outLen; i++) {
                const v = win[(off + i) & LZ_WINDOW_MASK] ?? 0;
                out[o++] = v;
                win[winPos] = v;
                winPos = (winPos + 1) & LZ_WINDOW_MASK;
            }
        }
    }
    return out;
}

/** Parses a decompressed `masu` buffer (`MBMasuCreate`, `FA250.c:1583-1616`). */
export function parseMasuBytes(bytes: Uint8Array, label: string): { spaces: MasuSpace[]; chains: number[][] } {
    if (bytes.length < 8) throw new Error(`${label}: masu header too short`);
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const totalSpaces = v.getUint16(0);
    const totalChains = v.getUint16(2);
    const spacesOff = v.getUint16(4);
    const chainsOff = v.getUint16(6);
    if (totalSpaces === 0 || totalSpaces > 512 || spacesOff + totalSpaces * 16 > bytes.length)
        throw new Error(`${label}: bad masu space count ${totalSpaces}`);
    if (totalChains === 0 || totalChains > 128 || chainsOff + totalChains * 2 > bytes.length)
        throw new Error(`${label}: bad masu chain count ${totalChains}`);
    const spaces: MasuSpace[] = Array.from({ length: totalSpaces }, (_, i) => {
        const at = spacesOff + i * 16;
        const pos: Vec3 = [v.getFloat32(at + 4), v.getFloat32(at + 8), v.getFloat32(at + 12)];
        if (!pos.every(c => Number.isFinite(c) && Math.abs(c) <= 4096))
            throw new Error(`${label}: space ${i} coordinate out of range`);
        return { flags: v.getUint16(at), spaceType: v.getUint16(at + 2), pos };
    });
    const chains: number[][] = Array.from({ length: totalChains }, (_, c) => {
        const rel = v.getUint16(chainsOff + c * 2);
        const at = chainsOff + rel;
        if (at + 2 > bytes.length) throw new Error(`${label}: chain ${c} past end`);
        const len = v.getUint16(at);
        if (len === 0 || at + 2 + len * 2 > bytes.length) throw new Error(`${label}: chain ${c} bad length ${len}`);
        return Array.from({ length: len }, (_, k) => {
            const idx = v.getUint16(at + 2 + k * 2);
            if (idx >= totalSpaces) throw new Error(`${label}: chain ${c}[${k}] space ${idx} >= ${totalSpaces}`);
            return idx;
        });
    });
    return { spaces, chains };
}

function readStarSpaces(rom: Rom, spec: Mp3BoardSpec, spaces: readonly MasuSpace[]): number[] {
    if (spec.mode !== 'party') return [];
    const starRom = spec.starMasuRom;
    if (starRom === undefined) {
        return spaces.flatMap((s, i) => (s.spaceType === 14 ? [i] : []));
    }
    const flagAt = starRom - STAR_FLAG_HEADER.length * 2;
    if (starRom + C.STAR_POSITIONS_TOTAL * 2 > rom.bytes.length || flagAt < 0)
        throw new Error(`${spec.id}: star table outside ROM`);
    for (let i = 0; i < STAR_FLAG_HEADER.length; i++) {
        if (rom.view.getInt16(flagAt + i * 2) !== STAR_FLAG_HEADER[i])
            throw new Error(`${spec.id}: StarFlag header mismatch at 0x${flagAt.toString(16)}`);
    }
    return Array.from({ length: C.STAR_POSITIONS_TOTAL }, (_, i) => {
        const idx = rom.view.getInt16(starRom + i * 2);
        if (idx < 0 || idx >= spaces.length) throw new Error(`${spec.id}: StarMasu[${i}] = ${idx} out of range`);
        return idx;
    });
}

/** Reads and decompresses one board's `masu` graph + Star candidate spaces from the US ROM. */
export function readMp3Board(rom: Rom, spec: Mp3BoardSpec): MasuBoard {
    if (MAINFS_ROM + 4 + (C.DIR_BOARD_DEFS + 1) * 4 > rom.bytes.length)
        throw new Error('ROM too small for Mario Party 3 mainfs');
    const dirCount = rom.view.getUint32(MAINFS_ROM);
    const dirOff = rom.view.getUint32(MAINFS_ROM + 4 + C.DIR_BOARD_DEFS * 4);
    if (dirCount !== EXPECTED_DIR_COUNT || dirOff !== EXPECTED_BOARD_DIR_OFF)
        throw new Error(`mainfs header mismatch (dirs=${dirCount}, boardDir=0x${dirOff.toString(16)})`);
    const dirBase = MAINFS_ROM + dirOff;
    const fileCount = rom.view.getUint32(dirBase);
    if (spec.fileIndex >= fileCount) throw new Error(`${spec.id}: file 0x${spec.fileIndex.toString(16)} >= ${fileCount}`);
    const fileHdr = dirBase + rom.view.getUint32(dirBase + 4 + spec.fileIndex * 4);
    if (fileHdr + 8 > rom.bytes.length) throw new Error(`${spec.id}: file header outside ROM`);
    const rawSize = rom.view.getUint32(fileHdr);
    const compType = rom.view.getUint32(fileHdr + 4);
    const bytes =
        compType === C.DECODE_LZ
            ? huDecodeLZ(rom.bytes, fileHdr + 8, rawSize)
            : compType === 0
              ? rom.bytes.subarray(fileHdr + 8, fileHdr + 8 + rawSize)
              : (() => {
                    throw new Error(`${spec.id}: unsupported compression ${compType}`);
                })();
    const { spaces, chains } = parseMasuBytes(bytes, spec.id);
    return { spec, spaces, chains, starSpaces: readStarSpaces(rom, spec, spaces) };
}

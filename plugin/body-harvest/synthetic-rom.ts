import { GRID_CELLS, LEVEL_DATA_TABLE_ROM } from './terrain.js';

/*
 * A test ROM holding only what the terrain reader follows, all bytes written here (no game data):
 * the level table and, for each level given, six packed blocks, 0x40 bytes of tree graphics and the
 * water table word. Not imported by live.ts or assets.ts, so it never ships.
 */

/** A packed block as the game stores it: MIO0 streams under a header with the packed size added. */
export function packBlock(data: Uint8Array): Uint8Array {
    const bits: boolean[] = [];
    const refs: number[] = [];
    const literals: number[] = [];
    let i = 0;
    while (i < data.length) {
        let best = { length: 0, distance: 0 };
        /* a short window keeps it quick; each back-reference is up to 18 bytes from up to 64 back */
        for (let distance = 1; distance <= Math.min(64, i); distance++) {
            let length = 0;
            while (length < 18 && i + length < data.length && data[i + length] === data[i - distance + length]) length++;
            if (length > best.length) best = { length, distance };
        }
        if (best.length >= 3) {
            bits.push(false);
            refs.push(((best.length - 3) << 12) | (best.distance - 1));
            i += best.length;
        } else {
            bits.push(true);
            literals.push(data[i] ?? 0);
            i++;
        }
    }
    const words = Math.ceil(bits.length / 32);
    const refsAt = 0x14 + words * 4;
    const literalsAt = refsAt + refs.length * 2;
    const packed = literalsAt + literals.length;
    const out = new Uint8Array(packed);
    const view = new DataView(out.buffer);
    view.setUint32(0, 0x4d494f30);
    view.setUint32(4, packed);
    view.setUint32(8, data.length);
    view.setUint32(12, refsAt);
    view.setUint32(16, literalsAt);
    bits.forEach((bit, n) => {
        if (bit) view.setUint32(0x14 + Math.floor(n / 32) * 4, (view.getUint32(0x14 + Math.floor(n / 32) * 4) | (0x80000000 >>> n % 32)) >>> 0);
    });
    refs.forEach((ref, n) => view.setUint16(refsAt + n * 2, ref));
    out.set(literals, literalsAt);
    return out;
}

export interface SyntheticLevel {
    /** 256 × 256 cell words, row-major */
    cells: Uint16Array;
    waterHeight: number;
    /** unpacked size of each of the other five blocks, for tests that break one */
    otherSizes?: [number, number, number, number, number];
}

const OTHER_SIZES: [number, number, number, number, number] = [0x1000, 0x4000, 0x400, 0x800, 0x1000];
const LEVELS_AT = 0x40000;

/** A .z64 ROM with the US header code and the given levels' ground (1-based, by index + 1). */
export function syntheticRom(levels: readonly SyntheticLevel[]): Uint8Array {
    const parts: Uint8Array[] = [];
    const addresses: number[] = [];
    let at = LEVELS_AT;
    for (const level of levels) {
        addresses.push(at);
        const heightMap = new Uint8Array(GRID_CELLS * GRID_CELLS * 2);
        const hv = new DataView(heightMap.buffer);
        level.cells.forEach((word, n) => hv.setUint16(n * 2, word));
        const blocks = [heightMap, ...(level.otherSizes ?? OTHER_SIZES).map(size => new Uint8Array(size).fill(7))].map(packBlock);
        for (const block of blocks) {
            const padded = new Uint8Array(Math.ceil(block.length / 4) * 4);
            padded.set(block);
            parts.push(padded);
            at += padded.length;
        }
        const tail = new Uint8Array(0x40 + 8);
        new DataView(tail.buffer).setUint32(0x40, level.waterHeight);
        parts.push(tail);
        at += tail.length;
    }
    const rom = new Uint8Array(at);
    const view = new DataView(rom.buffer);
    view.setUint32(0, 0x80371240);
    rom.set(Array.from('NBHE', ch => ch.charCodeAt(0)), 0x3b);
    addresses.forEach((address, n) => view.setUint32(LEVEL_DATA_TABLE_ROM + (n + 1) * 4, address));
    let offset = LEVELS_AT;
    for (const part of parts) {
        rom.set(part, offset);
        offset += part.length;
    }
    return rom;
}

/** A level whose cells all share one word, with some set apart. */
export function flatLevel(word: number, waterHeight: number, set: ReadonlyArray<[number, number, number]> = []): SyntheticLevel {
    const cells = new Uint16Array(GRID_CELLS * GRID_CELLS).fill(word);
    for (const [column, row, value] of set) cells[row * GRID_CELLS + column] = value;
    return { cells, waterHeight };
}

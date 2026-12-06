import { CORE_RAM, CORE_ROM, MESSAGE_TABLE_ROM } from './level-tables.js';
import { GRID_CELLS, LEVEL_DATA_TABLE_ROM } from './terrain.js';

/*
 * A test ROM holding only what the terrain reader follows, all bytes written here (no game data):
 * the level table and, for each level given, six packed blocks, 0x40 bytes of tree graphics and the
 * water table word, then any raw tables a test gives, and message table entries. Not imported by live.ts or assets.ts, so it never ships.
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
    /** the raw tables from BuildingTypes on, given the ROM address they start at */
    tables?: (at: number) => Uint8Array;
}

const OTHER_SIZES: [number, number, number, number, number] = [0x1000, 0x4000, 0x400, 0x800, 0x1000];
const LEVELS_AT = 0x40000;
/* the messages' text, inside the core segment after the table */
const MESSAGE_TEXT_ROM = 0x3a000;

/** A .z64 ROM with the US header code, the given levels (1-based, by index + 1) and messages (by index). */
export function syntheticRom(levels: readonly SyntheticLevel[], messages: readonly string[] = []): Uint8Array {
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
        if (level.tables) {
            const tables = level.tables(at);
            parts.push(tables);
            at += tables.length;
        }
    }
    const rom = new Uint8Array(at);
    const view = new DataView(rom.buffer);
    view.setUint32(0, 0x80371240);
    rom.set(Array.from('NBHE', ch => ch.charCodeAt(0)), 0x3b);
    addresses.forEach((address, n) => view.setUint32(LEVEL_DATA_TABLE_ROM + (n + 1) * 4, address));
    let text = MESSAGE_TEXT_ROM;
    messages.forEach((message, n) => {
        view.setUint32(MESSAGE_TABLE_ROM + n * 8 + 4, text - CORE_ROM + CORE_RAM);
        rom.set(Array.from(message, ch => ch.charCodeAt(0)), text);
        text += message.length + 1;
    });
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

export interface SyntheticTables {
    /** [slot, x, y, z] */
    buildings?: ReadonlyArray<[number, number, number, number]>;
    /** [slot, column, row, type word, fuel percentage, lock category, flags word?] */
    vehicles?: ReadonlyArray<[number, number, number, number, number, number, number?]>;
    /** each of the 21 vehicle types' message index */
    vehicleNames: readonly number[];
    /** [slot, column, row] */
    signposts?: ReadonlyArray<[number, number, number]>;
    missions: readonly number[];
    /** the unpacked sizes of the four packed blocks, for tests that break one */
    packedSizes?: [number, number, number, number];
    vehicleTypeCheck?: number;
}

const PACKED_SIZES: [number, number, number, number] = [0x30000, 0x1800, 0xa000, 0x200];

/** The raw tables from BuildingTypes to SignPostData as the loader walks them, starting at ROM `at`. */
export function syntheticTables(spec: SyntheticTables): (at: number) => Uint8Array {
    return at => {
        const out = new Uint8Array(0x10000);
        const v = new DataView(out.buffer);
        let o = 0x400;
        for (const [slot, x, y, z] of spec.buildings ?? []) {
            v.setInt16(o + slot * 0x18, x);
            v.setInt16(o + slot * 0x18 + 2, y);
            v.setInt16(o + slot * 0x18 + 4, z);
        }
        o += 0x17e8 + 4 + 0xc00 + 8 + 0xf00;
        for (const [slot, column, row, type, fuel, lock, flags = 0] of spec.vehicles ?? []) {
            const b = o + slot * 0x12;
            v.setInt16(b, column);
            v.setInt16(b + 2, row);
            v.setInt16(b + 6, type);
            v.setInt16(b + 0xa, fuel);
            v.setInt16(b + 0xc, flags);
            v.setInt16(b + 0xe, lock);
        }
        o += 0x900;
        out.set(spec.missions, o);
        o += 0x800;
        const align = () => {
            o = Math.ceil((at + o) / 16) * 16 - at;
        };
        (spec.packedSizes ?? PACKED_SIZES).forEach((size, n) => {
            if (n % 2 === 0) align();
            /* a header alone: the reader only steps over these */
            v.setUint32(o, 0x4d494f30);
            v.setUint32(o + 4, 0x14);
            v.setUint32(o + 8, size);
            o += 0x14;
        });
        align();
        o += 0x1380;
        spec.vehicleNames.forEach((message, t) => v.setInt32(o + t * 0x70 + 0x18, message));
        v.setUint16(o + 0x14, spec.vehicleTypeCheck ?? 0x3039);
        o += 0x930;
        align();
        for (const [slot, column, row] of spec.signposts ?? []) {
            v.setInt8(o + slot * 3, column);
            v.setInt8(o + slot * 3 + 1, row);
        }
        return out.subarray(0, o + 0x60);
    };
}

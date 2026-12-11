import { decodeD64 } from './decompress.js';
import { decodeSpriteLz } from './sprite-lz.js';

/*
 * The WAD inside a Doom 64 ROM, read the way the game reads it (DOOM64-RE `w_wad.c`): a
 * little-endian IWAD (the game byte-swaps every header word with `LongSwap`), whose lumps are
 * Doom 64-compressed when the top bit of their name's first byte is set; a compressed lump's
 * stored bytes run to the next lump's start, and its directory size is the unpacked size. A level
 * (`MAPxx`) is a lump holding a WAD of its own, with its lumps stored plain.
 */

/* `W_Init` (0x8002BEC0) DMAs the header from ROM 0x63D10: `lui s0, 0x6; addiu s0, s0, 0x3d10` */
export const IWAD_ROM_OFFSET = { 'NDME.0': 0x63d10 } as const;

const HEADER_BYTES = 12;
const ENTRY_BYTES = 16;
const NAME_BYTES = 8;
const COMPRESSED = 0x80;

export interface Lump {
    name: string;
    /** where the lump's bytes start, from the WAD's start */
    pos: number;
    /** the lump's size once unpacked */
    size: number;
    compressed: boolean;
}

export interface Wad {
    bytes: Uint8Array;
    lumps: Lump[];
}

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

function byteAt(bytes: Uint8Array, index: number): number {
    const b = bytes[index];
    if (b === undefined) throw new Error(`no byte ${index} of ${bytes.length}`);
    return b;
}

function nameOf(bytes: Uint8Array): string {
    let name = '';
    for (let i = 0; i < NAME_BYTES; i++) {
        const c = byteAt(bytes, i) & (i === 0 ? ~COMPRESSED & 0xff : 0xff);
        if (c === 0) break;
        name += String.fromCharCode(c);
    }
    return name;
}

/** The WAD whose header starts at `bytes[0]`: its directory, checked to fit inside `bytes`. */
export function readWad(bytes: Uint8Array, what: string): Wad {
    if (bytes.length < HEADER_BYTES) throw new Error(`${what}: too short for a WAD header`);
    /* spread-ok: four header bytes */
    const id = String.fromCharCode(...bytes.subarray(0, 4));
    if (id !== 'IWAD') throw new Error(`${what}: starts "${id}", not IWAD`);
    const v = view(bytes);
    const count = v.getInt32(4, true);
    const table = v.getInt32(8, true);
    if (count < 0 || table < HEADER_BYTES || table + count * ENTRY_BYTES > bytes.length)
        throw new Error(`${what}: a directory of ${count} lumps at ${table} doesn't fit in ${bytes.length} bytes`);
    const lumps: Lump[] = [];
    for (let i = 0; i < count; i++) {
        const at = table + i * ENTRY_BYTES;
        const nameBytes = bytes.subarray(at + 8, at + 8 + NAME_BYTES);
        const lump = {
            name: nameOf(nameBytes),
            pos: v.getInt32(at, true),
            size: v.getInt32(at + 4, true),
            compressed: (byteAt(nameBytes, 0) & COMPRESSED) !== 0,
        };
        if (lump.pos < 0 || lump.size < 0 || lump.pos > bytes.length)
            throw new Error(`${what}: lump ${i} (${lump.name}) at ${lump.pos}, ${lump.size} bytes, is outside the WAD`);
        lumps.push(lump);
    }
    return { bytes, lumps };
}

/** A lump's bytes, unpacked if it is compressed (`W_ReadLump`). */
export function lumpBytes(wad: Wad, index: number): Uint8Array {
    const lump = wad.lumps[index];
    if (!lump) throw new Error(`no lump ${index}`);
    if (!lump.compressed) {
        if (lump.pos + lump.size > wad.bytes.length) throw new Error(`lump ${lump.name} runs past the WAD`);
        return wad.bytes.subarray(lump.pos, lump.pos + lump.size);
    }
    const next = wad.lumps[index + 1];
    if (!next || next.pos < lump.pos) throw new Error(`compressed lump ${lump.name} has no next lump to end it`);
    return decodeD64(wad.bytes.subarray(lump.pos, next.pos), lump.size);
}

/**
 * A picture lump's bytes: those outside the levels are packed with the sprites' own scheme
 * (`sprite-lz.ts`), not the levels' (textures and the demos aside, which use the levels').
 */
export function spriteLumpBytes(wad: Wad, index: number): Uint8Array {
    const lump = wad.lumps[index];
    if (!lump) throw new Error(`no lump ${index}`);
    if (!lump.compressed) throw new Error(`sprite lump ${lump.name} isn't packed, as every sprite is`);
    const next = wad.lumps[index + 1];
    if (!next || next.pos < lump.pos) throw new Error(`compressed lump ${lump.name} has no next lump to end it`);
    return decodeSpriteLz(wad.bytes.subarray(lump.pos, next.pos), lump.size);
}

/** The index of the lump named `name` (the first, as `W_CheckNumForName` finds it), or undefined. */
export function findLump(wad: Wad, name: string): number | undefined {
    const index = wad.lumps.findIndex(l => l.name === name);
    return index < 0 ? undefined : index;
}

/** The ROM's WAD, at the offset the build's code reads it from. */
export function romWad(rom: Uint8Array, buildId: string): Wad {
    const offset = buildId === 'NDME.0' ? IWAD_ROM_OFFSET[buildId] : undefined;
    if (offset === undefined) throw new Error(`no WAD offset for Doom 64 build ${buildId}`);
    return readWad(rom.subarray(offset), `Doom 64 ${buildId} ROM WAD`);
}

/** `MAP01` for level 1 (`W_OpenMapWad`). */
export const mapLumpName = (map: number) => `MAP${String(map).padStart(2, '0')}`;

/** A level's own WAD, unpacked from the ROM's. */
export function mapWad(wad: Wad, map: number): Wad {
    const name = mapLumpName(map);
    const index = findLump(wad, name);
    if (index === undefined) throw new Error(`the WAD has no ${name}`);
    return readWad(lumpBytes(wad, index), name);
}

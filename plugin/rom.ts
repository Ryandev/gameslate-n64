import type { InputFile } from '@gameslate/sdk';

/*
 * An N64 ROM as the player dumped it. Dumps come in three byte orders, told apart by the first
 * word (the PI settings, 0x80371240 in the console's own order): .z64 is big-endian, .v64 swaps
 * each 16-bit half, .n64 swaps each 32-bit word. Everything here reads the big-endian order.
 */

const Z64 = 0x80371240;
const V64 = 0x37804012;
const N64 = 0x40123780;
/* where the header names the game: a 4-character code (NKTE) and a version byte */
const GAME_CODE = 0x3b;
const VERSION = 0x3f;
/* no N64 cartridge is bigger than 64 MB */
const MAX_ROM_BYTES = 64 * 1024 * 1024;

export interface Rom {
    /** `NKTE.0`: the header's game code and version, as the live plugin's build ids name them */
    buildId: string;
    bytes: Uint8Array;
    view: DataView;
}

const word = (b: Uint8Array) => ((b[0] ?? 0) << 24) | ((b[1] ?? 0) << 16) | ((b[2] ?? 0) << 8) | (b[3] ?? 0);

/** The byte order a dump starts in, or null when it isn't an N64 ROM. */
export function romOrder(first4: Uint8Array): 'z64' | 'v64' | 'n64' | null {
    const w = word(first4) >>> 0;
    if (w === Z64) return 'z64';
    if (w === V64) return 'v64';
    if (w === N64) return 'n64';
    return null;
}

/** A dump in the console's own (big-endian) byte order. */
export function toBigEndian(bytes: Uint8Array, order: 'z64' | 'v64' | 'n64'): Uint8Array {
    if (order === 'z64') return bytes;
    const out = new Uint8Array(bytes.length);
    const step = order === 'v64' ? 2 : 4;
    for (let i = 0; i + step <= bytes.length; i += step)
        for (let j = 0; j < step; j++) out[i + j] = bytes[i + step - 1 - j] ?? 0;
    return out;
}

/** The build id in a ROM's header (big-endian bytes). */
export function headerBuildId(bytes: Uint8Array): string {
    /* spread-ok: four header bytes */
    const code = String.fromCharCode(...bytes.subarray(GAME_CODE, GAME_CODE + 4));
    return `${code}.${bytes[VERSION] ?? 0}`;
}

/** The build id of a file, reading only its header; null when it isn't an N64 ROM. */
export function peekBuildId(file: InputFile): string | null {
    if (file.size < VERSION + 1 || file.size > MAX_ROM_BYTES) return null;
    const head = file.read(0, 0x40);
    const order = romOrder(head);
    return order ? headerBuildId(toBigEndian(head, order)) : null;
}

/** The whole ROM, big-endian. */
export function readRom(file: InputFile): Rom {
    const raw = file.read(0, file.size);
    const order = romOrder(raw);
    if (!order) throw new Error(`${file.name} isn't an N64 ROM`);
    const bytes = toBigEndian(raw, order);
    return {
        buildId: headerBuildId(bytes),
        bytes,
        view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    };
}

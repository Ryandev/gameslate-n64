/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Doom 64's unpacked sprite lumps: a 16-byte big-endian header, rows of palette indices laid out
 * for the N64's texture memory, then (for the 16-colour kind) the lump's own RGBA5551 palette.
 * Only the 16-colour kind with its own palette is read; it is what every pickup and key uses.
 */

/** Each pickup's, key's, artifact's and the backpack's sprite, by the pack's item id, which its icon takes (the fist and pistol have no pickup). */
export const D64_ICON_SPRITES = {
    weapon_shotgun: 'SHOTA0',
    weapon_super_shotgun: 'SGN2A0',
    weapon_chainsaw: 'CSAWA0',
    weapon_chaingun: 'MGUNA0',
    weapon_rocket_launcher: 'LAUNA0',
    /* PLSMA0 is the pickup; PLASA0 is the rifle held in the player's hands. */
    weapon_plasma_rifle: 'PLSMA0',
    weapon_bfg_9000: 'BFUGA0',
    weapon_unmaker: 'LSRGA0',
    key_red_card: 'RKEYA0',
    key_yellow_card: 'YKEYA0',
    key_blue_card: 'BKEYA0',
    key_red_skull: 'RSKUA0',
    key_yellow_skull: 'YSKUA0',
    key_blue_skull: 'BSKUA0',
    /* the artifacts' first frame (each pickup cycles A to E) */
    artifact_1: 'ART1A0',
    artifact_2: 'ART2A0',
    artifact_3: 'ART3A0',
    backpack: 'BPAKA0',
} as const;
export type D64IconId = keyof typeof D64_ICON_SPRITES;

export interface SpriteImage {
    width: number;
    height: number;
    /* width × height × 4 bytes, R G B A, top row first. */
    rgba: Uint8Array;
}

const HEADER_BYTES = 16;
const PALETTE_ENTRIES_4BPP = 16;
const PALETTE_ENTRY_BYTES = 2;
const BYTES_PER_PIXEL_RGBA = 4;
/* A 4-bit row is padded to a multiple of 16 pixels: whole 8-byte units of texture memory. */
const ROW_ALIGN_PIXELS_4BPP = 16;
const PIXELS_PER_BYTE_4BPP = 2;
/* The RDP reads an odd row with the two 4-byte halves of every 8-byte unit exchanged. */
const SWAP_UNIT_BYTES = 8;
const SWAP_HALF_BYTES = 4;
const OPAQUE = 255;

interface SpriteHeader {
    tiles: number;
    format: number;
    cmpsize: number;
    width: number;
    height: number;
    tileheight: number;
}

function readHeader(lump: Uint8Array): SpriteHeader {
    if (lump.length < HEADER_BYTES) {
        throw new Error(
            `d64 sprite: ${lump.length} bytes is shorter than the ${HEADER_BYTES}-byte header`,
        );
    }
    const view = new DataView(lump.buffer, lump.byteOffset, lump.byteLength);
    return {
        tiles: view.getUint16(0),
        format: view.getInt16(2),
        cmpsize: view.getUint16(4),
        width: view.getUint16(10),
        height: view.getUint16(12),
        tileheight: view.getUint16(14),
    };
}

function checkHeader(header: SpriteHeader, lumpBytes: number): number {
    if (header.format < 0) {
        const palette =
            header.cmpsize % 2 === 1 ? 'an external palette lump' : 'its own 256-colour palette';
        throw new Error(
            `d64 sprite: 8 bpp sprites (format ${header.format}, ${palette}) are not supported`,
        );
    }
    const { width, height, tileheight, tiles } = header;
    if (width === 0 || height === 0 || tileheight === 0) {
        throw new Error(
            `d64 sprite: empty image (${width} × ${height}, ${tileheight} rows per strip)`,
        );
    }
    if (tiles !== Math.ceil(height / tileheight)) {
        throw new Error(`d64 sprite: ${tiles} strips can't hold ${height} rows of ${tileheight}`);
    }
    const strideBytes =
        Math.ceil(width / ROW_ALIGN_PIXELS_4BPP) * (ROW_ALIGN_PIXELS_4BPP / PIXELS_PER_BYTE_4BPP);
    if (header.cmpsize !== strideBytes * height) {
        throw new Error(
            `d64 sprite: pixel data of ${header.cmpsize} bytes, expected ${strideBytes} × ${height}`,
        );
    }
    const expectedBytes =
        HEADER_BYTES + header.cmpsize + PALETTE_ENTRIES_4BPP * PALETTE_ENTRY_BYTES;
    if (lumpBytes !== expectedBytes) {
        throw new Error(
            `d64 sprite: lump of ${lumpBytes} bytes, expected ${expectedBytes} for a 4 bpp sprite`,
        );
    }
    return strideBytes;
}

/* 5-bit channels widen by bit replication, as the RDP does: 31 → 255, 0 → 0. */
function widen5(value: number): number {
    return (value << 3) | (value >>> 2);
}

function readPalette(view: DataView, offset: number): Uint8Array {
    const palette = new Uint8Array(PALETTE_ENTRIES_4BPP * BYTES_PER_PIXEL_RGBA);
    for (let i = 0; i < PALETTE_ENTRIES_4BPP; i += 1) {
        const entry = view.getUint16(offset + i * PALETTE_ENTRY_BYTES);
        const at = i * BYTES_PER_PIXEL_RGBA;
        palette[at] = widen5((entry >>> 11) & 0x1f);
        palette[at + 1] = widen5((entry >>> 6) & 0x1f);
        palette[at + 2] = widen5((entry >>> 1) & 0x1f);
        palette[at + 3] = (entry & 1) === 1 ? OPAQUE : 0;
    }
    return palette;
}

/* Undoes the texture-memory swap; the row's index counts from the start of its strip. */
function unswappedRow(
    lump: Uint8Array,
    rowStart: number,
    strideBytes: number,
    rowInStrip: number,
): Uint8Array {
    const row = lump.slice(rowStart, rowStart + strideBytes);
    if (rowInStrip % 2 === 0) return row;
    for (let unit = 0; unit < strideBytes; unit += SWAP_UNIT_BYTES) {
        const first = row.slice(unit, unit + SWAP_HALF_BYTES);
        row.copyWithin(unit, unit + SWAP_HALF_BYTES, unit + SWAP_UNIT_BYTES);
        row.set(first, unit + SWAP_HALF_BYTES);
    }
    return row;
}

/* Turns one unpacked 4 bpp sprite lump into an RGBA image. */
export function spriteToRgba(lump: Uint8Array): SpriteImage {
    const header = readHeader(lump);
    const strideBytes = checkHeader(header, lump.length);
    const { width, height, tileheight } = header;
    const view = new DataView(lump.buffer, lump.byteOffset, lump.byteLength);
    const palette = readPalette(view, HEADER_BYTES + header.cmpsize);
    const rgba = new Uint8Array(width * height * BYTES_PER_PIXEL_RGBA);
    for (let y = 0; y < height; y += 1) {
        const row = unswappedRow(lump, HEADER_BYTES + y * strideBytes, strideBytes, y % tileheight);
        for (let x = 0; x < width; x += 1) {
            const byte = row[x >>> 1];
            if (byte === undefined)
                throw new Error(`d64 sprite: pixel ${x} past the ${strideBytes}-byte row`);
            /* The high nibble is the left pixel. */
            const index = x % 2 === 0 ? byte >>> 4 : byte & 0x0f;
            rgba.set(
                palette.subarray(index * BYTES_PER_PIXEL_RGBA, (index + 1) * BYTES_PER_PIXEL_RGBA),
                (y * width + x) * BYTES_PER_PIXEL_RGBA,
            );
        }
    }
    return { width, height, rgba };
}

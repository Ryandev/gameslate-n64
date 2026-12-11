/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Builds made-up Doom 64 sprite lumps for the tests (never shipped: only tests import it).
 */
import { encodeSpriteLz, tokenizeSpriteLz } from './sprite-lz.encode.js';

export interface SyntheticSprite {
    width: number;
    height: number;
    tileheight: number;
    /* height rows of width palette indices 0..15, as the image shows them. */
    pixels: number[][];
    palette: number[];
    format?: number;
    cmpsize?: number;
    tiles?: number;
    extraBytes?: number;
}

const HEADER_BYTES = 16;

/* Lays the image out as the format stores it: 4-bit rows padded to 16 pixels, odd rows swapped. */
export function buildSprite(s: SyntheticSprite): Uint8Array {
    const strideBytes = Math.ceil(s.width / 16) * 8;
    const cmpsize = s.cmpsize ?? strideBytes * s.height;
    const lump = new Uint8Array(HEADER_BYTES + strideBytes * s.height + 32 + (s.extraBytes ?? 0));
    const view = new DataView(lump.buffer);
    view.setUint16(0, s.tiles ?? Math.ceil(s.height / s.tileheight));
    view.setInt16(2, s.format ?? 1);
    view.setUint16(4, cmpsize);
    view.setInt16(6, 3);
    view.setInt16(8, -2);
    view.setUint16(10, s.width);
    view.setUint16(12, s.height);
    view.setUint16(14, s.tileheight);
    s.pixels.forEach((row, y) => {
        const bytes = new Uint8Array(strideBytes);
        row.forEach((index, x) => {
            bytes[x >> 1] = (bytes[x >> 1] ?? 0) | (x % 2 === 0 ? index << 4 : index);
        });
        const odd = (y % s.tileheight) % 2 === 1;
        for (let unit = 0; unit < strideBytes; unit += 8) {
            for (let i = 0; i < 8; i += 1) {
                lump[HEADER_BYTES + y * strideBytes + unit + i] =
                    bytes[unit + (odd ? (i + 4) % 8 : i)] ?? 0;
            }
        }
    });
    s.palette.forEach((entry, i) =>
        view.setUint16(HEADER_BYTES + strideBytes * s.height + i * 2, entry),
    );
    return lump;
}

/** A sprite lump of one opaque colour, packed as the WAD stores sprites (name's top bit set). */
export function packedSpriteLump(
    name: string,
    colour: number,
): { name: string; data: Uint8Array; packedSize: number; plain: Uint8Array } {
    const plain = buildSprite({
        width: 4,
        height: 2,
        tileheight: 2,
        pixels: [
            [1, 1, 1, 1],
            [1, 1, 1, 1],
        ],
        palette: [0, colour | 1],
    });
    return { name, data: encodeSpriteLz(tokenizeSpriteLz(plain)), packedSize: plain.length, plain };
}

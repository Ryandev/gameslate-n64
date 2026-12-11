/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Synthetic sprites only: every header, pixel and palette value here is made up.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeSpriteLz } from './sprite-lz.js';
import { D64_ICON_SPRITES, spriteToRgba } from './sprite.js';

interface SyntheticSprite {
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
function buildSprite(s: SyntheticSprite): Uint8Array {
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

function rgbaAt(image: { width: number; rgba: Uint8Array }, x: number, y: number): number[] {
    const at = (y * image.width + x) * 4;
    return Array.from(image.rgba.slice(at, at + 4));
}

/* Index i shows grey level i (5-bit), opaque unless i is 0. */
const GREY_PALETTE = Array.from({ length: 16 }, (_, i) =>
    i === 0 ? 0 : (i << 11) | (i << 6) | (i << 1) | 1,
);

/* Grey level i as 8 bits: 5-bit i widened by bit replication. */
function widenedGrey(i: number): number {
    return (i << 3) | (i >> 2);
}

function indexImage(
    width: number,
    height: number,
    at: (x: number, y: number) => number,
): number[][] {
    return Array.from({ length: height }, (_, y) =>
        Array.from({ length: width }, (_, x) => at(x, y)),
    );
}

describe('spriteToRgba', () => {
    it('reads 4-bit pixels high nibble first, through the palette', () => {
        const image = spriteToRgba(
            buildSprite({
                width: 3,
                height: 1,
                tileheight: 1,
                pixels: [[1, 2, 3]],
                palette: GREY_PALETTE,
            }),
        );
        expect(image).toMatchObject({ width: 3, height: 1 });
        expect(image.rgba).toHaveLength(12);
        expect([rgbaAt(image, 0, 0), rgbaAt(image, 1, 0), rgbaAt(image, 2, 0)]).toEqual([
            [8, 8, 8, 255],
            [16, 16, 16, 255],
            [24, 24, 24, 255],
        ]);
    });

    it('undoes the odd-row swap of the 4-byte halves in every 8-byte unit', () => {
        /* 20 pixels wide: a 16-byte stride, two units, so a swap across units would show. */
        const pixels = indexImage(20, 4, (x, y) => (x + y) % 16);
        const image = spriteToRgba(
            buildSprite({ width: 20, height: 4, tileheight: 4, pixels, palette: GREY_PALETTE }),
        );
        for (let y = 0; y < 4; y += 1) {
            for (let x = 0; x < 20; x += 1) {
                expect(rgbaAt(image, x, y)[0], `${x},${y}`).toBe(widenedGrey((x + y) % 16));
            }
        }
    });

    it('counts odd rows from the start of each strip', () => {
        /* Strips of 3 rows: image row 3 is row 0 of strip 1, stored unswapped. */
        const pixels = indexImage(16, 7, x => (x % 15) + 1);
        const image = spriteToRgba(
            buildSprite({ width: 16, height: 7, tileheight: 3, pixels, palette: GREY_PALETTE }),
        );
        for (let y = 0; y < 7; y += 1) {
            expect(
                Array.from({ length: 16 }, (_, x) => rgbaAt(image, x, y)[0]),
                `row ${y}`,
            ).toEqual(Array.from({ length: 16 }, (_, x) => widenedGrey((x % 15) + 1)));
        }
    });

    it('widens 5-bit channels by bit replication, each from its own bits', () => {
        /* Red 31, green 16, blue 1, opaque. */
        const palette = [(31 << 11) | (16 << 6) | (1 << 1) | 1];
        const image = spriteToRgba(
            buildSprite({ width: 1, height: 1, tileheight: 1, pixels: [[0]], palette }),
        );
        expect(rgbaAt(image, 0, 0)).toEqual([255, 132, 8, 255]);
    });

    it('takes transparency from the alpha bit only, keeping the colour where it is clear', () => {
        const palette = [0x2001, (31 << 11) | (31 << 6) | (31 << 1)];
        const image = spriteToRgba(
            buildSprite({ width: 2, height: 1, tileheight: 1, pixels: [[0, 1]], palette }),
        );
        expect(rgbaAt(image, 0, 0)).toEqual([33, 0, 0, 255]);
        expect(rgbaAt(image, 1, 0)).toEqual([255, 255, 255, 0]);
    });

    it('drops the padding columns', () => {
        const pixels = indexImage(17, 2, () => 5);
        const image = spriteToRgba(
            buildSprite({ width: 17, height: 2, tileheight: 2, pixels, palette: GREY_PALETTE }),
        );
        expect(image.rgba).toHaveLength(17 * 2 * 4);
        expect(rgbaAt(image, 16, 1)).toEqual([41, 41, 41, 255]);
    });

    const ONE_PIXEL = { width: 1, height: 1, tileheight: 1, pixels: [[0]], palette: GREY_PALETTE };

    it.each([
        [
            'an 8 bpp sprite with its own palette',
            { ...ONE_PIXEL, format: -1, cmpsize: 8 },
            /8 bpp.*256-colour palette.*not supported/,
        ],
        [
            'an 8 bpp sprite with an external palette',
            { ...ONE_PIXEL, format: -1, cmpsize: 5 },
            /8 bpp.*external palette.*not supported/,
        ],
        ['pixel data of the wrong size', { ...ONE_PIXEL, cmpsize: 9 }, /pixel data of 9 bytes/],
        ['a strip count that does not fit the rows', { ...ONE_PIXEL, tiles: 2 }, /2 strips/],
        [
            'a lump with bytes after the palette',
            { ...ONE_PIXEL, extraBytes: 2 },
            /lump of 58 bytes, expected 56/,
        ],
        ['an empty image', { ...ONE_PIXEL, width: 0, pixels: [[]] }, /empty image/],
    ])('refuses %s', (_name, sprite, error) => {
        expect(() => spriteToRgba(buildSprite(sprite))).toThrow(error);
    });

    it('refuses a lump shorter than the header', () => {
        expect(() => spriteToRgba(new Uint8Array(15))).toThrow(/shorter than the 16-byte header/);
    });
});

describe('D64_ICON_SPRITES', () => {
    it('names the plasma pickup PLSMA0, not the held rifle PLASA0', () => {
        expect(D64_ICON_SPRITES.weapon_plasma_rifle).toBe('PLSMA0');
        expect(Object.values(D64_ICON_SPRITES)).not.toContain('PLASA0');
        expect(new Set(Object.values(D64_ICON_SPRITES)).size).toBe(14);
    });
});

/* Against the player's own lumps (see sprite-lz.test.ts for the folder's layout). */
const LUMPS = process.env.D64_LUMPS;

describe.runIf(LUMPS)("the icon sprites of the player's Doom 64", () => {
    const files = new Map<string, { file: string; size: number }>();

    beforeAll(() => {
        if (LUMPS === undefined) throw new Error('D64_LUMPS is not set');
        for (const line of readFileSync(join(LUMPS, 'index.txt'), 'utf8').trim().split('\n')) {
            const space = line.lastIndexOf(' ');
            const file = line.slice(0, space);
            const name = file.replace(/^\d+-/, '').replace(/\.bin$/, '');
            /* The game's lookup takes the first lump of a name. */
            if (!files.has(name)) files.set(name, { file, size: Number(line.slice(space + 1)) });
        }
    });

    it.each(Object.entries(D64_ICON_SPRITES))(
        '%s (%s) unpacks to an image the size its header gives',
        (_id, name) => {
            if (LUMPS === undefined) throw new Error('D64_LUMPS is not set');
            const entry = files.get(name);
            if (entry === undefined) throw new Error(`${name} is not in the index`);
            const lump = decodeSpriteLz(
                new Uint8Array(readFileSync(join(LUMPS, entry.file))),
                entry.size,
            );
            const view = new DataView(lump.buffer);
            const image = spriteToRgba(lump);
            expect([image.width, image.height]).toEqual([view.getUint16(10), view.getUint16(12)]);
            expect(image.rgba).toHaveLength(image.width * image.height * 4);
            const alphas = new Set(
                Array.from({ length: image.width * image.height }, (_, i) => image.rgba[i * 4 + 3]),
            );
            expect([...alphas].every(a => a === 0 || a === 255)).toBe(true);
            expect(alphas.has(255)).toBe(true);
        },
    );
});

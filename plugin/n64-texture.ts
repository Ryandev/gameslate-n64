import type { AssetOutput } from '@gameslate/sdk';

/*
 * The N64's texture formats, decoded to 8-bit RGBA for the app's icons. The pictures come from the
 * player's ROM on their PC and are never committed (data-licensing.md).
 */

const RGBA16_BYTES = 2;
const CI4_PALETTE_COLOURS = 16;
/* an icon is drawn this many times as large, square pixels: the app would scale a small one blurred */
const ICON_SCALE = 4;

const fiveToEight = (x: number) => (x << 3) | (x >> 2);

/** RGBA 5-5-5-1 (big-endian, as the N64 stores it) as 8-bit RGBA. */
export function rgba16ToRgba(bytes: Uint8Array): Uint8Array {
    const out = new Uint8Array((bytes.length / RGBA16_BYTES) * 4);
    for (let i = 0, o = 0; i + 1 < bytes.length; i += RGBA16_BYTES, o += 4) {
        const v = ((bytes[i] ?? 0) << 8) | (bytes[i + 1] ?? 0);
        out[o] = fiveToEight((v >> 11) & 0x1f);
        out[o + 1] = fiveToEight((v >> 6) & 0x1f);
        out[o + 2] = fiveToEight((v >> 1) & 0x1f);
        out[o + 3] = v & 1 ? 0xff : 0;
    }
    return out;
}

/** RGBA 8-8-8-8: already 8-bit RGBA, copied so the source stays untouched. */
export const rgba32ToRgba = (bytes: Uint8Array): Uint8Array => bytes.slice();

/** CI4: two 4-bit palette indices per byte, high nibble first, into a 16-colour RGBA16 palette. */
export function ci4ToRgba(indices: Uint8Array, palette: Uint8Array): Uint8Array {
    if (palette.length !== CI4_PALETTE_COLOURS * RGBA16_BYTES)
        throw new Error(`a CI4 palette is 32 bytes, not ${palette.length}`);
    const colours = rgba16ToRgba(palette);
    const out = new Uint8Array(indices.length * 2 * 4);
    indices.forEach((b, i) => {
        out.set(colours.subarray((b >> 4) * 4, (b >> 4) * 4 + 4), i * 8);
        out.set(colours.subarray((b & 0xf) * 4, (b & 0xf) * 4 + 4), i * 8 + 4);
    });
    return out;
}

/** CI8: one palette index per byte into a 256-colour RGBA16 palette. */
export function ci8ToRgba(indices: Uint8Array, palette: Uint8Array): Uint8Array {
    if (palette.length !== 256 * RGBA16_BYTES) throw new Error(`a CI8 palette is 512 bytes, not ${palette.length}`);
    const colours = rgba16ToRgba(palette);
    const out = new Uint8Array(indices.length * 4);
    indices.forEach((b, i) => out.set(colours.subarray(b * 4, b * 4 + 4), i * 4));
    return out;
}

function scaleUp(pixels: Uint8Array, width: number, height: number, by: number): Uint8Array {
    const out = new Uint8Array(width * by * height * by * 4);
    for (let y = 0; y < height * by; y++)
        for (let x = 0; x < width * by; x++) {
            const from = (Math.floor(y / by) * width + Math.floor(x / by)) * 4;
            out.set(pixels.subarray(from, from + 4), (y * width * by + x) * 4);
        }
    return out;
}

/** An RGBA picture (square unless a height is given) as an icon output, refusing one with no opaque pixel (a wrong offset). */
export function iconOutput(id: string, rgba: Uint8Array, width: number, height = width): AssetOutput {
    if (rgba.length !== width * height * 4) throw new Error(`the ${id} icon is not ${width} × ${height}`);
    if (!rgba.some((v, i) => i % 4 === 3 && v !== 0)) throw new Error(`the ${id} icon is empty`);
    return {
        kind: 'image',
        id,
        purpose: 'icon',
        encoding: { format: 'webp', lossless: true },
        width: width * ICON_SCALE,
        height: height * ICON_SCALE,
        pixels: scaleUp(rgba, width, height, ICON_SCALE),
    };
}

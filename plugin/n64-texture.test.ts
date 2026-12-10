import { describe, expect, it } from 'vitest';
import { ci4ToRgba, ci8ToRgba, iconOutput, rgba16ToRgba } from './n64-texture.js';

describe('N64 textures', () => {
    it('reads RGBA 5-5-5-1 as 8-bit, alpha from the low bit', () => {
        /* pure red, opaque; then pure blue, clear */
        expect([...rgba16ToRgba(new Uint8Array([0xf8, 0x01, 0x00, 0x3e]))]).toEqual([255, 0, 0, 255, 0, 0, 255, 0]);
    });

    it('reads CI4 high nibble first through its palette', () => {
        const palette = new Uint8Array(32);
        palette.set([0xf8, 0x01], 1 * 2); /* colour 1: opaque red */
        palette.set([0x07, 0xc1], 2 * 2); /* colour 2: opaque green */
        expect([...ci4ToRgba(new Uint8Array([0x12]), palette)]).toEqual([255, 0, 0, 255, 0, 255, 0, 255]);
    });

    it('reads CI8 one index per byte through its palette', () => {
        const palette = new Uint8Array(512);
        palette.set([0xf8, 0x01], 200 * 2);
        expect([...ci8ToRgba(new Uint8Array([200, 0]), palette)]).toEqual([255, 0, 0, 255, 0, 0, 0, 0]);
        expect(() => ci8ToRgba(new Uint8Array(1), new Uint8Array(32))).toThrow(/512 bytes/);
    });

    it('refuses a palette that is not 16 colours', () => {
        expect(() => ci4ToRgba(new Uint8Array(1), new Uint8Array(30))).toThrow(/32 bytes/);
    });

    it('draws an icon four times as large', () => {
        const rgba = new Uint8Array(2 * 2 * 4);
        rgba.set([255, 255, 255, 255], 0);
        const out = iconOutput('x', rgba, 2);
        if (out.kind !== 'image') throw new Error('not an image');
        expect([out.width, out.height, out.purpose]).toEqual([8, 8, 'icon']);
        expect([...out.pixels.subarray(3 * 4, 3 * 4 + 4)]).toEqual([255, 255, 255, 255]);
        expect([...out.pixels.subarray(4 * 4, 4 * 4 + 4)]).toEqual([0, 0, 0, 0]);
    });

    it('draws a wide icon at its own shape', () => {
        const rgba = new Uint8Array(3 * 2 * 4);
        rgba.set([255, 255, 255, 255], (1 * 3 + 2) * 4); /* the bottom-right pixel */
        const out = iconOutput('wide', rgba, 3, 2);
        if (out.kind !== 'image') throw new Error('not an image');
        expect([out.width, out.height]).toEqual([12, 8]);
        expect([...out.pixels.subarray((7 * 12 + 11) * 4, (7 * 12 + 11) * 4 + 4)]).toEqual([255, 255, 255, 255]);
        expect([...out.pixels.subarray((7 * 12 + 7) * 4, (7 * 12 + 7) * 4 + 4)]).toEqual([0, 0, 0, 0]);
    });

    it('refuses an empty or wrongly sized icon', () => {
        expect(() => iconOutput('x', new Uint8Array(16), 2)).toThrow(/empty/);
        expect(() => iconOutput('x', new Uint8Array(12), 2)).toThrow(/not 2 × 2/);
    });
});

import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { inflateRaw, inflateRawPrefix } from './inflate.js';

/* made-up bytes: text that packs well, and a run that a stored block keeps as it is */
const TEXT = new TextEncoder().encode('a packed stream, then the next one '.repeat(40));
const NOISE = Uint8Array.from({ length: 300 }, (_, i) => (i * 167 + 13) & 0xff);
const TRAILER = [0x11, 0x72, 0xaa];

describe('inflateRawPrefix', () => {
    it.each([
        ['stored', NOISE, 0],
        ['fixed or dynamic Huffman', TEXT, 9],
    ])('unpacks a %s stream with bytes after it, and says how many were its own', (_, data, level) => {
        const packed = deflateRawSync(data, { level });
        const { bytes, consumed } = inflateRawPrefix(Uint8Array.from([...packed, ...TRAILER]));
        expect(bytes).toEqual(new Uint8Array(data));
        expect(consumed).toBe(packed.length);
    });

    it('is what inflateRaw unpacks', () => {
        expect(inflateRaw(deflateRawSync(TEXT))).toEqual(inflateRawPrefix(deflateRawSync(TEXT)).bytes);
    });
});

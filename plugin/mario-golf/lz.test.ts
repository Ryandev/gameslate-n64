import { describe, expect, it } from 'vitest';
import { decodeLz } from './lz.js';

/* big-endian words, after the two header words the decoder skips */
const stream = (...words: number[]) => new Uint8Array([0, 0, ...words].flatMap(w => [w >> 8, w & 0xff]));
const words = (bytes: Uint8Array) => Array.from({ length: bytes.length / 2 }, (_, i) => ((bytes[2 * i] ?? 0) << 8) | (bytes[2 * i + 1] ?? 0));
/* a reference word: (distance << 5) | (length - 2) */
const ref = (distance: number, length: number) => (distance << 5) | (length - 2);
const END = 0;

describe("Mario Golf's LZ decoder", () => {
    it('reads a zero control word as sixteen literals', () => {
        const literals = Array.from({ length: 16 }, (_, i) => 0x100 + i);
        /* control 0x8000: the first item is a reference, the end */
        expect(words(decodeLz(stream(0, ...literals, 0x8000, END)))).toEqual(literals);
    });

    it("reads a control word's bits from the top: 0 a literal, 1 a reference", () => {
        /* 0b011…: a literal, a copy of 3 words from 1 back (overlapping what it writes), then the end */
        expect(words(decodeLz(stream(0x6000, 0xabcd, ref(1, 3), END)))).toEqual([0xabcd, 0xabcd, 0xabcd, 0xabcd]);
    });

    it('copies from further back, and takes the next control word after sixteen items', () => {
        /* 0b0010 then thirteen 0s: two literals, a copy of the two, thirteen more literals */
        const thirteen = Array.from({ length: 13 }, (_, i) => i + 1);
        const out = words(decodeLz(stream(0x2000, 0x11, 0x22, ref(2, 2), ...thirteen, 0x8000, END)));
        expect(out).toEqual([0x11, 0x22, 0x11, 0x22, ...thirteen]);
    });

    it('refuses a stream that ends without its end word', () => {
        expect(() => decodeLz(stream(0x6000, 0xabcd))).toThrow(/runs past/);
    });

    it('refuses a reference to before the start, or to nowhere', () => {
        expect(() => decodeLz(stream(0x6000, 0xabcd, ref(2, 2), END))).toThrow(/refers 2 words back/);
        expect(() => decodeLz(stream(0x6000, 0xabcd, ref(0, 3), END))).toThrow(/refers 0 words back/);
    });
});

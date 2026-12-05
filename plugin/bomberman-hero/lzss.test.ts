import { describe, expect, it } from 'vitest';
import { unpackLzss } from './lzss.js';
import { packLiterals } from './synthetic-rom.js';

/* a stream with its u32 little-endian length first */
function stream(...bytes: number[]): Uint8Array {
    const out = new Uint8Array(4 + bytes.length);
    new DataView(out.buffer).setUint32(0, bytes.length, true);
    out.set(bytes, 4);
    return out;
}

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const A = 0x41;
const B = 0x42;
const C = 0x43;

describe("Bomberman Hero's LZSS", () => {
    it('reads a set flag bit as a literal, low bit first', () => {
        const bytes = new TextEncoder().encode('Bomberman Hero map');
        expect(text(unpackLzss(packLiterals(bytes), 0, packLiterals(bytes).length))).toBe('Bomberman Hero map');
    });

    it('copies a reference from the window, which starts writing 18 bytes from its end', () => {
        /* three literals land at 4078, 4079, 4080; a reference to 4078 (0xFEE) of length 3 copies them */
        const s = stream(0b0111, A, B, C, 0xee, 0xf0);
        expect(text(unpackLzss(s, 0, s.length))).toBe('ABCABC');
    });

    it('takes the length from the low nibble plus 3, and copies a run over itself', () => {
        const s = stream(0b01, A, 0xee, 0xf2);
        expect(text(unpackLzss(s, 0, s.length))).toBe('AAAAAA');
    });

    it('reads the window as zeros before anything is written there', () => {
        const s = stream(0b0, 0x00, 0x01);
        expect([...unpackLzss(s, 0, s.length)]).toEqual([0, 0, 0, 0]);
    });

    it('starts at the given offset', () => {
        const s = new Uint8Array([9, 9, ...stream(0b1, A)]);
        expect(text(unpackLzss(s, 2, s.length))).toBe('A');
    });

    it('refuses a stream that runs past its file or ends inside a reference', () => {
        const s = stream(0b0111, A, B, C, 0xee, 0xf0);
        expect(() => unpackLzss(s, 0, s.length - 1)).toThrow(/runs past its file/);
        const cut = stream(0b0, 0xee);
        expect(() => unpackLzss(cut, 0, cut.length)).toThrow(/ends inside a reference/);
        expect(() => unpackLzss(new Uint8Array(3), 0, 3)).toThrow(/no packed length/);
    });
});

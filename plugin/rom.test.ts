import { describe, expect, it } from 'vitest';
import { headerBuildId, peekBuildId, readRom, romOrder, toBigEndian } from './rom.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

describe('N64 ROM byte orders', () => {
    /* the first word, and the header's game code and version at 0x3B..0x3F */
    const z64 = new Uint8Array(0x40);
    z64.set([0x80, 0x37, 0x12, 0x40]);
    z64.set([...'NKTE'].map(c => c.charCodeAt(0)), 0x3b);
    const swap = (b: Uint8Array, step: number) => toBigEndian(b, step === 2 ? 'v64' : 'n64');

    it.each([
        ['z64', z64],
        ['v64', swap(z64, 2)],
        ['n64', swap(z64, 4)],
    ])('reads the build id from a .%s dump', (order, bytes) => {
        expect(romOrder(bytes)).toBe(order);
        expect(peekBuildId(file('rom', bytes))).toBe('NKTE.0');
        expect(headerBuildId(readRom(file('rom', bytes)).bytes)).toBe('NKTE.0');
    });

    it('is not fooled by a file that is not a ROM', () => {
        expect(peekBuildId(file('notes.txt', new Uint8Array(0x40).fill(0x20)))).toBeNull();
    });
});

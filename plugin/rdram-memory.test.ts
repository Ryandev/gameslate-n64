import { describe, expect, it } from 'vitest';
import { rdramMemory } from './rdram-memory.js';

describe('rdramMemory', () => {
    const memory = rdramMemory(new Uint8Array([1, 2, 3, 4]), 'TEST.0');

    it.each([
        ['the start of KSEG0', 0x80000000n, 2, [1, 2]],
        ['the last bytes', 0x80000002n, 2, [3, 4]],
        ['past the end', 0x80000003n, 2, null],
        ['a null pointer', 0n, 2, null],
        ['KSEG1', 0xa0000000n, 2, null],
    ])('%s', (_, address, n, bytes) => {
        const read = memory.read(address, n);
        expect(read === null ? null : [...read.data]).toEqual(bytes);
        expect(memory.isValidRange(address, n)).toBe(bytes !== null);
    });
});

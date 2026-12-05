import { describe, expect, it } from 'vitest';
import { mio0Decode } from './mio0.js';

describe('MIO0', () => {
    it('copies literals and back-references', () => {
        /* "abc", then 6 bytes from 3 back, then "d": layout bits 1 1 1 0 1 */
        const block = new Uint8Array([
            ...[0x4d, 0x49, 0x4f, 0x30], ...[0, 0, 0, 10], ...[0, 0, 0, 20], ...[0, 0, 0, 22],
            ...[0xe8, 0, 0, 0],
            ...[0x30, 0x02],
            ...'abcd'.split('').map(c => c.charCodeAt(0)),
        ]);
        expect(new TextDecoder().decode(mio0Decode(block))).toBe('abcabcabcd');
    });

    it('refuses a block without its magic', () => {
        expect(() => mio0Decode(new Uint8Array(16))).toThrow(/no MIO0 block/);
    });
});

import { describe, expect, it } from 'vitest';
import { encodeBoardSpaces } from './spaces.encode.js';
import { parseBoardSpaces } from './spaces.js';

describe('parseBoardSpaces', () => {
    it('reads the spaces scaled by 5, both chain tables, and keeps the flags word', () => {
        const bytes = encodeBoardSpaces(
            [
                { type: 7, raw: [10, 0, -20] },
                { type: 1, raw: [40, 2, -20] },
                { flags: 0x8000, type: 0, raw: [70, 0, 5.5] },
            ],
            [[0, 1, 2], [2]],
            [[1]],
        );
        expect(parseBoardSpaces(bytes, 'test')).toEqual({
            spaces: [
                { flags: 0, type: 7, pos: [50, 0, -100] },
                { flags: 0, type: 1, pos: [200, 10, -100] },
                { flags: 0x8000, type: 0, pos: [350, 0, 27.5] },
            ],
            spareChains: [[1]],
            chains: [[0, 1, 2], [2]],
        });
    });

    it('refuses what the game would misread', () => {
        const ok = (types: number[], chains: number[][]) =>
            encodeBoardSpaces(
                types.map(type => ({ type, raw: [0, 0, 0] })),
                chains,
            );
        expect(() => parseBoardSpaces(ok([1, 10], [[0, 1]]), 't')).toThrow(/type 10, past SPACE_TYPE_TOTAL/);
        expect(() => parseBoardSpaces(ok([1, 2], [[0, 2]]), 't')).toThrow(/chain 0\[1\] is space 2 of 2/);
        expect(() => parseBoardSpaces(ok([1, 2], []), 't')).toThrow(/no chains/);
        expect(() => parseBoardSpaces(ok([], [[0]]), 't')).toThrow(/bad space count 0/);
        expect(() => parseBoardSpaces(new Uint8Array(10), 't')).toThrow(/header too short/);
        const far = encodeBoardSpaces([{ type: 1, raw: [5000, 0, 0] }], [[0]]);
        expect(() => parseBoardSpaces(far, 't')).toThrow(/coordinate out of range/);
        expect(() => parseBoardSpaces(encodeBoardSpaces([{ type: 1, raw: [0, 0, 0] }], [[0]], [[1]]), 't')).toThrow(/chain 0\[0\] is space 1 of 1/);
        expect(() => parseBoardSpaces(ok([1], [[]]), 't')).toThrow(/chain 0 has bad length 0/);
        const nan = encodeBoardSpaces([{ type: 1, raw: [0, Number.NaN, 0] }], [[0]]);
        expect(() => parseBoardSpaces(nan, 't')).toThrow(/coordinate out of range/);
        const pastEnd = ok([1, 2], [[0, 1]]);
        new DataView(pastEnd.buffer).setUint16(pastEnd.length - 8, pastEnd.length);
        expect(() => parseBoardSpaces(pastEnd, 't')).toThrow(/chain 0 past end/);
        /* room for 129 table entries, so only the count is wrong */
        const manyChains = new Uint8Array(1024);
        manyChains.set(ok([1], [[0]]));
        new DataView(manyChains.buffer).setUint16(4, 129);
        expect(() => parseBoardSpaces(manyChains, 't')).toThrow(/bad chain table \(129 at/);
        const cut = ok([1, 2], [[0, 1]]);
        expect(() => parseBoardSpaces(cut.subarray(0, cut.length - 2), 't')).toThrow(/chain 0 has bad length 2/);
    });
});

import { describe, expect, it } from 'vitest';
import { append, extent } from './arrays.js';

describe('array folds without argument spreads (arrays.ts)', () => {
    it('takes the least and greatest, in any order', () => {
        expect(extent([3, -7, 12, 0], 'values')).toEqual({ min: -7, max: 12 });
        expect(extent(new Set([5]), 'values')).toEqual({ min: 5, max: 5 });
    });

    it('refuses no values, and a value that is not a finite number', () => {
        expect(() => extent([], 'floor heights')).toThrow(/^no floor heights$/);
        for (const bad of [Number.NaN, Infinity, -Infinity]) {
            expect(() => extent([1, bad, 2], 'floor heights')).toThrow(new RegExp(`floor heights include ${bad}`));
        }
    });

    /* the sandbox's QuickJS refuses a call of more than 65535 arguments, as Math.min(...xs) would make */
    it('folds and appends more values than a call takes arguments', () => {
        const values = Array.from({ length: 300_000 }, (_, i) => i % 1000);
        values.push(-5);
        expect(extent(values, 'values')).toEqual({ min: -5, max: 999 });
        const into = [1];
        append(into, values);
        expect(into).toHaveLength(300_002);
        expect(into.at(-1)).toBe(-5);
    });
});

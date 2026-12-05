import { describe, expect, it } from 'vitest';
import { decodeVpk0, Vpk0Error, VPK0_MAX_OUTPUT_BYTES } from './vpk0.js';
import { BitWriter, encodeVpk0, writeHeader, writeTree, type Vpk0Item, type WidthTree } from './vpk0.encode.js';
import { vpk0GoldenInput, vpk0GoldenOutput } from './vpk0.golden.js';

const hex = (text: string): Uint8Array => Uint8Array.from(Buffer.from(text.replace(/\s/g, ''), 'hex'));
const leaf = (width: number): WidthTree => ({ width });
const branch = (zero: WidthTree, one: WidthTree): WidthTree => ({ zero, one });
const lit = (byte: number): Vpk0Item => ({ literal: byte });
const copy = (codes: number[], length: number): Vpk0Item => ({ codes, length });
const lits = (bytes: number[]): Vpk0Item[] => bytes.map(lit);
const WORKED = '76706B30 00000006 00 00C0920EA00000';
const UNIT_BITS = 16;

function reasonOf(run: () => unknown): string {
    try {
        run();
    } catch (error) {
        if (error instanceof Vpk0Error) {
            return error.reason;
        }
        throw error;
    }
    throw new Error('expected a throw');
}

/*
 * Writes the header and trees, then enough padding literals that the bits `tail` writes end
 * exactly on a 16-bit unit, so the input holds not one bit more than `tail` asks for.
 */
function cutAfter(mode: number, trees: [WidthTree | undefined, WidthTree | undefined], tail: (w: BitWriter) => void): Uint8Array {
    for (let padding = 0; padding < UNIT_BITS; padding += 1) {
        const w = writeHeader(new BitWriter(), 1000, mode);
        writeTree(w, trees[0]);
        writeTree(w, trees[1]);
        for (let i = 0; i < padding; i += 1) {
            w.raw('0').bits(0x41, 8);
        }
        tail(w);
        if (w.length % UNIT_BITS === 0) {
            return w.toBytes(2);
        }
    }
    throw new Error('no alignment found');
}

/* `count` leaves pushed, then joined into one tree (stack depth `count`, 2*count - 1 nodes). */
function writeDeepTree(w: BitWriter, count: number): BitWriter {
    for (let i = 0; i < count; i += 1) {
        w.raw('0').bits(1, 8);
    }
    for (let i = 1; i < count; i += 1) {
        w.raw('1');
    }
    return w.raw('1');
}

/* A left-leaning chain: never deeper than two entries, 2*leaves - 1 nodes. */
function writeChainTree(w: BitWriter, leaves: number): BitWriter {
    w.raw('0').bits(1, 8);
    for (let i = 1; i < leaves; i += 1) {
        w.raw('0').bits(1, 8).raw('1');
    }
    return w.raw('1');
}

describe('decodeVpk0: the spec example', () => {
    it('decodes the worked example', () => {
        expect(decodeVpk0(hex(WORKED))).toEqual(hex('414141414141'));
    });

    it('decodes it cut to 14 bytes and refuses it cut to 13 (the odd byte is unusable)', () => {
        expect(decodeVpk0(hex(WORKED).subarray(0, 14))).toEqual(hex('414141414141'));
        expect(reasonOf(() => decodeVpk0(hex(WORKED).subarray(0, 13)))).toBe('truncated');
    });

    it('starts at the given offset', () => {
        expect(decodeVpk0(Uint8Array.from([0xee, 0xee, 0xee, ...hex(WORKED)]), 3)).toEqual(hex('414141414141'));
    });

    it('matches the original routine (run as a black box on the dev machine) on the golden stream', () => {
        expect(decodeVpk0(hex(vpk0GoldenInput))).toEqual(hex(vpk0GoldenOutput));
    });
});

describe('decodeVpk0: trees', () => {
    it('decodes a literal-only file with two empty trees', () => {
        expect(decodeVpk0(encodeVpk0({ size: 3, mode: 0, items: lits([1, 2, 3]) }))).toEqual(hex('010203'));
    });

    it('reads the trees even when S = 0', () => {
        expect(decodeVpk0(encodeVpk0({ size: 0, mode: 0, items: [] }))).toEqual(new Uint8Array(0));
        expect(reasonOf(() => decodeVpk0(hex('76706B30 00000000 00')))).toBe('truncated');
    });

    it('follows branch bits: 0 to the first-pushed subtree, 1 to the second', () => {
        const distance = branch(leaf(1), branch(leaf(3), leaf(6)));
        const lengths = branch(leaf(2), leaf(5));
        const items = [...lits([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), copy([1], 3), copy([5], 20), copy([30], 2)];
        const out = decodeVpk0(encodeVpk0({ size: 35, mode: 0, distance, lengths, items }));
        expect(Array.from(out.subarray(10, 13))).toEqual([10, 10, 10]);
        expect(Array.from(out.subarray(13, 33))).toEqual([9, 10, 10, 10, 10, 9, 10, 10, 10, 10, 9, 10, 10, 10, 10, 9, 10, 10, 10, 10]);
        expect(Array.from(out.subarray(33))).toEqual([4, 5]);
    });

    it('ignores unreachable leaves of any width', () => {
        const w = writeHeader(new BitWriter(), 2, 0);
        w.raw('0').bits(1, 8).raw('0').bits(0, 8).raw('1').raw('1');
        w.raw('0').bits(2, 8).raw('0').bits(200, 8).raw('1').raw('1');
        w.raw('0').bits(0x33, 8).raw('1').raw('0').raw('1').raw('0').bits(1, 2);
        expect(decodeVpk0(w.toBytes())).toEqual(hex('3333'));
    });

    it('accepts 64 nodes across both trees and a stack of 20 in each', () => {
        const w = writeHeader(new BitWriter(), 0, 0);
        writeChainTree(w, 32);
        writeTree(w, leaf(1));
        expect(decodeVpk0(w.toBytes())).toEqual(new Uint8Array(0));
        const deep = writeHeader(new BitWriter(), 0, 0);
        writeDeepTree(writeDeepTree(deep, 20), 1);
        expect(decodeVpk0(deep.toBytes())).toEqual(new Uint8Array(0));
        const second = writeHeader(new BitWriter(), 0, 0);
        writeDeepTree(writeDeepTree(second, 1), 20);
        expect(decodeVpk0(second.toBytes())).toEqual(new Uint8Array(0));
    });
});

describe('decodeVpk0: copies', () => {
    const plain = { mode: 0, distance: leaf(4), lengths: leaf(4) } as const;

    it('repeats a pattern when the distance is shorter than the length', () => {
        const items = [...lits([1, 2, 3]), copy([3], 7)];
        expect(decodeVpk0(encodeVpk0({ ...plain, size: 10, items }))).toEqual(hex('01020301020301020301'));
    });

    it('copies nothing for length 0 but still checks the distance', () => {
        expect(decodeVpk0(encodeVpk0({ ...plain, size: 2, items: [lit(1), copy([1], 0), lit(2)] }))).toEqual(hex('0102'));
        expect(reasonOf(() => decodeVpk0(encodeVpk0({ ...plain, size: 2, items: [lit(1), copy([2], 0), lit(2)] })))).toBe('distance');
    });

    it.each([1, 16])('reads fields of width %i', (width) => {
        const max = 2 ** width - 1;
        const size = Math.min(max, 3) + 1;
        const items = [lit(7), copy([1], Math.min(max, 3))];
        const out = decodeVpk0(encodeVpk0({ size, mode: 0, distance: leaf(width), lengths: leaf(width), items }));
        expect(out).toEqual(new Uint8Array(size).fill(7));
    });

    it('reads a 16-bit distance and length at their maximum', () => {
        const items: Vpk0Item[] = [lit(5), copy([1], 65535), copy([65535], 1)];
        const out = decodeVpk0(encodeVpk0({ size: 65537, mode: 0, distance: leaf(16), lengths: leaf(16), items }));
        expect(out).toEqual(new Uint8Array(65537).fill(5));
    });
});

describe('decodeVpk0: four-byte-sample distances', () => {
    const sample = { distance: branch(leaf(2), leaf(5)), lengths: leaf(5) } as const;
    const nine = lits([1, 2, 3, 4, 5, 6, 7, 8, 9]);

    it.each([
        ['unit count 3: 4 back', [3], 6],
        ['unit count 4: 8 back', [4], 2],
        ['escape 0 then 2: 1 back', [0, 2], 9],
        ['escape 1 then 2: 2 back', [1, 2], 8],
        ['escape 2 then 3: 7 back', [2, 3], 3],
        ['escape 0 then 3: 5 back', [0, 3], 5],
    ])('%s', (_label, codes, expected) => {
        const out = decodeVpk0(encodeVpk0({ ...sample, mode: 1, size: 10, items: [...nine, copy(codes, 1)] }));
        expect(out[9]).toBe(expected);
    });

    it('takes the second number as is even when it is an escape code (q = 2 is not re-escaped)', () => {
        const out = decodeVpk0(encodeVpk0({ ...sample, mode: 1, size: 10, items: [...nine, copy([2, 2], 1)] }));
        expect(out[9]).toBe(7);
    });

    it('treats any non-zero mode byte as sample mode', () => {
        const out = decodeVpk0(encodeVpk0({ ...sample, mode: 0x80, size: 10, items: [...nine, copy([3], 1)] }));
        expect(out[9]).toBe(6);
    });

    it.each([
        ['escape 0 then 1: d = -3', [0, 1]],
        ['escape 2 then 1: d = -1', [2, 1]],
        ['escape 0 then 0: d = -7', [0, 0]],
    ])('refuses %s', (_label, codes) => {
        const file = encodeVpk0({ ...sample, mode: 1, size: 10, items: [...nine, copy(codes, 1)] });
        expect(reasonOf(() => decodeVpk0(file))).toBe('distance');
    });
});

describe('decodeVpk0: malformed header and trees', () => {
    it.each([-1, 17, 1.5])('refuses start offset %s', (offset) => {
        expect(() => decodeVpk0(hex(WORKED), offset)).toThrow(RangeError);
    });

    it('throws on input shorter than 8 bytes, even with bad magic', () => {
        expect(reasonOf(() => decodeVpk0(hex('76706B31 000000')))).toBe('truncated');
    });

    it('throws on bad magic', () => {
        expect(reasonOf(() => decodeVpk0(hex('76706B31 00000000')))).toBe('magic');
    });

    it('throws on a size above 64 MiB before reading the mode byte', () => {
        expect(reasonOf(() => decodeVpk0(hex('76706B30 04000001')))).toBe('size-limit');
        expect(reasonOf(() => decodeVpk0(hex(`76706B30 ${VPK0_MAX_OUTPUT_BYTES.toString(16).padStart(8, '0')}`)))).toBe('truncated');
    });

    it('throws when the mode byte is the odd trailing byte', () => {
        expect(reasonOf(() => decodeVpk0(hex('76706B30 00000000 00')))).toBe('truncated');
    });

    it('throws on a 65th tree node, counted at the leaf flag before its width is read', () => {
        const w = writeHeader(new BitWriter(), 0, 0);
        writeChainTree(w, 31);
        w.raw('0').bits(1, 8).raw('0').bits(1, 8).raw('0').bits(1, 8).raw('0');
        /* The flag bit is readable, but the unit ends before the leaf's 8 width bits. */
        expect(w.length % UNIT_BITS).toBeGreaterThan(UNIT_BITS - 8);
        expect(reasonOf(() => decodeVpk0(w.toBytes(2)))).toBe('tree-limit');
    });

    it('throws on a 65th node that is an internal node', () => {
        const w = writeHeader(new BitWriter(), 0, 0);
        writeChainTree(w, 31);
        w.raw('0').bits(1, 8).raw('0').bits(1, 8).raw('0').bits(1, 8).raw('1');
        expect(reasonOf(() => decodeVpk0(w.toBytes()))).toBe('tree-limit');
    });

    it('throws on a 21st stack entry, checked after the leaf width is read', () => {
        const w = writeHeader(new BitWriter(), 0, 0);
        writeChainTree(w, 3);
        writeDeepTree(w, 21);
        writeTree(w, undefined);
        expect(reasonOf(() => decodeVpk0(w.toBytes()))).toBe('tree-limit');
        const cut = writeHeader(new BitWriter(), 0, 0);
        writeChainTree(cut, 3);
        for (let i = 0; i < 20; i += 1) {
            cut.raw('0').bits(1, 8);
        }
        cut.raw('0');
        expect(cut.length % UNIT_BITS).toBeGreaterThan(UNIT_BITS - 8);
        expect(reasonOf(() => decodeVpk0(cut.toBytes(2)))).toBe('truncated');
    });

});

describe('decodeVpk0: malformed copies', () => {
    it.each([
        ['distance', [undefined, leaf(4)]],
        ['length', [leaf(4), undefined]],
    ] as const)('throws on a copy with an empty %s tree before reading any field', (_label, trees) => {
        expect(reasonOf(() => decodeVpk0(cutAfter(0, [trees[0], trees[1]], (w) => w.raw('1'))))).toBe('empty-tree');
    });

    it.each([0, 17])('throws on a distance width of %i before reading its bits', (width) => {
        expect(reasonOf(() => decodeVpk0(cutAfter(0, [leaf(width), leaf(4)], (w) => w.raw('1'))))).toBe('width');
    });

    it.each([0, 17])('throws on a length width of %i before reading its bits', (width) => {
        const file = cutAfter(0, [leaf(8), leaf(width)], (w) => w.raw('1').bits(1, 8));
        expect(reasonOf(() => decodeVpk0(file))).toBe('width');
    });

    it('checks the distance only after the length is read', () => {
        const truncated = cutAfter(0, [leaf(8), leaf(4)], (w) => w.raw('1').bits(99, 8));
        expect(reasonOf(() => decodeVpk0(truncated))).toBe('truncated');
        const width = cutAfter(0, [leaf(8), leaf(0)], (w) => w.raw('1').bits(0, 8));
        expect(reasonOf(() => decodeVpk0(width))).toBe('width');
    });

    it('throws on a truncated escape, a truncated branch bit and a truncated literal', () => {
        expect(reasonOf(() => decodeVpk0(cutAfter(1, [leaf(8), leaf(4)], (w) => w.raw('1').bits(0, 8))))).toBe('truncated');
        expect(reasonOf(() => decodeVpk0(cutAfter(0, [branch(leaf(4), leaf(4)), leaf(4)], (w) => w.raw('1'))))).toBe('truncated');
        expect(reasonOf(() => decodeVpk0(cutAfter(0, [undefined, undefined], (w) => w.raw('0'))))).toBe('truncated');
    });

    it.each([
        ['zero', [lit(1), copy([0], 1)]],
        ['beyond the output', [lit(1), copy([2], 1)]],
    ])('throws on a distance of %s', (_label, items) => {
        const file = encodeVpk0({ mode: 0, distance: leaf(4), lengths: leaf(4), size: 4, items });
        expect(reasonOf(() => decodeVpk0(file))).toBe('distance');
    });

    it('throws on a copy past the size, distance first', () => {
        const over = encodeVpk0({ mode: 0, distance: leaf(4), lengths: leaf(4), size: 3, items: [lit(1), copy([1], 3)] });
        expect(reasonOf(() => decodeVpk0(over))).toBe('overrun');
        const both = encodeVpk0({ mode: 0, distance: leaf(4), lengths: leaf(4), size: 3, items: [lit(1), copy([5], 15)] });
        expect(reasonOf(() => decodeVpk0(both))).toBe('distance');
    });
});

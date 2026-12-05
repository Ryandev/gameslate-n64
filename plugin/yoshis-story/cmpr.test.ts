import { describe, expect, it } from 'vitest';
import { CMPR_MAX_OUTPUT_BYTES, CmprError, decompressCmpr } from './cmpr.js';
import { encodeCmpr, type CmprItem } from './cmpr.encode.js';
import { cmprGoldenInput, cmprGoldenOutput } from './cmpr.golden.js';

const hex = (text: string): Uint8Array => Uint8Array.from(Buffer.from(text.replace(/\s/g, ''), 'hex'));
const lit = (byte: number): CmprItem => ({ literal: byte });
const copy = (distance: number, length: number): CmprItem => ({ distance, length });
const lits = (bytes: number[]): CmprItem[] => bytes.map(lit);
const HEADER = '434D5052 00000028 00000006 00000000 534D5352 30300000';
const WORKED = `${HEADER} 00000006 00000004 C0001001 41420000`;

function reasonOf(run: () => unknown): string {
    try {
        run();
    } catch (error) {
        if (error instanceof CmprError) {
            return error.reason;
        }
        throw error;
    }
    throw new Error('expected a throw');
}

const decode = (file: Uint8Array): Uint8Array => decompressCmpr(file, 0);
/* The ROM goes on past the file: reads past F must fail on F, not on the end of the buffer. */
const romTail = (file: Uint8Array): Uint8Array => Uint8Array.from([...file, 0x10, 0x01, 0x10, 0x01]);

describe('decompressCmpr: the spec example', () => {
    it('decodes the worked example', () => {
        expect(decode(hex(WORKED))).toEqual(hex('414241424142'));
    });

    it('finds the file at its offset within the ROM, and ignores bytes past F', () => {
        const rom = Uint8Array.from([0xee, 0xee, 0xee, 0xee, ...hex(WORKED), 0xff, 0xff]);
        expect(decompressCmpr(rom, 4)).toEqual(hex('414241424142'));
    });

    it('matches the original routine (run as a black box on the dev machine) on the golden file', () => {
        expect(decode(hex(cmprGoldenInput))).toEqual(hex(cmprGoldenOutput));
    });
});

describe('decompressCmpr: streams', () => {
    it('reads the literal stream from 0x20 + L, past padding of 2 or 4 bytes', () => {
        for (const gapBytes of [0, 2, 4]) {
            const file = encodeCmpr({ size: 5, items: [...lits([1, 2]), copy(2, 3)], gapBytes });
            expect(decode(file)).toEqual(hex('0102010201'));
        }
    });

    it('lets the literal stream overlap the control stream (L = 0)', () => {
        const file = hex(`434D5052 00000022 00000002 00000000 534D5352 30300000 00000002 00000000 C000`);
        expect(decode(file)).toEqual(hex('C000'));
    });

    it('ignores unused bytes between the last literal and F', () => {
        expect(decode(encodeCmpr({ size: 1, items: [lit(9)], tailBytes: 5 }))).toEqual(hex('09'));
    });

    it('reads a second flag word only for the seventeenth item, after the copy words of the first sixteen', () => {
        const first = [...lits([1, 2, 3]), copy(3, 3), ...lits([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])];
        const items = [...first, copy(1, 4)];
        const out = decode(encodeCmpr({ size: 22, items }));
        expect(Array.from(out.subarray(0, 6))).toEqual([1, 2, 3, 1, 2, 3]);
        expect(Array.from(out.subarray(18))).toEqual([15, 15, 15, 15]);
    });

    it('stops after the sixteenth item without reading another flag word', () => {
        const items = lits(Array.from({ length: 16 }, (_, i) => i));
        expect(decode(encodeCmpr({ size: 16, items }))).toEqual(Uint8Array.from(items.map((_, i) => i)));
    });
});

describe('decompressCmpr: copies', () => {
    it('copies 3 and 18 bytes and repeats a pattern when d < n', () => {
        const out = decode(encodeCmpr({ size: 23, items: [...lits([7, 8]), copy(2, 3), copy(1, 18)] }));
        expect(Array.from(out)).toEqual([7, 8, 7, 8, 7, ...new Array<number>(18).fill(7)]);
    });

    it('reaches back the full 4096 bytes', () => {
        const items: CmprItem[] = [lit(0xab), ...lits(new Array<number>(4095).fill(0)), copy(4096, 3)];
        const out = decode(encodeCmpr({ size: 4099, items }));
        expect(Array.from(out.subarray(4096))).toEqual([0xab, 0, 0]);
    });
});

describe('decompressCmpr: malformed input', () => {
    it.each([-1, 41, 0.5])('refuses file offset %s', (vrom) => {
        expect(() => decompressCmpr(hex(WORKED), vrom)).toThrow(RangeError);
    });

    it('throws on input shorter than 32 bytes, even with bad magic', () => {
        expect(reasonOf(() => decode(hex('434D5053 00000028')))).toBe('truncated');
    });

    it('throws on bad magic', () => {
        expect(reasonOf(() => decode(hex(WORKED.replace('434D5052', '434D5053'))))).toBe('magic');
    });

    it('throws when F is larger than the input, counted from the file offset', () => {
        expect(reasonOf(() => decode(hex(WORKED).subarray(0, 39)))).toBe('truncated');
        const rom = Uint8Array.from([0, ...hex(WORKED)]);
        expect(reasonOf(() => decompressCmpr(rom.subarray(0, 40), 1))).toBe('truncated');
    });

    it('throws when F is under 32', () => {
        expect(reasonOf(() => decode(encodeCmpr({ size: 1, items: [lit(1)], fileLength: 0x1f })))).toBe('truncated');
    });

    it.each([0, CMPR_MAX_OUTPUT_BYTES + 1])('throws on S = %i', (size) => {
        expect(reasonOf(() => decode(encodeCmpr({ size, items: [lit(1)] })))).toBe('size');
    });

    it('accepts S = 64 MiB itself', () => {
        expect(reasonOf(() => decode(encodeCmpr({ size: CMPR_MAX_OUTPUT_BYTES, items: [lit(1)] })))).toBe('truncated');
    });

    it('throws when a flag word runs past F, including one cut in half', () => {
        /*
         * The control stream (flag 0x8000, fifteen copy words) ends at 0x40; with L = 0 the one
         * literal is the flag word's own first byte. The seventeenth item needs a flag word at 0x40.
         */
        const items = [lit(0x80), ...new Array<CmprItem>(15).fill(copy(1, 3)), lit(5)];
        for (const fileLength of [0x40, 0x41]) {
            const file = encodeCmpr({ size: 47, items, literalOffset: 0, fileLength });
            expect(reasonOf(() => decode(file))).toBe('truncated');
        }
        const whole = encodeCmpr({ size: 47, items, literalOffset: 0, fileLength: 0x42 });
        /* With F = 0x42 the flag word 0x8005 is readable; the literal it calls for is 0x21's 0x00. */
        expect(decode(whole)[46]).toBe(0);
    });

    it('throws when a copy word runs past F, before checking its distance', () => {
        const file = hex(`434D5052 00000023 00000006 00000000 534D5352 30300000 00000006 00000000 0000 10`);
        expect(reasonOf(() => decode(romTail(file)))).toBe('truncated');
        const whole = hex(`434D5052 00000024 00000006 00000000 534D5352 30300000 00000006 00000000 0000 1001`);
        expect(reasonOf(() => decode(whole))).toBe('distance');
    });

    it('throws when a literal is at or past F, with no wrap for a huge L', () => {
        const shifted = encodeCmpr({ size: 2, items: [lit(1), lit(2)], literalOffset: 3 });
        expect(reasonOf(() => decode(romTail(shifted)))).toBe('truncated');
        expect(reasonOf(() => decode(encodeCmpr({ size: 1, items: [lit(1)], literalOffset: 0xffffffff })))).toBe('truncated');
    });

    it('throws when a copy reaches before the output, distance before size', () => {
        expect(reasonOf(() => decode(encodeCmpr({ size: 10, items: [lit(1), copy(2, 3)] })))).toBe('distance');
        expect(reasonOf(() => decode(encodeCmpr({ size: 2, items: [lit(1), copy(2, 18)] })))).toBe('distance');
    });

    it('throws when a copy runs past S, even by one byte', () => {
        expect(reasonOf(() => decode(hex(WORKED.replace('C0001001', 'C0002001'))))).toBe('size');
    });
});

import { describe, expect, it } from 'vitest';
import { HuLzError, huDecodeLZ, huDecodeRecord, MAX_OUTPUT_BYTES } from './hudson-lz.js';
import { encodeMp3LzStream, mp3LzRecord, type Mp3LzItem } from './hudson-lz.encode.js';
import { mp3lzGoldenInput, mp3lzGoldenOutput } from './hudson-lz.golden.js';

const hex = (text: string): Uint8Array => Uint8Array.from(Buffer.from(text.replace(/\s/g, ''), 'hex'));
const lit = (byte: number): Mp3LzItem => ({ literal: byte });
const match = (position: number, length: number): Mp3LzItem => ({ position, length });
const WINDOW_START = 958;

function decodeItems(items: readonly Mp3LzItem[], size: number): Uint8Array {
    return huDecodeLZ(encodeMp3LzStream(items), 0, size);
}

function reasonOf(run: () => unknown): string {
    try {
        run();
    } catch (error) {
        if (error instanceof HuLzError) {
            return error.reason;
        }
        throw error;
    }
    throw new Error('expected a throw');
}

describe('huDecodeLZ: the spec examples', () => {
    it('decodes the overlapping-match record', () => {
        expect(huDecodeRecord(hex('00000008 00000001 03 41 42 BE C3'))).toEqual(hex('4142414241424142'));
    });

    it('decodes the zero-filled-window record', () => {
        expect(huDecodeRecord(hex('00000004 00000001 00 00 01'))).toEqual(hex('00000000'));
    });
});

describe('huDecodeLZ: the window', () => {
    it('starts writing at 958, so a match at 958 reads the first byte output', () => {
        expect(decodeItems([lit(0x11), lit(0x22), match(WINDOW_START, 3)], 5)).toEqual(hex('1122 112211'));
    });

    it('reads the zero fill just before the write start', () => {
        expect(decodeItems([lit(0x11), match(WINDOW_START - 2, 4)], 5)).toEqual(hex('11 00001100'));
    });

    it('treats positions as absolute, not as distances back', () => {
        const out = decodeItems([lit(1), lit(2), lit(3), lit(4), lit(5), match(WINDOW_START + 1, 3)], 8);
        expect(out).toEqual(hex('0102030405 020304'));
    });

    it('repeats one byte when the match starts one behind the write position', () => {
        expect(decodeItems([lit(0x7e), match(WINDOW_START, 6)], 7)).toEqual(new Uint8Array(7).fill(0x7e));
    });

    it('wraps the write position from 1023 to 0', () => {
        const fill = Array.from({ length: 66 }, (_, i) => lit(i));
        const out = decodeItems([...fill, lit(0xaa), match(0, 3)], 70);
        expect(Array.from(out.subarray(66))).toEqual([0xaa, 0xaa, 0xaa, 0xaa]);
    });

    it('wraps a match source range from 1023 to 0', () => {
        const fill = Array.from({ length: 67 }, (_, i) => lit(i + 1));
        const out = decodeItems([...fill, match(1022, 4)], 71);
        /* Position 1 was written by this match's own first step, so it reads 65 back. */
        expect(Array.from(out.subarray(67))).toEqual([65, 66, 67, 65]);
    });

    it('copies the shortest (3) and longest (66) matches', () => {
        expect(decodeItems([match(0, 3)], 3)).toEqual(new Uint8Array(3));
        expect(decodeItems([lit(9), match(WINDOW_START, 66)], 67)).toEqual(new Uint8Array(67).fill(9));
    });
});

describe('huDecodeLZ: stream framing', () => {
    it('stops at the size without reading another flag byte after a full group', () => {
        const items = Array.from({ length: 8 }, (_, i) => lit(i));
        expect(decodeItems(items, 8)).toEqual(hex('0001020304050607'));
    });

    it('reads a second flag byte for a ninth item', () => {
        const items = Array.from({ length: 9 }, (_, i) => lit(i));
        expect(decodeItems(items, 9)).toEqual(hex('000102030405060708'));
    });

    it('stops mid-group and ignores bytes after the stream', () => {
        const stream = Uint8Array.from([...encodeMp3LzStream([lit(1), lit(2)]), 0xff, 0xff]);
        expect(huDecodeLZ(stream, 0, 2)).toEqual(hex('0102'));
    });

    it('starts at the given offset', () => {
        const stream = Uint8Array.from([0xee, 0xee, ...encodeMp3LzStream([lit(5)])]);
        expect(huDecodeLZ(stream, 2, 1)).toEqual(hex('05'));
    });

    it('accepts the caller limit of 65536 bytes', () => {
        const items = Array.from({ length: 992 }, () => match(0, 66));
        items.push(match(0, MAX_OUTPUT_BYTES - 992 * 66));
        expect(decodeItems(items, MAX_OUTPUT_BYTES)).toHaveLength(MAX_OUTPUT_BYTES);
    });
});

describe('huDecodeRecord', () => {
    it('returns nothing for S = 0 without reading a stream', () => {
        expect(huDecodeRecord(hex('00000000 00000001'))).toEqual(new Uint8Array(0));
    });

    it('starts at the record offset', () => {
        const record = mp3LzRecord(1, 1, encodeMp3LzStream([lit(0x42)]));
        expect(huDecodeRecord(Uint8Array.from([0, 0, 0, ...record]), 3)).toEqual(hex('42'));
    });

    it('matches the original routine (run as a black box on the dev machine) on the golden record', () => {
        expect(huDecodeRecord(hex(mp3lzGoldenInput))).toEqual(hex(mp3lzGoldenOutput));
    });
});

describe('huDecodeLZ: malformed input', () => {
    it.each([0, MAX_OUTPUT_BYTES + 1, 1.5, -1])('refuses output length %s', (outLen) => {
        expect(reasonOf(() => huDecodeLZ(hex('ff41'), 0, outLen))).toBe('limit');
    });

    it.each([-1, 3, 0.5])('refuses source offset %s', (offset) => {
        expect(() => huDecodeLZ(hex('ff'), offset, 1)).toThrow(RangeError);
        expect(() => huDecodeRecord(hex('ff'), offset)).toThrow(RangeError);
    });

    it.each([
        ['the first flag byte', '', 1],
        ['a literal', 'ff', 1],
        ['a match first byte', '00', 3],
        ['a match second byte', '00 00', 3],
        ['the second flag byte', 'ff 0102030405060708', 9],
    ])('throws when %s is past the input', (_label, stream, size) => {
        expect(reasonOf(() => huDecodeLZ(hex(stream), 0, size))).toBe('truncated');
    });

    it('throws when a match runs past the size, even by one byte', () => {
        expect(reasonOf(() => decodeItems([lit(1), match(0, 4)], 4))).toBe('overrun');
        expect(decodeItems([lit(1), match(0, 3)], 4)).toEqual(hex('01000000'));
    });

    it('throws on a record shorter than its header', () => {
        expect(reasonOf(() => huDecodeRecord(hex('00000001 000000')))).toBe('truncated');
    });

    it('throws on a codec id other than 1', () => {
        expect(reasonOf(() => huDecodeRecord(hex('00000004 00000002 000001')))).toBe('codec');
    });

    it('applies the caller limit to a record size', () => {
        expect(reasonOf(() => huDecodeRecord(hex('00010001 00000001')))).toBe('limit');
    });
});

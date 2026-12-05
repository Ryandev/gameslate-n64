/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Synthetic streams only: no game bytes. Every stream here was also run through the reference
 * oracle (the game's own decoder, run as a black box on the dev machine), and the sha256 prefixes below pin the encoder to those exact bytes.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CASES, pseudoRandomBytes, RESCALE_PLAIN, streamFor, type SyntheticCase } from './decompress.cases.js';
import { decodeD64 } from './decompress.js';
import { encodeD64, expand, tokenize } from './decompress.encode.js';
import { GOLDEN_RESCALE_HEX } from './decompress.golden.js';

/* sha256 prefixes of each case's stream, as printed by the dev-machine check after the oracle run. */
const ORACLE_CHECKED_STREAMS: Record<string, string> = {
    'smallest stream': 'e8c0293725f3fb3d',
    'literals only': 'b935571de4e38c7e',
    'copy whose source ends exactly at the output position': '1d597d4ca2bbc31a',
    'every copy class at both gap edges': 'c281e65f9d9f39fe',
    'rescale when the root is exactly 2000': 'c02c2bb7ab73b6bb',
    'root jumping past 2000 does not rescale': 'fee96e8bb65f33a4',
    '16-bit weight wrap and leaf under the root': 'eca4eb94eafc3003',
    'greedy LZ parse of mixed text': '8f32361a5fc3434f',
    'copy at the full 21902-byte window': 'a6db2fc9b57f4ea6',
    'copy one byte past the window': 'acc26d6879fcd9ba',
    'copy before the start of the output': 'b1a6ca0101b16e98',
    'literal past the expected size': '72ab2e46fa1595ba',
    'copy straddling the expected size': '3434cb2d53706ab2',
    'expected size 0 with a literal': 'a89e9ca649a3d7f7',
    'end marker before the expected size': '72ab2e46fa1595ba',
    'truncated stream': 'f8227cbcd4eb946b',
    'stream without an end marker': '620dbc801e5e460d',
};

const ERROR_FOR_OUTCOME = {
    overrun: /overruns the expected/,
    truncated: /input exhausted/,
    beforeStart: /copy reaches \d+ bytes back/,
    short: /end marker after \d+ bytes, expected/,
    window: /exceeds the 21902-byte window/,
} as const;

function getCase(name: string): SyntheticCase {
    const found = CASES.find((c) => c.name === name);
    if (found === undefined) throw new Error(`no case ${name}`);
    return found;
}

function hashPrefix(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex').slice(0, 16);
}

function decodeCase(c: SyntheticCase): Uint8Array {
    return decodeD64(streamFor(c), c.size);
}

describe('decodeD64 on oracle-checked synthetic streams', () => {
    it.each(CASES.map((c) => [c.name, c] as const))('%s: stream matches the one the oracle saw', (name, c) => {
        expect(hashPrefix(streamFor(c))).toBe(ORACLE_CHECKED_STREAMS[name]);
    });

    it.each(CASES.filter((c) => c.outcome === 'ok').map((c) => [c.name, c] as const))('%s: decodes', (_name, c) => {
        expect(decodeCase(c)).toEqual(expand(c.tokens));
    });

    it.each(CASES.filter((c) => c.outcome !== 'ok').map((c) => [c.name, c] as const))('%s: throws', (_name, c) => {
        if (c.outcome === 'ok') throw new Error('filtered above');
        expect(() => decodeCase(c)).toThrow(ERROR_FOR_OUTCOME[c.outcome]);
    });
});

describe('decodeD64 specifics', () => {
    it('decodes the smallest stream BA 80 to nothing', () => {
        expect(decodeD64(Uint8Array.of(0xba, 0x80), 0)).toEqual(new Uint8Array(0));
        expect(encodeD64([]).bytes).toEqual(Uint8Array.of(0xba, 0x80));
    });

    it('ignores padding bits and bytes after the end marker', () => {
        expect(decodeD64(Uint8Array.of(0xba, 0xff, 0x12, 0x34, 0x56), 0)).toEqual(new Uint8Array(0));
    });

    it('decodes the golden 2101-symbol stream, which rescales once', () => {
        const stream = Uint8Array.from(Buffer.from(GOLDEN_RESCALE_HEX, 'hex'));
        expect(decodeD64(stream, RESCALE_PLAIN.length)).toEqual(RESCALE_PLAIN);
    });

    it('the special-case streams exercise what they are named for', () => {
        const stats = (name: string) => encodeD64(getCase(name).tokens).stats;
        expect(stats('rescale when the root is exactly 2000')).toMatchObject({ rescales: 1, rootJumpsPast2000: 0 });
        expect(stats('root jumping past 2000 does not rescale')).toMatchObject({ rescales: 0, rootJumpsPast2000: 1 });
        const wrap = stats('16-bit weight wrap and leaf under the root');
        expect(wrap.wrappedWeights).toBeGreaterThan(0);
        expect(wrap.leafUnderRoot).toBeGreaterThan(0);
        expect(stats('every copy class at both gap edges').rescales).toBeGreaterThan(0);
    });

    it.each([
        ['empty input', new Uint8Array(0)],
        ['the end code cut after one byte', Uint8Array.of(0xba)],
    ])('throws on %s', (_name, input) => {
        expect(() => decodeD64(input, 0)).toThrow(/input exhausted/);
    });

    it('rejects input over the 8 MiB cap', () => {
        expect(() => decodeD64(new Uint8Array(8 * 1024 * 1024 + 1), 0)).toThrow(/cap/);
    });

    it.each([-1, 1.5, Number.NaN, 8 * 1024 * 1024 + 1])('rejects expected size %s', (size) => {
        expect(() => decodeD64(Uint8Array.of(0xba, 0x80), size)).toThrow(/expected size/);
    });
});

/* Regression: tokenize took matches up to 21902 bytes back, past what a copy's code can say */
describe('the test encoder', () => {
    it('packs data with repeats far back that the decoder unpacks', () => {
        const plain = pseudoRandomBytes(7, 30000, 16);
        expect(decodeD64(encodeD64(tokenize(plain)).bytes, plain.length)).toEqual(plain);
    });
});

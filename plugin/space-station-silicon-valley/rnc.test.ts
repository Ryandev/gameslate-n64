/* Written from a format description (no reference implementation consulted); MIT. */
/* RNC ProPack decoder tests: synthetic streams from the test-only encoder, never game data. */
import { describe, expect, it } from 'vitest';
import { crc16, rncPackedLength, rncUnpack } from './rnc.js';
import {
    type Block1,
    type Token2,
    arcCrc,
    buildRncFile,
    encodeMethod1,
    encodeMethod2,
    packMethod1,
    packMethod2,
} from './rnc.encode.js';

const ascii = (s: string): number[] => [...s].map(c => c.charCodeAt(0));
const lit2 = (s: string): Token2[] => ascii(s).map(byte => ({ kind: 'literal', byte }));
const bytes = (n: number, seed: number): number[] =>
    Array.from({ length: n }, (_, i) => (i * 31 + seed * 17 + ((i * i) >> 3)) & 0xff);
/* lengths 1, 2, ..., 15, 15: a complete code with every length used */
const DEEP_LENGTHS = [...Array.from({ length: 15 }, (_, i) => i + 1), 15];

/* a file around `packed` (usually cut short) with the right header for `unpacked` */
const truncated = (method: number, packed: Uint8Array, unpacked: Uint8Array): Uint8Array =>
    buildRncFile({
        method,
        unpackedSize: unpacked.length,
        unpackedCrc: arcCrc(unpacked),
        packed,
    });

function mulberry32(seed: number): () => number {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function roundTrip(enc: { file: Uint8Array; unpacked: Uint8Array }): void {
    expect(Array.from(rncUnpack(enc.file))).toEqual(Array.from(enc.unpacked));
}

describe('crc16 (CRC-16/ARC)', () => {
    it('gives the standard check value', () => {
        expect(crc16(Uint8Array.from(ascii('123456789')))).toBe(0xbb3d);
        expect(crc16(new Uint8Array(0))).toBe(0);
    });
    it('agrees with the encoder’s table-driven CRC', () => {
        const data = Uint8Array.from(bytes(1000, 3));
        expect(crc16(data)).toBe(arcCrc(data));
    });
});

describe('rncPackedLength', () => {
    it('reads an embedded file’s total length', () => {
        const { file } = encodeMethod2([[{ kind: 'literal', byte: 7 }]]);
        const host = new Uint8Array(5 + file.length + 3);
        host.set(file, 5);
        expect(rncPackedLength(host, 5)).toBe(file.length);
    });
    it('throws when no RNC file starts there', () => {
        expect(() => rncPackedLength(new Uint8Array(40), 2)).toThrow(/RNC: no 'RNC'/);
    });
});

describe('method 1', () => {
    it('unpacks a literal-only block', () => {
        roundTrip(encodeMethod1([{ chunks: [{ literals: ascii('hello world') }] }]));
    });

    it('handles empty literal runs, overlapping matches and value classes 0, 1 and higher', () => {
        roundTrip(
            encodeMethod1([
                {
                    chunks: [
                        { literals: [0x41], match: { distance: 1, length: 2 } } /* d 0, m 0 */,
                        { literals: [], match: { distance: 2, length: 3 } } /* d 1, m 1 */,
                        { literals: ascii('xyz'), match: { distance: 1, length: 40 } },
                        { literals: [], match: { distance: 7, length: 300 } },
                        { literals: bytes(9, 1) },
                    ],
                },
            ]),
        );
    });

    it('unpacks several blocks, each with its own tables', () => {
        roundTrip(
            encodeMethod1([
                {
                    chunks: [
                        { literals: ascii('abcd'), match: { distance: 4, length: 8 } },
                        { literals: [] },
                    ],
                },
                {
                    raw: DEEP_LENGTHS,
                    distance: DEEP_LENGTHS,
                    length: [2, 2, 2, 2],
                    chunks: [
                        { literals: bytes(5, 2), match: { distance: 12, length: 5 } },
                        { literals: bytes(130, 3), match: { distance: 100, length: 3 } },
                        { literals: [] },
                    ],
                },
                { raw: [1, 1], chunks: [{ literals: [9] }] },
            ]),
        );
    });

    it('decodes long codes, whose bit order is reversed in the stream', () => {
        /* value class i sits at index i, so classes 10..14 use 10- to 15-bit codes */
        const chunks: Block1['chunks'] = [];
        for (let cls = 2; cls <= 11; cls++)
            chunks.push({
                literals: bytes(2 ** (cls - 1) + cls, cls),
                match: { distance: 2 ** (cls - 1), length: 2 + cls },
            });
        chunks.push({ literals: [1, 2, 3] });
        roundTrip(
            encodeMethod1([
                { raw: DEEP_LENGTHS, distance: DEEP_LENGTHS, length: DEEP_LENGTHS, chunks },
            ]),
        );
    });

    it('peeks across a literal run when fewer bits are held than the next code needs', () => {
        const random = mulberry32(1);
        let crossings = 0;
        for (let trial = 0; trial < 40; trial++) {
            const chunks: Block1['chunks'] = [
                { literals: bytes(1 + Math.floor(random() * 5), trial) },
            ];
            let produced = chunks[0]?.literals.length ?? 0;
            for (let i = 0; i < 30; i++) {
                const distance = 1 + Math.floor(random() * produced);
                const length = 2 + Math.floor(random() * 20);
                const literals = bytes(Math.floor(random() * 4), i);
                chunks.push({ literals, match: undefined });
                const prev = chunks[chunks.length - 2];
                if (prev) prev.match = { distance, length };
                produced += length + literals.length;
            }
            const enc = encodeMethod1([{ raw: DEEP_LENGTHS, length: DEEP_LENGTHS, chunks }]);
            crossings += enc.crossings;
            roundTrip(enc);
        }
        expect(crossings).toBeGreaterThan(0);
    });
});

describe('method 2', () => {
    const lit = (s: string): Token2[] => ascii(s).map(byte => ({ kind: 'literal', byte }));

    it('covers every token kind and every distance prefix over several blocks', () => {
        const prefix: Token2[] = [{ kind: 'run', bytes: bytes(72, 1) }];
        for (let i = 0; i < 16; i++) prefix.push({ kind: 'run', bytes: bytes(12 + 4 * i, i + 2) });
        /* over 6000 bytes before the matches: enough for distance prefix 15 */
        prefix.push({ kind: 'match', length: 263, distance: 1 });
        for (let i = 0; i < 20; i++) prefix.push({ kind: 'match', length: 255, distance: 1000 });
        const matches: Token2[] = [{ kind: 'match', length: 2, distance: 256 }];
        for (let p = 0; p < 16; p++) {
            matches.push({ kind: 'match', length: 3, distance: p * 256 + 1 + p });
            matches.push({ kind: 'match', length: 4 + (p % 5), distance: p * 256 + 256 });
            matches.push({ kind: 'match', length: 9 + p, distance: p * 256 + 77 });
        }
        roundTrip(
            encodeMethod2([
                [
                    ...lit('ab'),
                    { kind: 'match', length: 2, distance: 1 },
                    { kind: 'match', length: 2, distance: 3 },
                ],
                [...lit('cdefgh'), { kind: 'match', length: 2, distance: 10 }],
                prefix,
                matches,
                [],
                [{ kind: 'match', length: 5, distance: 2 }, ...lit('z')],
            ]),
        );
    });

    it('decodes each length-code value 4..8 and a literal run (code 9) of every size', () => {
        const blocks: Token2[][] = [lit('0123456789')];
        for (let len = 4; len <= 8; len++)
            blocks.push([{ kind: 'match', length: len, distance: len }]);
        for (let n = 0; n < 16; n++) blocks.push([{ kind: 'run', bytes: bytes(12 + 4 * n, n) }]);
        roundTrip(encodeMethod2(blocks));
    });

    it('round-trips random token streams', () => {
        const random = mulberry32(2);
        for (let trial = 0; trial < 30; trial++) {
            const tokens: Token2[] = lit('seed');
            let produced = 4;
            for (let i = 0; i < 60; i++) {
                const r = random();
                if (r < 0.3) tokens.push({ kind: 'literal', byte: Math.floor(random() * 256) });
                else if (r < 0.4)
                    tokens.push({
                        kind: 'run',
                        bytes: bytes(12 + 4 * Math.floor(random() * 16), i),
                    });
                else {
                    const length = 2 + Math.floor(random() * 30);
                    const limit = length === 2 ? Math.min(produced, 256) : Math.min(produced, 4096);
                    tokens.push({
                        kind: 'match',
                        length,
                        distance: 1 + Math.floor(random() * limit),
                    });
                }
                const t = tokens[tokens.length - 1];
                produced +=
                    t?.kind === 'literal'
                        ? 1
                        : t?.kind === 'run'
                          ? t.bytes.length
                          : (t?.length ?? 0);
            }
            roundTrip(encodeMethod2([tokens.slice(0, 30), tokens.slice(30)]));
        }
    });
});

describe('errors', () => {
    const good1 = (): Uint8Array => encodeMethod1([{ chunks: [{ literals: ascii('abc') }] }]).file;

    it('refuses a bad id', () => {
        const file = good1();
        file[1] = 0x4f;
        expect(() => rncUnpack(file)).toThrow(/RNC: no 'RNC'/);
    });

    it.each([0, 3])('refuses method %i', method => {
        const file = buildRncFile({
            method,
            unpackedSize: 0,
            unpackedCrc: 0,
            packed: new Uint8Array(4),
        });
        expect(() => rncUnpack(file)).toThrow(/RNC: unsupported method/);
    });

    it.each([1, 2])('checks the unpacked CRC (method %i)', method => {
        const packed =
            method === 1
                ? packMethod1([{ chunks: [{ literals: [1, 2] }] }]).packed
                : packMethod2([
                      [
                          { kind: 'literal', byte: 1 },
                          { kind: 'literal', byte: 2 },
                      ],
                  ]);
        const unpackedCrc = arcCrc(Uint8Array.from([1, 2])) ^ 1;
        expect(() =>
            rncUnpack(buildRncFile({ method, unpackedSize: 2, unpackedCrc, packed })),
        ).toThrow(/RNC: unpacked data CRC/);
    });

    it('checks the packed CRC', () => {
        const file = good1();
        file[15] = (file[15] ?? 0) ^ 0x10;
        expect(() => rncUnpack(file)).toThrow(/RNC: packed data CRC/);
    });

    it('refuses a packed size past the end of the file', () => {
        expect(() => rncUnpack(good1().subarray(0, 20))).toThrow(/runs past the file/);
    });

    it('refuses a match that reads before the output start', () => {
        const p1 = packMethod1([
            { chunks: [{ literals: [1], match: { distance: 2, length: 2 } }, { literals: [] }] },
        ]);
        expect(() =>
            rncUnpack(
                buildRncFile({ method: 1, unpackedSize: 3, unpackedCrc: 0, packed: p1.packed }),
            ),
        ).toThrow(/before the output start/);
        const p2 = packMethod2([
            [
                { kind: 'literal', byte: 1 },
                { kind: 'match', length: 3, distance: 2 },
            ],
        ]);
        expect(() =>
            rncUnpack(buildRncFile({ method: 2, unpackedSize: 4, unpackedCrc: 0, packed: p2 })),
        ).toThrow(/before the output start/);
    });

    it.each([1, 2])('refuses to write past the unpacked size (method %i)', method => {
        const literal: Token2 = { kind: 'literal', byte: 5 };
        const packed =
            method === 1
                ? packMethod1([
                      {
                          chunks: [
                              { literals: [5], match: { distance: 1, length: 4 } },
                              { literals: [] },
                          ],
                      },
                  ]).packed
                : packMethod2([[literal, { kind: 'match', length: 4, distance: 1 }]]);
        expect(() =>
            rncUnpack(buildRncFile({ method, unpackedSize: 3, unpackedCrc: 0, packed })),
        ).toThrow(/past the unpacked size/);
    });

    it('refuses a method-1 literal run past the end of the input', () => {
        const enc = encodeMethod1([{ chunks: [{ literals: bytes(20, 1) }] }]);
        const file = truncated(1, enc.file.subarray(18, enc.file.length - 3), enc.unpacked);
        expect(() => rncUnpack(file)).toThrow(/RNC: input exhausted/);
    });

    it('refuses a method-2 literal run past the end of the input', () => {
        const enc = encodeMethod2([[{ kind: 'run', bytes: bytes(72, 1) }]]);
        const file = truncated(2, enc.file.subarray(18, enc.file.length - 20), enc.unpacked);
        expect(() => rncUnpack(file)).toThrow(/RNC: input exhausted/);
    });

    it('refuses a method-2 operand byte past the end of the input', () => {
        /* flag byte 00 0 110.., 'a', then the length-2 distance byte, which is cut off */
        const enc = encodeMethod2([
            [
                { kind: 'literal', byte: 0x61 },
                { kind: 'match', length: 2, distance: 1 },
            ],
        ]);
        const file = truncated(2, enc.file.subarray(18, 20), enc.unpacked);
        expect(() => rncUnpack(file)).toThrow(/RNC: input exhausted/);
    });
});

describe('bit fetches past the end read as zero', () => {
    it('method 1 takes its final bits from a zero-padded half word', () => {
        const blocks: Block1[] = [
            {
                chunks: [
                    { literals: ascii('abc'), match: { distance: 1, length: 2 } },
                    { literals: [] },
                ],
            },
        ];
        const { packed, lastWordAt } = packMethod1(blocks);
        /* the stream ends inside its last word, so that word's high byte is unused padding */
        expect(lastWordAt).toBe(packed.length - 2);
        expect(packed[packed.length - 1]).toBe(0);
        const unpacked = Uint8Array.from(ascii('abccc'));
        const file = truncated(1, packed.subarray(0, packed.length - 1), unpacked);
        expect(Array.from(rncUnpack(file))).toEqual(Array.from(unpacked));
    });

    it('method 2 takes the bit discarded after the last block from a missing flag byte', () => {
        /* 2 + 2 + 4 flag bits fill the first byte, so the discarded bit needs a fresh one */
        const enc = encodeMethod2([lit2('ab')]);
        const packed = enc.file.subarray(18);
        expect(Array.from(packed)).toEqual([0b00001111, 0x61, 0x62, 0, 0]);
        const file = truncated(2, packed.subarray(0, packed.length - 1), enc.unpacked);
        expect(Array.from(rncUnpack(file))).toEqual(ascii('ab'));
    });
});

describe('Huffman and block errors', () => {
    it('refuses to decode from an empty Huffman table', () => {
        const { packed } = packMethod1([{ raw: [], countOverride: 1, chunks: [] }]);
        expect(() =>
            rncUnpack(buildRncFile({ method: 1, unpackedSize: 1, unpackedCrc: 0, packed })),
        ).toThrow(/no Huffman code matches/);
    });

    it('refuses a block with 0 sub-chunks', () => {
        const { packed } = packMethod1([{ countOverride: 0, chunks: [] }]);
        expect(() =>
            rncUnpack(buildRncFile({ method: 1, unpackedSize: 1, unpackedCrc: 0, packed })),
        ).toThrow(/0 sub-chunks/);
    });
});

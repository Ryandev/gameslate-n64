/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Synthetic streams only: no game bytes. Every case's stream was also run through the game's own
 * routine (a black box on the dev machine), which agreed on each outcome; the sha256 prefixes
 * pin the cases to the exact bytes it saw.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SPRITE_LZ_CASES, type SpriteLzCase } from './sprite-lz.cases.js';
import {
    encodeSpriteLz,
    expandSpriteLz,
    tokenizeSpriteLz,
    type SpriteLzToken,
} from './sprite-lz.encode.js';
import { decodeSpriteLz } from './sprite-lz.js';

const ORACLE_CHECKED_STREAMS: Record<string, string> = {
    'only the end marker': 'fb50dc0717ff266c',
    'end marker with distance bits set': 'b0c54813c6a836ee',
    'literals across two flag bytes': 'a55ccf170577a01b',
    'distance 1 length 16 repeats the last byte': 'ac81dc894c3cc484',
    'overlapping copy repeats a 3-byte pattern': '945ce4e4f3599555',
    'copy whose source ends at the output position': '03ae3c80de8415d0',
    'copy at the full 4096-byte window': 'c52bf5931253adad',
    'copies of every length 2 to 16': 'f25c6d6e9da4cba6',
    'three pad bytes after the end marker': 'b3f54d252aca7cd3',
    'empty input': 'e3b0c44298fc1c14',
    'flag byte with no item': '6e340b9cffb37a98',
    'copy cut after its first byte': 'fb274324f6ab5b03',
    'stream without an end marker': 'e80d32824a272f7f',
    'copy one byte before the start': '0cfa0cf7b8cb26bd',
    'copy as the first item': 'e59445ae3fdcc8aa',
    'literal past the expected size': 'a308c7fc86d69b66',
    'copy straddling the expected size': 'ab7b65e18d553c6b',
    'end marker before the expected size': 'a308c7fc86d69b66',
};

const ERROR_FOR_OUTCOME = {
    truncated: /input exhausted/,
    beforeStart: /copy reaches \d+ bytes back/,
    overrun: /overruns the expected/,
    short: /end marker after \d+ bytes, expected/,
} as const;

function hashPrefix(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex').slice(0, 16);
}

function tokensOf(name: string): SpriteLzCase {
    const found = SPRITE_LZ_CASES.find(c => c.name === name);
    if (found === undefined) throw new Error(`no case ${name}`);
    return found;
}

describe('decodeSpriteLz on oracle-checked synthetic streams', () => {
    it.each(SPRITE_LZ_CASES.map(c => [c.name, c] as const))(
        '%s: stream matches the one the oracle saw',
        (name, c) => {
            expect(hashPrefix(c.stream)).toBe(ORACLE_CHECKED_STREAMS[name]);
        },
    );

    it.each(SPRITE_LZ_CASES.filter(c => c.outcome === 'ok').map(c => [c.name, c] as const))(
        '%s: decodes to the bytes its items spell',
        (_n, c) => {
            expect(decodeSpriteLz(c.stream, c.size)).toEqual(expandSpriteLz(c.tokens));
        },
    );

    it.each(SPRITE_LZ_CASES.filter(c => c.outcome !== 'ok').map(c => [c.name, c] as const))(
        '%s: throws',
        (_n, c) => {
            if (c.outcome === 'ok') throw new Error('filtered above');
            expect(() => decodeSpriteLz(c.stream, c.size)).toThrow(ERROR_FOR_OUTCOME[c.outcome]);
        },
    );
});

describe('decodeSpriteLz specifics', () => {
    it('reads flag bits least significant first and literals unchanged', () => {
        /* Flag 0b110: a literal (bit 0), a copy of distance 1, length 3 (bit 1), the end marker (bit 2). */
        expect(decodeSpriteLz(Uint8Array.of(0b110, 0x41, 0x00, 0x02, 0x00, 0x00), 4)).toEqual(
            Uint8Array.of(0x41, 0x41, 0x41, 0x41),
        );
    });

    it('takes the distance from B1 and the high nibble of B2, and the length from the low nibble', () => {
        const tokens: SpriteLzToken[] = [
            { kind: 'literal', value: 7 },
            ...Array.from({ length: 0x123 }, (_, i): SpriteLzToken => ({
                kind: 'literal',
                value: i & 0xff,
            })),
            { kind: 'copy', distance: 0x124, length: 5 },
            { kind: 'end' },
        ];
        const stream = encodeSpriteLz(tokens);
        /* The copy and the end marker share the last flag byte's group, so the copy is the last item but one. */
        expect(Array.from(stream.slice(-4, -2))).toEqual([0x12, 0x34]);
        expect(decodeSpriteLz(stream, 0x124 + 5)).toEqual(expandSpriteLz(tokens));
    });

    it('repeats bytes through an overlapping copy, one byte at a time', () => {
        const c = tokensOf('overlapping copy repeats a 3-byte pattern');
        expect(Array.from(decodeSpriteLz(c.stream, c.size))).toEqual([
            1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3, 1,
        ]);
        const run = tokensOf('distance 1 length 16 repeats the last byte');
        expect(decodeSpriteLz(run.stream, run.size)).toEqual(new Uint8Array(17).fill(0x5a));
    });

    it('reaches back the full 4096 bytes', () => {
        const c = tokensOf('copy at the full 4096-byte window');
        const out = decodeSpriteLz(c.stream, c.size);
        expect(out.subarray(4100)).toEqual(out.subarray(4, 20));
    });

    it('refuses more than 3 bytes left after the end marker', () => {
        expect(() => decodeSpriteLz(Uint8Array.of(0x02, 0x07, 0, 0, 1, 2, 3, 4), 1)).toThrow(
            /4 bytes left after the end marker/,
        );
    });

    it('rejects input over the 8 MiB cap', () => {
        expect(() => decodeSpriteLz(new Uint8Array(8 * 1024 * 1024 + 1), 0)).toThrow(/cap/);
    });

    it.each([-1, 1.5, Number.NaN, 8 * 1024 * 1024 + 1])('rejects expected size %s', size => {
        expect(() => decodeSpriteLz(Uint8Array.of(0x01, 0x00, 0x00), size)).toThrow(
            /expected size/,
        );
    });

    it('round-trips pseudo-random data with repeats through the test encoder', () => {
        let seed = 12345;
        const plain = Uint8Array.from({ length: 9000 }, () => {
            seed = (seed * 1103515245 + 12345) >>> 0;
            return (seed >>> 16) & 0x0f;
        });
        const tokens = tokenizeSpriteLz(plain);
        expect(tokens.some(t => t.kind === 'copy')).toBe(true);
        expect(decodeSpriteLz(encodeSpriteLz(tokens), plain.length)).toEqual(plain);
    });
});

/*
 * Against the player's own lumps: D64_LUMPS names a folder of stored lump files
 * (`NNNN-NAME.bin`, with `index.txt` giving each file's unpacked size) and D64_LUMPS_DECODED the
 * game routine's output for each lump it unpacked to exactly that size. Every one must match, and
 * every lump the routine refused must be refused here too.
 */
const LUMPS = process.env.D64_LUMPS;
const DECODED = process.env.D64_LUMPS_DECODED;

interface LumpEntry {
    file: string;
    size: number;
}

describe.runIf(LUMPS !== undefined && DECODED !== undefined)(
    "the sprite-scheme lumps of the player's Doom 64",
    () => {
        let entries: LumpEntry[] = [];

        beforeAll(() => {
            if (LUMPS === undefined) throw new Error('D64_LUMPS is not set');
            entries = readFileSync(join(LUMPS, 'index.txt'), 'utf8')
                .trim()
                .split('\n')
                .map(line => {
                    const space = line.lastIndexOf(' ');
                    return { file: line.slice(0, space), size: Number(line.slice(space + 1)) };
                });
        });

        it('unpacks every lump the game unpacks byte for byte, and refuses every other', () => {
            if (LUMPS === undefined || DECODED === undefined) throw new Error('env not set');
            expect(entries.length).toBeGreaterThan(0);
            const outcomes = { matched: 0, refused: 0 };
            for (const { file, size } of entries) {
                const stored = new Uint8Array(readFileSync(join(LUMPS, file)));
                const reference = join(DECODED, file);
                if (existsSync(reference)) {
                    expect(decodeSpriteLz(stored, size), file).toEqual(
                        new Uint8Array(readFileSync(reference)),
                    );
                    outcomes.matched += 1;
                } else {
                    expect(() => decodeSpriteLz(stored, size), file).toThrow(/sprite-lz:/);
                    outcomes.refused += 1;
                }
            }
            expect(outcomes.matched).toBeGreaterThan(0);
            expect(outcomes.refused).toBeGreaterThan(0);
        });
    },
);

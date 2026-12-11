/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Synthetic sprite-LZ streams shared by the tests and the dev-machine oracle run (every one was
 * also fed to the game's own routine, built as a black box and not committed, on 2026-12-11).
 */
import { encodeSpriteLz, type SpriteLzToken } from './sprite-lz.encode.js';

export type SpriteLzOutcome = 'ok' | 'truncated' | 'beforeStart' | 'overrun' | 'short';

export interface SpriteLzCase {
    name: string;
    stream: Uint8Array;
    /** what the stream encodes, for the expected bytes of a case that decodes */
    tokens: readonly SpriteLzToken[];
    size: number;
    outcome: SpriteLzOutcome;
}

const lit = (value: number): SpriteLzToken => ({ kind: 'literal', value });
const copy = (distance: number, length: number): SpriteLzToken => ({
    kind: 'copy',
    distance,
    length,
});
const END: SpriteLzToken = { kind: 'end' };

function counting(count: number): SpriteLzToken[] {
    return Array.from({ length: count }, (_, i) => lit((i * 37 + 11) & 0xff));
}

function made(
    name: string,
    tokens: SpriteLzToken[],
    size: number,
    outcome: SpriteLzOutcome,
): SpriteLzCase {
    return { name, stream: encodeSpriteLz(tokens), tokens, size, outcome };
}

function padded(c: SpriteLzCase, pad: number[]): SpriteLzCase {
    const stream = new Uint8Array(c.stream.length + pad.length);
    stream.set(c.stream);
    stream.set(pad, c.stream.length);
    return { ...c, stream };
}

const FAR = counting(4100);

export const SPRITE_LZ_CASES: readonly SpriteLzCase[] = [
    made('only the end marker', [END], 0, 'ok'),
    made(
        'end marker with distance bits set',
        [lit(1), { kind: 'end', distanceBits: 0xabc }],
        1,
        'ok',
    ),
    made('literals across two flag bytes', counting(11).concat(END), 11, 'ok'),
    made('distance 1 length 16 repeats the last byte', [lit(0x5a), copy(1, 16), END], 17, 'ok'),
    made(
        'overlapping copy repeats a 3-byte pattern',
        [lit(1), lit(2), lit(3), copy(3, 13), END],
        16,
        'ok',
    ),
    made(
        'copy whose source ends at the output position',
        [lit(9), lit(8), lit(7), copy(3, 3), END],
        6,
        'ok',
    ),
    made('copy at the full 4096-byte window', FAR.concat([copy(4096, 16), END]), 4116, 'ok'),
    made(
        'copies of every length 2 to 16',
        [lit(4), lit(5)].concat(
            Array.from({ length: 15 }, (_, i) => copy(2, i + 2)),
            [END],
        ),
        137,
        'ok',
    ),
    padded(
        made('three pad bytes after the end marker', [lit(3), END], 1, 'ok'),
        [0xee, 0xee, 0xee],
    ),
    { name: 'empty input', stream: new Uint8Array(0), tokens: [], size: 0, outcome: 'truncated' },
    {
        name: 'flag byte with no item',
        stream: Uint8Array.of(0x00),
        tokens: [],
        size: 1,
        outcome: 'truncated',
    },
    {
        name: 'copy cut after its first byte',
        tokens: [],
        stream: Uint8Array.of(0x02, 0x41, 0x00),
        size: 3,
        outcome: 'truncated',
    },
    made('stream without an end marker', counting(5), 5, 'truncated'),
    made('copy one byte before the start', [lit(1), lit(2), copy(3, 2), END], 4, 'beforeStart'),
    made('copy as the first item', [copy(1, 2), END], 2, 'beforeStart'),
    made('literal past the expected size', [lit(1), lit(2), END], 1, 'overrun'),
    made('copy straddling the expected size', [lit(1), copy(1, 4), END], 3, 'overrun'),
    made('end marker before the expected size', [lit(1), lit(2), END], 3, 'short'),
];

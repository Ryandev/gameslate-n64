/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Synthetic streams shared by decompress.test.ts and the dev-machine check (which ran each against the
 * oracle), so the unit tests rest on streams the reference decoder has accepted or refused.
 */
import { encodeD64, expand, tokenize, type Token } from './decompress.encode.js';

/* The oracle's exit codes (the game's decoder as a black-box tool): what a stream is expected to do. */
export type Outcome = 'ok' | 'overrun' | 'truncated' | 'beforeStart' | 'short' | 'window';

export interface SyntheticCase {
    name: string;
    tokens: Token[];
    appendEnd: boolean;
    /* The decompressed size passed to the decoder (the directory's size field). */
    size: number;
    outcome: Outcome;
    /* Bytes to drop from the end of the encoded stream, to make it truncated. */
    dropBytes: number;
}

const WINDOW_BYTES = 21902;
const CLASS5_LAST_SYMBOL = 628;
const CLASS5_MAX_EXTRA = 16383;

/* Deterministic byte source (a 32-bit LCG), so cases are reproducible without fixtures. */
export function pseudoRandomBytes(seed: number, count: number, alphabet: number): Uint8Array {
    let state = seed >>> 0;
    const out = new Uint8Array(count);
    for (let i = 0; i < count; i += 1) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        out[i] = (state >>> 24) % alphabet;
    }
    return out;
}

function literals(bytes: Iterable<number>): Token[] {
    return Array.from(bytes, (value): Token => ({ kind: 'literal', value }));
}

function text(s: string): Token[] {
    return literals(new TextEncoder().encode(s));
}

function sizeOf(tokens: readonly Token[]): number {
    return expand(tokens).length;
}

function make(name: string, tokens: Token[], outcome: Outcome = 'ok', sizeDelta = 0): SyntheticCase {
    return { name, tokens, appendEnd: true, size: sizeOf(tokens) + sizeDelta, outcome, dropBytes: 0 };
}

/*
 * Copies at both ends of every class's gap range (class 5's top edge is the window case), after
 * enough history for the largest, plus one per class with extra value 1: the edges' extras (all
 * zeros or all ones) read the same in either bit order, so only an asymmetric extra pins the
 * least-significant-first order.
 */
function everyCopyClass(): Token[] {
    const tokens = literals(pseudoRandomBytes(7, 6000, 256));
    const edges = [0, 15, 16, 79, 80, 335, 336, 1359, 1360, 5455, 5456];
    const extraOne = [1, 17, 81, 337, 1361, 5457];
    const gaps = [...edges, ...extraOne];
    gaps.forEach((gap, i) => {
        const length = i % 2 === 0 ? 3 : 64;
        tokens.push({ kind: 'copy', length, distance: length + gap });
    });
    return tokens;
}

function windowEdge(extra: number): Token[] {
    return [...literals(new Uint8Array(WINDOW_BYTES + 1)), { kind: 'rawCopy', symbol: CLASS5_LAST_SYMBOL, extra }];
}

export const RESCALE_PLAIN = pseudoRandomBytes(1, 2100, 64);
export const JUMP_PAST_PLAIN = pseudoRandomBytes(1, 3000, 2);
export const WRAP_TOKENS: Token[] = [...literals(new Uint8Array(33000).fill(65)), ...text('the quick brown fox jumps over')];

export const CASES: readonly SyntheticCase[] = [
    make('smallest stream', []),
    make('literals only', text('Hello, Doom 64!')),
    make('copy whose source ends exactly at the output position', [
        ...text('abc'),
        { kind: 'copy', length: 3, distance: 3 },
        { kind: 'copy', length: 6, distance: 6 },
        { kind: 'copy', length: 12, distance: 12 },
    ]),
    make('every copy class at both gap edges', everyCopyClass()),
    make('rescale when the root is exactly 2000', literals(RESCALE_PLAIN)),
    make('root jumping past 2000 does not rescale', literals(JUMP_PAST_PLAIN)),
    make('16-bit weight wrap and leaf under the root', WRAP_TOKENS),
    make('greedy LZ parse of mixed text', tokenize(pseudoRandomBytes(3, 3000, 12))),
    make('copy at the full 21902-byte window', windowEdge(CLASS5_MAX_EXTRA - 1)),
    make('copy one byte past the window', windowEdge(CLASS5_MAX_EXTRA), 'window'),
    {
        ...make('copy before the start of the output', text('ab'), 'beforeStart', 3),
        tokens: [...text('ab'), { kind: 'rawCopy', symbol: 257, extra: 0 }],
    },
    make('literal past the expected size', text('abcd'), 'overrun', -1),
    make('copy straddling the expected size', [...text('abcdef'), { kind: 'copy', length: 6, distance: 6 }], 'overrun', -2),
    make('expected size 0 with a literal', text('x'), 'overrun', -1),
    make('end marker before the expected size', text('abcd'), 'short', 1),
    { ...make('truncated stream', text('truncate me please'), 'truncated'), dropBytes: 3 },
    { ...make('stream without an end marker', text('no end')), appendEnd: false, outcome: 'truncated' },
];

export function streamFor(c: SyntheticCase): Uint8Array {
    const { bytes } = encodeD64(c.tokens, c.appendEnd);
    return bytes.subarray(0, bytes.length - c.dropBytes);
}

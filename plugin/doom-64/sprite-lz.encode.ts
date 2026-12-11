/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Test-only encoder for the sprite lumps' LZSS, to build synthetic streams. Tokens are written
 * as given, so a test can encode what a real stream never holds (a copy before the start, an
 * end marker with distance bits set).
 */

export type SpriteLzToken =
    | { kind: 'literal'; value: number }
    /* distance 1..4096 bytes back, length 2..16 bytes. */
    | { kind: 'copy'; distance: number; length: number }
    /* The end marker: length field 0, whatever the 12 distance bits say. */
    | { kind: 'end'; distanceBits?: number };

const ITEMS_PER_FLAG_BYTE = 8;
const MAX_DISTANCE_BYTES = 4096;
const MIN_LENGTH_BYTES = 2;
const MAX_LENGTH_BYTES = 16;

function itemBytes(token: SpriteLzToken): number[] {
    if (token.kind === 'literal') return [token.value];
    if (token.kind === 'end') {
        const bits = token.distanceBits ?? 0;
        return [bits >>> 4, (bits & 0x0f) << 4];
    }
    if (token.distance < 1 || token.distance > MAX_DISTANCE_BYTES)
        throw new Error(`distance ${token.distance}`);
    if (token.length < MIN_LENGTH_BYTES || token.length > MAX_LENGTH_BYTES)
        throw new Error(`length ${token.length}`);
    const field = token.distance - 1;
    return [field >>> 4, ((field & 0x0f) << 4) | (token.length - 1)];
}

export function encodeSpriteLz(tokens: readonly SpriteLzToken[]): Uint8Array {
    const out: number[] = [];
    for (let group = 0; group < tokens.length; group += ITEMS_PER_FLAG_BYTE) {
        const items = tokens.slice(group, group + ITEMS_PER_FLAG_BYTE);
        let flags = 0;
        items.forEach((token, bit) => {
            if (token.kind !== 'literal') flags |= 1 << bit;
        });
        out.push(flags);
        for (const token of items) out.push(...itemBytes(token));
    }
    return Uint8Array.from(out);
}

/* What a token list unpacks to, worked out independently of the decoder. */
export function expandSpriteLz(tokens: readonly SpriteLzToken[]): Uint8Array {
    const out: number[] = [];
    for (const token of tokens) {
        if (token.kind === 'end') break;
        if (token.kind === 'literal') out.push(token.value);
        else
            for (let i = 0; i < token.length; i += 1) {
                const byte = out[out.length - token.distance];
                if (byte === undefined)
                    throw new Error(`copy ${token.distance} back from ${out.length}`);
                out.push(byte);
            }
    }
    return Uint8Array.from(out);
}

/* Greedy longest-match parse, for round trips over larger data. */
export function tokenizeSpriteLz(plain: Uint8Array): SpriteLzToken[] {
    const tokens: SpriteLzToken[] = [];
    let at = 0;
    while (at < plain.length) {
        let best = { distance: 0, length: 0 };
        for (let distance = 1; distance <= Math.min(at, MAX_DISTANCE_BYTES); distance += 1) {
            let length = 0;
            while (
                length < MAX_LENGTH_BYTES &&
                at + length < plain.length &&
                plain[at + length] === plain[at + length - distance]
            ) {
                length += 1;
            }
            if (length > best.length) best = { distance, length };
        }
        if (best.length >= MIN_LENGTH_BYTES) {
            tokens.push({ kind: 'copy', ...best });
            at += best.length;
        } else {
            tokens.push({ kind: 'literal', value: plain[at] ?? 0 });
            at += 1;
        }
    }
    tokens.push({ kind: 'end' });
    return tokens;
}

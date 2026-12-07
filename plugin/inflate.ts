/*! Derived from puff.c in madler/zlib (zlib licence, Copyright (C) 2002-2013 Mark Adler), altered; see THIRD_PARTY_NOTICES.md */
/*
 * Raw DEFLATE (RFC 1951), as GoldenEye's zlib_inflate unpacks its 0x1172-headed files: stored,
 * fixed and dynamic Huffman blocks. The sandbox has no zlib, so it's written out here, after zlib's
 * reference decoder (puff.c): canonical codes decoded a bit at a time. This is an altered version
 * (TypeScript, the sandbox's byte arrays, errors thrown), not the original.
 */

const MAX_BITS = 15;
const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193,
    12289, 16385, 24577,
];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
/* the order code-length code lengths are sent in */
const CLEN_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const END_OF_BLOCK = 256;
const FIXED_LITERALS = 288;
const FIXED_DISTANCES = 30;

/** A canonical Huffman code: how many codes of each length, and the symbols in code order. */
interface Huffman {
    counts: Int16Array;
    symbols: Int16Array;
}

/* `complete`: refuse a code that leaves codes unused (puff.c allows that only for a distance
 * code of one symbol, or none); an over-subscribed code is always refused */
function huffman(lengths: ArrayLike<number>, complete = true): Huffman {
    const counts = new Int16Array(MAX_BITS + 1);
    for (let i = 0; i < lengths.length; i++) {
        const len = lengths[i] ?? 0;
        counts[len] = (counts[len] ?? 0) + 1;
    }
    let left = 1;
    for (let len = 1; len <= MAX_BITS; len++) {
        left = (left << 1) - (counts[len] ?? 0);
        if (left < 0) throw new Error('inflate: an over-subscribed code');
    }
    const used = lengths.length - (counts[0] ?? 0);
    if (complete && left > 0 && used > 1) throw new Error('inflate: an incomplete code');
    const offsets = new Int16Array(MAX_BITS + 2);
    for (let len = 1; len <= MAX_BITS; len++) offsets[len + 1] = (offsets[len] ?? 0) + (counts[len] ?? 0);
    const symbols = new Int16Array(lengths.length);
    for (let i = 0; i < lengths.length; i++) {
        const len = lengths[i] ?? 0;
        if (len === 0) continue;
        const at = offsets[len] ?? 0;
        symbols[at] = i;
        offsets[len] = at + 1;
    }
    return { counts, symbols };
}

class Reader {
    private pos = 0;
    private bitBuf = 0;
    private bitCount = 0;
    constructor(private readonly src: Uint8Array) {}

    bits(need: number): number {
        let val = this.bitBuf;
        while (this.bitCount < need) {
            if (this.pos >= this.src.length) throw new Error('inflate: the stream ends early');
            val |= (this.src[this.pos++] ?? 0) << this.bitCount;
            this.bitCount += 8;
        }
        this.bitBuf = val >>> need;
        this.bitCount -= need;
        return val & ((1 << need) - 1);
    }

    /** Drop to a byte boundary (a stored block). */
    align(): void {
        this.bitBuf = 0;
        this.bitCount = 0;
    }

    /** The bytes read so far: the bit reads take a byte only when they need one, so none is left whole. */
    get consumed(): number {
        return this.pos;
    }

    byte(): number {
        if (this.pos >= this.src.length) throw new Error('inflate: the stream ends early');
        return this.src[this.pos++] ?? 0;
    }

    decode(h: Huffman): number {
        let code = 0;
        let first = 0;
        let index = 0;
        for (let len = 1; len <= MAX_BITS; len++) {
            code |= this.bits(1);
            const count = h.counts[len] ?? 0;
            if (code - count < first) return h.symbols[index + (code - first)] ?? 0;
            index += count;
            first = (first + count) << 1;
            code <<= 1;
        }
        throw new Error('inflate: a code longer than 15 bits');
    }
}

class Output {
    buf = new Uint8Array(1 << 16);
    length = 0;
    push(b: number): void {
        if (this.length === this.buf.length) {
            const bigger = new Uint8Array(this.buf.length * 2);
            bigger.set(this.buf);
            this.buf = bigger;
        }
        this.buf[this.length++] = b;
    }
}

function stored(r: Reader, out: Output): void {
    r.align();
    const len = r.byte() | (r.byte() << 8);
    const nlen = r.byte() | (r.byte() << 8);
    if ((len ^ 0xffff) !== nlen) throw new Error('inflate: a stored block with a bad length');
    for (let i = 0; i < len; i++) out.push(r.byte());
}

function codes(r: Reader, out: Output, lit: Huffman, dist: Huffman): void {
    for (;;) {
        const sym = r.decode(lit);
        if (sym < END_OF_BLOCK) out.push(sym);
        else if (sym === END_OF_BLOCK) return;
        else {
            const l = sym - END_OF_BLOCK - 1;
            if (l >= LENGTH_BASE.length) throw new Error('inflate: a bad length code');
            const len = (LENGTH_BASE[l] ?? 0) + r.bits(LENGTH_EXTRA[l] ?? 0);
            const d = r.decode(dist);
            if (d >= DIST_BASE.length) throw new Error('inflate: a bad distance code');
            const back = (DIST_BASE[d] ?? 0) + r.bits(DIST_EXTRA[d] ?? 0);
            if (back > out.length) throw new Error('inflate: a distance before the start');
            for (let i = 0; i < len; i++) out.push(out.buf[out.length - back] ?? 0);
        }
    }
}

let fixedCodes: { lit: Huffman; dist: Huffman } | null = null;
function fixed(): { lit: Huffman; dist: Huffman } {
    if (!fixedCodes) {
        const lengths = new Uint8Array(FIXED_LITERALS);
        lengths.fill(8, 0, 144);
        lengths.fill(9, 144, 256);
        lengths.fill(7, 256, 280);
        lengths.fill(8, 280, FIXED_LITERALS);
        fixedCodes = { lit: huffman(lengths), dist: huffman(new Uint8Array(FIXED_DISTANCES).fill(5), false) };
    }
    return fixedCodes;
}

function dynamic(r: Reader): { lit: Huffman; dist: Huffman } {
    const nlen = r.bits(5) + 257;
    const ndist = r.bits(5) + 1;
    const ncode = r.bits(4) + 4;
    const clen = new Uint8Array(19);
    for (let i = 0; i < ncode; i++) clen[CLEN_ORDER[i] ?? 0] = r.bits(3);
    const lencode = huffman(clen, false);
    const lengths = new Uint8Array(nlen + ndist);
    for (let i = 0; i < nlen + ndist; ) {
        const sym = r.decode(lencode);
        if (sym < 16) {
            lengths[i++] = sym;
            continue;
        }
        let value = 0;
        let repeat: number;
        if (sym === 16) {
            if (i === 0) throw new Error('inflate: a repeat with nothing before it');
            value = lengths[i - 1] ?? 0;
            repeat = 3 + r.bits(2);
        } else repeat = sym === 17 ? 3 + r.bits(3) : 11 + r.bits(7);
        if (i + repeat > nlen + ndist) throw new Error('inflate: too many code lengths');
        lengths.fill(value, i, i + repeat);
        i += repeat;
    }
    if ((lengths[END_OF_BLOCK] ?? 0) === 0) throw new Error('inflate: a block with no end code');
    return { lit: huffman(lengths.subarray(0, nlen)), dist: huffman(lengths.subarray(nlen), false) };
}

/** A raw DEFLATE stream, unpacked. */
export function inflateRaw(src: Uint8Array): Uint8Array {
    return inflateRawPrefix(src).bytes;
}

/**
 * A raw DEFLATE stream at the start of `src`, unpacked, and how many bytes of `src` it took, for
 * a format that packs streams back to back (Banjo-Kazooie's overlays).
 */
export function inflateRawPrefix(src: Uint8Array): { bytes: Uint8Array; consumed: number } {
    const r = new Reader(src);
    const out = new Output();
    let last = 0;
    while (!last) {
        last = r.bits(1);
        const type = r.bits(2);
        if (type === 0) stored(r, out);
        else if (type === 1) codes(r, out, fixed().lit, fixed().dist);
        else if (type === 2) {
            const { lit, dist } = dynamic(r);
            codes(r, out, lit, dist);
        } else throw new Error('inflate: block type 3');
    }
    return { bytes: out.buf.slice(0, out.length), consumed: r.consumed };
}

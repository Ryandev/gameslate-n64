/* Written from a format description (no reference implementation consulted); MIT. Mario Party 3 archive codec 1: byte-oriented LZSS, 1 KiB ring window, LSB-first flag bytes, absolute match positions. */
/* It also unpacks Mario Party's (CLBE.0) codec-1 files: that game's routine (func_800171EC) is
 * Mario Party 3's HuDecodeLZ instruction for instruction, apart from the addresses of its globals
 * and the ROM-reading helper it calls (compared word by word in the two ROMs; no code was read
 * into this file, which stays the clean-room implementation). */

const WINDOW_BYTES = 1024;
const WINDOW_MASK = WINDOW_BYTES - 1;
/* The longest match; the write position starts this far from the window's end (N - F). */
const MAX_MATCH_BYTES = 66;
const WINDOW_START = WINDOW_BYTES - MAX_MATCH_BYTES;
const MIN_MATCH_BYTES = 3;
const FLAG_BITS = 8;
const LENGTH_MASK = 0x3f;
const POSITION_HIGH_SHIFT = 6;
const BYTE_BITS = 8;
/* The caller's sanity limit for this archive, not the format's. */
export const MAX_OUTPUT_BYTES = 65536;
const RECORD_HEADER_BYTES = 8;
const LZ_CODEC_ID = 1;

/* Why a decode failed, one value per row of the spec's malformed-input table. */
export type HuLzErrorReason = 'truncated' | 'overrun' | 'codec' | 'limit';

export class HuLzError extends Error {
    readonly reason: HuLzErrorReason;

    constructor(reason: HuLzErrorReason, message: string) {
        super(`hudson-lz: ${message}`);
        this.name = 'HuLzError';
        this.reason = reason;
    }
}

/* Reads bytes forward from an offset, throwing at the end of the input. */
class ByteCursor {
    private readonly src: Uint8Array;
    private pos: number;

    constructor(src: Uint8Array, start: number) {
        this.src = src;
        this.pos = start;
    }

    next(): number {
        const value = this.src[this.pos];
        if (value === undefined) {
            throw new HuLzError('truncated', `input exhausted at byte ${this.pos}`);
        }
        this.pos += 1;
        return value;
    }
}

/* The output plus the 1 KiB ring it mirrors into: matches read the ring, not the output. */
class Sink {
    readonly out: Uint8Array;
    length = 0;
    private readonly window = new Uint8Array(WINDOW_BYTES);
    private writePos = WINDOW_START;

    constructor(outLen: number) {
        this.out = new Uint8Array(outLen);
    }

    get owed(): number {
        return this.out.length - this.length;
    }

    push(byte: number): void {
        this.out[this.length] = byte;
        this.length += 1;
        this.window[this.writePos] = byte;
        this.writePos = (this.writePos + 1) & WINDOW_MASK;
    }

    /* Byte by byte, so a source overlapping the bytes being written repeats them. */
    copyFromWindow(position: number, count: number): void {
        for (let k = 0; k < count; k += 1) {
            const byte = this.window[(position + k) & WINDOW_MASK];
            if (byte === undefined) {
                throw new Error('hudson-lz: window index out of range');
            }
            this.push(byte);
        }
    }
}

function decodeMatch(cursor: ByteCursor, sink: Sink): void {
    const b1 = cursor.next();
    const b2 = cursor.next();
    const position = b1 | ((b2 >> POSITION_HIGH_SHIFT) << BYTE_BITS);
    const count = (b2 & LENGTH_MASK) + MIN_MATCH_BYTES;
    if (count > sink.owed) {
        throw new HuLzError('overrun', `match of ${count} bytes runs past the declared size (${sink.owed} owed)`);
    }
    sink.copyFromWindow(position, count);
}

/**
 * Decodes a bare codec-1 stream starting at `srcOffset` into exactly `outLen` bytes. Bytes after
 * the last one consumed are ignored: the stream's length is not stored.
 */
export function huDecodeLZ(src: Uint8Array, srcOffset: number, outLen: number): Uint8Array {
    if (!Number.isInteger(outLen) || outLen < 1 || outLen > MAX_OUTPUT_BYTES) {
        throw new HuLzError('limit', `output length ${outLen} is outside 1..${MAX_OUTPUT_BYTES}`);
    }
    if (!Number.isInteger(srcOffset) || srcOffset < 0 || srcOffset > src.length) {
        throw new RangeError(`hudson-lz: source offset ${srcOffset} is outside 0..${src.length}`);
    }
    const cursor = new ByteCursor(src, srcOffset);
    const sink = new Sink(outLen);
    let flags = 0;
    let flagBitsLeft = 0;
    /* The size check comes before the flag read, so a finished stream never reads another flag. */
    while (sink.owed > 0) {
        if (flagBitsLeft === 0) {
            flags = cursor.next();
            flagBitsLeft = FLAG_BITS;
        }
        const isLiteral = (flags & 1) === 1;
        flags >>= 1;
        flagBitsLeft -= 1;
        if (isLiteral) {
            sink.push(cursor.next());
        } else {
            decodeMatch(cursor, sink);
        }
    }
    return sink.out;
}

function readU32BE(src: Uint8Array, offset: number): number {
    const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
    return view.getUint32(offset);
}

/**
 * Decodes a whole archive record (size, codec id, stream) starting at `recordOffset`. S = 0 is a
 * legal record and gives an empty result without touching the stream.
 */
export function huDecodeRecord(src: Uint8Array, recordOffset = 0): Uint8Array {
    if (!Number.isInteger(recordOffset) || recordOffset < 0 || recordOffset > src.length) {
        throw new RangeError(`hudson-lz: record offset ${recordOffset} is outside 0..${src.length}`);
    }
    if (src.length - recordOffset < RECORD_HEADER_BYTES) {
        throw new HuLzError('truncated', 'record shorter than its 8-byte header');
    }
    const size = readU32BE(src, recordOffset);
    const codec = readU32BE(src, recordOffset + 4);
    if (codec !== LZ_CODEC_ID) {
        throw new HuLzError('codec', `record codec ${codec} is not ${LZ_CODEC_ID}`);
    }
    if (size === 0) {
        return new Uint8Array(0);
    }
    return huDecodeLZ(src, recordOffset + RECORD_HEADER_BYTES, size);
}

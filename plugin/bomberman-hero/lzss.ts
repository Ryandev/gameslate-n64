/*
 * Bomberman Hero's packed files: a u32 little-endian packed length, then an LZSS stream in the
 * textbook form (Okumura's, 1989): a flag byte read low bit first, 1 a literal byte, 0 a two-byte
 * reference into a 4096-byte zeroed window. A reference's position is its first byte and the high
 * nibble of its second; its length is the low nibble plus 3. This file is that textbook algorithm,
 * written here; no code was ported. Only its parameters are taken as facts from the game's
 * unpacker at 0x80014BA0: the window's write point starts at 4078, and the stream is preceded by
 * its packed length as a little-endian u32.
 */

const WINDOW_BYTES = 4096;
const WINDOW_START = WINDOW_BYTES - 18;
const MIN_MATCH = 3;
const LENGTH_PREFIX_BYTES = 4;

/** The packed stream at `offset` (its length first), unpacked; `limit` is the file's end. */
export function unpackLzss(bytes: Uint8Array, offset: number, limit: number): Uint8Array {
    if (offset + LENGTH_PREFIX_BYTES > limit) throw new Error(`no packed length at 0x${offset.toString(16)}`);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = offset + LENGTH_PREFIX_BYTES + view.getUint32(offset, true);
    if (end > limit || end > bytes.length) throw new Error(`packed stream at 0x${offset.toString(16)} runs past its file`);
    const window = new Uint8Array(WINDOW_BYTES);
    let write = WINDOW_START;
    const out: number[] = [];
    const emit = (b: number) => {
        out.push(b);
        window[write] = b;
        write = (write + 1) % WINDOW_BYTES;
    };
    let at = offset + LENGTH_PREFIX_BYTES;
    let flags = 0;
    let bits = 0;
    const next = () => {
        if (at >= end) throw new Error(`packed stream at 0x${offset.toString(16)} ends inside a reference`);
        return bytes[at++] ?? 0;
    };
    while (at < end) {
        if (bits === 0) {
            flags = next();
            bits = 8;
            /* a stream may end on a flag byte with nothing after it */
            if (at >= end) break;
        }
        const literal = flags & 1;
        flags >>= 1;
        bits--;
        if (literal) {
            emit(next());
            continue;
        }
        const low = next();
        const high = next();
        const position = low | ((high & 0xf0) << 4);
        const length = (high & 0x0f) + MIN_MATCH;
        for (let k = 0; k < length; k++) emit(window[(position + k) % WINDOW_BYTES] ?? 0);
    }
    return Uint8Array.from(out);
}

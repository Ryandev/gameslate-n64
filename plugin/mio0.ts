/*
 * MIO0, Nintendo's LZ compression on the N64 (libmio0's mio0decode). A 16-byte header ("MIO0",
 * the decompressed size, then the offsets of the back-reference and literal streams) is followed
 * by a bit stream, most significant bit first in 32-bit words: 1 copies a literal byte, 0 copies
 * a back-reference of 3 to 18 bytes from up to 4096 bytes back.
 */

const MAGIC = 0x4d494f30;
const HEADER_BYTES = 16;
/* a sanity bound: N64 RAM is 8 MB */
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

/** The decompressed bytes of the MIO0 block at `at`. */
export function mio0Decode(data: Uint8Array, at = 0): Uint8Array {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (at + HEADER_BYTES > data.length || view.getUint32(at) !== MAGIC)
        throw new Error(`no MIO0 block at 0x${at.toString(16)}`);
    const size = view.getUint32(at + 4);
    if (size > MAX_OUTPUT_BYTES) throw new Error(`MIO0 block claims ${size} bytes`);
    let refs = at + view.getUint32(at + 8);
    let literals = at + view.getUint32(at + 12);
    let bits = at + HEADER_BYTES;
    const out = new Uint8Array(size);
    let pos = 0;
    let word = 0;
    let left = 0;
    while (pos < size) {
        if (left === 0) {
            word = view.getUint32(bits);
            bits += 4;
            left = 32;
        }
        const literal = (word & 0x80000000) !== 0;
        word <<= 1;
        left--;
        if (literal) {
            out[pos++] = view.getUint8(literals++);
            continue;
        }
        const ref = view.getUint16(refs);
        refs += 2;
        const length = (ref >> 12) + 3;
        const from = pos - ((ref & 0xfff) + 1);
        if (from < 0) throw new Error('MIO0 back-reference before the start');
        for (let i = 0; i < length && pos < size; i++) out[pos++] = out[from + i] ?? 0;
    }
    return out;
}

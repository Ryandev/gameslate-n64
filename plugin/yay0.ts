/*
 * Yay0, Nintendo's N64 LZ compression used by Paper Mario (src/os/decode_yay0.s).
 * A 16-byte header ("Yay0", u32be decompressed size, u32be link-table offset, u32be chunk/literal
 * stream offset) is followed by 32-bit MSB-first mask words:
 *   bit = 1 -> copy 1 literal byte from chunks;
 *   bit = 0 -> read u16be link: dist = (link & 0xfff) + 1, count = (link >>> 12) ? (link >>> 12) + 2 : chunks++ + 0x12.
 */

const MAGIC = 0x59617930; /* "Yay0" */
const HEADER_BYTES = 16;
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

/** Decompresses the Yay0 block starting at `at` in `data`. */
export function yay0Decode(data: Uint8Array, at = 0): Uint8Array {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (at + HEADER_BYTES > data.length || view.getUint32(at) !== MAGIC) {
        throw new Error(`no Yay0 block at 0x${at.toString(16)}`);
    }
    const size = view.getUint32(at + 4);
    if (size > MAX_OUTPUT_BYTES) throw new Error(`Yay0 block claims ${size} bytes`);
    let links = at + view.getUint32(at + 8);
    let chunks = at + view.getUint32(at + 12);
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
            out[pos++] = view.getUint8(chunks++);
            continue;
        }
        const link = view.getUint16(links);
        links += 2;
        const dist = (link & 0xfff) + 1;
        const nibble = link >>> 12;
        const length = nibble === 0 ? view.getUint8(chunks++) + 0x12 : nibble + 2;
        const from = pos - dist;
        if (from < 0) throw new Error('Yay0 back-reference before start');
        for (let i = 0; i < length && pos < size; i++) out[pos++] = out[from + i] ?? 0;
    }
    return out;
}

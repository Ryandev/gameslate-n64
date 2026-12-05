/*! Derived from monde-lointain/mariogolf64 (MIT, Copyright (c) 2023 monde-lointain); see THIRD_PARTY_NOTICES.md */
/*
 * Mario Golf's LZ format, as DecodeLzChunk (src/course/lz_decoder.c in the mariogolf64 decomp) reads
 * it: big-endian 16-bit words, two header words, then control words. A control word's 16 bits, from
 * the top, say literal (0) or reference (1). (The game's shortcut for a control word of 0, sixteen
 * literals, is what its bits say anyway.) A reference word copies (word & 0x1F) + 2 words from
 * (word >> 5) words back, and a reference word of 0 ends the stream. The game feeds it in DMA chunks;
 * here it has the whole file, so the chunk carrying is left out.
 */

const HEADER_WORDS = 2;
const CONTROL_BITS = 16;
const CONTROL_END_BIT = 0x8000;
const LENGTH_MASK = 0x1f;
const DISTANCE_SHIFT = 5;
const LENGTH_MIN = 2;

/** The words a stream decodes to, as bytes (big-endian, the ROM's order). */
export function decodeLz(input: Uint8Array): Uint8Array {
    const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
    const wordCount = input.byteLength >> 1;
    let at = HEADER_WORDS;
    const next = () => {
        if (at >= wordCount) throw new Error(`Mario Golf's LZ stream runs past its ${wordCount} words`);
        return view.getUint16(2 * at++);
    };
    const out: number[] = [];
    for (;;) {
        /* the control bits pass through the sign bit, as the game tests the top one by its sign */
        let bits = ((next() << CONTROL_BITS) | CONTROL_END_BIT) | 0;
        for (;;) {
            while (bits >= 0) {
                out.push(next());
                bits = (bits << 1) | 0;
            }
            bits = (bits << 1) | 0;
            if (bits === 0) break;
            const reference = next();
            if (reference === 0) return wordsToBytes(out);
            const distance = reference >> DISTANCE_SHIFT;
            if (distance === 0 || distance > out.length)
                throw new Error(`Mario Golf's LZ stream refers ${distance} words back from word ${out.length}`);
            const length = (reference & LENGTH_MASK) + LENGTH_MIN;
            /* one word at a time: a copy may overlap the words it writes */
            for (let i = 0; i < length; i++) out.push(wordAt(out, out.length - distance));
        }
    }
}

function wordAt(words: readonly number[], index: number): number {
    const word = words[index];
    if (word === undefined) throw new Error(`Mario Golf's LZ stream has no word ${index}`);
    return word;
}

function wordsToBytes(words: readonly number[]): Uint8Array {
    const bytes = new Uint8Array(words.length * 2);
    words.forEach((w, i) => {
        bytes[2 * i] = w >> 8;
        bytes[2 * i + 1] = w & 0xff;
    });
    return bytes;
}

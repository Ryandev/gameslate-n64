/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { mio0Decode } from '../mio0.js';
import type { Rom } from '../rom.js';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';

/*
 * The act names the star select shows, read from the player's ROM on their PC: they are the
 * game's text, so none is committed (data-licensing.md).
 *
 * star_select.c reads course c's act a as seg2_act_name_table[(c - 1) × 6 + a - 1]: a table of
 * segmented pointers into segment 2 (text/define_text.inc.c: the 15 courses' six acts, the extra
 * texts, then NULL), each to a string in the game's charset (charmap.txt), ended by 0xFF.
 * setup_game_memory loads segment 2 with load_segment_decompress from
 * _segment2_mio0SegmentRomStart, a linker-script symbol of the US build's map
 * (build/us/sm64.us.map: 0x108a40), which the address tool doesn't read: so it's written here,
 * and the read checks the MIO0 block and the table's shape there.
 */

export const SEGMENT2_ROM_START = 0x108a40;
const SEGMENT_TEXT = 2;
const ACTS_PER_COURSE = 6;
const ACT_ENTRIES = C.COURSE_STAGES_COUNT * ACTS_PER_COURSE;
/* the table holds the acts, a few extra texts and its NULL: far fewer than this */
const MAX_ENTRIES = 256;
const MAX_NAME_BYTES = 64;
const END = 0xff;

/* the game's charset for the characters the US act names use (charmap.txt) */
const CHARSET: ReadonlyMap<number, string> = new Map([
    ...Array.from({ length: 10 }, (_, i) => [i, String(i)] as const),
    ...Array.from({ length: 26 }, (_, i) => [0x0a + i, String.fromCharCode(0x41 + i)] as const),
    ...Array.from({ length: 26 }, (_, i) => [0x24 + i, String.fromCharCode(0x61 + i)] as const),
    [0x3e, "'"],
    [0x3f, '.'],
    [0x6f, ','],
    [0x9e, ' '],
    [0x9f, '-'],
    [0xd0, '/'],
    [0xe1, '('],
    [0xe3, ')'],
    [0xe4, '+'],
    [0xe5, '&'],
    [0xe6, ':'],
    [0xf2, '!'],
    [0xf3, '%'],
    [0xf4, '?'],
    [0xf7, '~'],
    [0xf8, '…'],
]);

const hex = (n: number) => `0x${n.toString(16)}`;
const OFFSET_MASK = 0xffffff;

/** A string in the game's charset, at `at` in segment 2. */
function decodeAt(segment: Uint8Array, at: number): string {
    let out = '';
    for (let i = at; ; i++) {
        if (i >= segment.length || i - at > MAX_NAME_BYTES) throw new Error(`act name at ${hex(at)} has no end`);
        const byte = segment[i] ?? END;
        if (byte === END) return out;
        const char = CHARSET.get(byte);
        if (char === undefined) throw new Error(`act name at ${hex(at)}: character ${hex(byte)} isn't in the charset`);
        out += char;
    }
}

/** Each main course's six act names, by course index (course number - 1), from the ROM. */
export function readActNames(rom: Rom): string[][] {
    const segment = mio0Decode(rom.bytes, SEGMENT2_ROM_START);
    if (S.seg2_act_name_table >>> 24 !== SEGMENT_TEXT) throw new Error('seg2_act_name_table is not in segment 2');
    const table = S.seg2_act_name_table & OFFSET_MASK;
    const view = new DataView(segment.buffer, segment.byteOffset, segment.byteLength);
    const pointers: number[] = [];
    for (let i = 0; ; i++) {
        const at = table + i * 4;
        if (i >= MAX_ENTRIES || at + 4 > segment.length) throw new Error('the act name table has no NULL end');
        const pointer = view.getUint32(at);
        if (pointer === 0) break;
        if (pointer >>> 24 !== SEGMENT_TEXT || (pointer & OFFSET_MASK) >= segment.length) throw new Error(`act name ${i} points at ${hex(pointer)}, outside segment 2`);
        pointers.push(pointer & OFFSET_MASK);
    }
    if (pointers.length < ACT_ENTRIES) throw new Error(`the act name table holds ${pointers.length} names, fewer than ${ACT_ENTRIES}`);
    return Array.from({ length: C.COURSE_STAGES_COUNT }, (_, c) =>
        pointers.slice(c * ACTS_PER_COURSE, (c + 1) * ACTS_PER_COURSE).map(at => decodeAt(segment, at)),
    );
}

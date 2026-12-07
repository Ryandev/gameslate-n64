import type { Vec3 } from '../topdown.js';

/*
 * One of a map's models (the file the map loader unpacks into segment 27 holds up to three, at the
 * offsets its file entry gives: maps.ts): a header, then 12-byte entries (a float, a display list's
 * offset, a word). The entries the map draws whole come first, each with the float 1.0, and the
 * last of them has the word 1; what follows (entries with a word of 7 and others) holds data in
 * another form, not decoded (README, Limitations). Each display list is F3DEX: G_VTX loads vertices
 * (s16 x, y, z, in the frame the player's position uses) from segment 2, the model itself (its
 * offsets count from the model's header); G_TRI1 and G_TRI2 draw from them; G_DL calls or jumps.
 */

export type Triangle = [Vec3, Vec3, Vec3];

const MAGIC = 0x3634;
const ENTRY_COUNT_AT = 4;
const ENTRIES_AT = 0x10;
const ENTRY_BYTES = 12;
const WHOLE = 0x3f800000;
const LAST_WHOLE = 1;
/* F3DEX opcodes */
const G_VTX = 0x04;
const G_DL = 0x06;
const G_TRI2 = 0xb1;
const G_ENDDL = 0xb8;
const G_TRI1 = 0xbf;
const G_DL_JUMP = 1;
const COMMAND_BYTES = 8;
const VERTEX_BYTES = 16;
const VERTEX_SLOTS = 32;
/* F3DEX packs a vertex slot as twice its index */
const SLOT_SCALE = 2;
const MODEL_SEGMENT = 2;
/* no display list in the game's maps runs past this many commands, nor nests deeper */
const MAX_COMMANDS = 100_000;
const MAX_DEPTH = 16;

function segmentOffset(view: DataView, w1: number, what: string): number {
    if (w1 >>> 24 !== MODEL_SEGMENT) throw new Error(`${what} points at segment ${w1 >>> 24}, not the model's ${MODEL_SEGMENT}`);
    const offset = w1 & 0xffffff;
    if (offset >= view.byteLength) throw new Error(`${what} points at 0x${offset.toString(16)}, past the model's 0x${view.byteLength.toString(16)} bytes`);
    return offset;
}

function slotIndex(packed: number): number {
    if (packed % SLOT_SCALE !== 0 || packed / SLOT_SCALE >= VERTEX_SLOTS) throw new Error(`vertex slot byte ${packed} isn't an F3DEX slot`);
    return packed / SLOT_SCALE;
}

/** Walks one display list, adding each triangle it draws. */
function walkList(view: DataView, start: number, slots: Array<Vec3 | undefined>, out: Triangle[], depth: number): void {
    if (depth > MAX_DEPTH) throw new Error(`display lists nest past ${MAX_DEPTH}`);
    const vertex = (packed: number): Vec3 => {
        const v = slots[slotIndex(packed)];
        if (!v) throw new Error(`a triangle uses vertex slot ${packed / SLOT_SCALE} before any G_VTX loads it`);
        return v;
    };
    const triangle = (word: number): Triangle => [vertex((word >>> 16) & 0xff), vertex((word >>> 8) & 0xff), vertex(word & 0xff)];
    let at = start;
    for (let n = 0; n < MAX_COMMANDS; n++, at += COMMAND_BYTES) {
        if (at + COMMAND_BYTES > view.byteLength) throw new Error(`display list at 0x${start.toString(16)} runs off the model`);
        const w0 = view.getUint32(at);
        const w1 = view.getUint32(at + 4);
        const op = w0 >>> 24;
        if (op === G_ENDDL) return;
        if (op === G_DL) {
            walkList(view, segmentOffset(view, w1, 'G_DL'), slots, out, depth + 1);
            if (((w0 >>> 16) & 0xff) === G_DL_JUMP) return;
        } else if (op === G_VTX) {
            const count = (w0 >>> 10) & 0x3f;
            const first = slotIndex((w0 >>> 16) & 0xff);
            const offset = segmentOffset(view, w1, 'G_VTX');
            if (first + count > VERTEX_SLOTS || offset + count * VERTEX_BYTES > view.byteLength) throw new Error(`G_VTX at 0x${at.toString(16)} loads past its slots or the model`);
            for (let k = 0; k < count; k++) {
                const v = offset + k * VERTEX_BYTES;
                slots[first + k] = [view.getInt16(v), view.getInt16(v + 2), view.getInt16(v + 4)];
            }
        } else if (op === G_TRI1) out.push(triangle(w1));
        else if (op === G_TRI2) out.push(triangle(w0), triangle(w1));
    }
    throw new Error(`display list at 0x${start.toString(16)} runs past ${MAX_COMMANDS} commands`);
}

/** Every triangle the model's whole-drawn entries draw. */
export function modelTriangles(model: Uint8Array): Triangle[] {
    const view = new DataView(model.buffer, model.byteOffset, model.byteLength);
    if (model.byteLength < ENTRIES_AT || view.getUint16(0) !== MAGIC) throw new Error(`not a Bomberman Hero map model (magic 0x${model.byteLength >= 2 ? view.getUint16(0).toString(16) : '?'})`);
    const count = view.getUint32(ENTRY_COUNT_AT);
    if (ENTRIES_AT + count * ENTRY_BYTES > model.byteLength) throw new Error(`the model's ${count} entries run past it`);
    const out: Triangle[] = [];
    for (let i = 0; i < count; i++) {
        const entry = ENTRIES_AT + i * ENTRY_BYTES;
        if (view.getUint32(entry) !== WHOLE) throw new Error(`model entry ${i} comes before the last drawn entry but isn't one (0x${view.getUint32(entry).toString(16)})`);
        walkList(view, segmentOffset(view, (MODEL_SEGMENT << 24) | view.getUint32(entry + 4), `entry ${i}`), new Array<Vec3 | undefined>(VERTEX_SLOTS), out, 0);
        if (view.getUint32(entry + 8) === LAST_WHOLE) return out;
    }
    throw new Error(`none of the model's ${count} entries is marked last`);
}

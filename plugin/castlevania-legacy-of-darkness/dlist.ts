import type { Vec3 } from '../topdown.js';

/*
 * F3DEX2 display lists as Legacy of Darkness stores its rooms (the ROM's microcode is "F3DEX fifo
 * 2.06", F3DEX2, 32 vertex slots): G_VTX loads s16 x, y, z vertices (16 bytes each) from segment
 * 6, transformed by the modelview at load time as the RSP does; G_TRI1 and G_TRI2 draw from the
 * slots; G_DL calls another list; G_MTX loads a modelview from segment 6 (an N64 Mtx: s15.16,
 * sixteen integer halves then sixteen fractions, row vectors) and G_POPMTX pops it. The rest of
 * what the maps' lists hold is render state, skipped by name (IGNORED). Anything else throws.
 * The player's ROM, 2026-12-07, over every map's grid lists and pieces: no G_DL jumps, and G_MTX
 * only ever loads, in the grid's lists, never in a placed piece's list.
 */

export type Triangle = [Vec3, Vec3, Vec3];
export type Row = [number, number, number, number];
/** A 4x4 row-vector matrix: a point is [x, y, z, 1] times it. */
export type Matrix = [Row, Row, Row, Row];

export const IDENTITY: Matrix = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
];

const G_VTX = 0x01;
const G_TRI1 = 0x05;
const G_TRI2 = 0x06;
const G_POPMTX = 0xd8;
const G_MTX = 0xda;
const G_DL = 0xde;
const G_ENDDL = 0xdf;
/* G_MTX's parameter byte is the flags xor G_MTX_PUSH */
const G_MTX_PUSH = 0x01;
const G_MTX_LOAD = 0x02;
const G_MTX_PROJECTION = 0x04;
const G_DL_CALL = 0;
const G_DL_JUMP = 1;
/*
 * Render state the maps' lists set, which doesn't move a vertex: every other opcode found in
 * them (the player's ROM, 2026-12-07). G_GEOMETRYMODE sets culling and shading, not positions.
 */
const IGNORED: ReadonlyMap<number, string> = new Map([
    [0xd7, 'G_TEXTURE'],
    [0xd9, 'G_GEOMETRYMODE'],
    [0xe2, 'G_SETOTHERMODE_L'],
    [0xe3, 'G_SETOTHERMODE_H'],
    [0xe6, 'G_RDPLOADSYNC'],
    [0xe7, 'G_RDPPIPESYNC'],
    [0xe8, 'G_RDPTILESYNC'],
    [0xf0, 'G_LOADTLUT'],
    [0xf2, 'G_SETTILESIZE'],
    [0xf3, 'G_LOADBLOCK'],
    [0xf5, 'G_SETTILE'],
    [0xfa, 'G_SETPRIMCOLOR'],
    [0xfc, 'G_SETCOMBINE'],
    [0xfd, 'G_SETTIMG'],
]);
const COMMAND_BYTES = 8;
const VERTEX_BYTES = 16;
const MTX_BYTES = 64;
const VERTEX_SLOTS = 32;
/* F3DEX2 packs a vertex slot as twice its index */
const SLOT_SCALE = 2;
const SEGMENT = 6;
const FIXED_ONE = 65536;
/* no list in the game's maps runs past this many commands, nor nests deeper */
const MAX_COMMANDS = 100_000;
const MAX_DEPTH = 16;

type Index = 0 | 1 | 2 | 3;
const rowOf = (f: (j: Index) => number): Row => [f(0), f(1), f(2), f(3)];
const matrixOf = (f: (i: Index, j: Index) => number): Matrix => [rowOf(j => f(0, j)), rowOf(j => f(1, j)), rowOf(j => f(2, j)), rowOf(j => f(3, j))];

export function multiply(a: Matrix, b: Matrix): Matrix {
    return matrixOf((i, j) => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j] + a[i][3] * b[3][j]);
}

export function transform(m: Matrix, [x, y, z]: Vec3): Vec3 {
    const col = (j: Index) => x * m[0][j] + y * m[1][j] + z * m[2][j] + m[3][j];
    return [col(0), col(1), col(2)];
}

function segmentOffset(view: DataView, w1: number, bytes: number, what: string): number {
    if (w1 >>> 24 !== SEGMENT) throw new Error(`${what} points at segment ${w1 >>> 24}, not the room file's ${SEGMENT}`);
    const offset = w1 & 0xffffff;
    if (offset + bytes > view.byteLength) throw new Error(`${what} at 0x${offset.toString(16)} runs past the room file's 0x${view.byteLength.toString(16)} bytes`);
    return offset;
}

function readMtx(view: DataView, at: number): Matrix {
    const fraction = MTX_BYTES / 2;
    return matrixOf((i, j) => view.getInt16(at + (i * 4 + j) * 2) + view.getUint16(at + fraction + (i * 4 + j) * 2) / FIXED_ONE);
}

interface Walk {
    view: DataView;
    modelview: Matrix;
    /* a placed piece's list, drawn under its piece's matrix: it never loads one of its own */
    placed: boolean;
    stack: Matrix[];
    slots: Array<Vec3 | undefined>;
    out: Triangle[];
}

function slot(walk: Walk, packed: number): Vec3 {
    if (packed % SLOT_SCALE !== 0 || packed / SLOT_SCALE >= VERTEX_SLOTS) throw new Error(`vertex slot byte ${packed} isn't an F3DEX2 slot`);
    const v = walk.slots[packed / SLOT_SCALE];
    if (!v) throw new Error(`a triangle uses vertex slot ${packed / SLOT_SCALE} before any G_VTX loads it`);
    return v;
}

const triangle = (walk: Walk, word: number): Triangle => [slot(walk, (word >>> 16) & 0xff), slot(walk, (word >>> 8) & 0xff), slot(walk, word & 0xff)];

function loadVertices(walk: Walk, w0: number, w1: number): void {
    const count = (w0 >>> 12) & 0xff;
    const end = (w0 & 0xff) / SLOT_SCALE;
    const first = end - count;
    if (first < 0 || end > VERTEX_SLOTS) throw new Error(`G_VTX loads slots ${first} to ${end}, outside F3DEX2's ${VERTEX_SLOTS}`);
    const at = segmentOffset(walk.view, w1, count * VERTEX_BYTES, 'G_VTX');
    for (let k = 0; k < count; k++) {
        const v = at + k * VERTEX_BYTES;
        walk.slots[first + k] = transform(walk.modelview, [walk.view.getInt16(v), walk.view.getInt16(v + 2), walk.view.getInt16(v + 4)]);
    }
}

function loadMatrix(walk: Walk, w0: number, w1: number): void {
    const flags = (w0 & 0xff) ^ G_MTX_PUSH;
    if (walk.placed) throw new Error("G_MTX in a placed piece's list, which none of the game's has");
    if (flags & G_MTX_PROJECTION) throw new Error('G_MTX loads a projection, which no room list does');
    if (!(flags & G_MTX_LOAD)) throw new Error('G_MTX multiplies, which no room list does');
    if (flags & G_MTX_PUSH) walk.stack.push(walk.modelview);
    walk.modelview = readMtx(walk.view, segmentOffset(walk.view, w1, MTX_BYTES, 'G_MTX'));
}

function popMatrices(walk: Walk, w1: number): void {
    if (w1 % MTX_BYTES !== 0) throw new Error(`G_POPMTX pops ${w1} bytes, not whole matrices`);
    for (let n = 0; n < w1 / MTX_BYTES; n++) {
        const top = walk.stack.pop();
        if (!top) throw new Error('G_POPMTX pops an empty stack');
        walk.modelview = top;
    }
}

function walkList(walk: Walk, start: number, depth: number): void {
    if (depth > MAX_DEPTH) throw new Error(`display lists nest past ${MAX_DEPTH}`);
    for (let n = 0, at = start; n < MAX_COMMANDS; n++, at += COMMAND_BYTES) {
        if (at + COMMAND_BYTES > walk.view.byteLength) throw new Error(`display list at 0x${start.toString(16)} runs off the room file`);
        const w0 = walk.view.getUint32(at);
        const w1 = walk.view.getUint32(at + 4);
        const op = w0 >>> 24;
        if (op === G_ENDDL) return;
        if (op === G_VTX) loadVertices(walk, w0, w1);
        else if (op === G_TRI1) walk.out.push(triangle(walk, w0));
        else if (op === G_TRI2) walk.out.push(triangle(walk, w0), triangle(walk, w1));
        else if (op === G_MTX) loadMatrix(walk, w0, w1);
        else if (op === G_POPMTX) popMatrices(walk, w1);
        else if (op === G_DL) {
            const kind = (w0 >>> 16) & 0xff;
            if (kind !== G_DL_CALL && kind !== G_DL_JUMP) throw new Error(`G_DL at 0x${at.toString(16)} has parameter ${kind}, neither a call nor a jump`);
            walkList(walk, segmentOffset(walk.view, w1, COMMAND_BYTES, 'G_DL'), depth + 1);
            if (kind === G_DL_JUMP) return;
        } else if (!IGNORED.has(op)) throw new Error(`opcode 0x${op.toString(16)} at 0x${at.toString(16)} isn't one the maps' lists use`);
    }
    throw new Error(`display list at 0x${start.toString(16)} runs past ${MAX_COMMANDS} commands`);
}

/**
 * The triangles a segment-6 display list draws in world space: a static list at the origin, or a
 * placed piece's under its matrix (`placement`).
 */
export function listTriangles(file: Uint8Array, list: number, placement?: Matrix): Triangle[] {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const walk: Walk = { view, modelview: placement ?? IDENTITY, placed: placement !== undefined, stack: [], slots: new Array<Vec3 | undefined>(VERTEX_SLOTS), out: [] };
    walkList(walk, segmentOffset(view, list, COMMAND_BYTES, 'display list'), 0);
    return walk.out;
}

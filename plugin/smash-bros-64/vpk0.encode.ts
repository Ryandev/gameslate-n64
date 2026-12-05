/* Written from a format description (no reference implementation consulted); MIT. Test-only VPK0 stream builder: header, postfix width trees and items, bit by bit. */

const MAGIC = [0x76, 0x70, 0x6b, 0x30] as const;
const BYTE_BITS = 8;
const PAD_TO_BYTES = 4;

/* A width tree: a leaf holds a field width; an internal node has a 0- and a 1-branch. */
export type WidthTree = { readonly width: number } | { readonly zero: WidthTree; readonly one: WidthTree };

/* Collects bits MSB first and packs them into bytes. */
export class BitWriter {
    private readonly bitList: number[] = [];

    bits(value: number, count: number): this {
        for (let i = count - 1; i >= 0; i -= 1) {
            this.bitList.push(Math.floor(value / 2 ** i) % 2);
        }
        return this;
    }

    /* A string of '0'/'1' characters, for branch paths and hand-written bits. */
    raw(pattern: string): this {
        for (const ch of pattern) {
            this.bitList.push(ch === '1' ? 1 : 0);
        }
        return this;
    }

    get length(): number {
        return this.bitList.length;
    }

    /* Zero-padded to a multiple of `padBytes` bytes. */
    toBytes(padBytes = PAD_TO_BYTES): Uint8Array {
        const byteCount = Math.ceil(Math.ceil(this.bitList.length / BYTE_BITS) / padBytes) * padBytes;
        const out = new Uint8Array(byteCount);
        for (let byteIndex = 0; byteIndex < byteCount; byteIndex += 1) {
            let byte = 0;
            for (let b = 0; b < BYTE_BITS; b += 1) {
                /* Bits past the end are the zero padding. */
                byte = (byte << 1) | (this.bitList[byteIndex * BYTE_BITS + b] === 1 ? 1 : 0);
            }
            out[byteIndex] = byte;
        }
        return out;
    }
}

export function writeHeader(w: BitWriter, size: number, mode: number): BitWriter {
    for (const byte of MAGIC) {
        w.bits(byte, BYTE_BITS);
    }
    return w.bits(size, 32).bits(mode, BYTE_BITS);
}

/* Post-order: leaves as 0 + width, internal nodes as 1, then the terminating 1. */
export function writeTree(w: BitWriter, tree: WidthTree | undefined): BitWriter {
    const emit = (node: WidthTree): void => {
        if ('width' in node) {
            w.raw('0').bits(node.width, BYTE_BITS);
            return;
        }
        emit(node.zero);
        emit(node.one);
        w.raw('1');
    };
    if (tree !== undefined) {
        emit(tree);
    }
    return w.raw('1');
}

/* The branch path to the first leaf (depth first, 0 before 1) whose width holds `value`. */
function findPath(tree: WidthTree, value: number): { path: string; width: number } | undefined {
    if ('width' in tree) {
        return value < 2 ** tree.width ? { path: '', width: tree.width } : undefined;
    }
    const zero = findPath(tree.zero, value);
    if (zero !== undefined) {
        return { path: `0${zero.path}`, width: zero.width };
    }
    const one = findPath(tree.one, value);
    return one === undefined ? undefined : { path: `1${one.path}`, width: one.width };
}

export function writeNumber(w: BitWriter, tree: WidthTree, value: number): BitWriter {
    const found = findPath(tree, value);
    if (found === undefined) {
        throw new Error(`no leaf of the tree holds ${value}`);
    }
    return w.raw(found.path).bits(value, found.width);
}

export type Vpk0Item = { readonly literal: number } | { readonly codes: readonly number[]; readonly length: number };

export interface Vpk0Spec {
    readonly size: number;
    readonly mode: number;
    readonly distance?: WidthTree;
    readonly lengths?: WidthTree;
    /* A copy lists its distance codes as they appear in the stream: one, or two for an escape. */
    readonly items: readonly Vpk0Item[];
}

export function encodeVpk0(spec: Vpk0Spec, padBytes = PAD_TO_BYTES): Uint8Array {
    const w = writeHeader(new BitWriter(), spec.size, spec.mode);
    writeTree(w, spec.distance);
    writeTree(w, spec.lengths);
    for (const item of spec.items) {
        if ('literal' in item) {
            w.raw('0').bits(item.literal, BYTE_BITS);
            continue;
        }
        if (spec.distance === undefined || spec.lengths === undefined) {
            throw new Error('a copy needs both trees');
        }
        w.raw('1');
        for (const code of item.codes) {
            writeNumber(w, spec.distance, code);
        }
        writeNumber(w, spec.lengths, item.length);
    }
    return w.toBytes(padBytes);
}

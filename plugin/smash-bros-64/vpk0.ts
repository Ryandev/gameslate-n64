/* Written from a format description (no reference implementation consulted); MIT. VPK0: an MSB-first bit stream of LZ77 literals and copies whose field widths come from two postfix Huffman trees. */

const MAGIC = [0x76, 0x70, 0x6b, 0x30] as const;
const MAGIC_BYTES = 4;
/* Magic plus the 32-bit size: the part checked before the bit reader starts. */
const FIXED_HEADER_BYTES = 8;
const UNIT_BYTES = 2;
const UNIT_BITS = 16;
const BYTE_BITS = 8;
const MAX_TREE_NODES = 64;
const MAX_STACK_ENTRIES = 20;
const MIN_WIDTH_BITS = 1;
const MAX_WIDTH_BITS = 16;
/* Mode 1 codes 0..2 escape to a remainder; unit counts are biased by two. */
const MAX_ESCAPE_CODE = 2;
const UNIT_COUNT_BIAS = 2;
const SAMPLE_BYTES = 4;
/* Mirrors the original routine's default cap, so a corrupt size cannot demand a huge allocation. */
export const VPK0_MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/* Why a decode failed, one value per row of the spec's malformed-input table. */
export type Vpk0ErrorReason =
    | 'truncated'
    | 'magic'
    | 'tree-limit'
    | 'empty-tree'
    | 'width'
    | 'distance'
    | 'overrun'
    | 'size-limit';

export class Vpk0Error extends Error {
    readonly reason: Vpk0ErrorReason;

    constructor(reason: Vpk0ErrorReason, message: string) {
        super(`vpk0: ${message}`);
        this.name = 'Vpk0Error';
        this.reason = reason;
    }
}

type WidthNode =
    | { readonly kind: 'leaf'; readonly width: number }
    | { readonly kind: 'branch'; readonly zero: WidthNode; readonly one: WidthNode };

/* Fetches 16-bit big-endian units on demand: a unit needs both its bytes, so a lone trailing byte is never readable. */
class BitReader {
    private readonly src: Uint8Array;
    private next: number;
    private unit = 0;
    private held = 0;

    constructor(src: Uint8Array, start: number) {
        this.src = src;
        this.next = start;
    }

    private fetchUnit(): void {
        const hi = this.src[this.next];
        const lo = this.src[this.next + 1];
        if (hi === undefined || lo === undefined) {
            throw new Vpk0Error('truncated', `input exhausted at byte ${this.next}`);
        }
        this.unit = (hi << BYTE_BITS) | lo;
        this.held = UNIT_BITS;
        this.next += UNIT_BYTES;
    }

    bit(): number {
        if (this.held === 0) {
            this.fetchUnit();
        }
        this.held -= 1;
        return (this.unit >> this.held) & 1;
    }

    bits(count: number): number {
        let value = 0;
        for (let i = 0; i < count; i += 1) {
            value = value * 2 + this.bit();
        }
        return value;
    }
}

/* The node limit is shared by both trees, so one counter outlives a single tree read. */
class NodeBudget {
    private used = 0;

    take(): void {
        this.used += 1;
        if (this.used > MAX_TREE_NODES) {
            throw new Vpk0Error('tree-limit', `more than ${MAX_TREE_NODES} tree nodes`);
        }
    }
}

function popNode(stack: WidthNode[]): WidthNode {
    const node = stack.pop();
    if (node === undefined) {
        throw new Error('vpk0: tree stack underflow');
    }
    return node;
}

/*
 * Postfix rebuild. Probed order: the node budget is charged at a leaf's flag bit (before its
 * width is read), the stack depth at the push (after it).
 */
function readTree(reader: BitReader, budget: NodeBudget): WidthNode | undefined {
    const stack: WidthNode[] = [];
    for (;;) {
        if (reader.bit() === 0) {
            budget.take();
            const width = reader.bits(BYTE_BITS);
            if (stack.length >= MAX_STACK_ENTRIES) {
                throw new Vpk0Error('tree-limit', `tree stack deeper than ${MAX_STACK_ENTRIES}`);
            }
            stack.push({ kind: 'leaf', width });
        } else if (stack.length < 2) {
            return stack[0];
        } else {
            budget.take();
            const one = popNode(stack);
            const zero = popNode(stack);
            stack.push({ kind: 'branch', zero, one });
        }
    }
}

function readNumber(reader: BitReader, tree: WidthNode): number {
    let node = tree;
    while (node.kind === 'branch') {
        node = reader.bit() === 0 ? node.zero : node.one;
    }
    if (node.width < MIN_WIDTH_BITS || node.width > MAX_WIDTH_BITS) {
        throw new Vpk0Error('width', `field width ${node.width} is outside ${MIN_WIDTH_BITS}..${MAX_WIDTH_BITS}`);
    }
    return reader.bits(node.width);
}

function readDistance(reader: BitReader, tree: WidthNode, sampleMode: boolean): number {
    const first = readNumber(reader, tree);
    if (!sampleMode) {
        return first;
    }
    if (first > MAX_ESCAPE_CODE) {
        return SAMPLE_BYTES * (first - UNIT_COUNT_BIAS);
    }
    const units = readNumber(reader, tree);
    return SAMPLE_BYTES * (units - UNIT_COUNT_BIAS) + first + 1;
}

interface Trees {
    readonly distance: WidthNode | undefined;
    readonly length: WidthNode | undefined;
    readonly sampleMode: boolean;
}

/* Byte by byte, so a copy whose distance is shorter than its length repeats a pattern. */
function decodeCopy(reader: BitReader, trees: Trees, out: Uint8Array, produced: number): number {
    if (trees.distance === undefined || trees.length === undefined) {
        throw new Vpk0Error('empty-tree', 'copy item with an empty width tree');
    }
    const distance = readDistance(reader, trees.distance, trees.sampleMode);
    const count = readNumber(reader, trees.length);
    if (distance <= 0 || distance > produced) {
        throw new Vpk0Error('distance', `copy distance ${distance} is outside 1..${produced}`);
    }
    if (count > out.length - produced) {
        throw new Vpk0Error('overrun', `copy of ${count} bytes runs past the declared size`);
    }
    for (let k = 0; k < count; k += 1) {
        const byte = out[produced - distance + k];
        if (byte === undefined) {
            throw new Error('vpk0: copy source out of range');
        }
        out[produced + k] = byte;
    }
    return produced + count;
}

function readFixedHeader(src: Uint8Array, start: number): number {
    if (src.length - start < FIXED_HEADER_BYTES) {
        throw new Vpk0Error('truncated', 'input shorter than the 8-byte header');
    }
    const view = new DataView(src.buffer, src.byteOffset + start, FIXED_HEADER_BYTES);
    for (let i = 0; i < MAGIC_BYTES; i += 1) {
        if (view.getUint8(i) !== MAGIC[i]) {
            throw new Vpk0Error('magic', 'bad magic (expected "vpk0")');
        }
    }
    const size = view.getUint32(MAGIC_BYTES);
    if (size > VPK0_MAX_OUTPUT_BYTES) {
        throw new Vpk0Error('size-limit', `declared size ${size} is above ${VPK0_MAX_OUTPUT_BYTES}`);
    }
    return size;
}

/** Decodes the VPK0 file starting at `startOffset`; the input runs to the end of `src`. */
export function decodeVpk0(src: Uint8Array, startOffset = 0): Uint8Array {
    if (!Number.isInteger(startOffset) || startOffset < 0 || startOffset > src.length) {
        throw new RangeError(`vpk0: start offset ${startOffset} is outside 0..${src.length}`);
    }
    const out = new Uint8Array(readFixedHeader(src, startOffset));
    /* The fixed header is four whole units, so starting after it keeps the unit alignment. */
    const reader = new BitReader(src, startOffset + FIXED_HEADER_BYTES);
    const sampleMode = reader.bits(BYTE_BITS) !== 0;
    const budget = new NodeBudget();
    const distance = readTree(reader, budget);
    const trees: Trees = { distance, length: readTree(reader, budget), sampleMode };
    let produced = 0;
    while (produced < out.length) {
        if (reader.bit() === 0) {
            out[produced] = reader.bits(BYTE_BITS);
            produced += 1;
        } else {
            produced = decodeCopy(reader, trees, out, produced);
        }
    }
    return out;
}

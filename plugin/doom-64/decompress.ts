/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Doom 64's lump format: one MSB-first bit stream of adaptive-Huffman symbols (literal, end,
 * or an LZ copy with LSB-first extra bits), over a 629-leaf tree with signed 16-bit weights.
 */

const SYMBOL_COUNT = 629;
const END_SYMBOL = 256;
const FIRST_COPY_SYMBOL = 257;
const ROOT = 1;
/* Internal nodes are 1..628, leaves 629..1257: leaf n is symbol n - 629. */
const FIRST_LEAF = SYMBOL_COUNT;
const NODE_COUNT = 2 * SYMBOL_COUNT - 1;
const RESCALE_ROOT_WEIGHT = 2000;
const COPY_SYMBOLS_PER_CLASS = 62;
const MIN_COPY_LENGTH_BYTES = 3;
const COPY_EXTRA_BITS = [4, 6, 8, 10, 12, 14] as const;
const COPY_GAP_BASES = [0, 16, 80, 336, 1360, 5456] as const;
/* The game's circular history buffer: a copy further back than this has no defined source. */
const HISTORY_WINDOW_BYTES = 21902;
/*
 * A lump lives in an 8 MiB cartridge and is decompressed into the console's RAM (8 MiB with the
 * Expansion Pak), so neither side of a real lump can exceed that. Anything larger is not a
 * Doom 64 lump, and refusing it bounds the work and the allocation for hostile input.
 */
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

function read(array: ArrayLike<number>, index: number, what: string): number {
    const value = array[index];
    if (value === undefined) throw new Error(`d64: ${what} index ${index} out of range`);
    return value;
}

class BitReader {
    private readonly bytes: Uint8Array;
    private bitPosition = 0;

    /* A plain field, not a parameter property: Node's type stripping can't run those. */
    constructor(bytes: Uint8Array) {
        this.bytes = bytes;
    }

    readBit(): number {
        const byteIndex = this.bitPosition >>> 3;
        const byte = this.bytes[byteIndex];
        if (byte === undefined) {
            throw new Error(`d64: input exhausted after ${this.bytes.length} bytes, before the end marker`);
        }
        const bit = (byte >>> (7 - (this.bitPosition & 7))) & 1;
        this.bitPosition += 1;
        return bit;
    }

    /* Extra bits of a copy arrive least significant first, unlike the bits within a byte. */
    readLsbFirst(bitCount: number): number {
        let value = 0;
        for (let i = 0; i < bitCount; i += 1) value |= this.readBit() << i;
        return value;
    }
}

class AdaptiveTree {
    /* children[2n + b] is node n's b-branch child. */
    private readonly children = new Int32Array(2 * FIRST_LEAF);
    private readonly parents = new Int32Array(NODE_COUNT + 1);
    /* Int16Array stores wrap modulo 65536 into the signed range, which the format requires. */
    private readonly weights = new Int16Array(NODE_COUNT + 1);

    constructor() {
        for (let node = ROOT; node < FIRST_LEAF; node += 1) {
            this.children[2 * node] = 2 * node;
            this.children[2 * node + 1] = 2 * node + 1;
        }
        for (let node = 2; node <= NODE_COUNT; node += 1) {
            this.parents[node] = node >>> 1;
            this.weights[node] = 1;
        }
    }

    readSymbol(bits: BitReader): number {
        let node = ROOT;
        while (node < FIRST_LEAF) node = this.child(node, bits.readBit());
        return node - FIRST_LEAF;
    }

    update(symbol: number): void {
        const leaf = symbol + FIRST_LEAF;
        this.weights[leaf] = this.weight(leaf) + 1;
        if (this.parent(leaf) === ROOT) return;
        this.refreshFrom(this.parent(leaf));
        let current = leaf;
        do {
            const parent = this.parent(current);
            const grandparent = this.parent(parent);
            const uncleBranch = this.child(grandparent, 0) === parent ? 1 : 0;
            const uncle = this.child(grandparent, uncleBranch);
            if (this.weight(uncle) < this.weight(current)) {
                this.exchange(current, grandparent, uncleBranch, uncle, parent);
                this.refreshFrom(parent);
            }
            current = parent;
        } while (this.parent(current) !== ROOT);
    }

    private exchange(node: number, grandparent: number, uncleBranch: number, uncle: number, parent: number): void {
        const nodeBranch = this.child(parent, 0) === node ? 0 : 1;
        this.children[2 * grandparent + uncleBranch] = node;
        this.children[2 * parent + nodeBranch] = uncle;
        this.parents[node] = grandparent;
        this.parents[uncle] = parent;
    }

    private refreshFrom(start: number): void {
        let node = start;
        for (;;) {
            this.weights[node] = this.weight(this.child(node, 0)) + this.weight(this.child(node, 1));
            if (node === ROOT) break;
            node = this.parent(node);
        }
        /* Equality, not "at least": a root that jumps past the threshold must not rescale. */
        if (this.weight(ROOT) === RESCALE_ROOT_WEIGHT) {
            for (let n = ROOT; n <= NODE_COUNT; n += 1) this.weights[n] = this.weight(n) >> 1;
        }
    }

    private child(node: number, branch: number): number {
        return read(this.children, 2 * node + branch, 'tree child');
    }

    private parent(node: number): number {
        return read(this.parents, node, 'tree parent');
    }

    private weight(node: number): number {
        return read(this.weights, node, 'tree weight');
    }
}

class Output {
    readonly bytes: Uint8Array;
    position = 0;

    constructor(size: number) {
        this.bytes = new Uint8Array(size);
    }

    reserve(lengthBytes: number): void {
        if (this.position + lengthBytes > this.bytes.length) {
            throw new Error(
                `d64: output overruns the expected ${this.bytes.length} bytes (at ${this.position}, writing ${lengthBytes})`,
            );
        }
    }

    writeLiteral(value: number): void {
        this.reserve(1);
        this.bytes[this.position] = value;
        this.position += 1;
    }

    copy(lengthBytes: number, distanceBytes: number): void {
        if (distanceBytes > this.position) {
            throw new Error(`d64: copy reaches ${distanceBytes} bytes back from output position ${this.position}`);
        }
        if (distanceBytes > HISTORY_WINDOW_BYTES) {
            throw new Error(`d64: copy distance ${distanceBytes} exceeds the ${HISTORY_WINDOW_BYTES}-byte window`);
        }
        this.reserve(lengthBytes);
        /* distance >= length, so the source never overlaps the bytes being written. */
        const source = this.position - distanceBytes;
        this.bytes.copyWithin(this.position, source, source + lengthBytes);
        this.position += lengthBytes;
    }
}

function readCopy(symbol: number, bits: BitReader, out: Output): void {
    const index = symbol - FIRST_COPY_SYMBOL;
    const copyClass = Math.floor(index / COPY_SYMBOLS_PER_CLASS);
    const lengthBytes = (index % COPY_SYMBOLS_PER_CLASS) + MIN_COPY_LENGTH_BYTES;
    const extra = bits.readLsbFirst(read(COPY_EXTRA_BITS, copyClass, 'copy class'));
    const gapBytes = read(COPY_GAP_BASES, copyClass, 'copy class') + extra;
    out.copy(lengthBytes, lengthBytes + gapBytes);
}

function checkArguments(input: Uint8Array, size: number): void {
    if (input.length > MAX_INPUT_BYTES) {
        throw new Error(`d64: input of ${input.length} bytes exceeds the ${MAX_INPUT_BYTES}-byte cap`);
    }
    if (!Number.isInteger(size) || size < 0 || size > MAX_OUTPUT_BYTES) {
        throw new Error(`d64: expected size ${size} is not an integer in 0..${MAX_OUTPUT_BYTES}`);
    }
}

/* Decodes one adaptive-format lump; `size` is the directory's decompressed size. */
export function decodeD64(input: Uint8Array, size: number): Uint8Array {
    checkArguments(input, size);
    const bits = new BitReader(input);
    const tree = new AdaptiveTree();
    const out = new Output(size);
    for (;;) {
        const symbol = tree.readSymbol(bits);
        tree.update(symbol);
        if (symbol === END_SYMBOL) break;
        if (symbol < END_SYMBOL) out.writeLiteral(symbol);
        else readCopy(symbol, bits, out);
    }
    if (out.position !== size) {
        throw new Error(`d64: end marker after ${out.position} bytes, expected ${size}`);
    }
    return out.bytes;
}

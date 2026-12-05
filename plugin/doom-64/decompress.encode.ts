/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Test-only encoder for Doom 64's adaptive Huffman + LZ format, built to make synthetic streams.
 * It models the tree separately from decompress.ts (node records, not flat arrays), so a bug in
 * one is not silently mirrored in the other. Its streams were checked against the game's own decoder
 * (built on the dev machine, not committed) on 2026-12-05.
 */

export type Token =
    | { kind: 'literal'; value: number }
    | { kind: 'copy'; length: number; distance: number }
    /* A copy given by raw class and extra value, so tests can encode distances no plaintext needs. */
    | { kind: 'rawCopy'; symbol: number; extra: number }
    | { kind: 'end' };

export interface EncodeStats {
    rescales: number;
    /* Refreshes that left the root above 2000 when it had been below: the equality test skips them. */
    rootJumpsPast2000: number;
    leafUnderRoot: number;
    /* Updates in which some weight was stored as a negative (wrapped) value. */
    wrappedWeights: number;
    exchanges: number;
}

interface TreeNode {
    id: number;
    weight: number;
    parent: TreeNode | undefined;
    zero: TreeNode | undefined;
    one: TreeNode | undefined;
}

const LEAF_BASE = 629;
const LAST_NODE = 1257;
const RESCALE_AT = 2000;
const CLASS_BITS = [4, 6, 8, 10, 12, 14] as const;
const MAX_COPY_GAP = CLASS_BITS.reduce((sum, bits) => sum + (1 << bits), 0);

function toInt16(value: number): number {
    return ((value + 32768) & 0xffff) - 32768;
}

function must<T>(value: T | undefined, what: string): T {
    if (value === undefined) throw new Error(`encoder: missing ${what}`);
    return value;
}

class Model {
    readonly nodes: TreeNode[] = [];
    readonly stats: EncodeStats = { rescales: 0, rootJumpsPast2000: 0, leafUnderRoot: 0, wrappedWeights: 0, exchanges: 0 };
    private sawNegative = false;

    constructor() {
        for (let id = 0; id <= LAST_NODE; id += 1) {
            this.nodes.push({ id, weight: 1, parent: undefined, zero: undefined, one: undefined });
        }
        for (let id = 1; id < LEAF_BASE; id += 1) {
            const node = this.node(id);
            node.zero = this.node(2 * id);
            node.one = this.node(2 * id + 1);
            node.zero.parent = node;
            node.one.parent = node;
        }
    }

    node(id: number): TreeNode {
        return must(this.nodes[id], `node ${id}`);
    }

    codeFor(symbol: number): number[] {
        const path: number[] = [];
        let node = this.node(symbol + LEAF_BASE);
        while (node.parent !== undefined) {
            path.push(node.parent.one === node ? 1 : 0);
            node = node.parent;
        }
        return path.reverse();
    }

    private store(node: TreeNode, value: number): void {
        node.weight = toInt16(value);
        if (node.weight < 0) this.sawNegative = true;
    }

    private refresh(start: TreeNode): void {
        const root = this.node(1);
        const before = root.weight;
        for (let node: TreeNode | undefined = start; node !== undefined; node = node.parent) {
            this.store(node, must(node.zero, 'zero').weight + must(node.one, 'one').weight);
        }
        if (root.weight === RESCALE_AT) {
            this.stats.rescales += 1;
            for (let id = 1; id <= LAST_NODE; id += 1) this.node(id).weight >>= 1;
        } else if (before < RESCALE_AT && root.weight > RESCALE_AT) {
            this.stats.rootJumpsPast2000 += 1;
        }
    }

    update(symbol: number): void {
        this.sawNegative = false;
        const leaf = this.node(symbol + LEAF_BASE);
        this.store(leaf, leaf.weight + 1);
        const leafParent = must(leaf.parent, 'leaf parent');
        if (leafParent.id === 1) {
            this.stats.leafUnderRoot += 1;
        } else {
            this.refresh(leafParent);
            this.climb(leaf);
        }
        if (this.sawNegative) this.stats.wrappedWeights += 1;
    }

    private climb(leaf: TreeNode): void {
        let x = leaf;
        for (;;) {
            const p = must(x.parent, 'parent');
            const g = must(p.parent, 'grandparent');
            const uncleIsZero = g.one === p;
            const u = must(uncleIsZero ? g.zero : g.one, 'uncle');
            if (u.weight < x.weight) {
                this.stats.exchanges += 1;
                if (uncleIsZero) g.zero = x;
                else g.one = x;
                if (p.zero === x) p.zero = u;
                else p.one = u;
                x.parent = g;
                u.parent = p;
                this.refresh(p);
            }
            x = p;
            if (must(x.parent, 'parent').id === 1) return;
        }
    }
}

class BitWriter {
    readonly bytes: number[] = [];
    private bitCount = 0;

    write(bit: number): void {
        if ((this.bitCount & 7) === 0) this.bytes.push(0);
        if (bit) {
            const last = this.bytes.length - 1;
            this.bytes[last] = must(this.bytes[last], 'byte') | (0x80 >> (this.bitCount & 7));
        }
        this.bitCount += 1;
    }
}

function copySymbol(length: number, distance: number): { symbol: number; extra: number } {
    if (length < 3 || length > 64) throw new Error(`encoder: copy length ${length}`);
    let gap = distance - length;
    for (let k = 0; k < CLASS_BITS.length; k += 1) {
        const span = 1 << must(CLASS_BITS[k], 'class');
        if (gap < span) return { symbol: 257 + 62 * k + (length - 3), extra: gap };
        gap -= span;
    }
    throw new Error(`encoder: distance ${distance} too large`);
}

function tokenSymbol(token: Token): { symbol: number; extra: number | undefined } {
    if (token.kind === 'literal') return { symbol: token.value, extra: undefined };
    if (token.kind === 'end') return { symbol: 256, extra: undefined };
    if (token.kind === 'rawCopy') return token;
    return copySymbol(token.length, token.distance);
}

/* Encodes the tokens and then an end marker (unless `appendEnd` is false). */
export function encodeD64(tokens: readonly Token[], appendEnd = true): { bytes: Uint8Array; stats: EncodeStats } {
    const model = new Model();
    const writer = new BitWriter();
    const all: readonly Token[] = appendEnd ? [...tokens, { kind: 'end' }] : tokens;
    for (const token of all) {
        const { symbol, extra } = tokenSymbol(token);
        for (const bit of model.codeFor(symbol)) writer.write(bit);
        model.update(symbol);
        if (extra !== undefined) {
            const bits = must(CLASS_BITS[Math.floor((symbol - 257) / 62)], 'class');
            for (let i = 0; i < bits; i += 1) writer.write((extra >> i) & 1);
        }
    }
    return { bytes: Uint8Array.from(writer.bytes), stats: model.stats };
}

/* Greedy LZ parse into literals and copies, for building realistic streams from plaintext. */
export function tokenize(plain: Uint8Array, maxDistance = 21902): Token[] {
    const tokens: Token[] = [];
    let p = 0;
    while (p < plain.length) {
        let bestLength = 0;
        let bestDistance = 0;
        const lowest = Math.max(0, p - maxDistance);
        for (let source = p - 3; source >= lowest; source -= 1) {
            const distance = p - source;
            const limit = Math.min(64, distance, plain.length - p);
            let length = 0;
            while (length < limit && plain[source + length] === plain[p + length]) length += 1;
            /* a copy's code holds distance - length, up to the classes' total span: a longer gap is no copy */
            if (length > bestLength && distance - length < MAX_COPY_GAP) {
                bestLength = length;
                bestDistance = distance;
                if (length === 64) break;
            }
        }
        if (bestLength >= 3) {
            tokens.push({ kind: 'copy', length: bestLength, distance: bestDistance });
            p += bestLength;
        } else {
            tokens.push({ kind: 'literal', value: must(plain[p], 'plain') });
            p += 1;
        }
    }
    return tokens;
}

function rawCopyShape(symbol: number, extra: number): { length: number; distance: number } {
    const index = symbol - 257;
    const k = Math.floor(index / 62);
    let base = 0;
    for (let i = 0; i < k; i += 1) base += 1 << must(CLASS_BITS[i], 'class');
    const length = (index % 62) + 3;
    return { length, distance: length + base + extra };
}

/* Replays tokens into the plaintext they describe. */
export function expand(tokens: readonly Token[]): Uint8Array {
    const out: number[] = [];
    for (const token of tokens) {
        if (token.kind === 'literal') out.push(token.value);
        else if (token.kind !== 'end') {
            const { length, distance } = token.kind === 'copy' ? token : rawCopyShape(token.symbol, token.extra);
            const start = out.length - distance;
            for (let i = 0; i < length; i += 1) out.push(must(out[start + i], 'history'));
        }
    }
    return Uint8Array.from(out);
}

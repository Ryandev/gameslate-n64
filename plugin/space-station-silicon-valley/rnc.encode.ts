/* Written from a format description (no reference implementation consulted); MIT. */
/*
 * A test-only RNC encoder: turns explicit tokens into method-1 and method-2 streams so the
 * decoder's tests can build every branch. It models the writer side on its own (lazy word or
 * byte reservation mirrors the reader's lazy fetch) and shares nothing with rnc.ts.
 */

const HEADER_BYTES = 18;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xa001 ^ (c >>> 1) : c >>> 1;
    return c;
});

export function arcCrc(bytes: Uint8Array): number {
    let crc = 0;
    for (const b of bytes) crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ b) & 0xff] ?? 0);
    return crc;
}

export interface HeaderFields {
    method: number;
    unpackedSize: number;
    unpackedCrc: number;
    packed: Uint8Array;
    /* defaults to the real CRC of `packed` */
    packedCrc?: number;
}

export function buildRncFile(h: HeaderFields): Uint8Array {
    const file = new Uint8Array(HEADER_BYTES + h.packed.length);
    const view = new DataView(file.buffer);
    file.set([0x52, 0x4e, 0x43, h.method]);
    view.setUint32(4, h.unpackedSize);
    view.setUint32(8, h.packed.length);
    view.setUint16(12, h.unpackedCrc);
    view.setUint16(14, h.packedCrc ?? arcCrc(h.packed));
    file.set(h.packed, HEADER_BYTES);
    return file;
}

/* ---- method 1 ---- */

export interface Match {
    distance: number;
    length: number;
}
export interface Chunk {
    literals: number[];
    /* absent on (and only on) a block's last chunk */
    match?: Match;
}
export interface Block1 {
    /* code lengths per table (index = value class); default 16 codes of 4 bits */
    raw?: number[];
    distance?: number[];
    length?: number[];
    chunks: Chunk[];
    /* write this sub-chunk count instead of chunks.length */
    countOverride?: number;
}

const FLAT_LENGTHS = Array.from({ length: 16 }, () => 4);

/* Little-endian 16-bit words reserved in the output only when a bit needs room, LSB first. */
class WordWriter {
    readonly out: number[] = [];
    wordAt = -1;
    private used = 16;
    /* codes that straddled a word reserved after a literal run (the peek-across case) */
    crossings = 0;
    private afterLiterals = false;

    bits(value: number, n: number): void {
        for (let i = 0; i < n; i++) this.bit((value >>> i) & 1);
    }
    bit(b: number): void {
        if (this.used === 16) {
            this.wordAt = this.out.length;
            this.out.push(0, 0);
            this.used = 0;
        }
        const index = this.wordAt + (this.used >> 3);
        this.out[index] = (this.out[index] ?? 0) | (b << (this.used & 7));
        this.used++;
    }
    /* A canonical code, first (most significant) bit first. */
    code(value: number, n: number): void {
        if (this.afterLiterals && this.used !== 16 && 16 - this.used < n) this.crossings++;
        this.afterLiterals = false;
        for (let i = n - 1; i >= 0; i--) this.bit((value >>> i) & 1);
    }
    literals(bytes: number[]): void {
        this.out.push(...bytes);
        if (bytes.length > 0) this.afterLiterals = true;
    }
}

interface Coded {
    len: number;
    code: number;
}

function canonical(lengths: number[]): Coded[] {
    const codes: Coded[] = lengths.map(len => ({ len, code: 0 }));
    let code = 0;
    for (let len = 1; len <= 16; len++, code *= 2)
        for (const c of codes) if (c.len === len) c.code = code++;
    return codes;
}

function valueClass(v: number): number {
    return v < 2 ? v : Math.floor(Math.log2(v)) + 1;
}

function writeTable(w: WordWriter, lengths: number[]): Coded[] {
    let n = lengths.length;
    while (n > 0 && lengths[n - 1] === 0) n--;
    w.bits(n, 5);
    for (let i = 0; i < n; i++) w.bits(lengths[i] ?? 0, 4);
    return canonical(lengths);
}

function writeValue(w: WordWriter, table: Coded[], v: number): void {
    const cls = valueClass(v);
    const c = table[cls];
    if (!c || c.len === 0) throw new Error(`encoder: class ${cls} has no code`);
    w.code(c.code, c.len);
    if (cls >= 2) w.bits(v - 2 ** (cls - 1), cls - 1);
}

export interface Packed {
    packed: Uint8Array;
    crossings: number;
    /* where the last bit word was reserved */
    lastWordAt: number;
}

export function packMethod1(blocks: Block1[]): Packed {
    const w = new WordWriter();
    w.bits(0, 2);
    for (const block of blocks) {
        const raw = writeTable(w, block.raw ?? FLAT_LENGTHS);
        const dist = writeTable(w, block.distance ?? FLAT_LENGTHS);
        const len = writeTable(w, block.length ?? FLAT_LENGTHS);
        w.bits(block.countOverride ?? block.chunks.length, 16);
        for (const chunk of block.chunks) {
            writeValue(w, raw, chunk.literals.length);
            w.literals(chunk.literals);
            if (!chunk.match) continue;
            writeValue(w, dist, chunk.match.distance - 1);
            writeValue(w, len, chunk.match.length - 2);
        }
    }
    return { packed: Uint8Array.from(w.out), crossings: w.crossings, lastWordAt: w.wordAt };
}

function expand(out: number[], m: Match): void {
    if (m.distance < 1 || m.distance > out.length) throw new Error('encoder: bad match');
    for (let i = 0; i < m.length; i++) out.push(out[out.length - m.distance] ?? 0);
}

export function expandMethod1(blocks: Block1[]): Uint8Array {
    const out: number[] = [];
    for (const chunk of blocks.flatMap(b => b.chunks)) {
        out.push(...chunk.literals);
        if (chunk.match) expand(out, chunk.match);
    }
    return Uint8Array.from(out);
}

export interface Encoded {
    file: Uint8Array;
    unpacked: Uint8Array;
    crossings: number;
}

export function encodeMethod1(blocks: Block1[]): Encoded {
    const { packed, crossings } = packMethod1(blocks);
    const unpacked = expandMethod1(blocks);
    const file = buildRncFile({
        method: 1,
        unpackedSize: unpacked.length,
        unpackedCrc: arcCrc(unpacked),
        packed,
    });
    return { file, unpacked, crossings };
}

/* ---- method 2 ---- */

export type Token2 =
    | { kind: 'literal'; byte: number }
    /* 12..72 bytes, a multiple of 4 */
    | { kind: 'run'; bytes: number[] }
    | { kind: 'match'; length: number; distance: number };

/* Flag bytes reserved in the output only when a bit needs room, most significant bit first. */
class ByteWriter {
    readonly out: number[] = [];
    private at = -1;
    private used = 8;
    bit(b: number): void {
        if (this.used === 8) {
            this.at = this.out.length;
            this.out.push(0);
            this.used = 0;
        }
        this.out[this.at] = (this.out[this.at] ?? 0) | (b << (7 - this.used));
        this.used++;
    }
    bits(value: number, n: number): void {
        for (let i = n - 1; i >= 0; i--) this.bit((value >>> i) & 1);
    }
    byte(b: number): void {
        this.out.push(b);
    }
}

const LENGTH_CODE_BITS: Record<number, number[]> = {
    4: [0, 0],
    5: [1, 0],
    6: [0, 1, 0],
    7: [0, 1, 1],
    8: [1, 1, 0],
    9: [1, 1, 1],
};

function distanceBits(p: number): number[] {
    if (p === 0) return [0];
    if (p === 1) return [1, 1, 0];
    if (p < 4) return [1, 0, 0, p - 2];
    if (p < 8) return [1, (p >> 1) & 1, 1, p & 1, 1];
    return [1, (p >> 2) & 1, 1, (p >> 1) & 1, 0, p & 1];
}

function writeDistance(w: ByteWriter, distance: number): void {
    const d = distance - 1;
    const p = d >> 8;
    if (d < 0 || p > 15) throw new Error(`encoder: distance ${distance} out of range`);
    for (const b of distanceBits(p)) w.bit(b);
    w.byte(d & 0xff);
}

function writeMatch2(w: ByteWriter, length: number, distance: number): void {
    const code = LENGTH_CODE_BITS[length];
    if (length === 2) {
        if (distance < 1 || distance > 256) throw new Error('encoder: length-2 distance');
        w.bits(0b110, 3);
        w.byte(distance - 1);
    } else if (length === 3) {
        w.bits(0b1110, 4);
        writeDistance(w, distance);
    } else if (code && length < 9) {
        w.bits(0b10, 2);
        for (const b of code) w.bit(b);
        writeDistance(w, distance);
    } else {
        if (length < 9 || length > 263) throw new Error(`encoder: length ${length}`);
        w.bits(0b1111, 4);
        w.byte(length - 8);
        writeDistance(w, distance);
    }
}

function writeToken2(w: ByteWriter, t: Token2): void {
    if (t.kind === 'literal') {
        w.bit(0);
        w.byte(t.byte);
    } else if (t.kind === 'run') {
        const n = (t.bytes.length - 12) / 4;
        if (!Number.isInteger(n) || n < 0 || n > 15) throw new Error('encoder: bad run length');
        w.bits(0b10, 2);
        for (const b of LENGTH_CODE_BITS[9] ?? []) w.bit(b);
        w.bits(n, 4);
        for (const b of t.bytes) w.byte(b);
    } else {
        writeMatch2(w, t.length, t.distance);
    }
}

export function packMethod2(blocks: Token2[][]): Uint8Array {
    const w = new ByteWriter();
    w.bits(0, 2);
    for (const block of blocks) {
        for (const t of block) writeToken2(w, t);
        w.bits(0b1111, 4);
        w.byte(0);
        w.bit(0);
    }
    return Uint8Array.from(w.out);
}

export function expandMethod2(blocks: Token2[][]): Uint8Array {
    const out: number[] = [];
    for (const t of blocks.flat()) {
        if (t.kind === 'literal') out.push(t.byte);
        else if (t.kind === 'run') out.push(...t.bytes);
        else expand(out, t);
    }
    return Uint8Array.from(out);
}

export function encodeMethod2(blocks: Token2[][]): Encoded {
    const packed = packMethod2(blocks);
    const unpacked = expandMethod2(blocks);
    const file = buildRncFile({
        method: 2,
        unpackedSize: unpacked.length,
        unpackedCrc: arcCrc(unpacked),
        packed,
    });
    return { file, unpacked, crossings: 0 };
}

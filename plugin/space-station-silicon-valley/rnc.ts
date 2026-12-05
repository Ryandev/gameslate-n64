/*
 * MIT. A clean-room implementation (2026-12-05). The agent that built this game's map read the
 * mkst/sssv decomp's RNC unpacker (`rnc.c`, "All Rights Reserved") and wrote a prose spec of its
 * behaviour, with no code. A separate agent, which never opened that or any other RNC source,
 * wrote this file from the spec alone. Running a compiled reference as a black box was blocked
 * (the session's permission check refused it), so there was no byte-for-byte comparison with
 * one: the check is RNC's own CRC-16s of the packed and the unpacked bytes, which match on all 36
 * of the US ROM's level files (`level.test.ts`, SSSV_ROM).
 */
/*
 * RNC ProPack decompression (methods 1 and 2), the packer Space Station Silicon Valley's level
 * files use. An 18-byte big-endian header ('RNC', method, sizes, two CRC-16s) precedes the data.
 */

const HEADER_BYTES = 18;
const ID = [0x52, 0x4e, 0x43];
const TABLE_ENTRIES = 16;
const MAX_CODE_BITS = 16;
const CRC_POLY = 0xa001;

/* CRC-16/ARC: reflected, polynomial 0xA001, register starting at 0. */
export function crc16(bytes: Uint8Array): number {
    let crc = 0;
    for (const byte of bytes) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ CRC_POLY : crc >>> 1;
    }
    return crc;
}

interface Header {
    method: number;
    unpackedBytes: number;
    packedBytes: number;
    unpackedCrc: number;
    packedCrc: number;
}

function readHeader(file: Uint8Array, at: number): Header {
    if (at < 0 || at + HEADER_BYTES > file.length || ID.some((b, i) => file[at + i] !== b))
        throw new Error(`RNC: no 'RNC' header at 0x${at.toString(16)}`);
    const view = new DataView(file.buffer, file.byteOffset + at, HEADER_BYTES);
    return {
        method: view.getUint8(3),
        unpackedBytes: view.getUint32(4),
        packedBytes: view.getUint32(8),
        unpackedCrc: view.getUint16(12),
        packedCrc: view.getUint16(14),
    };
}

/* The total length (header + packed data) of the RNC file embedded at `at`. */
export function rncPackedLength(file: Uint8Array, at: number): number {
    return HEADER_BYTES + readHeader(file, at).packedBytes;
}

/* The output buffer, shared by both methods; every write and back-reference is bounds-checked. */
class Output {
    readonly bytes: Uint8Array;
    length = 0;
    constructor(size: number) {
        this.bytes = new Uint8Array(size);
    }
    get full(): boolean {
        return this.length >= this.bytes.length;
    }
    private room(count: number): void {
        if (this.length + count > this.bytes.length)
            throw new Error(`RNC: write past the unpacked size (${this.bytes.length} bytes)`);
    }
    copyLiterals(input: Input, count: number): void {
        this.room(count);
        this.bytes.set(input.take(count), this.length);
        this.length += count;
    }
    copyMatch(distance: number, count: number): void {
        if (distance < 1 || distance > this.length)
            throw new Error(`RNC: match ${distance} back reads before the output start`);
        this.room(count);
        for (let i = 0; i < count; i++, this.length++)
            this.bytes[this.length] = this.bytes[this.length - distance] ?? 0;
    }
}

/* The packed data with a single read position, shared by bit fetches and literal bytes. */
class Input {
    pos = HEADER_BYTES;
    constructor(
        readonly bytes: Uint8Array,
        readonly end: number,
    ) {}
    take(count: number): Uint8Array {
        /* a padded bit fetch may leave the position past the end; reading nothing is fine */
        if (count > 0 && this.pos + count > this.end) throw new Error('RNC: input exhausted');
        const out = this.bytes.subarray(this.pos, this.pos + count);
        this.pos += count;
        return out;
    }
    byte(): number {
        return this.take(1)[0] ?? 0;
    }
    /*
     * Bit-buffer fetches only: the spec describes these fetches as unchecked, with a stream's last
     * word or flag byte able to lie partly past the end, and missing bytes reading as 0 (the CRCs
     * still prove the output).
     */
    bitWord(): number {
        const word = this.peekWord(this.pos);
        this.pos += 2;
        return word;
    }
    bitByte(): number {
        const byte = this.pos < this.end ? (this.bytes[this.pos] ?? 0) : 0;
        this.pos += 1;
        return byte;
    }
    peekWord(at: number): number {
        const lo = at < this.end ? (this.bytes[at] ?? 0) : 0;
        const hi = at + 1 < this.end ? (this.bytes[at + 1] ?? 0) : 0;
        return lo | (hi << 8);
    }
}

/* Method 1's reader: held bits of the current little-endian word plus the input position. */
class WordBits {
    private held = 0;
    private count = 0;
    constructor(private readonly input: Input) {}
    read(n: number): number {
        let value = 0;
        for (let i = 0; i < n; i++) {
            if (this.count === 0) {
                this.held = this.input.bitWord();
                this.count = 16;
            }
            value |= (this.held & 1) << i;
            this.held >>>= 1;
            this.count--;
        }
        return value;
    }
    /* The next 16 bits: held bits, then the not-yet-taken word at the position. */
    peek16(): number {
        const next = this.input.peekWord(this.input.pos);
        return (this.held | (next << this.count)) & 0xffff;
    }
}

interface Code {
    bits: number;
    reversed: number;
}

function reverseBits(value: number, bits: number): number {
    let out = 0;
    for (let i = 0; i < bits; i++) out |= ((value >>> i) & 1) << (bits - 1 - i);
    return out;
}

function readTable(bits: WordBits): Code[] {
    const n = Math.min(bits.read(5), TABLE_ENTRIES);
    const lengths: number[] = [];
    for (let i = 0; i < TABLE_ENTRIES; i++) lengths.push(i < n ? bits.read(4) : 0);
    const codes: Code[] = lengths.map(() => ({ bits: 0, reversed: 0 }));
    let next = 0;
    for (let len = 1; len <= MAX_CODE_BITS; len++) {
        lengths.forEach((l, i) => {
            if (l !== len) return;
            codes[i] = { bits: len, reversed: reverseBits(next, len) };
            next++;
        });
        next <<= 1;
    }
    return codes;
}

function decodeValue(bits: WordBits, table: Code[]): number {
    const peeked = bits.peek16();
    const index = table.findIndex(c => c.bits > 0 && (peeked & ((1 << c.bits) - 1)) === c.reversed);
    const code = table[index];
    if (!code) throw new Error('RNC: no Huffman code matches the stream (empty or bad table)');
    bits.read(code.bits);
    if (index < 2) return index;
    return bits.read(index - 1) + (1 << (index - 1));
}

function unpackMethod1(input: Input, out: Output): void {
    const bits = new WordBits(input);
    bits.read(2);
    while (!out.full) {
        const raw = readTable(bits);
        const distance = readTable(bits);
        const length = readTable(bits);
        const chunks = bits.read(16);
        if (chunks === 0) throw new Error('RNC: block with 0 sub-chunks');
        for (let c = 0; c < chunks; c++) {
            out.copyLiterals(input, decodeValue(bits, raw));
            if (c === chunks - 1) break;
            const d = decodeValue(bits, distance);
            const m = decodeValue(bits, length);
            out.copyMatch(d + 1, m + 2);
        }
    }
}

/* Method 2's reader: flag bytes taken most significant bit first, interleaved with data bytes. */
class ByteBits {
    private held = 0;
    private count = 0;
    constructor(private readonly input: Input) {}
    bit(): number {
        if (this.count === 0) {
            this.held = this.input.bitByte();
            this.count = 8;
        }
        this.count--;
        return (this.held >>> this.count) & 1;
    }
    read(n: number): number {
        let value = 0;
        for (let i = 0; i < n; i++) value = (value << 1) | this.bit();
        return value;
    }
}

function lengthCode(bits: ByteBits): number {
    const len = 4 + bits.bit();
    if (bits.bit() === 0) return len;
    return (len - 1) * 2 + bits.bit();
}

function distanceCode(bits: ByteBits, input: Input): number {
    let p = 0;
    if (bits.bit() === 1) {
        p = bits.bit();
        if (bits.bit() === 1) {
            p = (p << 1) | bits.bit() | 4;
            if (bits.bit() === 0) p = (p << 1) | bits.bit();
        } else if (p === 0) {
            p = bits.bit() + 2;
        }
    }
    return p * 256 + input.byte() + 1;
}

const LITERAL_RUN_CODE = 9;
const RUN_BASE_BYTES = 12;
const BYTE_LENGTH_BASE = 8;

/* One step of a method-2 block after its literal flags; false at the end-of-block marker. */
function method2Step(bits: ByteBits, input: Input, out: Output): boolean {
    if (bits.bit() === 0) {
        const len = lengthCode(bits);
        if (len === LITERAL_RUN_CODE) out.copyLiterals(input, bits.read(4) * 4 + RUN_BASE_BYTES);
        else out.copyMatch(distanceCode(bits, input), len);
        return true;
    }
    if (bits.bit() === 0) {
        out.copyMatch(input.byte() + 1, 2);
        return true;
    }
    let len = 3;
    if (bits.bit() === 1) {
        len = input.byte() + BYTE_LENGTH_BASE;
        if (len === BYTE_LENGTH_BASE) return false;
    }
    out.copyMatch(distanceCode(bits, input), len);
    return true;
}

function unpackMethod2(input: Input, out: Output): void {
    const bits = new ByteBits(input);
    bits.read(2);
    while (!out.full) {
        for (;;) {
            while (bits.bit() === 0) out.copyLiterals(input, 1);
            if (!method2Step(bits, input, out)) break;
        }
        bits.bit();
    }
}

/* The unpacked bytes of the RNC file at the start of `file`. */
export function rncUnpack(file: Uint8Array): Uint8Array {
    const header = readHeader(file, 0);
    if (header.method !== 1 && header.method !== 2)
        throw new Error(`RNC: unsupported method ${header.method}`);
    const end = HEADER_BYTES + header.packedBytes;
    if (end > file.length)
        throw new Error(`RNC: packed size ${header.packedBytes} runs past the file`);
    if (crc16(file.subarray(HEADER_BYTES, end)) !== header.packedCrc)
        throw new Error('RNC: packed data CRC mismatch');
    const input = new Input(file, end);
    const out = new Output(header.unpackedBytes);
    if (header.method === 1) unpackMethod1(input, out);
    else unpackMethod2(input, out);
    if (crc16(out.bytes) !== header.unpackedCrc) throw new Error('RNC: unpacked data CRC mismatch');
    return out.bytes;
}

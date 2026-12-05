/* Written from a format description (no reference implementation consulted); MIT. Yoshi's Story CMPR: two-stream LZSS (16-bit control words, separate literal bytes), 4 KiB distances, lengths 3..18. */

const MAGIC = [0x43, 0x4d, 0x50, 0x52] as const;
const HEADER_BYTES = 0x20;
const FILE_LENGTH_OFFSET = 0x04;
const OUTPUT_SIZE_OFFSET = 0x18;
const LITERAL_OFFSET_OFFSET = 0x1c;
const WORD_BYTES = 2;
const BYTE_BITS = 8;
const WORD_MASK = 0xffff;
const FLAG_BITS = 16;
const FLAG_TOP_BIT = 0x8000;
const LENGTH_SHIFT = 12;
const DISTANCE_MASK = 0x0fff;
const MIN_COPY_BYTES = 3;
/* The original routine's allocation cap, kept so a corrupt size cannot demand a huge buffer. */
export const CMPR_MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/* Why a decode failed, one value per row of the spec's malformed-input table. */
export type CmprErrorReason = 'truncated' | 'magic' | 'size' | 'distance';

export class CmprError extends Error {
    readonly reason: CmprErrorReason;

    constructor(reason: CmprErrorReason, message: string) {
        super(`cmpr: ${message}`);
        this.name = 'CmprError';
        this.reason = reason;
    }
}

interface CmprHeader {
    /* Absolute end of the file within the input: every stream read stays below it. */
    readonly end: number;
    readonly outputSize: number;
    /* Absolute position of the literal stream; may lie past `end` (then the first literal throws). */
    readonly literalStart: number;
}

function readHeader(rom: Uint8Array, vrom: number): CmprHeader {
    if (rom.length - vrom < HEADER_BYTES) {
        throw new CmprError('truncated', 'input shorter than the 32-byte header');
    }
    const view = new DataView(rom.buffer, rom.byteOffset + vrom, HEADER_BYTES);
    for (let i = 0; i < MAGIC.length; i += 1) {
        if (view.getUint8(i) !== MAGIC[i]) {
            throw new CmprError('magic', 'bad magic (expected "CMPR")');
        }
    }
    const fileLength = view.getUint32(FILE_LENGTH_OFFSET);
    if (fileLength > rom.length - vrom) {
        throw new CmprError('truncated', `declared file length ${fileLength} runs past the input`);
    }
    if (fileLength < HEADER_BYTES) {
        throw new CmprError('truncated', `declared file length ${fileLength} is shorter than the header`);
    }
    const outputSize = view.getUint32(OUTPUT_SIZE_OFFSET);
    /* The game always decodes at least one item, so a zero size cannot be honoured. */
    if (outputSize === 0 || outputSize > CMPR_MAX_OUTPUT_BYTES) {
        throw new CmprError('size', `declared size ${outputSize} is outside 1..${CMPR_MAX_OUTPUT_BYTES}`);
    }
    return {
        end: vrom + fileLength,
        outputSize,
        literalStart: vrom + HEADER_BYTES + view.getUint32(LITERAL_OFFSET_OFFSET),
    };
}

/* Two independent read positions, each bounded by the file's declared end. */
class Streams {
    private readonly rom: Uint8Array;
    private readonly end: number;
    private controlPos: number;
    private literalPos: number;

    constructor(rom: Uint8Array, vrom: number, header: CmprHeader) {
        this.rom = rom;
        this.end = header.end;
        this.controlPos = vrom + HEADER_BYTES;
        this.literalPos = header.literalStart;
    }

    word(): number {
        const hi = this.rom[this.controlPos];
        const lo = this.rom[this.controlPos + 1];
        if (this.controlPos + WORD_BYTES > this.end || hi === undefined || lo === undefined) {
            throw new CmprError('truncated', `control word at ${this.controlPos} runs past the file`);
        }
        this.controlPos += WORD_BYTES;
        return (hi << BYTE_BITS) | lo;
    }

    literal(): number {
        const byte = this.rom[this.literalPos];
        if (this.literalPos >= this.end || byte === undefined) {
            throw new CmprError('truncated', `literal at ${this.literalPos} runs past the file`);
        }
        this.literalPos += 1;
        return byte;
    }
}

/* Byte by byte, so a copy whose distance is shorter than its length repeats a pattern. */
function copyBack(out: Uint8Array, produced: number, word: number): number {
    const count = (word >> LENGTH_SHIFT) + MIN_COPY_BYTES;
    const distance = (word & DISTANCE_MASK) + 1;
    if (distance > produced) {
        throw new CmprError('distance', `copy distance ${distance} exceeds the ${produced} bytes output`);
    }
    if (count > out.length - produced) {
        throw new CmprError('size', `copy of ${count} bytes runs past the declared size`);
    }
    for (let k = 0; k < count; k += 1) {
        const byte = out[produced - distance + k];
        if (byte === undefined) {
            throw new Error('cmpr: copy source out of range');
        }
        out[produced + k] = byte;
    }
    return produced + count;
}

/** Decompresses the CMPR file that starts at `vrom` within `romBytes`. */
export function decompressCmpr(romBytes: Uint8Array, vrom: number): Uint8Array {
    if (!Number.isInteger(vrom) || vrom < 0 || vrom > romBytes.length) {
        throw new RangeError(`cmpr: file offset ${vrom} is outside 0..${romBytes.length}`);
    }
    const header = readHeader(romBytes, vrom);
    const streams = new Streams(romBytes, vrom, header);
    const out = new Uint8Array(header.outputSize);
    let produced = 0;
    let flags = 0;
    let flagBitsLeft = 0;
    /* The size check follows each item, and a flag word is fetched only when an item needs it. */
    do {
        if (flagBitsLeft === 0) {
            flags = streams.word();
            flagBitsLeft = FLAG_BITS;
        }
        const isLiteral = (flags & FLAG_TOP_BIT) !== 0;
        flags = (flags << 1) & WORD_MASK;
        flagBitsLeft -= 1;
        if (isLiteral) {
            out[produced] = streams.literal();
            produced += 1;
        } else {
            produced = copyBack(out, produced, streams.word());
        }
    } while (produced < out.length);
    return out;
}

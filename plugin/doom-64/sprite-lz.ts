/*
 * Written from a format description (no reference implementation consulted); MIT.
 * Doom 64's other lump compression, used by sprites and the other graphics lumps: a plain LZSS.
 * Groups of one flag byte (read least significant bit first) and up to eight items; a 0 bit is a
 * literal byte, a 1 bit a two-byte copy of a 12-bit distance and a 4-bit length, length 0 ending
 * the stream. The game checks nothing, so every way a stream can go wrong is an error here.
 */

const ITEMS_PER_FLAG_BYTE = 8;
const MIN_COPY_LENGTH_BYTES = 1;
const MIN_COPY_DISTANCE_BYTES = 1;
const LENGTH_FIELD_MASK = 0x0f;
const END_LENGTH_FIELD = 0;
/*
 * The game reads a lump's stored bytes up to the next lump's 4-byte-aligned file position, so a
 * real stream ends at most 3 pad bytes before its input does. More left over means the stream
 * isn't the lump it was handed for.
 */
const MAX_PAD_BYTES = 3;
/* As in decompress.ts: a lump fits an 8 MiB cartridge and unpacks into at most 8 MiB of RAM. */
const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

function checkArguments(stored: Uint8Array, size: number): void {
    if (stored.length > MAX_INPUT_BYTES) {
        throw new Error(
            `sprite-lz: input of ${stored.length} bytes exceeds the ${MAX_INPUT_BYTES}-byte cap`,
        );
    }
    if (!Number.isInteger(size) || size < 0 || size > MAX_OUTPUT_BYTES) {
        throw new Error(
            `sprite-lz: expected size ${size} is not an integer in 0..${MAX_OUTPUT_BYTES}`,
        );
    }
}

class StoredReader {
    private readonly bytes: Uint8Array;
    position = 0;

    /* A plain field, not a parameter property: Node's type stripping can't run those. */
    constructor(bytes: Uint8Array) {
        this.bytes = bytes;
    }

    next(): number {
        const value = this.bytes[this.position];
        if (value === undefined) {
            throw new Error(
                `sprite-lz: input exhausted after ${this.bytes.length} bytes, before the end marker`,
            );
        }
        this.position += 1;
        return value;
    }

    get remaining(): number {
        return this.bytes.length - this.position;
    }
}

function writeCopy(
    out: Uint8Array,
    position: number,
    distanceBytes: number,
    lengthBytes: number,
): void {
    if (distanceBytes > position) {
        throw new Error(
            `sprite-lz: copy reaches ${distanceBytes} bytes back from output position ${position}`,
        );
    }
    if (position + lengthBytes > out.length) {
        throw new Error(
            `sprite-lz: output overruns the expected ${out.length} bytes (at ${position}, copying ${lengthBytes})`,
        );
    }
    /* Byte by byte, forwards: a source overlapping the bytes being written repeats them. */
    for (let i = 0; i < lengthBytes; i += 1) {
        const value = out[position + i - distanceBytes];
        if (value === undefined)
            throw new Error(`sprite-lz: copy source ${position + i - distanceBytes} out of range`);
        out[position + i] = value;
    }
}

/* Unpacks one sprite-scheme lump; `size` is the directory's unpacked size. */
export function decodeSpriteLz(stored: Uint8Array, size: number): Uint8Array {
    checkArguments(stored, size);
    const input = new StoredReader(stored);
    const out = new Uint8Array(size);
    let position = 0;
    let flags = 0;
    let itemsLeft = 0;
    for (;;) {
        if (itemsLeft === 0) {
            flags = input.next();
            itemsLeft = ITEMS_PER_FLAG_BYTE;
        }
        const isCopy = (flags & 1) === 1;
        flags >>>= 1;
        itemsLeft -= 1;
        if (!isCopy) {
            /* Read before the size check, so a stream cut short says so, as the game's routine would. */
            const value = input.next();
            if (position >= size) {
                throw new Error(
                    `sprite-lz: output overruns the expected ${size} bytes (literal at ${position})`,
                );
            }
            out[position] = value;
            position += 1;
            continue;
        }
        const high = input.next();
        const low = input.next();
        const lengthField = low & LENGTH_FIELD_MASK;
        if (lengthField === END_LENGTH_FIELD) break;
        const distanceBytes = ((high << 4) | (low >>> 4)) + MIN_COPY_DISTANCE_BYTES;
        const lengthBytes = lengthField + MIN_COPY_LENGTH_BYTES;
        writeCopy(out, position, distanceBytes, lengthBytes);
        position += lengthBytes;
    }
    if (position !== size) {
        throw new Error(`sprite-lz: end marker after ${position} bytes, expected ${size}`);
    }
    if (input.remaining > MAX_PAD_BYTES) {
        throw new Error(
            `sprite-lz: ${input.remaining} bytes left after the end marker, more than the ${MAX_PAD_BYTES} pad bytes a lump has`,
        );
    }
    return out;
}

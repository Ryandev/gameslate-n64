/* Written from a format description (no reference implementation consulted); MIT. Test-only Mario Party 3 codec-1 stream builder: groups of a flag byte (LSB first) and up to eight items. */

const ITEMS_PER_GROUP = 8;
const POSITION_LOW_MASK = 0xff;
const POSITION_HIGH_SHIFT = 8;
const LENGTH_FIELD_SHIFT = 6;
const MIN_MATCH_BYTES = 3;

export type Mp3LzItem = { readonly literal: number } | { readonly position: number; readonly length: number };

/* A bare stream. Flag bytes are written only for groups that hold items, as the decoder reads them. */
export function encodeMp3LzStream(items: readonly Mp3LzItem[]): Uint8Array {
    const out: number[] = [];
    for (let start = 0; start < items.length; start += ITEMS_PER_GROUP) {
        const group = items.slice(start, start + ITEMS_PER_GROUP);
        let flags = 0;
        const body: number[] = [];
        group.forEach((item, bit) => {
            if ('literal' in item) {
                flags |= 1 << bit;
                body.push(item.literal);
                return;
            }
            const high = item.position >> POSITION_HIGH_SHIFT;
            body.push(item.position & POSITION_LOW_MASK, (high << LENGTH_FIELD_SHIFT) | (item.length - MIN_MATCH_BYTES));
        });
        out.push(flags, ...body);
    }
    return Uint8Array.from(out);
}

export function mp3LzRecord(size: number, codec: number, stream: Uint8Array): Uint8Array {
    const record = new Uint8Array(8 + stream.length);
    const view = new DataView(record.buffer);
    view.setUint32(0, size);
    view.setUint32(4, codec);
    record.set(stream, 8);
    return record;
}

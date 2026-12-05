/* Written from a format description (no reference implementation consulted); MIT. Test-only Yoshi's Story CMPR builder: header, a control stream of flag and copy words, and a literal stream. */

const HEADER_BYTES = 0x20;
const ITEMS_PER_FLAG = 16;
const FLAG_TOP_BIT = 15;
const LENGTH_SHIFT = 12;
const MIN_COPY_BYTES = 3;

export type CmprItem = { readonly literal: number } | { readonly distance: number; readonly length: number };

export interface CmprSpec {
    readonly size: number;
    readonly items: readonly CmprItem[];
    /* Bytes of padding between the control stream's last word and the literal stream. */
    readonly gapBytes?: number;
    /* Overrides of the computed header fields, to build malformed files. */
    readonly fileLength?: number;
    readonly literalOffset?: number;
    readonly magic?: string;
    /* Bytes appended after the literals but inside the declared length. */
    readonly tailBytes?: number;
}

function controlWords(items: readonly CmprItem[]): number[] {
    const words: number[] = [];
    for (let start = 0; start < items.length; start += ITEMS_PER_FLAG) {
        const group = items.slice(start, start + ITEMS_PER_FLAG);
        let flags = 0;
        const copies: number[] = [];
        group.forEach((item, i) => {
            if ('literal' in item) {
                flags |= 1 << (FLAG_TOP_BIT - i);
                return;
            }
            copies.push(((item.length - MIN_COPY_BYTES) << LENGTH_SHIFT) | (item.distance - 1));
        });
        /* The flag word comes first; its group's copy words follow in item order. */
        words.push(flags, ...copies);
    }
    return words;
}

export function encodeCmpr(spec: CmprSpec): Uint8Array {
    const { gapBytes = 0, tailBytes = 0, magic = 'CMPR' } = spec;
    const words = controlWords(spec.items);
    const literals = spec.items.flatMap((item) => ('literal' in item ? [item.literal] : []));
    const controlBytes = words.length * 2 + gapBytes;
    const total = HEADER_BYTES + controlBytes + literals.length + tailBytes;
    const file = new Uint8Array(total);
    const view = new DataView(file.buffer);
    for (let i = 0; i < 4; i += 1) {
        view.setUint8(i, magic.charCodeAt(i));
    }
    view.setUint32(0x04, spec.fileLength ?? total);
    view.setUint32(0x08, spec.size);
    view.setUint32(0x10, 0x534d5352);
    view.setUint32(0x14, 0x30300000);
    view.setUint32(0x18, spec.size);
    view.setUint32(0x1c, spec.literalOffset ?? controlBytes);
    words.forEach((word, i) => view.setUint16(HEADER_BYTES + i * 2, word));
    /* Padding and tail bytes are 0xEE, so a decoder that reads them shows it. */
    file.fill(0xee, HEADER_BYTES + words.length * 2, HEADER_BYTES + controlBytes);
    file.set(literals, HEADER_BYTES + controlBytes);
    file.fill(0xee, HEADER_BYTES + controlBytes + literals.length);
    return file;
}

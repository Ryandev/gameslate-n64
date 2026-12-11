import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mgExtractor, FACE_ICON_ASSET } from './assets.js';
import { GOLFERS } from './data.js';
import { buildGolferFaces, CHARACTER_FACE_IMAGE_OFFSET, decodeAsset, FIRST_FACE_ASSETS, FIRST_PALETTE_FILES } from './golfer-faces.js';
import { mgPack } from './pack.js';
import { readRom, type Rom } from '../rom.js';

const ARCHIVE = 0xe473f0;
const ARCHIVE_END = 0x151cd40;
const FACE_BYTES = 32 * 24;

/* an encoded asset: header word (method, decoded size), the runs, then the 0 that ends them */
const encoded = (method: number, size: number, runs: number[]) => {
    const bytes = new Uint8Array(4 + runs.length + 1);
    new DataView(bytes.buffer).setUint32(0, ((method << 24) | size) >>> 0);
    bytes.set(runs.map(r => r & 0xff), 4);
    return bytes;
};

describe("Mario Golf's encoded assets", () => {
    it('decodes byte runs: a positive count repeats a byte, a negative one copies bytes', () => {
        expect([...decodeAsset(encoded(1, 6, [3, 0xaa, -3, 1, 2, 3]))]).toEqual([0xaa, 0xaa, 0xaa, 1, 2, 3]);
    });

    it('decodes halfword runs for any other method', () => {
        expect([...decodeAsset(encoded(2, 8, [2, 0x12, 0x34, -2, 5, 6, 7, 8]))]).toEqual([0x12, 0x34, 0x12, 0x34, 5, 6, 7, 8]);
        expect([...decodeAsset(encoded(0, 2, [1, 9, 8]))]).toEqual([9, 8]);
    });

    it('refuses an asset that decodes to another size than its header says, or runs past its end', () => {
        expect(() => decodeAsset(encoded(1, 4, [3, 1]))).toThrow(/decodes to 3 bytes, not the 4/);
        expect(() => decodeAsset(encoded(1, 2, [3, 1]))).toThrow(/decodes past its 2 bytes/);
        expect(() => decodeAsset(encoded(1, 4, [-4, 1, 2]).subarray(0, 7))).toThrow(/runs past its end/);
        expect(() => decodeAsset(new Uint8Array(2))).toThrow(/no header/);
    });
});

/*
 * A ROM whose archive holds only the faces and palettes: golfer i's texels, encoded as repeated byte
 * runs, all name colour i + 1, and only that colour of golfer i's palette is opaque, with red i + 1.
 * A face read with another golfer's palette, or a palette with another's face, is empty and refused;
 * each icon's red says whose it is. A face can be given another texel count, a palette another size.
 */
function romWithFaces({ faceBytes = FACE_BYTES, paletteBytes = 512 } = {}): Rom {
    const bytes = new Uint8Array(ARCHIVE_END);
    const view = new DataView(bytes.buffer);
    let dataAt = 0x1000 * 8;
    const put = (id: number, data: Uint8Array) => {
        view.setInt32(ARCHIVE + id * 8, data.length);
        view.setUint32(ARCHIVE + id * 8 + 4, dataAt);
        bytes.set(data, ARCHIVE + dataAt);
        dataAt += data.length;
    };
    GOLFERS.forEach((_, i) => {
        const runs: number[] = [];
        for (let left = faceBytes; left > 0; left -= 127) runs.push(Math.min(127, left), i + 1);
        put((FIRST_FACE_ASSETS[i] ?? 0) + CHARACTER_FACE_IMAGE_OFFSET, encoded(1, faceBytes, runs));
        const palette = new Uint8Array(paletteBytes);
        if (paletteBytes > (i + 1) * 2) new DataView(palette.buffer).setUint16((i + 1) * 2, ((i + 1) << 11) | 1);
        put(FIRST_PALETTE_FILES[i] ?? 0, palette);
    });
    return { buildId: 'NMFE.0', bytes, view };
}

describe("the golfers' faces", () => {
    it("builds every golfer's face from their own face asset and palette", () => {
        const red = (k: number) => (k << 3) | (k >> 2);
        const out = buildGolferFaces(romWithFaces());
        expect(out.map(o => o.id)).toEqual(GOLFERS.map(g => `golfer_${g.id}`));
        out.forEach((o, i) => {
            if (o.kind !== 'image') throw new Error(`${o.id} is not a picture`);
            expect([o.id, o.width, o.height, ...o.pixels.subarray(0, 4)]).toEqual([o.id, 128, 96, red(i + 1), 0, 0, 255]);
        });
    });

    it('refuses a face or a palette of another size', () => {
        expect(() => buildGolferFaces(romWithFaces({ faceBytes: FACE_BYTES - 2 }))).toThrow(/Plum's face is 766 bytes/);
        expect(() => buildGolferFaces(romWithFaces({ paletteBytes: 32 }))).toThrow(/Plum's palette is 32 bytes/);
    });

    /* ICONS-10 */
    it("gives every golfer slot the face it builds, and Mario's to the Items tab", () => {
        const built = new Set(buildGolferFaces(romWithFaces()).map(o => o.id));
        const icons = mgPack.catalogue.items.flatMap(i => (i.icon ? [i.icon] : []));
        expect(icons).toHaveLength(GOLFERS.length);
        for (const icon of icons) expect(built).toContain(icon);
        expect(mgPack.theme?.tabIcons?.inventory).toBe('golfer_mario');
        expect(built).toContain('golfer_mario');
    });

    it('is offered with the hole maps for a US ROM, and built from it', () => {
        const rom = romWithFaces();
        rom.view.setUint32(0, 0x80371240);
        rom.bytes.set([...'NMFE'].map(c => c.charCodeAt(0)), 0x3b);
        const file = { name: 'mg.z64', size: rom.bytes.length, read: (o: number, n: number) => rom.bytes.subarray(o, o + n) };
        const extractor = mgExtractor();
        expect(extractor.listAssets([file], 'files').assets.map(a => a.id)).toContain(FACE_ICON_ASSET);
        expect(extractor.buildAsset(FACE_ICON_ASSET, [file])).toHaveLength(GOLFERS.length);
    });
});

const ROM = process.env['MG64_ROM'];

describe.skipIf(!ROM)("the golfers' faces, from the player's ROM", () => {
    /* the tables are halfwords in the game's code: each copied one occurs there once, in its order */
    it('finds both copied tables in the ROM, once each', () => {
        /* in the ROM's own order, as the build reads it: a .v64 or .n64 dump's raw bytes are swapped */
        const raw = new Uint8Array(fs.readFileSync(ROM ?? ''));
        const { bytes } = readRom({ name: 'mg.z64', size: raw.length, read: (o, n) => raw.subarray(o, o + n) });
        for (const table of [FIRST_FACE_ASSETS, FIRST_PALETTE_FILES]) {
            const needle = new Uint8Array(table.flatMap(v => [v >> 8, v & 0xff]));
            let found = 0;
            for (let at = 0; at + needle.length <= bytes.length; at += 2) if (needle.every((b, k) => bytes[at + k] === b)) found++;
            expect(found).toBe(1);
        }
    });

    it('builds all 18, each a different picture', () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM ?? ''));
        const rom = readRom({ name: 'mg.z64', size: bytes.length, read: (o, n) => bytes.subarray(o, o + n) });
        const out = buildGolferFaces(rom);
        expect(out).toHaveLength(18);
        const pictures = out.map(o => (o.kind === 'image' ? o.pixels.join() : ''));
        expect(new Set(pictures).size).toBe(18);
    });
});

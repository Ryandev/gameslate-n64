import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mgExtractor, FACE_ICON_ASSET } from './assets.js';
import { GOLFERS, NO_FACE_GOLFER } from './data.js';
import { buildGolferFaces, decodeAsset, FACE_INDEX, FACE_STRIP_ASSET, METAL_MARIO_SLOT } from './golfer-faces.js';
import { readAsset } from './hole.js';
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
 * A ROM whose archive holds only the face strip, stored as copied runs: face k's texels all name
 * palette colour k + 1, whose red channel is k + 1, so each icon says which face it came from.
 */
function romWithStrip(width = 32, height = 24 * 18): Rom {
    const image = new Uint8Array(8 + 512 + width * height);
    const view = new DataView(image.buffer);
    view.setUint16(2, width);
    view.setUint16(4, height);
    for (let k = 0; k < 18; k++) view.setUint16(8 + (k + 1) * 2, ((k + 1) << 11) | 1);
    for (let i = 0; i < width * height; i++) image[520 + i] = Math.min(Math.floor(i / FACE_BYTES), 17) + 1;
    const runs: number[] = [];
    for (let at = 0; at < image.length; at += 128) {
        const chunk = image.subarray(at, at + 128);
        runs.push(-chunk.length, ...chunk);
    }
    const asset = encoded(1, image.length, runs);
    const bytes = new Uint8Array(ARCHIVE_END);
    const rom = new DataView(bytes.buffer);
    const dataAt = FACE_STRIP_ASSET * 8 + 8;
    rom.setInt32(ARCHIVE + FACE_STRIP_ASSET * 8, asset.length);
    rom.setUint32(ARCHIVE + FACE_STRIP_ASSET * 8 + 4, dataAt);
    bytes.set(asset, ARCHIVE + dataAt);
    return { buildId: 'NMFE.0', bytes, view: rom };
}

describe("the golfers' faces", () => {
    it('gives every golfer but Metal Mario a face, each its own one of the strip', () => {
        expect(Object.keys(FACE_INDEX).sort()).toEqual(GOLFERS.map(g => g.id).filter(id => id !== NO_FACE_GOLFER).sort());
        expect(new Set(Object.values(FACE_INDEX)).size).toBe(17);
        expect(Object.values(FACE_INDEX)).not.toContain(METAL_MARIO_SLOT);
    });

    it("builds each golfer's face from its own place in the strip", () => {
        const red = (k: number) => (k << 3) | (k >> 2);
        const out = buildGolferFaces(romWithStrip());
        expect(out.map(o => o.id)).toEqual(Object.keys(FACE_INDEX).map(id => `golfer_${id}`));
        for (const o of out) {
            const k = FACE_INDEX[o.id.slice('golfer_'.length)] ?? -1;
            if (o.kind !== 'image') throw new Error(`${o.id} is not a picture`);
            expect([o.id, o.width, o.height, ...o.pixels.subarray(0, 4)]).toEqual([o.id, 128, 96, red(k + 1), 0, 0, 255]);
        }
    });

    it('refuses a strip of another size', () => {
        expect(() => buildGolferFaces(romWithStrip(32, 24 * 17))).toThrow(/32 × 408, not 32 × 432/);
    });

    it("names only faces it builds, on the pack's golfer slots", () => {
        const built = new Set(buildGolferFaces(romWithStrip()).map(o => o.id));
        const icons = mgPack.catalogue.items.flatMap(i => (i.icon ? [i.icon] : []));
        expect(icons.length).toBe(17);
        for (const icon of icons) expect(built).toContain(icon);
        expect(mgPack.theme?.tabIcons?.inventory).toBe('golfer_mario');
        expect(built).toContain('golfer_mario');
    });

    it('is offered with the hole maps for a US ROM, and built from it', () => {
        const rom = romWithStrip();
        rom.view.setUint32(0, 0x80371240);
        rom.bytes.set([...'NMFE'].map(c => c.charCodeAt(0)), 0x3b);
        const file = { name: 'mg.z64', size: rom.bytes.length, read: (o: number, n: number) => rom.bytes.subarray(o, o + n) };
        const extractor = mgExtractor();
        expect(extractor.listAssets([file], 'files').assets.map(a => a.id)).toContain(FACE_ICON_ASSET);
        expect(extractor.buildAsset(FACE_ICON_ASSET, [file])).toHaveLength(17);
    });
});

const ROM = process.env['MG64_ROM'];

describe.skipIf(!ROM)("the golfers' faces, from the player's ROM", () => {
    it("decodes the strip, and Metal Mario's slot holds a near copy of Bowser's face", () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM ?? ''));
        const rom = readRom({ name: 'mg.z64', size: bytes.length, read: (o, n) => bytes.subarray(o, o + n) });
        const out = buildGolferFaces(rom);
        expect(out).toHaveLength(17);
        for (const o of out) expect([o.id, o.kind === 'image' && o.pixels.length === o.width * o.height * 4]).toEqual([o.id, true]);
        const strip = decodeAsset(readAsset(rom, FACE_STRIP_ASSET)).subarray(520);
        const face = (k: number) => [...strip.subarray(k * FACE_BYTES, (k + 1) * FACE_BYTES)];
        const bowser = face(FACE_INDEX['bowser'] ?? -1);
        /* two texels of near-identical greens swapped: the same picture */
        expect(face(METAL_MARIO_SLOT).filter((v, i) => v !== bowser[i])).toHaveLength(2);
        const others = Object.values(FACE_INDEX).map(k => face(k).join());
        expect(new Set(others).size).toBe(17);
    });
});

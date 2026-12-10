import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { hm64Extractor, ITEM_ICON_ASSET } from './assets.js';
import { HM64_ITEMS } from './inventory.js';
import { HM64_KEY_ITEMS, HM64_TOOLS } from './items.js';
import { hm64Pack } from './pack.js';
import { buildBankIcons, buildItemIcons, HELD_ITEMS_BANK, KEY_ITEM_ANIMATION_INDICES, TOOL_ANIMATION_INDICES, TOOLS_BANK, type SpriteBank } from './item-icons.js';

const CI4 = 1 << 4;
const SIDE = 8;
const ANIMATIONS = 256;

/*
 * Both banks at the ROM's own addresses. Item i's script entry names animation i + offset (with
 * the flip flag set, which the mask drops), whose first frame draws spritesheet i + offset: an
 * 8 × 8 CI4 picture whose first pixel is palette colour 1 + sheet % 15. An even sheet takes
 * palette 0, whose colour k is opaque with red channel k; an odd one palette 1, green channel k.
 * So a picture says which sheet and palette it came from. The key items' offset tells their
 * sheets from the tools'.
 */
interface Opts {
    format?: number;
    paletteOf?: (sheet: number) => number;
    sheetOf?: (bank: SpriteBank, item: number) => number;
}
const KEY_OFFSET = 7;
const FLIP = 0x8000;
const PALETTE_BYTES = 4 + 32;

function fillBank(v: DataView, bank: SpriteBank, indices: readonly number[], offset: number, opts: Opts) {
    const sheets = (bank.spritesheetIndexEnd - bank.spritesheetIndex) / 4;
    for (let i = 1; i < indices.length; i++) v.setUint16(bank.animationScripts + 2 * (indices[i] ?? 0), (i + offset) | FLIP);
    let at = 0;
    for (let s = 0; s < sheets; s++) {
        v.setUint32(bank.spritesheetIndex + 4 * s, at);
        v.setUint16(bank.texture + at + 2, opts.format ?? CI4);
        v.setUint16(bank.texture + at + 4, SIDE, true);
        v.setUint16(bank.texture + at + 6, SIDE, true);
        v.setUint8(bank.texture + at + 8, (1 + (s % 15)) << 4);
        at += 8 + (SIDE * SIDE) / 2;
    }
    const palettes = at;
    for (let p = 0; p < 2; p++) {
        v.setUint32(bank.texture + palettes + 4 * p, 8 + p * PALETTE_BYTES);
        for (let k = 0; k < 16; k++) v.setUint16(bank.texture + palettes + 8 + p * PALETTE_BYTES + 4 + 2 * k, (k << (p === 0 ? 11 : 6)) | 1);
    }
    at += 8 + 2 * PALETTE_BYTES;
    const animations = at;
    at += ANIMATIONS * 4;
    for (let a = 0; a < ANIMATIONS; a++) {
        v.setUint32(bank.texture + animations + 4 * a, at - animations);
        v.setUint16(bank.texture + at + 4, 1, true);
        v.setUint16(bank.texture + at + 8, 1, true);
        v.setUint16(bank.texture + at + 12, opts.sheetOf?.(bank, a - offset) ?? a, true);
        at += 20;
    }
    const spriteToPalette = at;
    for (let s = 0; s < sheets; s++) v.setUint8(bank.texture + at + 4 + s, opts.paletteOf?.(s) ?? s % 2);
    at += 4 + sheets;
    if (bank.texture + at > bank.assetsIndex) throw new Error('the test bank overruns its assets index');
    [0, palettes, animations, spriteToPalette, at].forEach((o, i) => v.setUint32(bank.assetsIndex + 4 * i, o));
}

function romWith(opts: Opts = {}): Uint8Array {
    const rom = new Uint8Array(HELD_ITEMS_BANK.spritesheetIndexEnd);
    const v = new DataView(rom.buffer);
    fillBank(v, TOOLS_BANK, TOOL_ANIMATION_INDICES, 0, opts);
    fillBank(v, HELD_ITEMS_BANK, KEY_ITEM_ANIMATION_INDICES, KEY_OFFSET, opts);
    return rom;
}

const slug = (n: string) => n.toLowerCase().replace(/ /g, '-');
const red = (k: number) => (k << 3) | (k >> 2);

describe('Harvest Moon 64 tool and key item icons', () => {
    it("builds each item's picture through its animation's first frame, from its own bank, named by its catalogue id", () => {
        const out = buildItemIcons(romWith());
        const expected = [
            ...Object.entries(HM64_TOOLS).map(([id, n]) => [`tool-${slug(n)}`, Number(id)] as const),
            ...Object.entries(HM64_KEY_ITEMS).map(([id, n]) => [`key-${slug(n)}`, Number(id) + KEY_OFFSET] as const),
        ];
        expect(out.map(o => o.id)).toEqual(expected.map(([id]) => id));
        out.forEach((o, i) => {
            if (o.kind !== 'image') throw new Error(`${o.id} is not a picture`);
            const sheet = expected[i]?.[1] ?? 0;
            const colour = red(1 + (sheet % 15));
            const rgb = sheet % 2 === 0 ? [colour, 0, 0] : [0, colour, 0];
            expect([o.id, o.width, o.height, ...o.pixels.subarray(0, 4)]).toEqual([o.id, SIDE * 4, SIDE * 4, ...rgb, 255]);
        });
    });

    it('refuses a picture that is not CI4, a frame past its bank, and a ROM that ends early', () => {
        expect(() => buildItemIcons(romWith({ format: 0 }))).toThrow(/the Sickle picture has texture format 0, not CI4/);
        const past = romWith({ sheetOf: (bank, item) => (bank === HELD_ITEMS_BANK && item === 2 ? 0x3000 : item + (bank === HELD_ITEMS_BANK ? KEY_OFFSET : 0)) });
        expect(() => buildItemIcons(past)).toThrow(/the Flower Shop Card picture names spritesheet 12288, past the bank's 364/);
        expect(() => buildItemIcons(romWith().subarray(0, HELD_ITEMS_BANK.assetsIndex))).toThrow(/runs past the ROM's end/);
        expect(() => buildItemIcons(romWith({ paletteOf: s => (s === 1 ? 2 : 0) }))).toThrow(/the Sickle picture names palette 2, past the bank's 2/);
        expect(() => buildBankIcons(romWith(), TOOLS_BANK, 'tool', { 0: 'Nothing' }, TOOL_ANIMATION_INDICES)).toThrow(/tool 0 \(Nothing\) has no animation index/);
        expect(() => buildBankIcons(romWith(), TOOLS_BANK, 'tool', { 30: 'Unlisted' }, TOOL_ANIMATION_INDICES)).toThrow(/tool 30 \(Unlisted\) has no animation index/);
    });

    /* ICONS-09 */
    it("gives every tool and key item slot its own picture, and the tab's icon is one of them", () => {
        const built = new Set(buildItemIcons(romWith()).map(o => o.id));
        const slots = HM64_ITEMS.filter(i => i.category !== 'Rucksack');
        expect(slots.length).toBe(Object.keys(HM64_TOOLS).length + Object.keys(HM64_KEY_ITEMS).length);
        expect(slots.filter(i => i.icon !== i.id || !built.has(i.id))).toEqual([]);
        expect(Object.values(hm64Pack.theme?.tabIcons ?? {}).filter(id => !built.has(id))).toEqual([]);
    });
});

describe('Harvest Moon 64 icon asset', () => {
    it('is offered with the maps for a US ROM, and built from it', () => {
        const rom = romWith();
        new DataView(rom.buffer).setUint32(0, 0x80371240);
        rom.set([...'NYWE'].map(c => c.charCodeAt(0)), 0x3b);
        const file = { name: 'hm64.z64', size: rom.length, read: (o: number, n: number) => rom.subarray(o, o + n) };
        const extractor = hm64Extractor();
        expect(extractor.listAssets([file], 'files').assets.map(a => a.id)).toContain(ITEM_ICON_ASSET);
        expect(extractor.buildAsset(ITEM_ICON_ASSET, [file]).map(o => o.id)).toEqual(buildItemIcons(rom).map(o => o.id));
    });
});

const ROM_PATH = process.env.HM64_ROM;

/* the u16s of a table, big-endian as the game's data holds them */
const be16s = (values: readonly number[]) => new Uint8Array(values.flatMap(v => [v >> 8, v & 0xff]));
const count = (rom: Uint8Array, needle: Uint8Array) => {
    let n = 0;
    for (let i = rom.indexOf(needle[0] ?? 0); i >= 0; i = rom.indexOf(needle[0] ?? 0, i + 1)) if (needle.every((b, k) => rom[i + k] === b)) n++;
    return n;
};

describe.runIf(ROM_PATH)('Harvest Moon 64 icons, US ROM', () => {
    const rom = () => readRom({ name: 'hm64.z64', ...((b: Uint8Array) => ({ size: b.length, read: (o: number, n: number) => b.subarray(o, o + n) }))(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))) }).bytes;

    it('holds both copied index tables, once each', () => {
        const bytes = rom();
        expect(count(bytes, be16s(TOOL_ANIMATION_INDICES))).toBe(1);
        expect(count(bytes, be16s(KEY_ITEM_ANIMATION_INDICES))).toBe(1);
    });

    it("draws every item its own picture, except the pairs the game's own data shares", () => {
        const out = buildItemIcons(rom());
        const byPicture = new Map<string, string[]>();
        for (const o of out) {
            if (o.kind !== 'image') throw new Error(`${o.id} is not a picture`);
            const key = Buffer.from(o.pixels).toString('base64');
            byPicture.set(key, [...(byPicture.get(key) ?? []), o.id]);
        }
        const shared = [...byPicture.values()].filter(ids => ids.length > 1).map(ids => ids.join(' = '));
        expect(shared.sort()).toEqual(['key-horse-race-ticket = key-dog-race-ticket', 'tool-ball = tool-miracle-potion']);
    });
});

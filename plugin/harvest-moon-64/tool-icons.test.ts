import { describe, expect, it } from 'vitest';
import { HM64_ITEMS } from './inventory.js';
import { HM64_TOOLS } from './items.js';
import { hm64Pack } from './pack.js';
import { buildToolIcons, TOOL_ANIMATION_INDICES, TOOLS_TEXTURE } from './tool-icons.js';

const ASSETS_INDEX = 0xd52590;
const SPRITESHEET_INDEX = 0xd525b0;
const SHEETS = 48;
const SCRIPTS = 0xf70a0;
const CI4 = 1 << 4;
const SIDE = 8;

/*
 * A tools bank at the ROM's own addresses: tool t's script entry names animation t, whose first
 * frame draws spritesheet t, an 8 × 8 CI4 picture whose first pixel is palette colour 1 + t % 15;
 * palette 0's colour k is opaque, its red channel k, so a picture says which sheet it came from.
 */
function romWith(opts: { format?: number; sheetOf?: (tool: number) => number } = {}): Uint8Array {
    const rom = new Uint8Array(SPRITESHEET_INDEX + SHEETS * 4);
    const v = new DataView(rom.buffer);
    const tools = TOOL_ANIMATION_INDICES.length;
    for (let t = 1; t < tools; t++) v.setUint16(SCRIPTS + 2 * (TOOL_ANIMATION_INDICES[t] ?? 0), t);
    let at = 0;
    const textures = at;
    for (let s = 0; s < SHEETS; s++) {
        v.setUint32(SPRITESHEET_INDEX + 4 * s, at);
        v.setUint16(TOOLS_TEXTURE + at + 2, opts.format ?? CI4);
        v.setUint16(TOOLS_TEXTURE + at + 4, SIDE, true);
        v.setUint16(TOOLS_TEXTURE + at + 6, SIDE, true);
        rom[TOOLS_TEXTURE + at + 8] = (1 + (s % 15)) << 4;
        at += 8 + (SIDE * SIDE) / 2;
    }
    const palettes = at;
    v.setUint32(TOOLS_TEXTURE + palettes, 4);
    for (let k = 0; k < 16; k++) v.setUint16(TOOLS_TEXTURE + palettes + 4 + 4 + 2 * k, (k << 11) | 1);
    at += 4 + 4 + 32;
    const animations = at;
    at += tools * 4;
    for (let t = 0; t < tools; t++) {
        v.setUint32(TOOLS_TEXTURE + animations + 4 * t, at - animations);
        v.setUint16(TOOLS_TEXTURE + at + 4, 1, true);
        v.setUint16(TOOLS_TEXTURE + at + 8, 1, true);
        v.setUint16(TOOLS_TEXTURE + at + 12, opts.sheetOf?.(t) ?? t, true);
        at += 20;
    }
    const spriteToPalette = at;
    at += 4 + SHEETS;
    [textures, palettes, animations, spriteToPalette, at].forEach((o, i) => v.setUint32(ASSETS_INDEX + 4 * i, o));
    return rom;
}

describe('Harvest Moon 64 tool icons', () => {
    it("builds each tool's picture through its animation's first frame, named by its catalogue id", () => {
        const out = buildToolIcons(romWith());
        expect(out.map(o => o.id)).toEqual(Object.values(HM64_TOOLS).map(n => `tool-${n.toLowerCase().replace(/ /g, '-')}`));
        const red = (k: number) => (k << 3) | (k >> 2);
        const tools = Object.keys(HM64_TOOLS).map(Number);
        out.forEach((o, i) => {
            if (o.kind !== 'image') throw new Error(`${o.id} is not a picture`);
            const tool = tools[i] ?? 0;
            expect([o.id, o.width, o.height, ...o.pixels.subarray(0, 4)]).toEqual([o.id, SIDE * 4, SIDE * 4, red(1 + (tool % 15)), 0, 0, 255]);
        });
    });

    it('refuses a picture that is not CI4, a frame past the bank, and a ROM that ends early', () => {
        expect(() => buildToolIcons(romWith({ format: 0 }))).toThrow(/the Sickle picture has texture format 0, not CI4/);
        expect(() => buildToolIcons(romWith({ sheetOf: t => (t === 2 ? SHEETS : t) }))).toThrow(/the Hoe picture names spritesheet 48, past the bank's 48/);
        expect(() => buildToolIcons(romWith().subarray(0, ASSETS_INDEX))).toThrow(/runs past the ROM's end/);
    });

    it("gives every tool slot its own picture, and the tab's icon is one of them", () => {
        const built = new Set(buildToolIcons(romWith()).map(o => o.id));
        const tools = HM64_ITEMS.filter(i => i.category === 'Tools');
        expect(tools.length).toBe(Object.keys(HM64_TOOLS).length);
        expect(tools.filter(i => i.icon !== i.id || !built.has(i.id))).toEqual([]);
        expect(Object.values(hm64Pack.theme?.tabIcons ?? {}).filter(id => !built.has(id))).toEqual([]);
    });
});

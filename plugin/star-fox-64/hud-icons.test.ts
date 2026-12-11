import { describe, expect, it } from 'vitest';
import { iconUse } from '../icon-use.js';
import { HUD_TEXTURES, textureToRgba } from './hud-icons.js';
import { sf64Pack } from './pack.js';

const pixel = (rgba: Uint8Array, side: number, x: number, y: number) => [...rgba.subarray((y * side + x) * 4, (y * side + x) * 4 + 4)];

describe('Star Fox 64 HUD textures', () => {
    /* ICONS-06 */
    it('reads an RGBA16 picture at its offset within the file, past the segment byte', () => {
        const file = new Uint8Array(0x20 + 2 * 2 * 2);
        file.set([0xf8, 0x01, 0x07, 0xc1, 0x00, 0x3f, 0x00, 0x00], 0x20);
        const rgba = textureToRgba(file, { file: 'ast_common', offset: 0x1000020, side: 2, format: 'rgba16' }, 't');
        expect(pixel(rgba, 2, 0, 0)).toEqual([255, 0, 0, 255]);
        expect(pixel(rgba, 2, 1, 0)).toEqual([0, 255, 0, 255]);
        expect(pixel(rgba, 2, 0, 1)).toEqual([0, 0, 255, 255]);
        expect(pixel(rgba, 2, 1, 1)).toEqual([0, 0, 0, 0]);
    });

    it('reads a CI4 picture through the 16 colours at its palette, as the RDP loads them', () => {
        const file = new Uint8Array(0x40);
        file.set([0x01, 0x10], 0x00); /* 2 × 2: colour 0, 1 / 1, 0 */
        file.set([0x00, 0x00, 0xf8, 0x01], 0x20); /* colour 0 clear, colour 1 red */
        const rgba = textureToRgba(file, { file: 'ast_arwing', offset: 0x3000000, side: 2, format: 'ci4', tlut: 0x3000020 }, 't');
        expect(pixel(rgba, 2, 1, 0)).toEqual([255, 0, 0, 255]);
        expect(pixel(rgba, 2, 0, 0)).toEqual([0, 0, 0, 0]);
    });

    it('refuses a picture or palette past the end of its file', () => {
        expect(() => textureToRgba(new Uint8Array(8), { file: 'ast_common', offset: 0x1000000, side: 4, format: 'rgba16' }, 'short')).toThrow(/runs past/);
        expect(() => textureToRgba(new Uint8Array(16), { file: 'ast_common', offset: 0x1000000, side: 4, format: 'ci4', tlut: 0x1000008 }, 'short')).toThrow(/palette/);
    });

    it('builds every icon the pack names: its tabs and counters', () => {
        const named = [...Object.values(sf64Pack.theme?.tabIcons ?? {}), ...sf64Pack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon]))];
        expect(named.length).toBeGreaterThan(0);
        expect(named.filter(id => !(id in HUD_TEXTURES))).toEqual([]);
    });
});

describe('ICONS-06: which picture each tab and counter shows', () => {
    it("the Arwing, bomb, gold ring and the team's portraits, each where the criterion puts it", () => {
        expect(iconUse(sf64Pack)).toEqual({"tabs": {"inventory": "arwing", "missions": "fox"}, "counters": {"lives": "arwing", "bombs": "bomb", "goldRings": "gold_ring", "falco": "falco", "slippy": "slippy", "peppy": "peppy"}});
    });
});

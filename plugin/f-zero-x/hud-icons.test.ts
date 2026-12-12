import { describe, expect, it } from 'vitest';
import type { Rom } from '../rom.js';
import { buildHudIcons, cropFrame, FZX_ICONS, HUD_BLOCK } from './hud-icons.js';
import { fzxPack } from './pack.js';

/* the last portrait (The Skull's) ends the block the icons read */
const BLOCK_BYTES = 0x29220 + 32 * 32 * 2;

function romWith(block: Uint8Array): Rom {
    const bytes = new Uint8Array(HUD_BLOCK + block.length);
    bytes.set(block, HUD_BLOCK);
    return { bytes } as Rom;
}

describe('F-Zero X pilot and place icons', () => {
    it('builds each picture from its own offset in the HUD block, at its own shape', () => {
        const block = new Uint8Array(BLOCK_BYTES);
        /* every picture's first pixel is opaque white (RGBA16 0xFFFF); a portrait's first pixel
         * inside its frame (row 1, column 1) is opaque red (0xF801) */
        const PORTRAIT_ROW_BYTES = 32 * 2;
        for (const p of Object.values(FZX_ICONS)) {
            block.set([0xff, 0xff], p.offset);
            if (p.frame) block.set([0xf8, 0x01], p.offset + PORTRAIT_ROW_BYTES + 2);
        }
        const out = buildHudIcons(romWith(block));
        expect(out.map(o => o.id)).toEqual(Object.keys(FZX_ICONS));
        const falcon = out.find(o => o.id === 'pilot_captain_falcon');
        const first = out.find(o => o.id === 'place_first');
        if (falcon?.kind !== 'image' || first?.kind !== 'image') throw new Error('missing pictures');
        /* ICONS-13: the portrait's 1-pixel frame is cut off: 30 game pixels, 120 at 4x */
        expect([falcon.width, falcon.height, first.width, first.height]).toEqual([120, 120, 96, 120]);
        expect([...falcon.pixels.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
        expect([...first.pixels.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    });

    /* ICONS-13 */
    it('ICONS-13: cuts a frame off every edge of a picture', () => {
        /* 4x3, each pixel's red its index; a 1-pixel frame leaves the middle two of row 1 */
        const rgba = new Uint8Array(4 * 3 * 4);
        for (let i = 0; i < 12; i++) rgba.set([i, 0, 0, 255], i * 4);
        expect([...cropFrame(rgba, 4, 3, 1)]).toEqual([5, 0, 0, 255, 6, 0, 0, 255]);
        expect(cropFrame(rgba, 4, 3, 0)).toEqual(rgba);
    });

    it('refuses a block with nothing there, and a ROM that ends early', () => {
        expect(() => buildHudIcons(romWith(new Uint8Array(BLOCK_BYTES)))).toThrow(/is empty/);
        expect(() => buildHudIcons(romWith(new Uint8Array(0x1000)))).toThrow(/runs past/);
    });

    /* ICONS-07 */
    it('has a picture for every pilot slot, and every icon the pack names', () => {
        const pilots = fzxPack.catalogue.items.filter(i => i.category === 'Pilot');
        const named = [
            ...Object.values(fzxPack.theme?.tabIcons ?? {}),
            ...fzxPack.catalogue.items.flatMap(i => (i.icon === undefined ? [] : [i.icon])),
            ...fzxPack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
        ];
        expect(pilots).toHaveLength(30);
        expect(pilots.every(i => i.icon === i.id)).toBe(true);
        expect(named.filter(id => !(id in FZX_ICONS))).toEqual([]);
    });

    /* ICONS-11 */
    it('keeps the "1ST" marker for the Missions tab and off the Place card', () => {
        expect(fzxPack.theme?.tabIcons?.missions).toBe('place_first');
        expect(fzxPack.catalogue.counters.find(c => c.id === 'place')?.icon).toBeUndefined();
    });
});

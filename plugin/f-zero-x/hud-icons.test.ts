import { describe, expect, it } from 'vitest';
import type { Rom } from '../rom.js';
import { buildHudIcons, FZX_ICONS, HUD_BLOCK } from './hud-icons.js';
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
        /* every picture's first pixel is opaque white (RGBA16 0xFFFF) */
        for (const p of Object.values(FZX_ICONS)) block.set([0xff, 0xff], p.offset);
        const out = buildHudIcons(romWith(block));
        expect(out.map(o => o.id)).toEqual(Object.keys(FZX_ICONS));
        const falcon = out.find(o => o.id === 'pilot_captain_falcon');
        const first = out.find(o => o.id === 'place_first');
        if (falcon?.kind !== 'image' || first?.kind !== 'image') throw new Error('missing pictures');
        expect([falcon.width, falcon.height, first.width, first.height]).toEqual([128, 128, 96, 120]);
        expect([...falcon.pixels.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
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

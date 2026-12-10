import { describe, expect, it } from 'vitest';
import type { Rom } from '../rom.js';
import { buildMenuIcons, ICON_BLOCK_END, ICON_BLOCK_START, MENU_ICONS } from './menu-icons.js';
import { pm64Pack } from './pack.js';

/* a ROM whose every icon has an opaque palette colour 1 and its first pixel set to it */
function romWithIcons(): Rom {
    const bytes = new Uint8Array(ICON_BLOCK_END);
    for (const [offset, size] of Object.values(MENU_ICONS)) {
        const at = ICON_BLOCK_START + offset;
        bytes[at] = 0x10;
        bytes.set([0xff, 0xff], at + (size * size) / 2 + 2);
    }
    return { bytes } as Rom;
}

describe('Paper Mario menu icons', () => {
    /* ICONS-02 */
    it('builds each icon from its CI4 picture and palette', () => {
        const out = buildMenuIcons(romWithIcons());
        expect(out.map(o => o.id)).toEqual(Object.keys(MENU_ICONS));
        const coin = out.find(o => o.id === 'coin');
        if (coin?.kind !== 'image') throw new Error('no coin image');
        expect([coin.width, coin.height]).toEqual([96, 96]);
        expect([...coin.pixels.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    });

    it('keeps every icon inside the block', () => {
        for (const [offset, size] of Object.values(MENU_ICONS))
            expect(ICON_BLOCK_START + offset + (size * size) / 2 + 32).toBeLessThanOrEqual(ICON_BLOCK_END);
    });

    it('refuses a ROM that ends before the icons', () => {
        expect(() => buildMenuIcons({ bytes: new Uint8Array(ICON_BLOCK_START + 16) } as Rom)).toThrow(/runs past/);
    });

    it('refuses a block with nothing there: not the US ROM', () => {
        expect(() => buildMenuIcons({ bytes: new Uint8Array(ICON_BLOCK_END) } as Rom)).toThrow(/is empty/);
    });

    it('builds every icon the pack names: its tabs and its counters', () => {
        const named = [
            ...Object.values(pm64Pack.theme?.tabIcons ?? {}),
            ...pm64Pack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
        ];
        expect(named.length).toBeGreaterThan(0);
        expect(named.filter(id => !(id in MENU_ICONS))).toEqual([]);
    });
});

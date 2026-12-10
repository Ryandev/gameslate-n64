import { describe, expect, it } from 'vitest';
import type { Rom } from '../rom.js';
import { buildHudIcons, COMMON_BLOCK, MK64_ICONS } from './hud-icons.js';
import { mk64Pack } from './pack.js';

/* a MIO0 block of literals only: one flag bit per byte, all set */
function mio0Literals(data: Uint8Array): Uint8Array {
    const words = Math.ceil(data.length / 32);
    const header = 16;
    const out = new Uint8Array(header + words * 4 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, 0x4d494f30);
    view.setUint32(4, data.length);
    view.setUint32(8, header + words * 4);
    view.setUint32(12, header + words * 4);
    out.fill(0xff, header, header + words * 4);
    out.set(data, header + words * 4);
    return out;
}

function romWith(block: Uint8Array): Rom {
    const packed = mio0Literals(block);
    const bytes = new Uint8Array(COMMON_BLOCK + packed.length);
    bytes.set(packed, COMMON_BLOCK);
    return { bytes } as Rom;
}

const BLOCK_BYTES = 0x24ed8;

describe('Mario Kart 64 item and portrait icons', () => {
    it('builds each picture through its own palette, at its own shape', () => {
        const block = new Uint8Array(BLOCK_BYTES);
        /* every picture's first pixel is index 1, opaque white in its palette */
        for (const p of Object.values(MK64_ICONS)) {
            block[p.texture] = 1;
            block.set([0xff, 0xff], p.palette + 2);
        }
        const out = buildHudIcons(romWith(block));
        expect(out.map(o => o.id)).toEqual(Object.keys(MK64_ICONS));
        const star = out.find(o => o.id === 'item_star');
        const mario = out.find(o => o.id === 'driver_mario');
        if (star?.kind !== 'image' || mario?.kind !== 'image') throw new Error('missing pictures');
        expect([star.width, star.height, mario.width, mario.height]).toEqual([160, 128, 128, 128]);
        expect([...star.pixels.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    });

    it('refuses a block with nothing there, and one that ends early', () => {
        expect(() => buildHudIcons(romWith(new Uint8Array(BLOCK_BYTES)))).toThrow(/is empty/);
        expect(() => buildHudIcons(romWith(new Uint8Array(0x20000)))).toThrow(/runs past/);
    });

    /* ICONS-04 */
    it('has a picture for every item and driver slot, and every icon the pack names', () => {
        const named = [
            ...Object.values(mk64Pack.theme?.tabIcons ?? {}),
            ...mk64Pack.catalogue.items.flatMap(i => (i.icon === undefined ? [] : [i.icon])),
        ];
        expect(mk64Pack.catalogue.items.every(i => i.icon !== undefined)).toBe(true);
        expect(named.filter(id => !(id in MK64_ICONS))).toEqual([]);
    });
});

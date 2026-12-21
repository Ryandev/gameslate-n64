import { describe, expect, it } from 'vitest';
import { iconUse } from '../icon-use.js';
import type { Rom } from '../rom.js';
import { SEGMENT2_ROM_START } from './act-names.js';
import { buildHudIcons, HUD_ICONS } from './hud-icons.js';
import { sm64Pack } from './pack.js';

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

function romWithSegment2(segment: Uint8Array): Rom {
    const block = mio0Literals(segment);
    const bytes = new Uint8Array(SEGMENT2_ROM_START + block.length);
    bytes.set(block, SEGMENT2_ROM_START);
    return { bytes } as Rom;
}

const GLYPH = 16 * 16 * 2;

describe('Super Mario 64 HUD icons', () => {
    /* ICONS-01 */
    it('builds the star, the coin and the head from segment 2, each four times as large', () => {
        const segment = new Uint8Array(0x4a00);
        /* an opaque white top-left pixel in each glyph, a different one per glyph */
        for (const at of Object.values(HUD_ICONS)) segment.set([0xff, 0xff], at);
        const out = buildHudIcons(romWithSegment2(segment));
        expect(out.map(o => o.id)).toEqual(['power_star', 'coin', 'mario_head']);
        for (const o of out) {
            if (o.kind !== 'image') throw new Error('not an image');
            expect([o.width, o.height, o.purpose]).toEqual([64, 64, 'icon']);
            /* the source pixel fills a 4 × 4 square */
            expect([...o.pixels.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
            expect([...o.pixels.subarray(3 * 4, 3 * 4 + 4)]).toEqual([255, 255, 255, 255]);
            expect([...o.pixels.subarray(4 * 4, 4 * 4 + 4)]).toEqual([0, 0, 0, 0]);
        }
    });

    it('refuses a segment whose glyph is empty: not the US build', () => {
        expect(() => buildHudIcons(romWithSegment2(new Uint8Array(0x4a00)))).toThrow(/icon is empty/);
    });

    it('refuses a segment that ends before a glyph', () => {
        expect(() => buildHudIcons(romWithSegment2(new Uint8Array(0x4400 + GLYPH - 1)))).toThrow(/ends before/);
    });

    it('builds every icon the pack names: its tabs, its counters and its Ref entries (SM64REF-01)', () => {
        const named = [
            ...Object.values(sm64Pack.theme?.tabIcons ?? {}),
            ...sm64Pack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
            ...sm64Pack.catalogue.reference.flatMap(s => s.entries.flatMap(e => (e.icon === undefined ? [] : [e.icon]))),
        ];
        expect(named).toContain('mario_head');
        expect(named.length).toBeGreaterThan(0);
        expect(named.filter(id => !(id in HUD_ICONS))).toEqual([]);
    });

    it('refuses a ROM without segment 2 there', () => {
        expect(() => buildHudIcons({ bytes: new Uint8Array(SEGMENT2_ROM_START + 64) } as Rom)).toThrow(/no MIO0 block/);
    });
});

describe('ICONS-01: which picture each tab and counter shows', () => {
    it("the Power Star, coin and Mario's head, each where the criterion puts it", () => {
        expect(iconUse(sm64Pack)).toEqual({"tabs": {"missions": "power_star", "inventory": "mario_head"}, "counters": {"lives": "mario_head", "coins": "coin", "stars": "power_star"}});
    });
});

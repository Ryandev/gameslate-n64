import { describe, expect, it } from 'vitest';
import { iconUse } from '../icon-use.js';
import { buildHudIcons, HUD_SPRITES, JINJO_ICONS, jinjoPalette, noteTint, spriteToRgba } from './hud-icons.js';
import { JINJO_COLOURS } from './progress.js';
import { bkPack } from './pack.js';

const RED = [0xf8, 0x01];
const GREEN = [0x07, 0xc1];

/* a one-frame sprite of the given type and side; each block is [x, y, w, h, index bytes] */
function sprite(type: number, side: number, blocks: Array<[number, number, number, number, number[]]>): Uint8Array {
    const out: number[] = [];
    const push16 = (v: number) => out.push((v >> 8) & 0xff, v & 0xff);
    const pad8 = () => {
        while (out.length % 8) out.push(0);
    };
    push16(1);
    push16(type);
    while (out.length < 0x10) out.push(0);
    out.push(0, 0, 0, 0); /* frame 0 right after the offsets */
    push16(0);
    push16(0);
    push16(side);
    push16(side);
    push16(blocks.length);
    while (out.length < 0x14 + 0x14) out.push(0);
    /* I4 (0x20) has no palette and its blocks follow the frame header unaligned */
    if (type !== 0x20) pad8();
    const colours = type === 1 ? 16 : type === 4 ? 256 : 0;
    for (let i = 0; i < colours; i++) out.push(...(i === 1 ? RED : i === 2 ? GREEN : [0, 0]));
    for (const [x, y, w, h, data] of blocks) {
        push16(x);
        push16(y);
        push16(w);
        push16(h);
        pad8();
        out.push(...data);
    }
    return new Uint8Array(out);
}

const at = (rgba: Uint8Array, side: number, x: number, y: number) => [...rgba.subarray((y * side + x) * 4, (y * side + x) * 4 + 4)];

/* ICONS-03 */
describe('Banjo-Kazooie HUD sprites', () => {
    it('places each CI4 block at its own spot in the frame', () => {
        /* a 4 × 4 frame: a red 2 × 1 block at (0, 0), a green 2 × 1 block at (2, 3) */
        const { size, rgba } = spriteToRgba(
            sprite(1, 4, [
                [0, 0, 2, 1, [0x11]],
                [2, 3, 2, 1, [0x22]],
            ]),
            'test',
        );
        expect(size).toBe(4);
        expect(at(rgba, 4, 1, 0)).toEqual([255, 0, 0, 255]);
        expect(at(rgba, 4, 3, 3)).toEqual([0, 255, 0, 255]);
        expect(at(rgba, 4, 0, 3)).toEqual([0, 0, 0, 0]);
    });

    it('reads a CI8 sprite through its 256-colour palette', () => {
        const { rgba } = spriteToRgba(sprite(4, 2, [[0, 0, 2, 1, [1, 2]]]), 'test');
        expect(at(rgba, 2, 0, 0)).toEqual([255, 0, 0, 255]);
        expect(at(rgba, 2, 1, 0)).toEqual([0, 255, 0, 255]);
    });

    it('reads an I4 sprite with no palette, each intensity its own alpha', () => {
        /* a 2 × 2 frame, one block: full white, clear, then half and a quarter (0x8, 0x4) */
        const { rgba } = spriteToRgba(sprite(0x20, 2, [[0, 0, 2, 2, [0xf0, 0x84]]]), 'note');
        expect(at(rgba, 2, 0, 0)).toEqual([255, 255, 255, 255]);
        expect(at(rgba, 2, 1, 0)).toEqual([0, 0, 0, 0]);
        expect(at(rgba, 2, 0, 1)).toEqual([0x88, 0x88, 0x88, 0x88]);
        expect(at(rgba, 2, 1, 1)).toEqual([0x44, 0x44, 0x44, 0x44]);
    });

    it("colours the note with the HUD's gradient: yellow on top, orange to the bottom right", () => {
        const white = new Uint8Array(16 * 16 * 4).fill(255);
        const tinted = noteTint(white, 16);
        expect(at(tinted, 16, 8, 0).slice(0, 3)).toEqual([255, 250, 0]); /* weights 0.969 top, 0.031 bottom right */
        const [, bottomRightGreen] = at(tinted, 16, 15, 15);
        const [, bottomLeftGreen] = at(tinted, 16, 0, 15);
        expect(bottomRightGreen).toBeLessThan(110);
        expect(bottomLeftGreen).toBeGreaterThan(190);
        expect(at(tinted, 16, 15, 15)[3]).toBe(255);
    });

    it('refuses a type it does not decode, a frame that is not square, and a block past the end', () => {
        expect(() => spriteToRgba(sprite(0x40, 4, []), 'i8')).toThrow(/type 0x40/);
        const tall = sprite(1, 4, []);
        tall[0x14 + 7] = 8;
        expect(() => spriteToRgba(tall, 'tall')).toThrow(/not a square/);
        expect(() => spriteToRgba(sprite(1, 4, [[0, 0, 4, 4, [0x11]]]), 'short')).toThrow(/runs past/);
    });

    it('builds every HUD sprite by its asset id', () => {
        const asked: number[] = [];
        const out = buildHudIcons(id => {
            asked.push(id);
            return sprite(1, 2, [[0, 0, 2, 1, [0x11]]]);
        });
        expect(asked).toEqual([...Object.values(HUD_SPRITES), ...JINJO_ICONS.map(() => HUD_SPRITES.jinjo)]);
        expect(out.map(o => o.id)).toEqual([...Object.keys(HUD_SPRITES), ...JINJO_ICONS]);
    });

    it('builds every icon the pack names: its tabs and its counters', () => {
        const named = [
            ...Object.values(bkPack.theme?.tabIcons ?? {}),
            ...bkPack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
        ];
        expect(named.length).toBeGreaterThan(0);
        expect(named.filter(id => !(id in HUD_SPRITES) && !JINJO_ICONS.some(j => j === id))).toEqual([]);
    });
});

describe('ICONS-03: which picture each tab and counter shows', () => {
    it("the HUD's honeycombs, egg, feathers, Mumbo token, Jinjo, head and note, each where the criterion puts it", () => {
        expect(iconUse(bkPack)).toMatchObject({"tabs": {"inventory": "banjo", "missions": "empty_honeycomb"}, "counters": {"notes": "note", "honeycombs": "empty_honeycomb", "mumboTokensFound": "mumbo_token", "levelNotes": "note", "health": "honeycomb", "lives": "banjo", "eggs": "blue_egg", "redFeathers": "red_feather", "goldFeathers": "gold_feather", "jinjos": "jinjo", "mumboTokens": "mumbo_token"}});
    });
});

describe("ICONS-17: each Jinjo colour shows its head as the HUD colours it", () => {
    const pal = (...colours: number[]) => {
        const out = new Uint8Array(colours.length * 2);
        colours.forEach((c, i) => new DataView(out.buffer).setUint16(i * 2, c));
        return out;
    };
    const unpack = (bytes: Uint8Array) => Array.from({ length: bytes.length / 2 }, (_, i) => new DataView(bytes.buffer).getUint16(i * 2));

    /* red 8, green 12, blue 20, opaque: a channel under 0x10, so every Jinjo but pink changes it */
    it.each([
        [0, 0x14a9],
        [1, 0x0d09],
        [2, 0x4309],
        [3, 0x4329],
        [4, 0x4509],
    ])('Jinjo %i recolours a colour with a dark channel as fxjinjoscore_new does', (jinjo, want) => {
        expect(unpack(jinjoPalette(pal(0x4329, 0xffff), jinjo))).toEqual([want, 0xffff]);
    });

    it("spills a channel past 31 into the next, as the game's shifts do, and refuses a sixth Jinjo", () => {
        expect(unpack(jinjoPalette(pal(0x07fe), 0))).toEqual([0x0bbe]);
        expect(() => jinjoPalette(pal(0x4329), 5)).toThrow(/no Jinjo 5/);
    });

    it("gives \"Jinjos found here\" each colour's own head, by its bit in the Jinjo item", () => {
        const counters = iconUse(bkPack).counters;
        expect(JINJO_COLOURS.map(j => counters[`jinjo_${j.slug}`])).toEqual(JINJO_COLOURS.map(j => `jinjo_${j.slug}`));
        expect(JINJO_COLOURS.map(j => j.bit)).toEqual([0, 1, 2, 3, 4]);
    });
});

describe('DESIGN-07: Banjo-Kazooie moves tell apart, and the honeycombs give their health in tiers', () => {
    it("gives each move a short label of its own (Beak Barge, Bomb and Buster no longer all \"Beak\")", () => {
        const shorts = bkPack.catalogue.items.filter(i => i.category === 'moves').map(i => i.short);
        expect(new Set(shorts).size).toBe(shorts.length);
        expect(bkPack.catalogue.items.find(i => i.id === 'move-beak-bomb')?.short).toBe('Bomb');
    });

    it("lists the honeycombs' health a tier each six pieces, and where the pieces are on the Where line", () => {
        const ref = bkPack.catalogue.reference?.find(s => s.id === 'honeycombs');
        expect(ref?.entries.find(e => e.id === 'health')?.reward).toEqual([
            { count: 6, text: 'A unit of health more: 6' },
            { count: 12, text: 'A unit of health more: 7' },
            { count: 18, text: 'A unit of health more: 8, the most' },
        ]);
        expect(ref?.entries.find(e => e.id === 'all')).toMatchObject({ where: 'Six in Spiral Mountain, two in each world' });
    });
});

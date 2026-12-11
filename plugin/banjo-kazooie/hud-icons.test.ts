import { describe, expect, it } from 'vitest';
import { iconUse } from '../icon-use.js';
import { buildHudIcons, HUD_SPRITES, noteTint, spriteToRgba } from './hud-icons.js';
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
        expect(asked).toEqual(Object.values(HUD_SPRITES));
        expect(out.map(o => o.id)).toEqual(Object.keys(HUD_SPRITES));
    });

    it('builds every icon the pack names: its tabs and its counters', () => {
        const named = [
            ...Object.values(bkPack.theme?.tabIcons ?? {}),
            ...bkPack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
        ];
        expect(named.length).toBeGreaterThan(0);
        expect(named.filter(id => !(id in HUD_SPRITES))).toEqual([]);
    });
});

describe('ICONS-03: which picture each tab and counter shows', () => {
    it("the HUD's honeycombs, egg, feathers, Mumbo token, Jinjo, head and note, each where the criterion puts it", () => {
        expect(iconUse(bkPack)).toEqual({"tabs": {"inventory": "banjo", "missions": "empty_honeycomb"}, "counters": {"notes": "note", "honeycombs": "empty_honeycomb", "mumboTokensFound": "mumbo_token", "levelNotes": "note", "health": "honeycomb", "lives": "banjo", "eggs": "blue_egg", "redFeathers": "red_feather", "goldFeathers": "gold_feather", "jinjos": "jinjo", "mumboTokens": "mumbo_token"}});
    });
});

import { describe, expect, it } from 'vitest';
import { buildHudIcons, HUD_SPRITES, spriteToRgba } from './hud-icons.js';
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
    pad8();
    const colours = type === 1 ? 16 : 256;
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

    it('refuses a type it does not decode, a frame that is not square, and a block past the end', () => {
        expect(() => spriteToRgba(sprite(0x20, 4, []), 'note')).toThrow(/type 0x20/);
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

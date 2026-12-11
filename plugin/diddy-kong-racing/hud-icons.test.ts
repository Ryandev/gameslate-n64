import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { iconUse } from '../icon-use.js';
import type { AssetTable } from './asset-table.js';
import { buildHudIcons, HUD_TEXTURES, textureToRgba, TEXTURES_2D, TEXTURES_2D_TABLE } from './hud-icons.js';
import { dkrPack } from './pack.js';

/* a texture: the 32-byte header (width, height, format, flags) and its pixels */
function texture(width: number, height: number, format: number, flags: number, pixels: number[]): Uint8Array {
    const out = new Uint8Array(0x20 + pixels.length);
    out.set([width, height, format]);
    out.set([flags >> 8, flags & 0xff], 6);
    out.set(pixels, 0x20);
    return out;
}

/* the same texture stored compressed: its header, then the rzip block (size LE, a byte, DEFLATE) */
function compressed(tex: Uint8Array): Uint8Array {
    const packed = deflateRawSync(tex);
    const out = new Uint8Array(0x20 + 5 + packed.length);
    out.set(tex.subarray(0, 0x20));
    out[0x1d] = 1;
    new DataView(out.buffer).setUint32(0x20, tex.length, true);
    out.set(packed, 0x25);
    return out;
}

const RED16 = [0xf8, 0x01];
const BLUE16 = [0x00, 0x3f];
const pixel = (rgba: Uint8Array, width: number, x: number, y: number) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

/* ICONS-05 */
describe('Diddy Kong Racing HUD textures', () => {
    it('reads RGBA16 rows as they are without the line-swap flag', () => {
        /* 4 × 2: row 1 is red, red, blue, blue */
        const rows = [...RED16, ...RED16, ...RED16, ...RED16, ...RED16, ...RED16, ...BLUE16, ...BLUE16];
        const { rgba } = textureToRgba(texture(4, 2, 1, 0, rows), 't');
        expect(pixel(rgba, 4, 0, 1)).toEqual([255, 0, 0, 255]);
        expect(pixel(rgba, 4, 3, 1)).toEqual([0, 0, 255, 255]);
    });

    it('swaps each pair of 4-byte words back on odd rows when the line-swap flag is set', () => {
        const rows = [...RED16, ...RED16, ...RED16, ...RED16, ...RED16, ...RED16, ...BLUE16, ...BLUE16];
        const { rgba } = textureToRgba(texture(4, 2, 1, 1 << 10, rows), 't');
        expect(pixel(rgba, 4, 0, 1)).toEqual([0, 0, 255, 255]);
        expect(pixel(rgba, 4, 3, 1)).toEqual([255, 0, 0, 255]);
        expect(pixel(rgba, 4, 0, 0)).toEqual([255, 0, 0, 255]);
    });

    it('swaps 8-byte halves for RGBA32, and unpacks a compressed texture', () => {
        const white = [255, 255, 255, 255];
        const black = [0, 0, 0, 255];
        /* 4 × 2 RGBA32, line-swapped: row 1 stored as its last two pixels, then its first two */
        const rows = [...white, ...white, ...white, ...white, ...black, ...black, ...white, ...white];
        const { width, height, rgba } = textureToRgba(compressed(texture(4, 2, 0, 1 << 10, rows)), 't');
        expect([width, height]).toEqual([4, 2]);
        expect(pixel(rgba, 4, 0, 1)).toEqual(white);
        expect(pixel(rgba, 4, 2, 1)).toEqual(black);
    });

    it('refuses another format and a texture shorter than its size', () => {
        expect(() => textureToRgba(texture(2, 2, 7, 0, [0, 0]), 'ci4')).toThrow(/format 7/);
        expect(() => textureToRgba(texture(4, 4, 1, 0, [0, 0]), 'short')).toThrow(/runs past/);
    });

    it('takes each icon from its index in the 2D texture table', () => {
        const items = Object.values(HUD_TEXTURES);
        const count = Math.max(...items) + 1;
        const one = texture(2, 1, 1, 0, [...RED16, ...RED16]);
        const data = new Uint8Array(one.length * count);
        for (let i = 0; i < count; i++) data.set(one, i * one.length);
        const table = new Uint8Array((count + 2) * 4);
        const tv = new DataView(table.buffer);
        for (let i = 0; i <= count; i++) tv.setInt32(i * 4, i * one.length);
        tv.setInt32((count + 1) * 4, -1);
        const sections = new Map([
            [TEXTURES_2D, data],
            [TEXTURES_2D_TABLE, table],
        ]);
        const offsets: number[] = [0];
        const parts: Uint8Array[] = [];
        for (let s = 0; s < 50; s++) {
            const part = sections.get(s) ?? new Uint8Array(0);
            parts.push(part);
            offsets.push((offsets.at(-1) ?? 0) + part.length);
        }
        const rom = new Uint8Array(offsets.at(-1) ?? 0);
        parts.forEach((p, s) => rom.set(p, offsets[s]));
        const out = buildHudIcons({ rom, base: 0, offsets } satisfies AssetTable);
        expect(out.map(o => o.id)).toEqual(Object.keys(HUD_TEXTURES));
    });

    it('builds every icon the pack names: its tabs, counters and items', () => {
        const named = [
            ...Object.values(dkrPack.theme?.tabIcons ?? {}),
            ...dkrPack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
            ...dkrPack.catalogue.items.flatMap(i => (i.icon === undefined ? [] : [i.icon])),
        ];
        expect(named.length).toBeGreaterThan(0);
        expect(named.filter(id => !(id in HUD_TEXTURES))).toEqual([]);
    });
});

describe('ICONS-05: which picture each tab and counter shows', () => {
    it('the balloons, banana, trophy, key and amulets, each where the criterion puts it', () => {
        expect(iconUse(dkrPack)).toEqual({"tabs": {"inventory": "banana", "missions": "gold_balloon"}, "counters": {"balloons": "gold_balloon", "worldBalloons": "gold_balloon", "keys": "key", "ttAmulet": "tt_amulet", "wizpigAmulet": "wizpig_amulet", "trophy_dino": "trophy", "trophy_sherbet": "trophy", "trophy_snowflake": "trophy", "trophy_dragon": "trophy", "trophy_future": "trophy", "bananas": "banana"}});
    });
});

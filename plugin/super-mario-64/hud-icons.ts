/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { AssetOutput } from '@gameslate/sdk';
import { mio0Decode } from '../mio0.js';
import type { Rom } from '../rom.js';
import { SEGMENT2_ROM_START } from './act-names.js';

/*
 * Super Mario 64's HUD glyphs as the app's icons (the star, the coin, Mario's head), decoded from
 * the player's US ROM on their PC: the pictures are the game's, so none is committed
 * (data-licensing.md). The game has no 2D picture of its caps, keys or logo (they are models),
 * so these three are all there is.
 *
 * Where each sits in segment 2 once decompressed: assets.json at decomp commit 9921382 (the one
 * addresses.ts is built from), whose `us` entry for textures/segment2/segment2.05800/05A00/05C00
 * is [0x108a40, 17408 / 17920 / 18432]; bin/segment2.c names them texture_hud_char_coin,
 * _mario_head and _star. Each is 16 × 16 RGBA16 (assets.json's 512 bytes).
 */
export const HUD_ICONS = {
    power_star: 0x4800,
    coin: 0x4400,
    mario_head: 0x4600,
} as const;
export type HudIcon = keyof typeof HUD_ICONS;

const GLYPH_PX = 16;
const RGBA16_BYTES = 2;
/* drawn four times as large, square pixels: the app scales a 16-pixel glyph blurred */
const SCALE = 4;

/** RGBA 5-5-5-1 (big-endian, as the N64 stores it) as 8-bit RGBA. */
export function rgba16ToRgba(bytes: Uint8Array): Uint8Array {
    const out = new Uint8Array((bytes.length / RGBA16_BYTES) * 4);
    for (let i = 0, o = 0; i + 1 < bytes.length; i += RGBA16_BYTES, o += 4) {
        const v = ((bytes[i] ?? 0) << 8) | (bytes[i + 1] ?? 0);
        const five = (x: number) => (x << 3) | (x >> 2);
        out[o] = five((v >> 11) & 0x1f);
        out[o + 1] = five((v >> 6) & 0x1f);
        out[o + 2] = five((v >> 1) & 0x1f);
        out[o + 3] = v & 1 ? 0xff : 0;
    }
    return out;
}

function scaleUp(pixels: Uint8Array, size: number, by: number): Uint8Array {
    const out = new Uint8Array(size * by * size * by * 4);
    for (let y = 0; y < size * by; y++)
        for (let x = 0; x < size * by; x++) {
            const from = (Math.floor(y / by) * size + Math.floor(x / by)) * 4;
            out.set(pixels.subarray(from, from + 4), (y * size * by + x) * 4);
        }
    return out;
}

export function buildHudIcons(rom: Rom): AssetOutput[] {
    const segment = mio0Decode(rom.bytes, SEGMENT2_ROM_START);
    const glyphBytes = GLYPH_PX * GLYPH_PX * RGBA16_BYTES;
    return Object.entries(HUD_ICONS).map(([id, at]): AssetOutput => {
        if (at + glyphBytes > segment.length) throw new Error(`segment 2 ends before the ${id} glyph`);
        const pixels = rgba16ToRgba(segment.subarray(at, at + glyphBytes));
        /* a glyph with no opaque pixel isn't one: the block isn't the US build's segment 2 */
        if (!pixels.some((v, i) => i % 4 === 3 && v !== 0)) throw new Error(`the ${id} glyph is empty`);
        return {
            kind: 'image',
            id,
            purpose: 'icon',
            encoding: { format: 'webp', lossless: true },
            width: GLYPH_PX * SCALE,
            height: GLYPH_PX * SCALE,
            pixels: scaleUp(pixels, GLYPH_PX, SCALE),
        };
    });
}

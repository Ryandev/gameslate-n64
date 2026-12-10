/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import type { AssetOutput } from '@gameslate/sdk';
import { mio0Decode } from '../mio0.js';
import { iconOutput, rgba16ToRgba } from '../n64-texture.js';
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

export function buildHudIcons(rom: Rom): AssetOutput[] {
    const segment = mio0Decode(rom.bytes, SEGMENT2_ROM_START);
    const glyphBytes = GLYPH_PX * GLYPH_PX * RGBA16_BYTES;
    return Object.entries(HUD_ICONS).map(([id, at]): AssetOutput => {
        if (at + glyphBytes > segment.length) throw new Error(`segment 2 ends before the ${id} glyph`);
        return iconOutput(id, rgba16ToRgba(segment.subarray(at, at + glyphBytes)), GLYPH_PX);
    });
}

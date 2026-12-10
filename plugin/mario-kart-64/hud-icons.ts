import type { AssetOutput } from '@gameslate/sdk';
import { mio0Decode } from '../mio0.js';
import { ci8ToRgba, iconOutput } from '../n64-texture.js';
import type { Rom } from '../rom.js';

/*
 * Mario Kart 64's item-window pictures and the drivers' portraits as the app's icons, decoded
 * from the player's US ROM on their PC: they're the game's, so none is committed
 * (data-licensing.md). All sit in the common-textures MIO0 block at 0x132B50; each is a CI8
 * picture with a 256-colour RGBA16 palette, at the offsets in the decompressed block that
 * n64decomp/mk64's assets/item_window.json and assets/character_portraits.json give (commit
 * 58cfcb0; the decomp's names in comments). Only positions are taken, no code.
 */
export const COMMON_BLOCK = 0x132b50;

interface Picture {
    texture: number;
    palette: number;
    width: number;
    height: number;
}
const item = (texture: number, palette: number): Picture => ({ texture, palette, width: 40, height: 32 });
const portrait = (texture: number, palette: number): Picture => ({ texture, palette, width: 32, height: 32 });

/** icon id (the pack's item and driver ids) → its picture */
export const MK64_ICONS = {
    item_banana: item(0x203d8, 0x1e0d8) /* item_window_banana */,
    item_banana_bunch: item(0x208d8, 0x1e2d8) /* item_window_banana_bunch */,
    item_mushroom: item(0x20dd8, 0x1e4d8) /* item_window_mushroom */,
    item_double_mushroom: item(0x212d8, 0x1e6d8) /* item_window_double_mushroom */,
    item_triple_mushroom: item(0x217d8, 0x1e8d8) /* item_window_triple_mushroom */,
    item_golden_mushroom: item(0x21cd8, 0x1ead8) /* item_window_super_mushroom */,
    item_spiny_shell: item(0x221d8, 0x1ecd8) /* item_window_blue_shell */,
    item_boo: item(0x226d8, 0x1eed8) /* item_window_boo */,
    item_green_shell: item(0x22bd8, 0x1f0d8) /* item_window_green_shell */,
    item_triple_green_shell: item(0x230d8, 0x1f2d8) /* item_window_triple_green_shell */,
    item_red_shell: item(0x235d8, 0x1f4d8) /* item_window_red_shell */,
    item_triple_red_shell: item(0x23ad8, 0x1f6d8) /* item_window_triple_red_shell */,
    item_star: item(0x23fd8, 0x1f8d8) /* item_window_star */,
    item_lightning: item(0x244d8, 0x1fad8) /* item_window_thunder_bolt */,
    item_fake_item_box: item(0x249d8, 0x1fcd8) /* item_window_fake_item_box */,
    driver_mario: portrait(0x1b6d8, 0x1a4d8) /* portrait_mario */,
    driver_luigi: portrait(0x1bad8, 0x1a6d8) /* portrait_luigi */,
    driver_peach: portrait(0x1bed8, 0x1a8d8) /* portrait_peach */,
    driver_toad: portrait(0x1c2d8, 0x1aad8) /* portrait_toad */,
    driver_yoshi: portrait(0x1c6d8, 0x1acd8) /* portrait_yoshi */,
    driver_dk: portrait(0x1cad8, 0x1aed8) /* portrait_donkey_kong */,
    driver_wario: portrait(0x1ced8, 0x1b0d8) /* portrait_wario */,
    driver_bowser: portrait(0x1d2d8, 0x1b2d8) /* portrait_bowser */,
} as const satisfies Record<string, Picture>;

const PALETTE_BYTES = 256 * 2;

export function buildHudIcons(rom: Rom): AssetOutput[] {
    const block = mio0Decode(rom.bytes, COMMON_BLOCK);
    return Object.entries(MK64_ICONS).map(([id, p]): AssetOutput => {
        const size = p.width * p.height;
        if (p.texture + size > block.length || p.palette + PALETTE_BYTES > block.length)
            throw new Error(`the ${id} picture runs past the common textures`);
        const rgba = ci8ToRgba(block.subarray(p.texture, p.texture + size), block.subarray(p.palette, p.palette + PALETTE_BYTES));
        return iconOutput(id, rgba, p.width, p.height);
    });
}

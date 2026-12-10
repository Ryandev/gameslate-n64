import type { AssetOutput } from '@gameslate/sdk';
import { ci4ToRgba, iconOutput } from '../n64-texture.js';
import type { Rom } from '../rom.js';

/*
 * Paper Mario's own menu and HUD icons (heart, flower, coin, Star Point, Star Piece, boots,
 * hammer), decoded from the player's US ROM on their PC: the pictures are the game's, so none is
 * committed (data-licensing.md).
 *
 * The icons sit back to back in one uncompressed block, 0x1CC310 to 0x1FE1B0 (pmret/papermario
 * ver/us/splat.yaml, the `pm_icons` segment, commit 222af07). Each is a CI4 picture followed by
 * its 16-colour palette (a second palette for a "pair", its greyed form). The offsets below are
 * the sums of the sizes before each one in tools/splat_ext/icon.yaml at that commit, whose
 * total lands exactly on the block's end; only positions are taken, no code.
 */
export const ICON_BLOCK_START = 0x1cc310;
export const ICON_BLOCK_END = 0x1fe1b0;

/** id → [offset in the block, size in pixels] (icon.yaml's names in comments) */
export const MENU_ICONS = {
    boots: [0x1320, 32] /* gear/boots_1 */,
    hammer: [0x1980, 32] /* gear/hammer_1 */,
    heart: [0x2d440, 24] /* hud/heart */,
    coin: [0x2d580, 24] /* hud/coin */,
    star_point: [0x2d800, 24] /* hud/star_point */,
    flower: [0x2ef60, 32] /* anim/fp_0 */,
    star_piece: [0x30400, 32] /* anim/star_piece_0 */,
} as const;
export type MenuIcon = keyof typeof MENU_ICONS;

const PALETTE_BYTES = 32;

export function buildMenuIcons(rom: Rom): AssetOutput[] {
    return Object.entries(MENU_ICONS).map(([id, [offset, size]]): AssetOutput => {
        const at = ICON_BLOCK_START + offset;
        const indexBytes = (size * size) / 2;
        const end = at + indexBytes + PALETTE_BYTES;
        if (end > ICON_BLOCK_END || end > rom.bytes.length) throw new Error(`the ${id} icon runs past the icon block`);
        const pixels = ci4ToRgba(rom.bytes.subarray(at, at + indexBytes), rom.bytes.subarray(at + indexBytes, end));
        return iconOutput(id, pixels, size);
    });
}

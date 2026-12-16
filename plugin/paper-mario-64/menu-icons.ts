import type { AssetOutput } from '@gameslate/sdk';
import { ci4ToRgba, iconOutput } from '../n64-texture.js';
import type { Rom } from '../rom.js';
import { PM64_ICON_TABLE, PM64_ITEM_ICONS } from './icon-table.js';

/*
 * Paper Mario's own menu and HUD icons (heart, flower, coin, Star Point, Star Piece, boots,
 * hammer, and the picture of every item and badge), decoded from the player's US ROM on their PC:
 * the pictures are the game's, so none is committed (data-licensing.md).
 *
 * The icons sit back to back in one uncompressed block, 0x1CC310 to 0x1FE1B0 (pmret/papermario
 * ver/us/splat.yaml, the `pm_icons` segment, commit 222af07). Each is a CI4 picture followed by
 * its 16-colour palette (a second palette for a "pair", its greyed form, which isn't read). Where
 * each sits is the sum of the sizes before it in tools/splat_ext/icon.yaml at that commit, whose
 * total lands exactly on the block's end (icon-table.ts, generated); only positions are taken, no
 * code.
 */
export const ICON_BLOCK_START = 0x1cc310;
export const ICON_BLOCK_END = 0x1fe1b0;

/** The HUD's and gear's pictures by the id the pack names them with → icon.yaml's name */
export const MENU_ICONS = {
    boots: 'gear/boots_1',
    hammer: 'gear/hammer_1',
    heart: 'hud/heart',
    coin: 'hud/coin',
    star_point: 'hud/star_point',
    flower: 'anim/fp_0',
    star_piece: 'anim/star_piece_0',
} as const;
export type MenuIcon = keyof typeof MENU_ICONS;

const PALETTE_BYTES = 32;

/** The icon id of an icon.yaml picture: the menu's own id where it has one, so one picture has one id. */
export function iconIdOf(name: string): string {
    const named = Object.entries(MENU_ICONS).find(([, n]) => n === name);
    return named ? named[0] : name.toLowerCase().replace(/\//g, '.');
}

/** The icon an item draws (item_table.yaml's `icon`), or undefined for an item with none. */
export function findItemIconId(identifier: string): string | undefined {
    const name = PM64_ITEM_ICONS[identifier];
    return name === undefined ? undefined : iconIdOf(name);
}

/** Every picture the pack can name: the menu's own, then each one an item draws, once each. */
function iconNames(): string[] {
    return [...new Set<string>([...Object.values(MENU_ICONS), ...Object.values(PM64_ITEM_ICONS)])];
}

export function buildMenuIcons(rom: Rom): AssetOutput[] {
    return iconNames().map((name): AssetOutput => {
        const id = iconIdOf(name);
        const entry = PM64_ICON_TABLE[name];
        if (!entry) throw new Error(`no ${name} in the icon table`);
        const [offset, width, height] = entry;
        const at = ICON_BLOCK_START + offset;
        const indexBytes = (width * height) / 2;
        const end = at + indexBytes + PALETTE_BYTES;
        if (end > ICON_BLOCK_END || end > rom.bytes.length) throw new Error(`the ${id} icon runs past the icon block`);
        const pixels = ci4ToRgba(rom.bytes.subarray(at, at + indexBytes), rom.bytes.subarray(at + indexBytes, end));
        return iconOutput(id, pixels, width, height);
    });
}

/** The icon names buildMenuIcons decodes (tests). */
export const builtIconNames = iconNames;

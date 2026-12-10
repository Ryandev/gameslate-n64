import type { AssetOutput } from '@gameslate/sdk';
import { ci4ToRgba, iconOutput } from '../n64-texture.js';
import { itemId, type Hm64ItemKind } from './inventory.js';
import { HM64_KEY_ITEMS, HM64_TOOLS } from './items.js';

/*
 * Harvest Moon 64's tool and key item pictures, as the pause screen draws them, decoded from the
 * player's US ROM (NYWE.0) on their PC: they're the game's, so none is committed
 * (data-licensing.md). The chain is the one loadPauseScreenItemSprites and its key item page
 * follow (src/game/overlayScreens.c in harvestwhisperer/hm64-decomp, CC0): an item's entry in
 * toolAnimationIndices or keyItemAnimationIndices picks an animation script entry, whose low 13
 * bits (getAnimationOffsetFromScript) name an animation in the item's sprite bank; the
 * animation's first frame names a spritesheet entry: an 8-byte texture header (setBitmapFormat:
 * flags big-endian, width and height little-endian), then CI4 pixels (every item's), coloured by
 * the palette the sprite-to-palette table names for it (getPalettePtrType2). Only ROM addresses
 * and table values are taken, no code. A tool's level 0 picture is used (getToolLevelForAnimation).
 */

/** A sprite bank (config/us/splat.us.yaml) and the animation scripts that index it. */
export interface SpriteBank {
    texture: number;
    assetsIndex: number;
    spritesheetIndex: number;
    spritesheetIndexEnd: number;
    animationScripts: number;
}

/* toolsTexture etc., and data/animation/entityAnimationScripts/tools */
export const TOOLS_BANK: SpriteBank = {
    texture: 0xd4dab0,
    assetsIndex: 0xd52590,
    spritesheetIndex: 0xd525b0,
    spritesheetIndexEnd: 0xd52670,
    animationScripts: 0xf70a0,
};
/* holdableItemsTexture etc., and data/animation/entityAnimationScripts/heldItems */
export const HELD_ITEMS_BANK: SpriteBank = {
    texture: 0xd52670,
    assetsIndex: 0xd82fd0,
    spritesheetIndex: 0xd82ff0,
    spritesheetIndexEnd: 0xd835a0,
    animationScripts: 0xf6e10,
};

/* toolAnimationIndices and keyItemAnimationIndices (overlayScreens.c), by item id, 0xFFFF for "none"; the key table drops the source's two trailing 0s, padding past the last key item */
export const TOOL_ANIMATION_INDICES: readonly number[] = [
    0xffff, 0, 3, 6, 9, 12, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38,
];
export const KEY_ITEM_ANIMATION_INDICES: readonly number[] = [
    0xffff, 53, 114, 115, 144, 145, 146, 50, 147, 148, 149, 150, 151, 152, 153, 154, 126, 127, 128, 129, 32, 232,
];

const NO_ANIMATION = 0xffff;
const ANIMATION_MASK = 0x1fff;
/* an animation: 4-byte magic, u16 LE frame count, u16; then frames of {objectCount, duration} and 8-byte bitmaps */
const FIRST_BITMAP = 12;
const TEXTURE_HEADER = 8;
const PALETTE_HEADER = 4;
const SPRITE_TO_PALETTE_HEADER = 4;
const CI4_PALETTE_BYTES = 32;
const FORMAT_CI4 = 1;

function reader(rom: Uint8Array) {
    const check = (at: number, bytes: number, what: string) => {
        if (at + bytes > rom.length) throw new Error(`${what} at 0x${at.toString(16)} runs past the ROM's end`);
    };
    const view = new DataView(rom.buffer, rom.byteOffset, rom.byteLength);
    return {
        u8: (at: number, what: string) => (check(at, 1, what), view.getUint8(at)),
        be16: (at: number, what: string) => (check(at, 2, what), view.getUint16(at)),
        le16: (at: number, what: string) => (check(at, 2, what), view.getUint16(at, true)),
        be32: (at: number, what: string) => (check(at, 4, what), view.getUint32(at)),
        bytes: (at: number, length: number, what: string) => (check(at, length, what), rom.subarray(at, at + length)),
    };
}

/** One icon per item the pack lists of a kind, named by its catalogue id. */
export function buildBankIcons(
    rom: Uint8Array,
    bank: SpriteBank,
    kind: Hm64ItemKind,
    names: Readonly<Record<string, string>>,
    animationIndices: readonly number[],
): AssetOutput[] {
    const r = reader(rom);
    const table = (slot: number, what: string) => bank.texture + r.be32(bank.assetsIndex + 4 * slot, what);
    const paletteTable = table(1, 'the palette table offset');
    const animationTable = table(2, 'the animation table offset');
    const spriteToPalette = table(3, 'the sprite-to-palette table offset');
    const sheets = (bank.spritesheetIndexEnd - bank.spritesheetIndex) / 4;
    /* the palette table is its own offsets, then the palettes: the first offset ends the list */
    const palettes = r.be32(paletteTable, 'the palette table') / 4;
    return Object.entries(names).map(([item, name]) => {
        const what = `the ${name} picture`;
        const script = animationIndices[Number(item)];
        if (script === undefined || script === NO_ANIMATION) throw new Error(`${kind} ${item} (${name}) has no animation index`);
        const animation = r.be16(bank.animationScripts + 2 * script, what) & ANIMATION_MASK;
        const frames = animationTable + r.be32(animationTable + 4 * animation, what);
        const sheet = r.le16(frames + FIRST_BITMAP, what);
        if (sheet >= sheets) throw new Error(`${what} names spritesheet ${sheet}, past the bank's ${sheets}`);
        const texture = bank.texture + r.be32(bank.spritesheetIndex + 4 * sheet, what);
        const format = (r.be16(texture + 2, what) >> 4) & 0xf;
        if (format !== FORMAT_CI4) throw new Error(`${what} has texture format ${format}, not CI4`);
        const width = r.le16(texture + 4, what);
        const height = r.le16(texture + 6, what);
        const slot = r.u8(spriteToPalette + SPRITE_TO_PALETTE_HEADER + sheet, what);
        if (slot >= palettes) throw new Error(`${what} names palette ${slot}, past the bank's ${palettes}`);
        const palette = paletteTable + r.be32(paletteTable + 4 * slot, what);
        const rgba = ci4ToRgba(r.bytes(texture + TEXTURE_HEADER, (width * height) / 2, what), r.bytes(palette + PALETTE_HEADER, CI4_PALETTE_BYTES, what));
        return iconOutput(itemId(kind, name), rgba, width, height);
    });
}

/** Every tool's and key item's icon. */
export function buildItemIcons(rom: Uint8Array): AssetOutput[] {
    return [
        ...buildBankIcons(rom, TOOLS_BANK, 'tool', HM64_TOOLS, TOOL_ANIMATION_INDICES),
        ...buildBankIcons(rom, HELD_ITEMS_BANK, 'key', HM64_KEY_ITEMS, KEY_ITEM_ANIMATION_INDICES),
    ];
}

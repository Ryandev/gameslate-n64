import type { AssetOutput } from '@gameslate/sdk';
import { ci4ToRgba, iconOutput } from '../n64-texture.js';
import { itemId } from './inventory.js';
import { HM64_TOOLS } from './items.js';

/*
 * Harvest Moon 64's tool pictures, as the pause screen draws them, decoded from the player's US ROM
 * (NYWE.0) on their PC: they're the game's, so none is committed (data-licensing.md). The chain is
 * the one loadPauseScreenItemSprites follows (src/game/overlayScreens.c in harvestmoon64's decomp,
 * CC0): a tool's entry in toolAnimationIndices picks a toolsAnimationScripts entry, whose low 13
 * bits (getAnimationOffsetFromScript) name an animation in the tools sprite bank; the animation's
 * first frame names a spritesheet entry: an 8-byte texture header (setBitmapFormat:
 * flags big-endian, width and height little-endian), then CI4 pixels (every tool's), coloured by the
 * palette the sprite-to-palette table names for it (getPalettePtrType2). Only ROM addresses and
 * table values are taken, no code. The tool's level 0 picture is used (getToolLevelForAnimation).
 */

/* the tools sprite bank (config/us/splat.us.yaml: toolsTexture, toolsAssetsIndex, toolsSpritesheetIndex) */
export const TOOLS_TEXTURE = 0xd4dab0;
const TOOLS_ASSETS_INDEX = 0xd52590;
const TOOLS_SPRITESHEET_INDEX = 0xd525b0;
const TOOLS_SPRITESHEET_INDEX_END = 0xd52670;
/* data/animation/entityAnimationScripts/tools: u16 entries, the animation in the low 13 bits */
const TOOLS_ANIMATION_SCRIPTS = 0xf70a0;
const ANIMATION_MASK = 0x1fff;

/* toolAnimationIndices (overlayScreens.c), indexed by tool id; tool 0 is "no tool" */
export const TOOL_ANIMATION_INDICES: readonly number[] = [
    0xffff, 0, 3, 6, 9, 12, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38,
];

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

/** One icon per tool the pack lists (HM64_TOOLS), its level 0 picture. */
export function buildToolIcons(rom: Uint8Array): AssetOutput[] {
    const r = reader(rom);
    const paletteTable = TOOLS_TEXTURE + r.be32(TOOLS_ASSETS_INDEX + 4, 'the palette table offset');
    const animationTable = TOOLS_TEXTURE + r.be32(TOOLS_ASSETS_INDEX + 8, 'the animation table offset');
    const spriteToPalette = TOOLS_TEXTURE + r.be32(TOOLS_ASSETS_INDEX + 12, 'the sprite-to-palette table offset');
    const sheets = (TOOLS_SPRITESHEET_INDEX_END - TOOLS_SPRITESHEET_INDEX) / 4;
    return Object.entries(HM64_TOOLS).map(([tool, name]) => {
        const what = `the ${name} picture`;
        const script = TOOL_ANIMATION_INDICES[Number(tool)];
        if (script === undefined) throw new Error(`tool ${tool} (${name}) has no animation index`);
        const animation = r.be16(TOOLS_ANIMATION_SCRIPTS + 2 * script, what) & ANIMATION_MASK;
        const frames = animationTable + r.be32(animationTable + 4 * animation, what);
        const sheet = r.le16(frames + FIRST_BITMAP, what);
        if (sheet >= sheets) throw new Error(`${what} names spritesheet ${sheet}, past the bank's ${sheets}`);
        const texture = TOOLS_TEXTURE + r.be32(TOOLS_SPRITESHEET_INDEX + 4 * sheet, what);
        const format = (r.be16(texture + 2, what) >> 4) & 0xf;
        const width = r.le16(texture + 4, what);
        const height = r.le16(texture + 6, what);
        const palette = paletteTable + r.be32(paletteTable + 4 * r.u8(spriteToPalette + SPRITE_TO_PALETTE_HEADER + sheet, what), what);
        if (format !== FORMAT_CI4) throw new Error(`${what} has texture format ${format}, not CI4`);
        const rgba = ci4ToRgba(r.bytes(texture + TEXTURE_HEADER, (width * height) / 2, what), r.bytes(palette + PALETTE_HEADER, CI4_PALETTE_BYTES, what));
        return iconOutput(itemId('tool', name), rgba, width, height);
    });
}

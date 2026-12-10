/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { AssetOutput } from '@gameslate/sdk';
import { ci4ToRgba, ci8ToRgba, iconOutput } from '../n64-texture.js';

/*
 * Banjo-Kazooie's HUD pictures as the app's icons, decoded from the player's US 1.0 ROM on their
 * PC: they're the game's, so none is committed (data-licensing.md). The asset ids are the ones
 * the HUD draws (decomp src/core2/fx/: healthscore.c, honeycarrierscore.c, common2score.c,
 * jinjoscore.c, lifescore.c, commit 158b6e1). The note is an I4 sprite the game colours as it
 * draws it and the jiggy is a model, so those two keep the app's icons.
 */
export const HUD_SPRITES = {
    honeycomb: 0x7dd /* ASSET_7DD_SPRITE_HEALTH */,
    empty_honeycomb: 0x7dc /* honeycarrierscore.c */,
    blue_egg: 0x36d /* ASSET_36D_SPRITE_BLUE_EGG */,
    red_feather: 0x580 /* ASSET_580_SPRITE_RED_FEATHER */,
    gold_feather: 0x6d1 /* ASSET_6D1_SPRITE_GOLDFEATHER */,
    mumbo_token: 0x41a /* ASSET_41A_SPRITE_MUMBO_TOKEN */,
    jinjo: 0x7df /* jinjoscore.c */,
    banjo: 0x7e0 /* lifescore.c, Banjo and Kazooie's own head */,
} as const;
export type HudSprite = keyof typeof HUD_SPRITES;

/*
 * A sprite (BKSprite, include/structs.h; sprite_getFramePtr and framebufferdraw.c's
 * drawSprite_CI4/_CI8): a 16-byte header (frame count, then the texture type), one s32 per frame
 * counted from the end of that list, then each frame: a 20-byte header (width and height at 4
 * and 6, the block count at 8), a palette aligned to 8, and blocks of an 8-byte header (x, y, w,
 * h) with pixels aligned to 8, drawn at (x, y) in the frame. The game aligns to RAM addresses;
 * an unpacked asset starts aligned, so offsets inside it align the same (checked on a real dump).
 */
const SPRITE_HEADER = 0x10;
const FRAME_HEADER = 0x14;
const BLOCK_HEADER = 8;
const TYPE_CI4 = 0x1;
const TYPE_CI8 = 0x4;
const MAX_SIDE = 128;

const align8 = (n: number) => (n + 7) & ~7;

/** Frame 0 of a CI4 or CI8 sprite as a square RGBA picture, its blocks placed in it. */
export function spriteToRgba(bytes: Uint8Array, what: string): { size: number; rgba: Uint8Array } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const read16 = (at: number) => {
        if (at + 2 > bytes.length) throw new Error(`${what} ends at ${bytes.length}, before ${at}`);
        return view.getInt16(at);
    };
    const frames = read16(0);
    const type = read16(2);
    if (frames < 1) throw new Error(`${what} has ${frames} frames`);
    if (type !== TYPE_CI4 && type !== TYPE_CI8) throw new Error(`${what} is sprite type 0x${type.toString(16)}, not CI4 or CI8`);
    const frame = SPRITE_HEADER + frames * 4 + view.getInt32(SPRITE_HEADER);
    const w = read16(frame + 4);
    const h = read16(frame + 6);
    const blocks = read16(frame + 8);
    if (w !== h || w < 1 || w > MAX_SIDE) throw new Error(`${what}'s first frame is ${w} × ${h}, not a square icon`);
    const paletteBytes = type === TYPE_CI4 ? 32 : 512;
    const paletteAt = align8(frame + FRAME_HEADER);
    const palette = bytes.subarray(paletteAt, paletteAt + paletteBytes);
    const rgba = new Uint8Array(w * h * 4);
    let at = paletteAt + paletteBytes;
    for (let b = 0; b < blocks; b++) {
        const [bx, by, bw, bh] = [read16(at), read16(at + 2), read16(at + 4), read16(at + 6)];
        const pixelsAt = align8(at + BLOCK_HEADER);
        const size = type === TYPE_CI4 ? (bw * bh) / 2 : bw * bh;
        if (bw < 0 || bh < 0 || pixelsAt + size > bytes.length) throw new Error(`${what}'s block ${b} runs past the sprite`);
        const indices = bytes.subarray(pixelsAt, pixelsAt + size);
        const block = type === TYPE_CI4 ? ci4ToRgba(indices, palette) : ci8ToRgba(indices, palette);
        for (let y = 0; y < bh; y++)
            for (let x = 0; x < bw; x++) {
                const [fx, fy] = [bx + x, by + y];
                if (fx < 0 || fy < 0 || fx >= w || fy >= h) continue;
                rgba.set(block.subarray((y * bw + x) * 4, (y * bw + x) * 4 + 4), (fy * w + fx) * 4);
            }
        at = pixelsAt + size;
    }
    return { size: w, rgba };
}

export function buildHudIcons(asset: (id: number) => Uint8Array): AssetOutput[] {
    return Object.entries(HUD_SPRITES).map(([id, assetId]): AssetOutput => {
        const what = `the ${id} sprite (asset 0x${assetId.toString(16)})`;
        const { size, rgba } = spriteToRgba(asset(assetId), what);
        return iconOutput(id, rgba, size);
    });
}

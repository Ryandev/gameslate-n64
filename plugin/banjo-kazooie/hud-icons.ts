/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { AssetOutput } from '@gameslate/sdk';
import { ci4ToRgba, ci8ToRgba, iconOutput } from '../n64-texture.js';

/*
 * Banjo-Kazooie's HUD pictures as the app's icons, decoded from the player's US 1.0 ROM on their
 * PC: they're the game's, so none is committed (data-licensing.md). The asset ids are the ones
 * the HUD draws (decomp src/core2/fx/: healthscore.c, honeycarrierscore.c, common2score.c,
 * jinjoscore.c, lifescore.c, commit 158b6e1). The note is a grey I4 sprite the HUD colours as it
 * draws it, with a gradient set in its code (noteTint); the jiggy is a model, so it keeps the
 * app's icon.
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
    note: 0x7d9 /* ASSET_7D9_SPRITE_NOTE, common2score.c */,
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
const TYPE_I4 = 0x20;
const MAX_SIDE = 128;

const align8 = (n: number) => (n + 7) & ~7;

/* I4: two 4-bit intensities per byte, high first; the texel's alpha is its intensity (the RDP's I format) */
function i4ToRgba(bytes: Uint8Array): Uint8Array {
    const out = new Uint8Array(bytes.length * 8);
    bytes.forEach((b, i) => {
        for (const [n, v] of [(b >> 4) & 0xf, b & 0xf].entries()) {
            const level = v * 0x11;
            out.set([level, level, level, level], (i * 2 + n) * 4);
        }
    });
    return out;
}

/** Frame 0 of a CI4, CI8 or I4 sprite as a square RGBA picture, its blocks placed in it; `recolour`
 * replaces a CI sprite's palette (RGBA16, as stored) before it is drawn. */
export function spriteToRgba(bytes: Uint8Array, what: string, recolour?: (palette: Uint8Array) => Uint8Array): { size: number; rgba: Uint8Array } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const read16 = (at: number) => {
        if (at + 2 > bytes.length) throw new Error(`${what} ends at ${bytes.length}, before ${at}`);
        return view.getInt16(at);
    };
    const frames = read16(0);
    const type = read16(2);
    if (frames < 1) throw new Error(`${what} has ${frames} frames`);
    if (type !== TYPE_CI4 && type !== TYPE_CI8 && type !== TYPE_I4) throw new Error(`${what} is sprite type 0x${type.toString(16)}, not CI4, CI8 or I4`);
    const frame = SPRITE_HEADER + frames * 4 + view.getInt32(SPRITE_HEADER);
    const w = read16(frame + 4);
    const h = read16(frame + 6);
    const blocks = read16(frame + 8);
    if (w !== h || w < 1 || w > MAX_SIDE) throw new Error(`${what}'s first frame is ${w} × ${h}, not a square icon`);
    /* an I4 frame has no palette: its blocks follow the frame header (drawSprite_I4) */
    const paletteBytes = type === TYPE_CI4 ? 32 : type === TYPE_CI8 ? 512 : 0;
    const paletteAt = type === TYPE_I4 ? frame + FRAME_HEADER : align8(frame + FRAME_HEADER);
    const stored = bytes.subarray(paletteAt, paletteAt + paletteBytes);
    const palette = recolour && type !== TYPE_I4 ? recolour(stored) : stored;
    const rgba = new Uint8Array(w * h * 4);
    let at = paletteAt + paletteBytes;
    for (let b = 0; b < blocks; b++) {
        const [bx, by, bw, bh] = [read16(at), read16(at + 2), read16(at + 4), read16(at + 6)];
        const pixelsAt = align8(at + BLOCK_HEADER);
        const size = type === TYPE_CI8 ? bw * bh : (bw * bh) / 2;
        if (bw < 0 || bh < 0 || pixelsAt + size > bytes.length) throw new Error(`${what}'s block ${b} runs past the sprite`);
        const indices = bytes.subarray(pixelsAt, pixelsAt + size);
        const block = type === TYPE_I4 ? i4ToRgba(indices) : type === TYPE_CI4 ? ci4ToRgba(indices, palette) : ci8ToRgba(indices, palette);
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

/*
 * The note's colour as the HUD draws it (common2score.c): G_CC_MODULATEIA multiplies the texture
 * by the quad's vertex colours, yellow (255, 255, 0) across the top, (255, 200, 0) bottom left and
 * (255, 100, 0) bottom right, shaded over gSP1Quadrangle(0, 1, 3, 2)'s two triangles, which meet
 * on the top-left to bottom-right diagonal.
 */
const NOTE_TOP: Rgb = [255, 255, 0];
const NOTE_BOTTOM_LEFT: Rgb = [255, 200, 0];
const NOTE_BOTTOM_RIGHT: Rgb = [255, 100, 0];
type Rgb = readonly [number, number, number];

export function noteTint(rgba: Uint8Array, size: number): Uint8Array {
    const out = rgba.slice();
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const [u, v] = [(x + 0.5) / size, (y + 0.5) / size];
            /* barycentric weights: top-right triangle (TL, TR, BR) or bottom-left (TL, BR, BL) */
            const [top, right, left] = u >= v ? [1 - v, v, 0] : [1 - v, u, v - u];
            for (let c = 0; c < 3; c++) {
                const shade = top * (NOTE_TOP[c] ?? 0) + right * (NOTE_BOTTOM_RIGHT[c] ?? 0) + left * (NOTE_BOTTOM_LEFT[c] ?? 0);
                const i = (y * size + x) * 4 + c;
                out[i] = Math.round(((rgba[i] ?? 0) * shade) / 255);
            }
        }
    return out;
}

/*
 * Each Jinjo's colour as the HUD draws its head (fxjinjoscore_new, jinjoscore.c): the sprite's own
 * palette (its table D_8036A070 is the sprite's frame palettes, checked on a real dump), each
 * colour with a channel under 0x10 changed by the Jinjo's index in the Jinjo item (blue 0 to
 * yellow 4, progress.ts), and packed back as the game packs it, a channel past 31 spilling into
 * the next as its shifts do.
 */
export const JINJO_ICONS = ['jinjo_blue', 'jinjo_green', 'jinjo_orange', 'jinjo_pink', 'jinjo_yellow'] as const;
export type JinjoIcon = (typeof JINJO_ICONS)[number];

export function jinjoPalette(palette: Uint8Array, jinjo: number): Uint8Array {
    const out = new Uint8Array(palette.length);
    const view = new DataView(palette.buffer, palette.byteOffset, palette.byteLength);
    const write = new DataView(out.buffer);
    for (let at = 0; at + 1 < palette.length; at += 2) {
        const rgba = view.getUint16(at);
        const alpha = rgba & 1;
        let red = (rgba >> 11) & 0x1f;
        let green = (rgba >> 6) & 0x1f;
        let blue = (rgba >> 1) & 0x1f;
        const tmpGreen = green;
        if (red < 0x10 || green < 0x10 || blue < 0x10) {
            if (jinjo === 0) [red, green] = [Math.trunc(red * 0.25), Math.trunc(tmpGreen * 1.5)];
            else if (jinjo === 1) [red, green, blue] = [Math.trunc(red * 0.2), blue, Math.trunc(blue * 0.2)];
            else if (jinjo === 2) [green, blue] = [Math.trunc(blue * 0.6), Math.trunc(tmpGreen * 0.4)];
            else if (jinjo === 4) [green, blue] = [blue, Math.trunc(tmpGreen * 0.4)];
            else if (jinjo !== 3) throw new Error(`no Jinjo ${jinjo}`);
        }
        write.setUint16(at, ((red << 11) | (green << 6) | (blue << 1) | alpha) & 0xffff);
    }
    return out;
}

export function buildHudIcons(asset: (id: number) => Uint8Array): AssetOutput[] {
    const icons = Object.entries(HUD_SPRITES).map(([id, assetId]): AssetOutput => {
        const what = `the ${id} sprite (asset 0x${assetId.toString(16)})`;
        const { size, rgba } = spriteToRgba(asset(assetId), what);
        return iconOutput(id, id === 'note' ? noteTint(rgba, size) : rgba, size);
    });
    const jinjos = JINJO_ICONS.map((id, jinjo): AssetOutput => {
        const { size, rgba } = spriteToRgba(asset(HUD_SPRITES.jinjo), `the ${id} sprite`, p => jinjoPalette(p, jinjo));
        return iconOutput(id, rgba, size);
    });
    return [...icons, ...jinjos];
}

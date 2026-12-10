/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { AssetOutput } from '@gameslate/sdk';
import { iconOutput, rgba16ToRgba, rgba32ToRgba } from '../n64-texture.js';
import { assetSection, type AssetTable, offsetTable, tableItem, unzipAsset } from './asset-table.js';

/*
 * Diddy Kong Racing's HUD and menu pictures as the app's icons, decoded from the player's US 1.1
 * ROM on their PC: they're the game's, so none is committed (data-licensing.md).
 *
 * They are 2D textures (the ASSET_TEXTURES_2D section, 4, and its table, 5: the decomp generates
 * the section enum from tools/dkr_assets_tool_extract.json's `sections` in order, the order in
 * which ASSET_LEVEL_MODELS_TABLE is 26 as addresses.ts has it). Each index below is where the
 * texture the config names sits in that table, found on a real dump by the sha1 the config gives
 * for it (commit a5eb080), then decoded and checked against its name.
 */
export const TEXTURES_2D = 4;
export const TEXTURES_2D_TABLE = 5;

export const HUD_TEXTURES = {
    gold_balloon: 298 /* ASSET_TEX2D_HUD_GOLDENBALLOONICON */,
    silver_balloon: 299 /* ASSET_TEX2D_HUD_SILVERBALLOONICON */,
    banana: 607 /* ASSET_TEX2D_HUD_BANANAICON_0 */,
    trophy: 893 /* ASSET_TEX2D_MENU_ICONTROPHYCOLLECTED */,
    key: 895 /* ASSET_TEX2D_MENU_ICONKEYCOLLECTED */,
    wizpig_amulet: 904 /* ASSET_TEX2D_MENU_ICONWIZPIGAMULET4_0 */,
    tt_amulet: 914 /* ASSET_TEX2D_MENU_ICONTTAMULET4_0 */,
} as const;
export type HudTexture = keyof typeof HUD_TEXTURES;

/*
 * A texture (TextureHeader, include/structs.h; load_texture in textures_sprites.c): a 32-byte
 * header (width at 0, height at 1, the format in the low 4 bits of 2, flags at 6, isCompressed at
 * 0x1D), then the pixels. A compressed one is that header, then an rzip block that unpacks to a
 * header and the pixels. RENDER_LINE_SWAP (1 << 10, textures_sprites.h) marks a texture stored
 * with its odd rows swapped for the RDP's block load: in each row, every pair of 4-byte words
 * (8-byte for 32-bit pixels) changes places (the decomp tool's N64Image::interlace).
 */
const HEADER_BYTES = 0x20;
const COMPRESSED_AT = 0x1d;
const FLAGS_AT = 6;
const RENDER_LINE_SWAP = 1 << 10;
const FORMAT_RGBA32 = 0;
const FORMAT_RGBA16 = 1;

function unswapLines(pixels: Uint8Array, width: number, height: number, bytesPerPixel: number): Uint8Array {
    const out = pixels.slice();
    const half = bytesPerPixel === 4 ? 8 : 4;
    const row = width * bytesPerPixel;
    for (let y = 1; y < height; y += 2)
        for (let at = y * row; at + 2 * half <= (y + 1) * row; at += 2 * half) {
            out.set(pixels.subarray(at + half, at + 2 * half), at);
            out.set(pixels.subarray(at, at + half), at + half);
        }
    return out;
}

/** One 2D texture as an RGBA picture. */
export function textureToRgba(item: Uint8Array, what: string): { width: number; height: number; rgba: Uint8Array } {
    if (item.length < HEADER_BYTES) throw new Error(`${what} is shorter than its header`);
    const texture = item[COMPRESSED_AT] ? unzipAsset(item.subarray(HEADER_BYTES), what) : item;
    const view = new DataView(texture.buffer, texture.byteOffset, texture.byteLength);
    const [width, height] = [texture[0] ?? 0, texture[1] ?? 0];
    const format = (texture[2] ?? 0) & 0xf;
    if (format !== FORMAT_RGBA32 && format !== FORMAT_RGBA16) throw new Error(`${what} is format ${format}, not RGBA32 or RGBA16`);
    const bytesPerPixel = format === FORMAT_RGBA32 ? 4 : 2;
    const size = width * height * bytesPerPixel;
    if (width < 1 || height < 1 || HEADER_BYTES + size > texture.length) throw new Error(`${what} (${width} × ${height}) runs past its data`);
    let pixels = texture.subarray(HEADER_BYTES, HEADER_BYTES + size);
    if (view.getUint16(FLAGS_AT) & RENDER_LINE_SWAP) pixels = unswapLines(pixels, width, height, bytesPerPixel);
    return { width, height, rgba: format === FORMAT_RGBA32 ? rgba32ToRgba(pixels) : rgba16ToRgba(pixels) };
}

export function buildHudIcons(table: AssetTable): AssetOutput[] {
    const data = assetSection(table, TEXTURES_2D);
    const offsets = offsetTable(assetSection(table, TEXTURES_2D_TABLE));
    return Object.entries(HUD_TEXTURES).map(([id, index]): AssetOutput => {
        const what = `the ${id} texture (2D texture ${index})`;
        const { width, height, rgba } = textureToRgba(tableItem(data, offsets, index, '2D texture'), what);
        return iconOutput(id, rgba, width, height);
    });
}

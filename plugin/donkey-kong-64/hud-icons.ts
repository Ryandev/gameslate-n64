import type { AssetOutput } from '@gameslate/sdk';
import { iconOutput, rgba16ToRgba } from '../n64-texture.js';
import { assetReader, gunzipAsset, type AssetSegment } from './asset-table.js';

/*
 * Donkey Kong 64's HUD pictures as the app's icons, decoded from the player's US ROM on their PC:
 * they're the game's, so none is committed (data-licensing.md). The HUD draws a counter's icon
 * with the sprite slotQueueGetSpriteAsset picks (src/global/FCCD0_slot_queue.c in
 * Unstripped/decomp_dk64, CC0); each sprite (124780_effect_sprite_data.c) lists its frames as
 * asset ids, loaded from table 7, or table 0x19 when its altCategory is set
 * (effectLoadFrameAssets, 119370_effect_grid.c). Every one is one RGBA16 cell. A sprite spins or
 * wobbles through its frames: the frame taken is the one with the most opaque pixels in the US
 * ROM (the coin face-on, not edge-on). Only ids and sizes are taken, no code.
 */
const TEXTURES = 7;
/* table 0x19's pictures are stored gzipped; table 7's are stored as they are */
const GZIPPED_TEXTURES = 0x19;

interface Sprite {
    table: typeof TEXTURES | typeof GZIPPED_TEXTURES;
    asset: number;
    width: number;
    height: number;
}

/** icon id → the HUD sprite's frame (the decomp's sprite name in comments) */
export const DK64_ICONS = {
    film: { table: TEXTURES, asset: 433, width: 48, height: 42 } /* gEffectSpriteFilm, frame 2 */,
    orange: { table: TEXTURES, asset: 309, width: 32, height: 32 } /* gEffectSpriteOrange, frame 1 */,
    crystal_coconut: { table: TEXTURES, asset: 378, width: 40, height: 51 } /* gEffectSpriteCrystal, frame 3 */,
    golden_banana: { table: GZIPPED_TEXTURES, asset: 5478, width: 44, height: 44 } /* gEffectSpriteGoldenBanana, frame 10 */,
    /* the coin counter's sprite follows the kong; DK's yellow stands for them all */
    banana_coin: { table: TEXTURES, asset: 228, width: 48, height: 42 } /* gEffectSpriteCoinYellow, frame 4 */,
    melon: { table: GZIPPED_TEXTURES, asset: 5201, width: 32, height: 32 } /* gEffectSpriteMelonWobble, frame 6 */,
} as const satisfies Record<string, Sprite>;

/** an icon this file builds: the pack names its icons with this type, so a misspelt one won't compile */
export type Dk64IconId = keyof typeof DK64_ICONS;

const RGBA16_BYTES = 2;

export function buildHudIcons(rom: Uint8Array, segment: AssetSegment): AssetOutput[] {
    const read = assetReader(rom, segment);
    return Object.entries(DK64_ICONS).map(([id, s]): AssetOutput => {
        const size = s.width * s.height * RGBA16_BYTES;
        const stored = read(s.table, s.asset);
        if (!stored) throw new Error(`the ${id} picture (asset ${s.asset} in table ${s.table}) is empty`);
        const what = `the ${id} picture`;
        const pixels = s.table === GZIPPED_TEXTURES ? gunzipAsset(stored, size, what) : stored;
        if (pixels.length !== size) throw new Error(`${what} is ${pixels.length} bytes, not ${size}`);
        return iconOutput(id, rgba16ToRgba(pixels), s.width, s.height);
    });
}

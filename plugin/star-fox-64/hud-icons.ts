/*! Derived from sonicdcer/sf64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { AssetOutput } from '@gameslate/sdk';
import { ci4ToRgba, iconOutput, rgba16ToRgba } from '../n64-texture.js';
import type { Rom } from '../rom.js';
import { type AssetFile, readAssetFile } from './level.js';

/*
 * Star Fox 64's HUD pictures as the app's icons, decoded from the player's ROM on their PC: they're
 * the game's, so none is committed (data-licensing.md). Each is one the HUD draws
 * (src/engine/fox_hud.c, commit 65eacdc): the bomb (aVsBombIconTex, the bomb counter's), the
 * Arwing life icon (sLivesCounterTexs), the gold ring (HUD_GoldRings_Draw's first frame) and the
 * team's radio portraits (portraitTex). Offsets are the decomp's asset yamls'
 * (assets/yaml/us/rev1: ast_common.yaml, segment 1; ast_arwing.yaml, segment 3) within each
 * file as the game loads it. A CI4 picture's palette is the 16 colours the RDP loads
 * (Lib_TextureRect_CI4's gDPLoadTLUT_pal16), whatever part of them the yaml lists.
 */
interface HudTexture {
    file: AssetFile;
    offset: number;
    side: number;
    format: 'ci4' | 'rgba16';
    tlut?: number;
}

const SEGMENT_OFFSET = 0xffffff;
const CI4_PALETTE_BYTES = 32;

export const HUD_TEXTURES = {
    bomb: { file: 'ast_common', offset: 0x10116b0, side: 16, format: 'ci4', tlut: 0x1011730 } /* aVsBombIconTex */,
    gold_ring: { file: 'ast_common', offset: 0x101c238, side: 16, format: 'ci4', tlut: 0x101c2b8 } /* aGoldRingFrame1Tex */,
    arwing: { file: 'ast_arwing', offset: 0x3000000, side: 16, format: 'ci4', tlut: 0x3000080 } /* aAwArwingLifeIconTex */,
    fox: { file: 'ast_common', offset: 0x10050e0, side: 44, format: 'rgba16' } /* aFoxPortrait1Tex */,
    falco: { file: 'ast_common', offset: 0x10032a0, side: 44, format: 'rgba16' } /* aFalcoPortrait1Tex */,
    peppy: { file: 'ast_common', offset: 0x100bac0, side: 44, format: 'rgba16' } /* aPeppyPortrait1Tex */,
    slippy: { file: 'ast_common', offset: 0x100d900, side: 44, format: 'rgba16' } /* aSlippyPortrait1Tex */,
} as const satisfies Record<string, HudTexture>;
export type HudIcon = keyof typeof HUD_TEXTURES;

function slice(file: Uint8Array, address: number, bytes: number, what: string): Uint8Array {
    const at = address & SEGMENT_OFFSET;
    if (at + bytes > file.length) throw new Error(`${what} at 0x${address.toString(16)} runs past its file (${file.length} bytes)`);
    return file.subarray(at, at + bytes);
}

/** One HUD picture as RGBA, from its file as the game loads it. */
export function textureToRgba(file: Uint8Array, texture: HudTexture, what: string): Uint8Array {
    const pixels = texture.side * texture.side;
    if (texture.format === 'rgba16') return rgba16ToRgba(slice(file, texture.offset, pixels * 2, what));
    if (texture.tlut === undefined) throw new Error(`${what} is CI4 with no palette`);
    return ci4ToRgba(slice(file, texture.offset, pixels / 2, what), slice(file, texture.tlut, CI4_PALETTE_BYTES, `${what}'s palette`));
}

export function buildHudIcons(rom: Rom): AssetOutput[] {
    const files = new Map<AssetFile, Uint8Array>();
    const fileOf = (name: AssetFile) => {
        const known = files.get(name);
        if (known) return known;
        const read = readAssetFile(rom, name);
        files.set(name, read);
        return read;
    };
    return Object.entries(HUD_TEXTURES).map(([id, texture]): AssetOutput => {
        const rgba = textureToRgba(fileOf(texture.file), texture, `the ${id} texture`);
        return iconOutput(id, rgba, texture.side);
    });
}

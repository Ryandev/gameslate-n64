import type { AssetOutput } from '@gameslate/sdk';
import { iconOutput, rgba16ToRgba } from '../n64-texture.js';
import type { Rom } from '../rom.js';

/*
 * F-Zero X's pilot portraits and the race's "1st" marker as the app's icons, decoded from the
 * player's US ROM on their PC: they're the game's, so none is committed (data-licensing.md). All
 * sit in the race HUD's block (segment 4, uncompressed, at 0x1B8550 in the ROM), as RGBA16
 * pictures at the offsets inspectredc/fzerox's assets/yaml/us/rev0/hud_gfx.yaml gives (CC0,
 * commit 4b00f36; the decomp's names in comments). Only positions are taken, no code.
 */
export const HUD_BLOCK = 0x1b8550;

interface Picture {
    offset: number;
    width: number;
    height: number;
    /** pixels cut from each edge: a portrait's 1-pixel light frame (ICONS-13) */
    frame?: number;
}
const PORTRAIT_PX = 32;
/* every portrait has a 1-pixel white (or light grey) frame, which read as a white box round the
 * pilot in the app (the maintainer, 2026-12-12: "cut it off", everywhere the portraits appear) */
const PORTRAIT_FRAME_PX = 1;

/** each pilot's portrait, by the pack's pilot slot id */
const PORTRAITS = {
    pilot_captain_falcon: 0x1aa20 /* aPortraitCaptainFalconTex */,
    pilot_samurai_goroh: 0x1b220 /* aPortraitSamuraiGorohTex */,
    pilot_jody_summer: 0x1ba20 /* aPortraitJodySummerTex */,
    pilot_antonio_guster: 0x1c220 /* aPortraitAntonioGusterTex */,
    pilot_super_arrow: 0x1ca20 /* aPortraitSuperArrowTex */,
    pilot_blood_falcon: 0x1d220 /* aPortraitBloodFalconTex */,
    pilot_beastman: 0x1da20 /* aPortraitBeastmanTex */,
    pilot_billy: 0x1e220 /* aPortraitBillyTex */,
    pilot_black_shadow: 0x1ea20 /* aPortraitBlackShadowTex */,
    pilot_roger_buster: 0x1f220 /* aPortraitRogerBusterTex */,
    pilot_draq: 0x1fa20 /* aPortraitDraqTex */,
    pilot_dr_clash: 0x20220 /* aPortraitDrClashTex */,
    pilot_mr_ead: 0x20a20 /* aPortraitMrEadTex */,
    pilot_gomar_and_shioh: 0x21220 /* aPortraitGomarAndShiohTex */,
    pilot_jack_levin: 0x21a20 /* aPortraitJackLevinTex */,
    pilot_james_mccloud: 0x22220 /* aPortraitJamesMcCloudTex */,
    pilot_silver_neelsen: 0x22a20 /* aPortraitSilverNeelsenTex */,
    pilot_kate_alen: 0x23220 /* aPortraitKateAlenTex */,
    pilot_michael_chain: 0x23a20 /* aPortraitMichaelChainTex */,
    pilot_octoman: 0x24220 /* aPortraitOctomanTex */,
    pilot_pico: 0x24a20 /* aPortraitPicoTex */,
    pilot_leon: 0x25220 /* aPortraitLeonTex */,
    pilot_bio_rex: 0x25a20 /* aPortraitBioRexTex */,
    pilot_mighty_gazelle: 0x26220 /* aPortraitMightyGazelleTex */,
    pilot_dr_stewart: 0x26a20 /* aPortraitDrStewartTex */,
    pilot_john_tanaka: 0x27220 /* aPortraitJohnTanakaTex */,
    pilot_baba: 0x27a20 /* aPortraitBabaTex */,
    pilot_mrs_arrow: 0x28220 /* aPortraitMrsArrowTex */,
    pilot_zoda: 0x28a20 /* aPortraitZodaTex */,
    pilot_the_skull: 0x29220 /* aPortraitTheSkullTex */,
} as const satisfies Record<string, number>;

/** icon id (the pack's pilot slots, and the "1st" marker) → its picture */
export const FZX_ICONS: Record<string, Picture> = {
    ...Object.fromEntries(
        Object.entries(PORTRAITS).map(([id, offset]) => [
            id,
            { offset, width: PORTRAIT_PX, height: PORTRAIT_PX, frame: PORTRAIT_FRAME_PX },
        ]),
    ),
    place_first: { offset: 0x8, width: 24, height: 30 } /* aFirstPlaceMarker1PTex */,
};

const RGBA16_BYTES = 2;
const RGBA_BYTES = 4;

/** The picture without `frame` pixels round its edge. */
export function cropFrame(rgba: Uint8Array, width: number, height: number, frame: number): Uint8Array {
    const inner = width - 2 * frame;
    const out = new Uint8Array(inner * (height - 2 * frame) * RGBA_BYTES);
    for (let y = frame; y < height - frame; y++) {
        const from = (y * width + frame) * RGBA_BYTES;
        out.set(rgba.subarray(from, from + inner * RGBA_BYTES), (y - frame) * inner * RGBA_BYTES);
    }
    return out;
}

export function buildHudIcons(rom: Rom): AssetOutput[] {
    return Object.entries(FZX_ICONS).map(([id, p]): AssetOutput => {
        const start = HUD_BLOCK + p.offset;
        const end = start + p.width * p.height * RGBA16_BYTES;
        if (end > rom.bytes.length) throw new Error(`the ${id} picture runs past the ROM`);
        const rgba = rgba16ToRgba(rom.bytes.subarray(start, end));
        const frame = p.frame ?? 0;
        return iconOutput(id, cropFrame(rgba, p.width, p.height, frame), p.width - 2 * frame, p.height - 2 * frame);
    });
}

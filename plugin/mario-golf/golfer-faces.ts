/*! Derived from monde-lointain/mariogolf64 (MIT, Copyright (c) 2023 monde-lointain); see THIRD_PARTY_NOTICES.md */
import type { AssetOutput } from '@gameslate/sdk';
import { ci8ToRgba, iconOutput } from '../n64-texture.js';
import type { Rom } from '../rom.js';
import { GOLFERS } from './data.js';
import { readAsset } from './hole.js';

/*
 * The golfers' faces as the app's icons, decoded from the player's US ROM on their PC: they're the
 * game's, so none is committed (data-licensing.md). These are the faces the round's HUD shows
 * (LoadPlayerFace, src/round/round_hud.c): golfer i's image is the encoded asset
 * g_CharacterFirstFaceAssets[i] + CHARACTER_FACE_IMAGE_OFFSET, 32 × 24 CI8 texels with no header,
 * and its colours are the raw 256-colour RGBA16 palette file g_CharacterFirstPaletteFiles[i] (the
 * first of the C-button palettes). Both tables are in CharacterIndex order, as GOLFERS is. An encoded
 * asset is a header word (its method in the high byte, its decoded size below) and then runs
 * (DecodeByteRuns and DecodeHalfwordRuns, src/system/asset.c).
 */
const FACE_WIDTH = 32;
const FACE_HEIGHT = 24;
const PALETTE_BYTES = 256 * 2;
const ENCODING_BYTE_RUNS = 1;
const DECODED_SIZE_MASK = 0xffffff;
/** include/characters/character.h */
export const CHARACTER_FACE_IMAGE_OFFSET = 9;

/** g_CharacterFirstFaceAssets and g_CharacterFirstPaletteFiles (src/round/round_hud.c), by CharacterIndex */
export const FIRST_FACE_ASSETS = [0x7bc, 0x74c, 0x7a0, 0x73e, 0x784, 0x7ae, 0x7ca, 0x7d8, 0x768, 0x792, 0x7e6, 0x75a, 0x776, 0x984, 0x7f4, 0x802, 0x810, 0x81e] as const;
export const FIRST_PALETTE_FILES = [0x7b8, 0x748, 0x79c, 0x73a, 0x780, 0x7aa, 0x7c6, 0x7d4, 0x764, 0x78e, 0x7e2, 0x756, 0x772, 0x980, 0x7f0, 0x7fe, 0x80c, 0x81a] as const;

/** An encoded asset's bytes as ReadEncodedAsset decodes them. */
export function decodeAsset(encoded: Uint8Array): Uint8Array {
    const view = new DataView(encoded.buffer, encoded.byteOffset, encoded.byteLength);
    if (encoded.length < 4) throw new Error('an encoded asset has no header');
    const header = view.getUint32(0);
    /* as ReadEncodedAsset (src/system/asset.c): byte runs for that method, halfword runs for every other */
    const unit = header >>> 24 === ENCODING_BYTE_RUNS ? 1 : 2;
    const out = new Uint8Array(header & DECODED_SIZE_MASK);
    let at = 4;
    let o = 0;
    const take = (n: number) => {
        if (at + n > encoded.length) throw new Error('an encoded asset runs past its end');
        const bytes = encoded.subarray(at, at + n);
        at += n;
        return bytes;
    };
    const put = (bytes: Uint8Array) => {
        if (o + bytes.length > out.length) throw new Error(`an encoded asset decodes past its ${out.length} bytes`);
        out.set(bytes, o);
        o += bytes.length;
    };
    for (;;) {
        const run = view.getInt8(take(1).byteOffset - encoded.byteOffset);
        if (run === 0) break;
        if (run > 0) {
            const value = take(unit);
            for (let i = 0; i < run; i++) put(value);
        } else put(take(-run * unit));
    }
    if (o !== out.length) throw new Error(`an encoded asset decodes to ${o} bytes, not the ${out.length} its header says`);
    return out;
}

/** The golfers' faces, each as the icon `golfer_<id>` the pack's golfer slots name. */
export function buildGolferFaces(rom: Rom): AssetOutput[] {
    return GOLFERS.map((g, i) => {
        const face = FIRST_FACE_ASSETS[i];
        const paletteFile = FIRST_PALETTE_FILES[i];
        if (face === undefined || paletteFile === undefined)
            throw new Error(`the face tables list ${FIRST_FACE_ASSETS.length} faces for ${GOLFERS.length} golfers`);
        const texels = decodeAsset(readAsset(rom, face + CHARACTER_FACE_IMAGE_OFFSET));
        const palette = readAsset(rom, paletteFile);
        if (texels.length !== FACE_WIDTH * FACE_HEIGHT) throw new Error(`${g.name}'s face is ${texels.length} bytes, not ${FACE_WIDTH} × ${FACE_HEIGHT}`);
        if (palette.length !== PALETTE_BYTES) throw new Error(`${g.name}'s palette is ${palette.length} bytes, not ${PALETTE_BYTES}`);
        return iconOutput(`golfer_${g.id}`, ci8ToRgba(texels, palette), FACE_WIDTH, FACE_HEIGHT);
    });
}

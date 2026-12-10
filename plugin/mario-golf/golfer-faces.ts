/*! Derived from monde-lointain/mariogolf64 (MIT, Copyright (c) 2023 monde-lointain); see THIRD_PARTY_NOTICES.md */
import type { AssetOutput } from '@gameslate/sdk';
import { ci8ToRgba, iconOutput } from '../n64-texture.js';
import type { Rom } from '../rom.js';
import { readAsset } from './hole.js';

/*
 * The golfers' faces as the app's icons, decoded from the player's US ROM on their PC: they're the
 * game's, so none is committed (data-licensing.md). The game keeps them in one encoded image, asset
 * 0x8E9 (ASSET_CHARACTER_FACE_STRIP, src/menus/best_times.c), each face 32 × 24 and one above another,
 * in the order of CharacterChoice (include/characters/character.h). An encoded asset is a header
 * word (its method in the high byte, its decoded size below) and then runs (DecodeByteRuns and
 * DecodeHalfwordRuns, src/system/asset.c); the decoded image is an 8-byte header holding its width
 * and height, a 256-colour RGBA16 palette, then CI8 texels.
 */
export const FACE_STRIP_ASSET = 0x8e9;
const FACE_WIDTH = 32;
const FACE_HEIGHT = 24;
const FACE_COUNT = 18;
const IMAGE_HEADER_BYTES = 8;
const PALETTE_BYTES = 256 * 2;
const ENCODING_BYTE_RUNS = 1;
const DECODED_SIZE_MASK = 0xffffff;

/**
 * Each golfer's face in the strip, by the pack's golfer id. Metal Mario has none of his own: the
 * strip's slot for him (13) holds Bowser's face again (2 of its 768 texels differ, two near-identical
 * greens), so his slot keeps its name.
 */
export const FACE_INDEX: Readonly<Record<string, number>> = {
    plum: 0,
    charlie: 1,
    peach: 2,
    'baby-mario': 3,
    luigi: 4,
    yoshi: 5,
    sonny: 6,
    wario: 7,
    harry: 8,
    mario: 9,
    maple: 10,
    'donkey-kong': 11,
    bowser: 12,
    kid: 14,
    sherry: 15,
    azalea: 16,
    joe: 17,
};
export const METAL_MARIO_SLOT = 13;

/** An encoded asset's bytes as ReadEncodedAsset decodes them. */
export function decodeAsset(encoded: Uint8Array): Uint8Array {
    const view = new DataView(encoded.buffer, encoded.byteOffset, encoded.byteLength);
    if (encoded.length < 4) throw new Error('an encoded asset has no header');
    const header = view.getUint32(0);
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
    const image = decodeAsset(readAsset(rom, FACE_STRIP_ASSET));
    const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
    const [width, height] = [view.getUint16(2), view.getUint16(4)];
    if (width !== FACE_WIDTH || height !== FACE_HEIGHT * FACE_COUNT)
        throw new Error(`the face strip is ${width} × ${height}, not ${FACE_WIDTH} × ${FACE_HEIGHT * FACE_COUNT}`);
    const palette = image.subarray(IMAGE_HEADER_BYTES, IMAGE_HEADER_BYTES + PALETTE_BYTES);
    const texels = IMAGE_HEADER_BYTES + PALETTE_BYTES;
    const faceBytes = FACE_WIDTH * FACE_HEIGHT;
    return Object.entries(FACE_INDEX).map(([golfer, k]) =>
        iconOutput(`golfer_${golfer}`, ci8ToRgba(image.subarray(texels + k * faceBytes, texels + (k + 1) * faceBytes), palette), FACE_WIDTH, FACE_HEIGHT),
    );
}

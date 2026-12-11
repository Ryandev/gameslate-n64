/*! Derived from monde-lointain/mariogolf64 (MIT, Copyright (c) 2023 monde-lointain); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { decodeLz } from './lz.js';
import type { Rom } from '../rom.js';

/*
 * A hole's files from the player's ROM, the way BuildHole (src/course/hole_builder.c in the
 * mariogolf64 decomp) loads them. Each hole is seven assets in a row of the asset archive
 * (HOLE_ASSET_IDS), named by the hole builder's table f_HoleAssetIds[course record][hole]. That table
 * sits in the hole builder's overlay (ovl_02), which the ROM holds unpacked, so it is read from the
 * ROM at its RAM address less the overlay's RAM start plus its ROM start. Those two and the archive's
 * start are linker-script symbols the address generator's map reader skips: they are taken from
 * build/mariogolf64.map (built matching on 2026-12-05) and checked by what is read through them.
 */

/** `.ovl_02 0x8024d800 0x7b20 load address 0x00128580` (build/mariogolf64.map) */
const HOLE_BUILDER_VRAM = 0x8024d800;
const HOLE_BUILDER_ROM = 0x128580;
/** asset_archive_ROM_START and _END (= g_AssetArchiveRomStart; assets.txt `0x0E473F0 0x151CD40 assets/asset_archive.bin`) */
const ARCHIVE_ROM_START = 0xe473f0;
const ARCHIVE_ROM_END = 0x151cd40;
/** AssetTableEntry: s32 size, u32 offset from the archive's start (src/system/asset.c) */
const ARCHIVE_ENTRY_BYTES = 8;
/** HoleAssetIds (hole_builder.c): u16 vertices, midpoints, trees, setup, points, triangles, attributes */
const HOLE_ASSET_KINDS = 7;
const POINTS_ASSET = 4;
const TRIANGLES_ASSET = 5;
const ATTRIBUTES_ASSET = 6;
/** ReadHoleTriangles: a u8 count, then per triangle an s8 kind and three corners of three s16 */
const TRIANGLE_RECORD_BYTES = 1 + 3 * 3 * 2;
/*
 * Kind 0xFF read as an s8. The file's unused records are all 0xFF (every corner -1 too) and are
 * skipped. One record with real corners has it (Mario's Star 17th): DrawHoleTriangles draws no such
 * kind, but FindHoleTriangleHit skips only rings and shaded triangles, so the game counts it as water.
 */
export const UNDRAWN_KIND = -1;
/** a CoursePoint is three s32 */
const POINT_BYTES = 12;
/** HolePoints.teePositions[PLAYED_TEE] is the tee the round starts from (ChooseHoleConditions) */
const PLAYED_TEE = 0;
/** course units to a world unit (course_space.h WORLD_TO_COURSE_SCALE): triangles are in world units */
export const COURSE_PER_WORLD = C.WORLD_TO_COURSE_SCALE;
/** ShrinkMiniGolfHolePoints and ShrinkMiniGolfHole (src/course/hole_loader.c): MINI_GOLF_SHRINK_X/Y/Z */
const MINI_GOLF_SHRINK: Vec3 = [4, 4, 8];

export type Vec3 = [number, number, number];

export interface HoleTriangle {
    /** enum HoleTriangleKind, or UNDRAWN_KIND */
    kind: number;
    /** course units, as the game holds them once the hole is loaded */
    corners: [Vec3, Vec3, Vec3];
}

/** One hole, in the coordinates a round uses (mini-golf holes shrunk, as the loader does). */
export interface Hole {
    /** the terrain code of each map texel, CODE_GRID_COLUMN_COUNT a row, row by row */
    codes: Uint8Array;
    triangles: HoleTriangle[];
    tee: Vec3;
    /** the cup positions the hole has, in course units (a round plays one of them) */
    cups: Vec3[];
}

export const TERRAIN_CODES: ReadonlySet<number> = new Set([
    C.TERRAIN_CODE_FAIRWAY,
    C.TERRAIN_CODE_ROUGH,
    C.TERRAIN_CODE_BUNKER,
    C.TERRAIN_CODE_NO_DROP_GROUND,
    C.TERRAIN_CODE_CART_WAY,
    C.TERRAIN_CODE_DEEP_ROUGH,
    C.TERRAIN_CODE_GREEN,
    C.TERRAIN_CODE_OUT_OF_BOUNDS,
    C.TERRAIN_CODE_TEE_GROUND,
    C.TERRAIN_CODE_ROCK,
    C.TERRAIN_CODE_GREEN_EDGE,
    C.TERRAIN_CODE_SEMI_ROUGH,
    C.TERRAIN_CODE_BARE_GROUND,
    C.TERRAIN_CODE_WASTE_AREA,
]);
const TRIANGLE_KINDS: ReadonlySet<number> = new Set([
    UNDRAWN_KIND,
    C.HOLE_TRIANGLE_KIND_FLAT,
    C.HOLE_TRIANGLE_KIND_RING,
    C.HOLE_TRIANGLE_KIND_UPRIGHT,
    C.HOLE_TRIANGLE_KIND_SHADED,
]);

/** The ROM offset of f_HoleAssetIds[record][hole]. */
export function holeAssetIdsOffset(record: number, hole: number): number {
    if (record < 0 || record >= C.COURSE_RECORD_COUNT || hole < 0 || hole >= C.COURSE_HOLE_COUNT)
        throw new Error(`Mario Golf has no hole ${hole + 1} in course record ${record}`);
    return S.f_HoleAssetIds - HOLE_BUILDER_VRAM + HOLE_BUILDER_ROM + (record * C.COURSE_HOLE_COUNT + hole) * HOLE_ASSET_KINDS * 2;
}

/* the hole's first asset id; HOLE_ASSET_IDS makes the seven consecutive, which checks the table's place */
function holeFirstAsset(rom: Rom, record: number, hole: number): number {
    const at = holeAssetIdsOffset(record, hole);
    const ids = Array.from({ length: HOLE_ASSET_KINDS }, (_, i) => rom.view.getUint16(at + 2 * i));
    const [first] = ids;
    if (first === undefined || ids.some((id, i) => id !== first + i))
        throw new Error(`Mario Golf's hole table at 0x${at.toString(16)} holds ${ids.join(', ')}, not seven assets in a row`);
    return first;
}

/** An asset's bytes, as ReadAssetFileBounds finds them. */
export function readAsset(rom: Rom, id: number): Uint8Array {
    const entry = ARCHIVE_ROM_START + id * ARCHIVE_ENTRY_BYTES;
    const size = rom.view.getInt32(entry);
    const start = ARCHIVE_ROM_START + rom.view.getUint32(entry + 4);
    if (size <= 0 || start + size > ARCHIVE_ROM_END) throw new Error(`Mario Golf's asset ${id} (${size} bytes at 0x${start.toString(16)}) is outside its archive`);
    return rom.bytes.subarray(start, start + size);
}

/* the loader's float multiply of an s16 or s32, stored back truncated */
const shrink = (v: Vec3, mini: boolean): Vec3 => (mini ? [Math.trunc(v[0] / MINI_GOLF_SHRINK[0]), Math.trunc(v[1] / MINI_GOLF_SHRINK[1]), Math.trunc(v[2] / MINI_GOLF_SHRINK[2])] : v);

function readTerrainCodes(file: Uint8Array): Uint8Array {
    const codes = decodeLz(file);
    const size = C.CODE_GRID_COLUMN_COUNT * C.CODE_GRID_ROW_COUNT;
    if (codes.length !== size) throw new Error(`Mario Golf's terrain codes unpack to ${codes.length} bytes, not ${size}`);
    const unknown = codes.find(code => !TERRAIN_CODES.has(code));
    if (unknown !== undefined) throw new Error(`Mario Golf's terrain codes hold ${unknown}, which isn't a TerrainCode`);
    return codes;
}

function readTriangles(file: Uint8Array, mini: boolean): HoleTriangle[] {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const count = view.getUint8(0);
    if (count >= C.HOLE_TRIANGLE_COUNT || 1 + count * TRIANGLE_RECORD_BYTES > file.byteLength)
        throw new Error(`Mario Golf's triangle file (${file.byteLength} bytes) counts ${count} triangles`);
    const out: HoleTriangle[] = [];
    for (let i = 0; i < count; i++) {
        const at = 1 + i * TRIANGLE_RECORD_BYTES;
        const kind = view.getInt8(at);
        const value = (c: number, axis: number) => view.getInt16(at + 1 + 2 * (3 * c + axis));
        if (kind === UNDRAWN_KIND && [0, 1, 2].every(c => [0, 1, 2].every(axis => value(c, axis) === -1))) continue;
        if (!TRIANGLE_KINDS.has(kind)) throw new Error(`Mario Golf's triangle ${i} has kind ${kind}`);
        /* a shaded wall's heights also move in mini golf; the map only reads x and z */
        const corner = (c: number): Vec3 => {
            const [x, y, z] = shrink([value(c, 0), value(c, 1), value(c, 2)], mini);
            return [x * COURSE_PER_WORLD, y * COURSE_PER_WORLD, z * COURSE_PER_WORLD];
        };
        out.push({ kind, corners: [corner(0), corner(1), corner(2)] });
    }
    return out;
}

/** A hole's points file: the tee it plays from and its set cup positions, in slot order. */
export function readHolePoints(file: Uint8Array, mini: boolean): Pick<Hole, 'tee' | 'cups'> {
    if (file.byteLength !== SIZES.HolePoints) throw new Error(`Mario Golf's hole points are ${file.byteLength} bytes, not ${SIZES.HolePoints}`);
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    const point = (at: number): Vec3 => shrink([view.getInt32(at), view.getInt32(at + 4), view.getInt32(at + 8)], mini);
    const slots = Array.from({ length: C.CUP_POSITION_COUNT }, (_, i) => point(O['HolePoints.cupPositions'] + i * POINT_BYTES));
    /* "zero where a hole has fewer"; the loader tests a point's x and z (AreCupAndTeeSet) */
    const isSet = (p: Vec3) => p[0] !== 0 && p[2] !== 0;
    const cups = slots.filter(isSet);
    /* the pins number the set cups, and the live cup is a slot (g_HoleSetup.nextCupIndex): a gap would shift them apart */
    if (slots.some((p, i) => isSet(p) && i >= cups.length)) throw new Error(`Mario Golf's hole sets cup slots ${slots.map(p => (isSet(p) ? 1 : 0)).join('')}, with a gap before a set one`);
    const tee = point(O['HolePoints.teePositions'] + PLAYED_TEE * POINT_BYTES);
    if (cups.length === 0 || tee[0] === 0 || tee[2] === 0) throw new Error("Mario Golf's hole has no cup or no tee");
    return { tee, cups };
}

/** A course record's hole, read from the ROM; `mini` shrinks it as a mini-golf round does. */
export function readHole(rom: Rom, record: number, hole: number, mini: boolean): Hole {
    const first = holeFirstAsset(rom, record, hole);
    return {
        codes: readTerrainCodes(readAsset(rom, first + ATTRIBUTES_ASSET)),
        triangles: readTriangles(readAsset(rom, first + TRIANGLES_ASSET), mini),
        ...readHolePoints(readAsset(rom, first + POINTS_ASSET), mini),
    };
}

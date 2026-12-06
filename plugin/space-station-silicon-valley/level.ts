/*! Derived from mkst/sssv (CC0 1.0, Mark Street and contributors); see THIRD_PARTY_NOTICES.md */
import { OFFSETS as O, SIZES } from './decomp.js';
import { rncPackedLength, rncUnpack } from './rnc.js';

/*
 * A level's terrain grid, read from the ROM the way the game loads it (the mkst/sssv decomp,
 * commit d2690ef): `load_level_data` takes the level's ROM range from the `levelData` table in
 * overlay2's .data, unpacks the RNC file, and `load_level_data_sections` walks its sections (a type
 * byte, then an embedded RNC file; type 3 ends the stream). Section 9 is the terrain map that
 * `func_8029ACC8` copies into `D_803C0740[i + 4][j + 8]` (65 x 97 points of 8 bytes, x-major), the
 * grid `sample_ground_height_at_xz` reads at (x >> 6, z >> 6).
 */

/*
 * levelData: overlay2 is stored unpacked from ROM 0x6A6500 at vram 0x80294E50 (sssv.us.yaml), and
 * the table sits in overlay2_72C680.c's .data at ROM 0x7B72A8: 36 (start, end) pairs, one per
 * level id 1..36 (levels.h: SMASHING_START .. DMA_INTRO).
 */
export const LEVEL_TABLE_ROM = 0x7b72a8;
export const LEVEL_TABLE_ENTRIES = 36;
const TERMINATOR = 3;
export const TERRAIN_SECTION = 9;
/* `.cob`, the static objects `load_level_data_sections` spawns in order (its case 0) */
export const PLACEMENT_SECTION = 0;
/* a DataSection: an s16 count, then the records */
const SECTION_HEADER_BYTES = 2;
export const POINTS_X = 65;
export const POINTS_Z = 97;
export const POINT_BYTES = 8;
/* the copy's offsets into D_803C0740, in grid points */
export const GRID_X0 = 4;
export const GRID_Z0 = 8;
export const CELL_UNITS = 64;
/* heights are stored in 8-unit steps (`unk0 << 0x13` in 16.16) */
export const HEIGHT_UNITS = 8;
/* water is doubled on load (`unk6 *= 2`) and then read as `unk6 << 2` */
export const WATER_UNITS = 8;

/** One terrain point (struct063): only the fields the map draws. */
export interface TerrainPoint {
    /** unk0: the ground's height, in 8-unit steps */
    floor: number;
    /** unk1: a raised surface's height (bridge, building), used where `structure` is non-zero */
    upper: number;
    /** unk3: the raised surface's material, 0 for none */
    structure: number;
    /** unk4 bit 0: the cell splits along the other diagonal */
    flip: boolean;
    /** unk5: edge flags; the high nibble raises a wall on the cell's west, east, south, north edge */
    edges: number;
    /** unk6: the water's height, in the stored (undoubled) steps */
    water: number;
}

export interface Terrain {
    /** POINTS_X x POINTS_Z, x-major */
    points: TerrainPoint[];
}

/** The ROM range of a level id (1..36), checked against the table's shape. */
export function levelRange(rom: Uint8Array, level: number): { start: number; end: number } {
    if (!Number.isInteger(level) || level < 1 || level > LEVEL_TABLE_ENTRIES) throw new Error(`no level ${level} in the level table`);
    const view = new DataView(rom.buffer, rom.byteOffset, rom.byteLength);
    const entry = LEVEL_TABLE_ROM + (level - 1) * 8;
    if (entry + 8 > rom.length) throw new Error('the ROM is too short for the level table');
    const start = view.getUint32(entry);
    const end = view.getUint32(entry + 4);
    if (!(start < end && end <= rom.length)) throw new Error(`level ${level}'s range 0x${start.toString(16)}..0x${end.toString(16)} isn't in the ROM`);
    if (level > 1 && view.getUint32(entry - 4) !== start) throw new Error(`level ${level} doesn't start where level ${level - 1} ends`);
    return { start, end };
}

/** Every section of an unpacked level file, by type. */
export function levelSections(file: Uint8Array): Map<number, Uint8Array> {
    const data = rncUnpack(file);
    const sections = new Map<number, Uint8Array>();
    let at = 0;
    while (at < data.length) {
        const type = data[at++];
        if (type === undefined || type === TERMINATOR) return sections;
        if (sections.has(type)) throw new Error(`level file has two type-${type} sections`);
        const length = rncPackedLength(data, at);
        sections.set(type, rncUnpack(data.subarray(at, at + length)));
        at += length;
    }
    throw new Error('level file ends without its terminator');
}

/** Section 9's bytes as terrain points. */
export function parseTerrain(bytes: Uint8Array): Terrain {
    if (bytes.length !== POINTS_X * POINTS_Z * POINT_BYTES)
        throw new Error(`terrain section is ${bytes.length} bytes, not ${POINTS_X * POINTS_Z * POINT_BYTES}`);
    const points: TerrainPoint[] = [];
    for (let at = 0; at < bytes.length; at += POINT_BYTES) {
        const b = (i: number) => bytes[at + i] ?? 0;
        points.push({ floor: b(0), upper: b(1), structure: b(3), flip: (b(4) & 1) === 1, edges: b(5), water: b(6) });
    }
    return { points };
}

/** One static object a level places (struct090), with its index in the section. */
export interface Placement {
    /** its place in the section: the n-th object spawned, so the game's object slot MAX_OBJECTS - n */
    index: number;
    /** the object id (objects.h) */
    id: number;
    /** world units: x and z across the ground, y up */
    x: number;
    z: number;
    y: number;
}

/** Section 0's records, in the order the game spawns them. */
export function parsePlacements(bytes: Uint8Array): Placement[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < SECTION_HEADER_BYTES) throw new Error('the placement section has no count');
    const count = view.getInt16(0);
    const size = SECTION_HEADER_BYTES + count * SIZES.struct090;
    if (count < 0 || bytes.length !== size) throw new Error(`the placement section is ${bytes.length} bytes for ${count} objects, not ${size}`);
    return Array.from({ length: count }, (_, index) => {
        const at = SECTION_HEADER_BYTES + index * SIZES.struct090;
        return {
            index,
            id: view.getUint16(at + O['struct090.id']),
            x: view.getInt16(at + O['struct090.x']),
            z: view.getInt16(at + O['struct090.z']),
            y: view.getInt16(at + O['struct090.y']),
        };
    });
}

/** What the map is built from: a level's terrain and its placed objects. */
export interface Level {
    terrain: Terrain;
    placements: Placement[];
}

function levelSection(sections: ReadonlyMap<number, Uint8Array>, level: number, type: number, what: string): Uint8Array {
    const bytes = sections.get(type);
    if (!bytes) throw new Error(`level ${level} has no ${what} section`);
    return bytes;
}

const sectionsOf = (rom: Uint8Array, level: number) => {
    const { start, end } = levelRange(rom, level);
    return levelSections(rom.subarray(start, end));
};

/** A level's terrain and placements, from the ROM (big-endian bytes). Every US level file has both (36 of 36). */
export function readLevel(rom: Uint8Array, level: number): Level {
    const sections = sectionsOf(rom, level);
    return {
        terrain: parseTerrain(levelSection(sections, level, TERRAIN_SECTION, 'terrain')),
        placements: parsePlacements(levelSection(sections, level, PLACEMENT_SECTION, 'placement')),
    };
}

/** A level's terrain, from the ROM (big-endian bytes). */
export const readTerrain = (rom: Uint8Array, level: number): Terrain => parseTerrain(levelSection(sectionsOf(rom, level), level, TERRAIN_SECTION, 'terrain'));

/** The point at file indexes (i, j). */
export function pointAt(t: Terrain, i: number, j: number): TerrainPoint {
    const p = t.points[i * POINTS_Z + j];
    if (!p) throw new Error(`no terrain point (${i}, ${j})`);
    return p;
}

/*
 * The ground's height under a world point, as sample_ground_height_at_xz interpolates it over the
 * cell's two triangles (only inside the loaded 65 x 97 points; the game pads the rest).
 */
export function groundHeight(t: Terrain, x: number, z: number): number {
    const gx = Math.floor(x) >> 6;
    const gz = Math.floor(z) >> 6;
    const i = gx - GRID_X0;
    const j = gz - GRID_Z0;
    if (i < 0 || j < 0 || i >= POINTS_X - 1 || j >= POINTS_Z - 1) throw new Error(`(${x}, ${z}) is outside the level's terrain`);
    const fx = Math.floor(x) & 0x3f;
    const fz = Math.floor(z) & 0x3f;
    const h = (di: number, dj: number) => pointAt(t, i + di, j + dj).floor * HEIGHT_UNITS;
    const [sw, nw, se, ne] = [h(0, 0), h(0, 1), h(1, 0), h(1, 1)];
    if (pointAt(t, i, j).flip)
        return fx < fz ? sw + ((ne - nw) * fx + (nw - sw) * fz) / CELL_UNITS : sw + ((se - sw) * fx + (ne - se) * fz) / CELL_UNITS;
    if (fx + fz < CELL_UNITS) return sw + ((se - sw) * fx + (nw - sw) * fz) / CELL_UNITS;
    return ne + ((nw - ne) * (CELL_UNITS - fx) + (se - ne) * (CELL_UNITS - fz)) / CELL_UNITS;
}

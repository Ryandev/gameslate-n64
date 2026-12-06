/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */

/*
 * An area's collision data, as load_area_terrain reads it (src/engine/surface_load.c, the
 * COL_* macros of include/surface_terrains.h): s16 words, each section headed by its kind.
 *
 * - 0x0040 (TERRAIN_LOAD_VERTICES): a count, then that many (x, y, z).
 * - a surface type (below 0x40, or 0x65 and up): a count, then that many (v1, v2, v3) vertex
 *   indices, plus a force word for the types surface_has_force names.
 * - 0x0041 (TERRAIN_LOAD_CONTINUE) is skipped, as the game skips it (COL_TRI_STOP writes it
 *   after the surfaces, but more may follow).
 * - 0x0043 (TERRAIN_LOAD_OBJECTS): a count, then that many special objects, each a preset id
 *   (the word's low byte), x, y, z and 0 to 3 more words by the preset's type
 *   (spawn_special_objects in src/game/macro_special_objects.c). The types come from the game's
 *   own preset table (special-presets.ts). Types 1, 2 and 4 begin those words with the object's
 *   y rotation; objects.ts spawns them.
 * - 0x0044 (TERRAIN_LOAD_ENVIRONMENT): a count, then that many regions of six words: id, x1, z1,
 *   x2, z2, height, the order find_water_level reads them in (surface_collision.c;
 *   load_environmental_regions' names for them are unused and wrong). The game treats an id
 *   below 50 as water and a multiple of 10 from 50 up as poison gas (find_poison_gas_level);
 *   no query reads the rest (the 51s and 52s of Jolly Roger Bay, Hazy Maze Cave and Shifting Sand
 *   Land), so they are left out.
 * - 0x0042 (TERRAIN_LOAD_END) ends it.
 *
 * The world is y up; a surface faces along (v2 − v1) × (v3 − v2): a floor when the unit normal's
 * y is above 0.01, a ceiling below −0.01, else a wall (surface_load.c's add_surface). A triangle
 * whose normal is shorter than 0.0001 is dropped there, as here.
 */

export type Vec3 = readonly [number, number, number];

export type SurfaceKind = 'floor' | 'wall' | 'ceiling';

export interface Surface {
    type: number;
    kind: SurfaceKind;
    corners: readonly [Vec3, Vec3, Vec3];
}

/** An environment region the game queries: a box from (x1, z1) to (x2, z2) filled up to `y`. */
export interface EnvironmentRegion {
    id: number;
    kind: 'water' | 'gas';
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    y: number;
}

/** A special object as the collision data places it. */
export interface SpecialObject {
    preset: number;
    position: Vec3;
    /** its y rotation word, as the data gives it (0 for the types that have none) */
    rotation: number;
    /** its params word (SPTYPE_PARAMS_AND_YROT's second extra word; 0 for the other types) */
    params: number;
}

export interface AreaCollision {
    surfaces: Surface[];
    /** in the data's order, which is the order the game's queries search */
    regions: EnvironmentRegion[];
    specials: SpecialObject[];
}

/** Each special-object preset's type (SPTYPE_*), by preset id: special-presets.ts. */
export type SpecialPresetTypes = ReadonlyMap<number, number>;

export const LOAD = { VERTICES: 0x40, CONTINUE: 0x41, END: 0x42, OBJECTS: 0x43, ENVIRONMENT: 0x44 } as const;
/* TERRAIN_LOAD_IS_SURFACE_TYPE_LOW / _HIGH */
const SURFACE_TYPE_LOW_END = 0x40;
const SURFACE_TYPE_HIGH_START = 0x65;

/** Whether a section word is a surface type (TERRAIN_LOAD_IS_SURFACE_TYPE_LOW or _HIGH). */
export const isSurfaceType = (word: number) => word >= 0 && (word < SURFACE_TYPE_LOW_END || word >= SURFACE_TYPE_HIGH_START);
/* surface_has_force: SURFACE_0004, FLOWING_WATER, DEEP_MOVING_QUICKSAND,
 * SHALLOW_MOVING_QUICKSAND, MOVING_QUICKSAND, HORIZONTAL_WIND, INSTANT_MOVING_QUICKSAND */
export const HAS_FORCE: ReadonlySet<number> = new Set([0x04, 0x0e, 0x24, 0x25, 0x27, 0x2c, 0x2d]);
/* the words a special object has after its preset id and x, y, z, by SPTYPE_* (0..4). The
 * game's default case reads none for any other type, but the preset table holds none
 * (special-presets.ts refuses a table that does), so another type is refused here too. */
const SPECIAL_EXTRA_WORDS: readonly number[] = [0, 1, 2, 3, 1];
const SPECIAL_PRESET_MASK = 0xff;
/* SPTYPE_YROT_NO_PARAMS, SPTYPE_PARAMS_AND_YROT and SPTYPE_DEF_PARAM_AND_YROT read a y rotation first */
const SPECIAL_ROTATED: ReadonlySet<number> = new Set([1, 2, 4]);
const SPTYPE_PARAMS_AND_YROT = 2;
/* find_water_level: an id below this is water; find_poison_gas_level: from it up, a multiple of
 * GAS_ID_STEP is gas */
const FIRST_NON_WATER_ID = 50;
const GAS_ID_STEP = 10;
const MIN_NORMAL_LENGTH = 0.0001;
const FLOOR_NORMAL_Y = 0.01;
const BYTES_PER_WORD = 2;

/** The kind of surface a triangle is, by its unit normal's y, or null when it has no area. */
export function surfaceKind(t: readonly [Vec3, Vec3, Vec3]): SurfaceKind | null {
    const [[x1, y1, z1], [x2, y2, z2], [x3, y3, z3]] = t;
    const nx = (y2 - y1) * (z3 - z2) - (z2 - z1) * (y3 - y2);
    const ny = (z2 - z1) * (x3 - x2) - (x2 - x1) * (z3 - z2);
    const nz = (x2 - x1) * (y3 - y2) - (y2 - y1) * (x3 - x2);
    const length = Math.hypot(nx, ny, nz);
    if (length < MIN_NORMAL_LENGTH) return null;
    if (ny / length > FLOOR_NORMAL_Y) return 'floor';
    if (ny / length < -FLOOR_NORMAL_Y) return 'ceiling';
    return 'wall';
}

function regionKind(id: number): EnvironmentRegion['kind'] | null {
    if (id < FIRST_NON_WATER_ID) return 'water';
    return id % GAS_ID_STEP === 0 ? 'gas' : null;
}

/** An area's surfaces and environment regions, from its collision data's first word on. */
export function readCollision(bytes: Uint8Array, presets: SpecialPresetTypes): AreaCollision {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    const word = () => {
        if (at + BYTES_PER_WORD > bytes.length) throw new Error('collision data runs past its segment');
        const w = view.getInt16(at);
        at += BYTES_PER_WORD;
        return w;
    };
    let vertices: Vec3[] | null = null;
    const surfaces: Surface[] = [];
    const regions: EnvironmentRegion[] = [];
    const specials: SpecialObject[] = [];
    for (;;) {
        const kind = word();
        if (kind === LOAD.END) break;
        if (kind === LOAD.CONTINUE) continue;
        if (kind === LOAD.OBJECTS) {
            const count = word();
            for (let i = 0; i < count; i++) {
                const preset = word() & SPECIAL_PRESET_MASK;
                const type = presets.get(preset);
                /* the game would search past its table's end for it */
                if (type === undefined) throw new Error(`collision data: special object ${i} has preset 0x${preset.toString(16)}, which the preset table lacks`);
                const extra = SPECIAL_EXTRA_WORDS[type];
                if (extra === undefined) throw new Error(`collision data: special object ${i}'s preset 0x${preset.toString(16)} has type ${type}, not 0..4`);
                const position: Vec3 = [word(), word(), word()];
                const words = Array.from({ length: extra }, word);
                const params = type === SPTYPE_PARAMS_AND_YROT ? (words[1] ?? 0) : 0;
                specials.push({ preset, position, rotation: SPECIAL_ROTATED.has(type) ? (words[0] ?? 0) : 0, params });
            }
            continue;
        }
        if (kind === LOAD.ENVIRONMENT) {
            const count = word();
            for (let i = 0; i < count; i++) {
                const [id, x1, z1, x2, z2, y] = [word(), word(), word(), word(), word(), word()];
                const regionKindOf = regionKind(id);
                if (regionKindOf) regions.push({ id, kind: regionKindOf, x1, z1, x2, z2, y });
            }
            continue;
        }
        if (kind === LOAD.VERTICES) {
            vertices = Array.from({ length: word() }, (): Vec3 => [word(), word(), word()]);
            continue;
        }
        if (!isSurfaceType(kind))
            throw new Error(`collision data: section 0x${kind.toString(16)} at byte ${at - BYTES_PER_WORD} is not a surface type`);
        if (!vertices) throw new Error('collision data: surfaces before any vertices');
        const known = vertices;
        const count = word();
        for (let i = 0; i < count; i++) {
            const corner = () => {
                const index = word();
                const v = known[index];
                if (!v) throw new Error(`collision data: vertex ${index} of ${known.length}`);
                return v;
            };
            const corners: readonly [Vec3, Vec3, Vec3] = [corner(), corner(), corner()];
            if (HAS_FORCE.has(kind)) word();
            const surfaceKindOf = surfaceKind(corners);
            if (surfaceKindOf) surfaces.push({ type: kind, kind: surfaceKindOf, corners });
        }
    }
    return { surfaces, regions, specials };
}

/* find_water_level / find_poison_gas_level: the first region of the kind whose box holds the
 * point, bounds excluded; null where none does */
function levelAt(regions: readonly EnvironmentRegion[], kind: EnvironmentRegion['kind'], x: number, z: number): number | null {
    const r = regions.find(r => r.kind === kind && r.x1 < x && x < r.x2 && r.z1 < z && z < r.z2);
    return r ? r.y : null;
}

/** The water's surface over (x, z), as the game finds it, or null. */
export const waterLevelAt = (regions: readonly EnvironmentRegion[], x: number, z: number) => levelAt(regions, 'water', x, z);

/** The poison gas's top over (x, z), as the game finds it, or null. */
export const gasLevelAt = (regions: readonly EnvironmentRegion[], x: number, z: number) => levelAt(regions, 'gas', x, z);

/* find_floor (surface_collision.c): outside ±LEVEL_BOUNDARY_MAX, or with no floor, the height is
 * FLOOR_LOWER_LIMIT; a floor counts up to 78 above the point; an intangible floor is looked past
 * from 200 below it */
const LEVEL_BOUNDARY_MAX = 0x2000;
const FLOOR_LOWER_LIMIT = -11000;
const FLOOR_BUFFER = 78;
const INTANGIBLE_STEP_DOWN = 200;
const SURFACE_INTANGIBLE = 0x12;
const SURFACE_CAMERA_BOUNDARY = 0x72;

interface FloorPlane {
    surface: Surface;
    nx: number;
    ny: number;
    nz: number;
    offset: number;
}

/* read_surface_data's unit normal and origin offset, in f32 */
function planeOf(surface: Surface): FloorPlane {
    const f = Math.fround;
    const [[x1, y1, z1], [x2, y2, z2], [x3, y3, z3]] = surface.corners;
    const [ax, ay, az] = [(y2 - y1) * (z3 - z2) - (z2 - z1) * (y3 - y2), (z2 - z1) * (x3 - x2) - (x2 - x1) * (z3 - z2), (x2 - x1) * (y3 - y2) - (y2 - y1) * (x3 - x2)];
    const mag = f(1 / f(Math.sqrt(f(f(f(ax * ax) + f(ay * ay)) + f(az * az)))));
    const [nx, ny, nz] = [f(ax * mag), f(ay * mag), f(az * mag)];
    return { surface, nx, ny, nz, offset: f(-f(f(f(nx * x1) + f(ny * y1)) + f(nz * z1))) };
}

/**
 * The floor height the game's find_floor gives at a point, over an area's static surfaces only:
 * the first floor holding (x, z) in the partition's order (by its first vertex's height, highest
 * first, then load order; not the highest floor) that is no more than 78 above y. Floors of
 * objects (dynamic surfaces) aren't searched.
 */
export function staticFloorFinder(surfaces: readonly Surface[]): (x: number, y: number, z: number) => number {
    const floors = surfaces
        .filter(s => s.kind === 'floor' && s.type !== SURFACE_CAMERA_BOUNDARY)
        .map(planeOf)
        .sort((a, b) => b.surface.corners[0][1] - a.surface.corners[0][1]);
    const s16 = (n: number) => (Math.trunc(n) << 16) >> 16;
    const search = (x: number, y: number, z: number) => {
        for (const p of floors) {
            const [[x1, , z1], [x2, , z2], [x3, , z3]] = p.surface.corners;
            if ((z1 - z) * (x2 - x1) - (x1 - x) * (z2 - z1) < 0) continue;
            if ((z2 - z) * (x3 - x2) - (x2 - x) * (z3 - z2) < 0) continue;
            if ((z3 - z) * (x1 - x3) - (x3 - x) * (z1 - z3) < 0) continue;
            if (p.ny === 0) continue;
            const height = Math.fround(-Math.fround(Math.fround(Math.fround(x * p.nx) + Math.fround(p.nz * z)) + p.offset) / p.ny);
            if (y - (height - FLOOR_BUFFER) < 0) continue;
            return p.surface.type === SURFACE_INTANGIBLE ? { height, intangible: true } : { height, intangible: false };
        }
        return null;
    };
    return (xPos, yPos, zPos) => {
        /* find_floor truncates the point to TerrainData (s16) */
        const [x, y, z] = [s16(xPos), s16(yPos), s16(zPos)];
        if (Math.abs(x) >= LEVEL_BOUNDARY_MAX || Math.abs(z) >= LEVEL_BOUNDARY_MAX) return FLOOR_LOWER_LIMIT;
        const found = search(x, y, z);
        if (!found) return FLOOR_LOWER_LIMIT;
        if (!found.intangible) return found.height;
        return search(x, Math.trunc(found.height - INTANGIBLE_STEP_DOWN), z)?.height ?? found.height;
    };
}

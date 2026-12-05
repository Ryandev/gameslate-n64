/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */

/*
 * An area's collision data, as load_area_terrain reads it (src/engine/surface_load.c, the
 * COL_* macros of include/surface_terrains.h): s16 words, each section headed by its kind.
 *
 * - 0x0040 (TERRAIN_LOAD_VERTICES): a count, then that many (x, y, z).
 * - a surface type (below 0x40, or 0x65 and up): a count, then that many (v1, v2, v3) vertex
 *   indices, plus a force word for the types surface_has_force names.
 * - 0x0041 (TERRAIN_LOAD_CONTINUE) is skipped, as the game skips it (COL_TRI_STOP writes it
 *   after the surfaces, but more may follow). 0x0043 (special objects), 0x0044 (water boxes) and
 *   0x0042 (TERRAIN_LOAD_END) end the reading: nothing after them is drawn, and the special
 *   objects' records vary in length by a preset table in the game's code, so surfaces after
 *   them couldn't be found.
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

const LOAD = { VERTICES: 0x40, CONTINUE: 0x41, END: 0x42, OBJECTS: 0x43, ENVIRONMENT: 0x44 } as const;
/* TERRAIN_LOAD_IS_SURFACE_TYPE_LOW / _HIGH */
const SURFACE_TYPE_LOW_END = 0x40;
const SURFACE_TYPE_HIGH_START = 0x65;
/* surface_has_force: SURFACE_0004, FLOWING_WATER, DEEP_MOVING_QUICKSAND,
 * SHALLOW_MOVING_QUICKSAND, MOVING_QUICKSAND, HORIZONTAL_WIND, INSTANT_MOVING_QUICKSAND */
const HAS_FORCE: ReadonlySet<number> = new Set([0x04, 0x0e, 0x24, 0x25, 0x27, 0x2c, 0x2d]);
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

/** An area's surfaces, from its collision data's first word on. */
export function readCollision(bytes: Uint8Array): Surface[] {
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
    for (;;) {
        const kind = word();
        if (kind === LOAD.END || kind === LOAD.OBJECTS || kind === LOAD.ENVIRONMENT) break;
        if (kind === LOAD.CONTINUE) continue;
        if (kind === LOAD.VERTICES) {
            vertices = Array.from({ length: word() }, (): Vec3 => [word(), word(), word()]);
            continue;
        }
        if (kind < 0 || (kind >= SURFACE_TYPE_LOW_END && kind < SURFACE_TYPE_HIGH_START))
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
    return surfaces;
}

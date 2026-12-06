/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';

/*
 * A Donkey Kong 64 map's collision, read as the game reads it (dk64 decompilation, CC0):
 *
 * - The map's header (MapFileHeader, map.h; mapHeaderLoad) gives the grid of each collision list
 *   and whether each is gzipped (gzipFlags bit 0 the walls, bit 1 the floors).
 * - Both lists (collisionInitStaticCache for the walls, asset table 2; collisionBuildCellTable for
 *   the floors, table 3) are a count of triangles, then one run per grid cell: a word with the
 *   offset where the next cell starts, then the cell's 24-byte triangles.
 * - Floors (CollisionStaticTri, declared in 6AD90_collision.c and lifted into the probe): x[3],
 *   y[3] and z[3] as s16, then the flags, in world units × 6 (collisionTestStaticMeshFloor
 *   multiplies the point by 6 and divides the height back).
 * - Walls (CollisionStaticTriIn, declared in 70FD0_collision_geometry.c and lifted the same way):
 *   the three corners as s16 x, y, z, in world units (collisionBuildStaticTri only scales them by
 *   8 for its plane maths).
 *
 * Each floor triangle is sorted the way collisionTestStaticMeshFloor treats it: one with no
 * footprint (its plane's y term 0) is skipped; flags 0x4850 mark triangles it never stands on
 * (0x4000 a void plane, which sends the kong back; 0x10 and 0x40 hazards that hurt on contact;
 * 0x800 a marker for the player's state); flag 1 is water; the rest are floors only when wound
 * to face up (collisionCheckTriangleWindingS16), the others are undersides.
 *
 * Water surfaces (WaterSurfaceDef, water.h; effectWaterInitNodes) are flat rectangles the floor
 * query also stands on (collisionTestGridMeshHeight): their count is the byte at +3 of the word
 * at waterSurfacesOff, the definitions follow it, and collisionKind (enum SurfaceKind in
 * 6AD90_collision.c) makes each solid ground, water, or a lethal or damaging floor.
 */

export type Vec3 = readonly [number, number, number];
export type SurfaceKind = 'floor' | 'water' | 'hazard' | 'wall';

export interface Surface {
    kind: SurfaceKind;
    corners: readonly [Vec3, Vec3, Vec3];
}

/** A surface the kong can stand in or on: a floor, water or a hazard. */
export interface FloorSurface extends Surface {
    kind: Exclude<SurfaceKind, 'wall'>;
}

export interface MapHeader {
    /** the walls' and the floors' unpacked sizes when gzipped, null when stored plain */
    wallBytes: number | null;
    floorBytes: number | null;
    wallCells: number;
    floorCells: number;
}

export interface SpawnPoint {
    /** its index: the exit number other maps send the kong to */
    exit: number;
    x: number;
    y: number;
    z: number;
    /** where a walk-in spawn walks the kong to (x, z), null for one that leaves him at the point */
    walksTo: readonly [number, number] | null;
}

/* one stride walks both lists, so both records must be the same size */
const TRIANGLE_BYTES = SIZES.CollisionStaticTri;
if (SIZES.CollisionStaticTriIn !== TRIANGLE_BYTES) throw new Error('CollisionStaticTri and CollisionStaticTriIn differ in size');
const FLOOR_SCALE = 6;
/* CollisionStaticTri.flags */
const FLAG_WATER = 0x1;
const FLAG_VOID = 0x4000;
const FLAGS_HAZARD = 0x50;
const FLAGS_NOT_STOOD_ON = 0x4850;
/* MapFileHeader.gzipFlags */
const GZIP_WALLS = 0x1;
const GZIP_FLOORS = 0x2;
const GZIP_FLAGS = GZIP_WALLS | GZIP_FLOORS;
/* enum SurfaceKind (6AD90_collision.c) to what is drawn */
const SURFACE_KINDS: ReadonlyMap<number, FloorSurface['kind']> = new Map([
    [C.SURFACE_KIND_SOLID, 'floor'],
    [C.SURFACE_KIND_WATER, 'water'],
    [C.SURFACE_KIND_LETHAL_FLOOR, 'hazard'],
    [C.SURFACE_KIND_DAMAGE_FLOOR, 'hazard'],
]);
const SURFACE_COUNT_AT = 3;
const SPAWN_KINDS: readonly number[] = [C.SPAWN_POINT_PLACE, C.SPAWN_POINT_WAYPOINT_PATH, C.SPAWN_POINT_UNDERWATER];
/* playerWarpToSpawnPoint's walk-in line, in world units; SpawnPoint.yaw is 255 steps to 4095 of the game's 4096 a turn */
const WALK_IN_LENGTH = 0x32;
const SPAWN_YAW_STEPS = 255;
const ANGLE_STEPS = 4095;
const TURN_STEPS = 4096;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The header fields the collision needs; throws on a header too short or a flag it doesn't know. */
export function readMapHeader(bytes: Uint8Array): MapHeader {
    if (bytes.length < SIZES.MapFileHeader) throw new Error(`a map file of ${bytes.length} bytes is shorter than its header`);
    const view = viewOf(bytes);
    const gzip = view.getUint8(O['MapFileHeader.gzipFlags']);
    if ((gzip & ~GZIP_FLAGS) !== 0) throw new Error(`map header gzip flags 0x${gzip.toString(16)}: only bits 0 and 1 are read`);
    const cells = (x: number, z: number) => {
        const count = view.getInt16(x) * view.getInt16(z);
        if (count <= 0) throw new Error(`a collision grid of ${view.getInt16(x)} × ${view.getInt16(z)} cells`);
        return count;
    };
    return {
        wallBytes: gzip & GZIP_WALLS ? view.getInt32(O['MapFileHeader.staticCollisionSize']) : null,
        floorBytes: gzip & GZIP_FLOORS ? view.getUint32(O['MapFileHeader.collisionMeshSize']) : null,
        wallCells: cells(O['MapFileHeader.staticCellsX'], O['MapFileHeader.staticCellsZ']),
        floorCells: cells(O['MapFileHeader.meshCellsX'], O['MapFileHeader.meshCellsZ']),
    };
}

/** A map file's water surfaces, each as two triangles; throws on a list past the file or an unknown kind. */
export function readWaterSurfaces(file: Uint8Array): FloorSurface[] {
    const view = viewOf(file);
    const at = view.getInt32(O['MapFileHeader.waterSurfacesOff']);
    if (at < SIZES.MapFileHeader || at + 4 > file.length) throw new Error(`water surfaces at ${at}, outside the map file`);
    /* stricter than the game, which reads only the low byte (effectWaterInitNodes); the census finds the rest 0 */
    if (view.getUint32(at) >>> 8 !== 0) throw new Error('the water surface count word has more than its low byte set');
    const count = view.getUint8(at + SURFACE_COUNT_AT);
    if (at + 4 + count * SIZES.WaterSurfaceDef > file.length) throw new Error(`${count} water surfaces run past the map file`);
    return Array.from({ length: count }, (_, i) => {
        const def = at + 4 + i * SIZES.WaterSurfaceDef;
        const s16 = (field: Extract<keyof typeof O, `WaterSurfaceDef.${string}`>) => view.getInt16(def + O[field]);
        const kindId = view.getUint8(def + O['WaterSurfaceDef.collisionKind']);
        const kind = SURFACE_KINDS.get(kindId);
        if (!kind) throw new Error(`water surface ${i} has collision kind ${kindId}, past enum SurfaceKind`);
        const [x0, z0, x1, z1, y] = [s16('WaterSurfaceDef.minX'), s16('WaterSurfaceDef.minZ'), s16('WaterSurfaceDef.maxX'), s16('WaterSurfaceDef.maxZ'), s16('WaterSurfaceDef.surfaceY')];
        /* stricter than the game, where an empty rectangle is never stood in; the census finds none */
        if (x0 >= x1 || z0 >= z1) throw new Error(`water surface ${i} spans x ${x0}..${x1}, z ${z0}..${z1}`);
        return [
            { kind, corners: [[x0, y, z0], [x1, y, z0], [x1, y, z1]] },
            { kind, corners: [[x0, y, z0], [x1, y, z1], [x0, y, z1]] },
        ] satisfies FloorSurface[];
    }).flat();
}

/** The offset of every triangle in a collision list of `cells` cells; throws on a list that doesn't add up. */
export function triangleOffsets(bytes: Uint8Array, cells: number, what: string): number[] {
    if (bytes.length < 4) throw new Error(`${what}: too short for a triangle count`);
    const view = viewOf(bytes);
    const count = view.getInt32(0);
    const offsets: number[] = [];
    let at = 4;
    for (let cell = 0; cell < cells; cell++) {
        if (at + 4 > bytes.length) throw new Error(`${what}: cell ${cell} starts past the end`);
        const end = view.getUint32(at);
        const start = at + 4;
        if (end < start || end > bytes.length || (end - start) % TRIANGLE_BYTES !== 0) {
            throw new Error(`${what}: cell ${cell} runs from ${start} to ${end}, not whole triangles inside the list`);
        }
        for (let t = start; t < end; t += TRIANGLE_BYTES) offsets.push(t);
        at = end;
    }
    /*
     * Both stricter than the game, which never looks past the last cell, skips the floor list's
     * count and keeps the walls' unchecked (sStaticCollisionTriCount); the census finds both exact.
     */
    if (at !== bytes.length) throw new Error(`${what}: ${bytes.length - at} bytes after the last cell`);
    if (offsets.length !== count) throw new Error(`${what}: ${offsets.length} triangles in the cells, ${count} counted`);
    return offsets;
}

/** What the floor query makes of a floor-list triangle: a kind to draw, or null when it never stands on it. */
export function floorKind(corners: Surface['corners'], flags: number): FloorSurface['kind'] | null {
    const [a, b, c] = corners;
    /* the winding cross product (collisionCheckTriangleWindingS16); 0 is the plane's y term being 0 */
    const cross = (c[2] - a[2]) * (b[0] - a[0]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (cross === 0) return null;
    if (flags & FLAGS_NOT_STOOD_ON) {
        if (flags & FLAG_VOID) return null;
        return flags & FLAGS_HAZARD ? 'hazard' : null;
    }
    if (flags & FLAG_WATER) return 'water';
    return cross < 0 ? 'floor' : null;
}

/** The floors, water and hazards of a floor list, in world units. */
export function readFloors(bytes: Uint8Array, cells: number): FloorSurface[] {
    const view = viewOf(bytes);
    return triangleOffsets(bytes, cells, 'floors').flatMap(t => {
        const stored = (i: number): Vec3 => [
            view.getInt16(t + O['CollisionStaticTri.x'] + i * 2),
            view.getInt16(t + O['CollisionStaticTri.y'] + i * 2),
            view.getInt16(t + O['CollisionStaticTri.z'] + i * 2),
        ];
        const raw: Surface['corners'] = [stored(0), stored(1), stored(2)];
        /* sorted on the stored integers, as the game does: scaled first, an edge-on triangle's cross product picks up rounding */
        const kind = floorKind(raw, view.getUint16(t + O['CollisionStaticTri.flags']));
        const scaled = (v: Vec3): Vec3 => [v[0] / FLOOR_SCALE, v[1] / FLOOR_SCALE, v[2] / FLOOR_SCALE];
        return kind ? [{ kind, corners: [scaled(raw[0]), scaled(raw[1]), scaled(raw[2])] satisfies Surface['corners'] }] : [];
    });
}

/** The walls of a wall list, in world units. */
export function readWalls(bytes: Uint8Array, cells: number): Surface[] {
    const view = viewOf(bytes);
    return triangleOffsets(bytes, cells, 'walls').map(t => {
        const at = (field: Extract<keyof typeof O, `CollisionStaticTriIn.${string}`>) => view.getInt16(t + O[field]);
        const corners: Surface['corners'] = [
            [at('CollisionStaticTriIn.x0'), at('CollisionStaticTriIn.y0'), at('CollisionStaticTriIn.z0')],
            [at('CollisionStaticTriIn.x1'), at('CollisionStaticTriIn.y1'), at('CollisionStaticTriIn.z1')],
            [at('CollisionStaticTriIn.x2'), at('CollisionStaticTriIn.y2'), at('CollisionStaticTriIn.z2')],
        ];
        return { kind: 'wall', corners };
    });
}

/**
 * A map's spawn points (asset table 0x17, loaded by playerLoadSpawnerAsset), by exit number. Every
 * kind starts the kong at the point (playerWarpToSpawnPoint): a waypoint-path one then walks him
 * in from it, WALK_IN_LENGTH units along its yaw (playerWaypointPathStartLineFromPoint, with
 * mathSinF and mathCosF as the kong's heading uses them).
 */
export function readSpawnPoints(bytes: Uint8Array | null): SpawnPoint[] {
    if (!bytes) return [];
    /* stricter than the game, which divides the size and drops a part record (playerLoadSpawnerAsset); the census finds none */
    if (bytes.length % SIZES.SpawnPoint !== 0) throw new Error(`spawn points of ${bytes.length} bytes aren't whole ${SIZES.SpawnPoint}-byte records`);
    const view = viewOf(bytes);
    return Array.from({ length: bytes.length / SIZES.SpawnPoint }, (_, exit) => {
        const at = exit * SIZES.SpawnPoint;
        const kind = view.getUint8(at + O['SpawnPoint.spawnKind']);
        if (!SPAWN_KINDS.includes(kind)) throw new Error(`spawn point ${exit} has kind ${kind}, not one playerWarpToSpawnPoint handles`);
        const [x, z] = [view.getInt16(at + O['SpawnPoint.x']), view.getInt16(at + O['SpawnPoint.z'])];
        const turn = (Math.trunc((view.getUint8(at + O['SpawnPoint.yaw']) / SPAWN_YAW_STEPS) * ANGLE_STEPS) / TURN_STEPS) * 2 * Math.PI;
        return {
            exit,
            x,
            y: view.getInt16(at + O['SpawnPoint.y']),
            z,
            /* the end is a WaypointNode's s16 x and z, cut toward zero */
            walksTo: kind === C.SPAWN_POINT_WAYPOINT_PATH ? [Math.trunc(x + Math.sin(turn) * WALK_IN_LENGTH), Math.trunc(z + Math.cos(turn) * WALK_IN_LENGTH)] : null,
        };
    });
}

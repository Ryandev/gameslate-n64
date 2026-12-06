/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { modelTriangles, type Vec3 } from './collision.js';

/*
 * Where the game keeps a level's water apart from its mesh. Conker swims where his `waterHeight`
 * lies more than 60 units over him (movement.c), and the floor probe sets it
 * (collision_findFloorCore, game/Collision/Floor/floor.c) to the highest of:
 * - a water prop's surface: an object whose `object_status & 0x60` is 0x40 or 0x60.
 *   collision_findPropsInBox (PropBoxQuery) puts such objects in the set the probe reads only for
 *   water (gSurfSetB), with no height test, and skips an object while `inactive` is set: a script
 *   turns those on later (later-water.ts). Every triangle of the object's display list counts
 *   (collision_gatherPropGroundTris), wherever it faces.
 * - a water zone (zone_updateActor, game/Zone/ZoneState/zonestate.c): a ZONE_TYPE_CHAR_FLAGS
 *   TriggerZone with subTypeData 2 holds the surface at the top of its shape, y + ySize, for an
 *   actor inside it (zone_isOutside). It never applies while `inactive` is 1, or with flag 4, which
 *   zone_computeAllBounds leaves out of both sets the actor loop tests.
 * - the mesh's own surface type 8 (under-water.ts).
 *
 * Objects come from two lists (level_spawnObjects, game/Level/LevelObjects/levelobjects.c): bank
 * 0x0B's (`[level]`) and bank 0x0C entry 2. A grouped record with no display list takes its status
 * from gGroupedObjectDefaults, none of which has the water bit (objecttables.c), so it's never water.
 * A display list of 1 or 2 names level model `modelId` of bank 0x04's file; 0 loads an object
 * model (bank 0x03), which no water object uses on the US ROM, so it's refused, as is a rotated
 * one. An object's model is drawn scaled, then moved to its place (gfx_getObjectModelMtx).
 */

/**
 * A water prop's triangle, drawn at its height, or a water zone: a volume, so it's not drawn
 * itself; the floors it holds are.
 */
export type WaterSurface = { source: 'prop'; outline: readonly [Vec3, Vec3, Vec3] } | { source: 'zone'; zone: TriggerZone; surface: number };

export interface ObjectSpawn {
    pos: Vec3;
    rot: Vec3;
    scale: Vec3;
    displayList: number;
    modelId: number;
    cullRadiusXZ: number;
    flags: number;
    inactive: number;
    /** unique_id, by which scripts name it (gfx_findObjectById); 0 has the game pick a free one */
    id: number;
    /** the collision material of an object model without per-triangle materials (an s32 in the decomp; read unsigned like every other material word, whose low 5 bits are the surface type) */
    material: number;
}

export interface TriggerZone {
    pos: Vec3;
    size: Vec3;
    pitchDeg: number;
    yawDeg: number;
    inactive: number;
    kind: number;
    flags: number;
    subTypeData: number;
}

export type ObjectList = 'ungrouped' | 'grouped';

const WATER_STATUS_MASK = 0x60;
const WATER_STATUS = new Set([0x40, 0x60]);
const LEVEL_MODEL_LISTS = new Set([1, 2]);
const WATER_ZONE = 2;
const ZONE_TYPE_SHIFT = 2;
const ZONE_AREA_MASK = 3;
const ZONE_INACTIVE = 1;
const ZONE_UNTESTED = 4;
/* zone_isOutside turns a cylinder only when an angle is over this (degrees) */
const CYLINDER_TURN_THRESHOLD = 0.01;
const DEG = Math.PI / 180;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/*
 * The game counts records as size / sizeof and ignores the rest: the packer pads a file to 16 bytes
 * with zeros (the decomp's docs/formats/leveldata.md). Anything else after the last record throws.
 */
const PADDED_TO = 16;

/** The whole records of `size` bytes, past zero padding. */
function records<T>(file: Uint8Array, size: number, what: string, read: (v: DataView, at: number) => T): T[] {
    const count = Math.floor(file.length / size);
    const tail = file.subarray(count * size);
    if (tail.length >= PADDED_TO || tail.some(b => b !== 0)) throw new Error(`${what}: ${tail.length} bytes after ${count} ${size}-byte records aren't padding`);
    const v = viewOf(file);
    return Array.from({ length: count }, (_, i) => read(v, i * size));
}

/** The records of an object list (bank 0x0B, or bank 0x0C entry 2). */
export function readObjectSpawns(file: Uint8Array): ObjectSpawn[] {
    return records(file, SIZES.ObjectSpawn, 'objects', (v, at) => ({
        pos: [v.getInt16(at + O['ObjectSpawn.x']), v.getInt16(at + O['ObjectSpawn.y']), v.getInt16(at + O['ObjectSpawn.z'])],
        rot: [v.getInt16(at + O['ObjectSpawn.rotX']), v.getInt16(at + O['ObjectSpawn.rotY']), v.getInt16(at + O['ObjectSpawn.rotZ'])],
        scale: [v.getFloat32(at + O['ObjectSpawn.scaleX']), v.getFloat32(at + O['ObjectSpawn.scaleY']), v.getFloat32(at + O['ObjectSpawn.scaleZ'])],
        displayList: v.getUint32(at + O['ObjectSpawn.displayList']),
        modelId: v.getInt32(at + O['ObjectSpawn.modelId']),
        cullRadiusXZ: v.getUint16(at + O['ObjectSpawn.cullRadiusXZ']),
        flags: v.getUint8(at + O['ObjectSpawn.flags']),
        inactive: v.getUint8(at + O['ObjectSpawn.inactive']),
        id: v.getUint8(at + O['ObjectSpawn.id']),
        material: v.getUint32(at + O['ObjectSpawn.material']),
    }));
}

/** The records of a zone file (bank 0x0C entry 5). */
export function readTriggerZones(file: Uint8Array): TriggerZone[] {
    return records(file, SIZES.TriggerZone, 'zones', (v, at) => ({
        pos: [v.getInt16(at + O['TriggerZone.x']), v.getInt16(at + O['TriggerZone.y']), v.getInt16(at + O['TriggerZone.z'])],
        size: [v.getInt16(at + O['TriggerZone.xSize']), v.getInt16(at + O['TriggerZone.ySize']), v.getInt16(at + O['TriggerZone.zSize'])],
        pitchDeg: v.getFloat32(at + O['TriggerZone.pitch']),
        yawDeg: v.getFloat32(at + O['TriggerZone.yaw']),
        inactive: v.getUint8(at + O['TriggerZone.inactive']),
        kind: v.getUint8(at + O['TriggerZone.kind']),
        flags: v.getUint8(at + O['TriggerZone.flags']),
        subTypeData: v.getUint8(at + O['TriggerZone.subTypeData']),
    }));
}

/** Whether the probe counts an object's surfaces as water while it's on. */
export function isWaterProp(o: ObjectSpawn, list: ObjectList): boolean {
    if (list === 'grouped' && o.displayList === 0) return false;
    return WATER_STATUS.has(o.flags & WATER_STATUS_MASK);
}

const hasPlanArea = ([a, b, c]: readonly [Vec3, Vec3, Vec3]) => (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]) !== 0;

/** The water surfaces of an object list's objects that are on: each triangle of each, placed in the level. */
export function propWater(objects: readonly ObjectSpawn[], list: ObjectList, levelModels: readonly (Uint8Array | null)[]): WaterSurface[] {
    return objects.flatMap((o, i) => {
        if (!isWaterProp(o, list) || o.inactive !== 0) return [];
        const what = `${list} object ${i}`;
        if (!LEVEL_MODEL_LISTS.has(o.displayList)) throw new Error(`${what}: water with display list ${o.displayList}, not a level model`);
        if (o.rot.some(r => r !== 0)) throw new Error(`${what}: water turned by ${o.rot.join(', ')}`);
        const model = levelModels[o.modelId];
        if (!model) throw new Error(`${what}: water with level model ${o.modelId}, which the level doesn't have`);
        const [sx, sy, sz] = o.scale;
        const triangles = modelTriangles(model, 'hidden');
        /* collision_findPropsInBox finds an object only within its cull radius in x and z */
        const reach = triangles.reduce((m, t) => t.corners.reduce((n, c) => Math.max(n, Math.abs(c[0] * sx), Math.abs(c[2] * sz)), m), 0);
        if (o.cullRadiusXZ !== 0 && reach >= o.cullRadiusXZ) throw new Error(`${what}: water reaches ${reach} from its place, past its cull radius ${o.cullRadiusXZ}`);
        const place = (c: Vec3): Vec3 => [c[0] * sx + o.pos[0], c[1] * sy + o.pos[1], c[2] * sz + o.pos[2]];
        return triangles
            .map(({ corners: [a, b, c] }): readonly [Vec3, Vec3, Vec3] => [place(a), place(b), place(c)])
            .filter(hasPlanArea)
            .map((outline): WaterSurface => ({ source: 'prop', outline }));
    });
}

/*
 * Whether a zone holds a point standing on a floor (zone_isOutside without its margin; flag 1's
 * "only near the ground" holds for a point on a floor).
 * zone_updateActor first tests the point against zone_computeBounds' box, which turns a cylinder
 * by any angle; zone_isOutside then turns one only past +0.01 degrees. The two differ only for a
 * cylinder with a negative pitch or yaw, which no US water zone has, so the box is left out. The point is taken into the zone's frame:
 * by yaw about y, then by pitch about the turned x. A cylinder turns only past 0.01 degrees.
 */
export function zoneHolds(z: TriggerZone, [x, y, zz]: Vec3): boolean {
    const [xSize, ySize, zSize] = z.size;
    /* the game keeps each offset, turned or not, in an s16, so it truncates toward zero; the half-turned r stays a float */
    const [dx, dy, dz] = [Math.trunc(x - z.pos[0]), Math.trunc(y - z.pos[1]), Math.trunc(zz - z.pos[2])];
    const [sy, cy] = [Math.sin(z.yawDeg * DEG), Math.cos(z.yawDeg * DEG)];
    const [sp, cp] = [Math.sin(z.pitchDeg * DEG), Math.cos(z.pitchDeg * DEG)];
    const across = Math.trunc(dx * cy - dz * sy);
    const r = dz * cy + dx * sy;
    const along = Math.trunc(r * cp - dy * sp);
    const up = Math.trunc(dy * cp + r * sp);
    switch (z.kind & ZONE_AREA_MASK) {
        case C.ZONE_AREA_CYLINDER:
            if (z.pitchDeg > CYLINDER_TURN_THRESHOLD || z.yawDeg > CYLINDER_TURN_THRESHOLD) return Math.hypot(across, along) < xSize && up > 0 && up < ySize;
            return Math.hypot(dx, dz) < xSize && dy > 0 && dy < ySize;
        case C.ZONE_AREA_SPHERE:
            return Math.hypot(dx, dy, dz) < xSize;
        case C.ZONE_AREA_BOX:
            return Math.abs(across) < xSize && Math.abs(along) < zSize && up > 0 && up < ySize;
        default:
            throw new Error(`zone area type ${z.kind & ZONE_AREA_MASK} is none zone_isOutside knows`);
    }
}

/** Whether a zone holds water while it's on (flag 4 leaves it out of the tests for good). */
export const isWaterZone = (z: TriggerZone): boolean =>
    z.kind >> ZONE_TYPE_SHIFT === C.ZONE_TYPE_CHAR_FLAGS && z.subTypeData === WATER_ZONE && (z.flags & ZONE_UNTESTED) === 0;

/** Whether a zone is off (zone_setDisabled's 1; the tests skip only exactly 1). */
export const isZoneOff = (z: TriggerZone): boolean => z.inactive === ZONE_INACTIVE;

/** The water zones that are on, in file order, each with the surface it holds (y + ySize). */
export function zoneWater(zones: readonly TriggerZone[]): WaterSurface[] {
    return zones
        .filter(z => isWaterZone(z) && !isZoneOff(z))
        .map((z): WaterSurface => {
            if ((z.kind & ZONE_AREA_MASK) === C.ZONE_AREA_GATE) throw new Error(`zone at ${z.pos.join(', ')}: water in a gate, which holds Conker only as he crosses it`);
            return { source: 'zone', zone: z, surface: z.pos[1] + z.size[1] };
        });
}

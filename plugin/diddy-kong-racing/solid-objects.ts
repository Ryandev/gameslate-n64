/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors) */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { Vec3 } from './level-model.js';
import type { DkrObjectHeader, HeaderOf, MapEntry } from './object-map.js';

/*
 * The objects a racer collides with, where a level spawns them (objects.c, object_functions.c).
 *
 * Which: collision_objectmodel tests a racer against gCollisionObjects, the objects whose
 * interactObj->unk11 is 2 (process_object_interactions), through the planes model_init_collision
 * built when obj_init_collision ran, which spawn_object does for behaviours
 * obj_init_property_flags marks OBJECT_BEHAVIOUR_COLLIDABLE. The init functions that set unk11 to
 * 2 belong to exactly those behaviours: doors and T.T.'s door, the bridge and whale ramp, logs,
 * the trophy cabinet, the lighthouse and rocket signposts, the Wizpig head, and the hit testers
 * and snowballs. It tests the model modelInstances[modelIndex].
 *
 * Where: the object's matrix (mtxf_from_transform, built by obj_collision_transform) from its
 * position, scale and rotation once its init function has run. An object map entry spawns where
 * it is placed; a BHV_ANIMATION node (obj_init_animation) spawns objectIdToSpawn at its own
 * position when its order is 0 and its channel 20 (every cutscene), and obj_init_animobject gives
 * it the node's rotation (bytes << 8) and scale. Doors swing or rise, bridges and the whale rise,
 * logs float, and animated objects follow their paths: each is placed where it spawns.
 *
 * What a save changes, read as a new file: the Wizpig head's model is the amulet's piece count,
 * the second rocket signpost's the number of gold trophies, and an Adventure Two level door takes
 * its models five on; doors change model as races are won. The lighthouse signpost isn't spawned
 * once its cutscene has played.
 *
 * Fails loud on what the game would read as something else: a collidable object that isn't a 3D
 * model, a model index past the header's (the log doesn't clamp it), more than the 20 objects
 * gCollisionObjects holds (it keeps the first 20 in list order, which the render sort reorders),
 * and an animation node whose spawn would hang on the cutscene playing or other nodes' order.
 */

/** An object's transform as ObjectTransform holds it: angles in 65536ths of a turn. */
export interface Placement {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    roll: number;
    scale: number;
}

export type Row = readonly [number, number, number];
/** mtxf_from_transform's rows 0 to 3, the last its translation; a point is a row vector times it */
export type Matrix = readonly [Row, Row, Row, Row];

export interface SolidObject {
    objectId: number;
    behaviour: number;
    modelId: number;
    placement: Placement;
}

const TURN = 0x10000;
const COLLISION_OBJECTS = 20;
const ANIMATION_CHANNEL_ALWAYS = 20;
const NO_SPAWN = -1;
const OBJECT_ID_MASK = 0x1ff;
const LEVEL_DOOR_MODELS = 5;
const SCALE_BYTE_ONE = 64;

/*
 * sins_s16 interpolates a quarter-wave table in 1024 steps; the exact sine differs from it by
 * less than a table step, a fraction of a unit across an object's size.
 */
const sin = (angle: number) => Math.sin((2 * Math.PI * angle) / TURN);
const cos = (angle: number) => Math.cos((2 * Math.PI * angle) / TURN);

/** The object's matrix, as mtxf_from_transform builds it (its C and hand-written asm agree). */
export function placementMatrix(p: Placement): Matrix {
    const [sy, cy, sx, cx, sz, cz, s] = [sin(p.yaw), cos(p.yaw), sin(p.pitch), cos(p.pitch), sin(p.roll), cos(p.roll), p.scale];
    return [
        [(sx * sy * sz + cz * cy) * s, sz * cx * s, (sx * cy * sz - cz * sy) * s],
        [(sx * sy * cz - sz * cy) * s, cz * cx * s, (sx * cy * cz + sz * sy) * s],
        [cx * sy * s, -sx * s, cx * cy * s],
        [p.x, p.y, p.z],
    ];
}

/** A model-space point in the world, as mtxf_transform_point maps it. */
export function placePoint(m: Matrix, [x, y, z]: Vec3): Vec3 {
    const [r0, r1, r2, t] = m;
    return [x * r0[0] + y * r1[0] + z * r2[0] + t[0], x * r0[1] + y * r1[1] + z * r2[1] + t[1], x * r0[2] + y * r1[2] + z * r2[2] + t[2]];
}

/* U8_ANGLE_TO_U16: x << 10 stored in an s16, so 64 steps a turn */
const angleOf64 = (byte: number) => (byte << 10) % TURN;
/* a door's, log's or signpost's size byte, floored at 10, in 64ths of the header's scale */
const scaled = (header: DkrObjectHeader, byte: number, floor: number) => (header.scale * Math.max(byte, floor)) / SCALE_BYTE_ONE;

const COLLIDABLE: ReadonlySet<number> = new Set([
    C.BHV_DOOR,
    C.BHV_TT_DOOR,
    C.BHV_BRIDGE_WHALE_RAMP,
    C.BHV_LOG,
    C.BHV_TROPHY_CABINET,
    C.BHV_ROCKET_SIGNPOST,
    C.BHV_ROCKET_SIGNPOST_2,
    C.BHV_DYNAMIC_LIGHT_OBJECT_2,
    C.BHV_HIT_TESTER,
    C.BHV_HIT_TESTER_2,
    C.BHV_HIT_TESTER_3,
    C.BHV_HIT_TESTER_4,
    C.BHV_SNOWBALL,
    C.BHV_SNOWBALL_2,
    C.BHV_SNOWBALL_3,
    C.BHV_SNOWBALL_4,
]);

/* the behaviours whose init reads nothing from their entry: func_8001F23C spawns them from an 8-byte one */
const READS_NO_ENTRY: ReadonlySet<number> = new Set([
    C.BHV_DYNAMIC_LIGHT_OBJECT_2,
    C.BHV_HIT_TESTER,
    C.BHV_HIT_TESTER_2,
    C.BHV_HIT_TESTER_3,
    C.BHV_HIT_TESTER_4,
    C.BHV_SNOWBALL,
    C.BHV_SNOWBALL_2,
    C.BHV_SNOWBALL_3,
    C.BHV_SNOWBALL_4,
]);

/** Whether spawn_object gives this behaviour collision a racer meets. */
export const isCollidable = (behaviour: number) => COLLIDABLE.has(behaviour);

interface Spawned {
    modelIndex: number;
    yaw: number;
    scale: number;
}

function needBytes(e: MapEntry, struct: keyof typeof SIZES): void {
    if (e.bytes.length < SIZES[struct]) throw new Error(`object map: ${struct} at ${e.at} is ${e.bytes.length} bytes long`);
}

/* obj_init_door's, obj_init_bridge_whaleramp's, obj_init_log's, … rules, read from the entry */
function spawnedFromEntry(e: MapEntry, header: DkrObjectHeader, behaviour: number): Spawned {
    const u8 = (field: keyof typeof O) => e.view.getUint8(O[field]);
    switch (behaviour) {
        case C.BHV_DOOR:
            needBytes(e, 'struct LevelObjectEntry_Door');
            return { modelIndex: u8('struct LevelObjectEntry_Door.modelIndex'), yaw: angleOf64(u8('struct LevelObjectEntry_Door.closedRotation')), scale: scaled(header, u8('struct LevelObjectEntry_Door.scale'), 10) };
        case C.BHV_TT_DOOR:
            needBytes(e, 'struct LevelObjectEntry_TTDoor');
            return { modelIndex: 0, yaw: angleOf64(u8('struct LevelObjectEntry_TTDoor.angleY')), scale: scaled(header, u8('struct LevelObjectEntry_TTDoor.scale'), 10) };
        case C.BHV_BRIDGE_WHALE_RAMP:
            needBytes(e, 'struct LevelObjectEntry_Bridge_WhaleRamp');
            return { modelIndex: u8('struct LevelObjectEntry_Bridge_WhaleRamp.modelIndex'), yaw: angleOf64(u8('struct LevelObjectEntry_Bridge_WhaleRamp.angleY')), scale: header.scale };
        case C.BHV_LOG:
            needBytes(e, 'struct LevelObjectEntry_Log');
            return { modelIndex: u8('struct LevelObjectEntry_Log.modelIndex'), yaw: angleOf64(u8('struct LevelObjectEntry_Log.angleY')), scale: scaled(header, u8('struct LevelObjectEntry_Log.radius'), 10) };
        case C.BHV_TROPHY_CABINET:
            needBytes(e, 'struct LevelObjectEntry_TrophyCab');
            return { modelIndex: 0, yaw: angleOf64(u8('struct LevelObjectEntry_TrophyCab.angleY')), scale: header.scale };
        case C.BHV_ROCKET_SIGNPOST:
        case C.BHV_ROCKET_SIGNPOST_2:
            needBytes(e, 'struct LevelObjectEntry_Lighthouse_RocketSignpost');
            return {
                modelIndex: 0,
                yaw: angleOf64(u8('struct LevelObjectEntry_Lighthouse_RocketSignpost.angleY')),
                scale: scaled(header, u8('struct LevelObjectEntry_Lighthouse_RocketSignpost.radius'), 10),
            };
        default:
            if (!READS_NO_ENTRY.has(behaviour)) throw new Error(`object map: no placement rule for behaviour ${behaviour}`);
            return { modelIndex: 0, yaw: 0, scale: header.scale };
    }
}

/* the models spawn_object loads: a level door's first five, which Adventure Two swaps for the next five */
function modelIdsOf(objectId: number, header: DkrObjectHeader): readonly number[] {
    return objectId === C.ASSET_OBJECT_ID_LEVELDOOR ? header.modelIds.slice(0, LEVEL_DOOR_MODELS) : header.modelIds;
}

/* the init functions clamp a model index past the list to 0, except the log's */
function modelIdFor(objectId: number, header: DkrObjectHeader, behaviour: number, index: number): number {
    const ids = modelIdsOf(objectId, header);
    const clamped = index >= ids.length && behaviour !== C.BHV_LOG ? 0 : index;
    const id = ids[clamped];
    if (id === undefined) throw new Error(`object ${objectId}: model ${index} of ${ids.length}`);
    return id;
}

function placedObject(e: MapEntry, header: DkrObjectHeader): SolidObject {
    const spawned = spawnedFromEntry(e, header, header.behaviour);
    return {
        objectId: e.id,
        behaviour: header.behaviour,
        modelId: modelIdFor(e.id, header, header.behaviour, spawned.modelIndex),
        placement: { x: e.x, y: e.y, z: e.z, yaw: spawned.yaw, pitch: 0, roll: 0, scale: spawned.scale },
    };
}

const A = 'struct LevelObjectEntry_Animation';

/* obj_init_animation → func_8001F23C → obj_init_animobject, for a node whose object collides */
function animatedObject(e: MapEntry, headerOf: HeaderOf): SolidObject | null {
    needBytes(e, A);
    const spawn = e.view.getInt16(O[`${A}.objectIdToSpawn`]);
    if (spawn === NO_SPAWN) return null;
    /*
     * func_8001F23C spawns the id's low nine bits (NEW_OBJECT_ENTRY), and obj_init_animation frees
     * the child at once when its objectID isn't objectIdToSpawn, so any other id spawns nothing
     */
    if ((spawn & ~OBJECT_ID_MASK) !== 0) return null;
    const objectId = spawn;
    const header = headerOf(objectId);
    if (!isCollidable(header.behaviour)) return null;
    const channel = e.view.getInt8(O[`${A}.channel`]);
    const order = e.view.getInt8(O[`${A}.order`]);
    if (channel !== ANIMATION_CHANNEL_ALWAYS || order !== 0) throw new Error(`object map: animation node at ${e.at} (channel ${channel}, order ${order}) spawns collidable object ${objectId}`);
    if (!READS_NO_ENTRY.has(header.behaviour)) throw new Error(`object map: animation node at ${e.at} spawns object ${objectId}, whose init reads an entry the node doesn't give it`);
    const byteAngle = (field: 'y_rotation' | 'x_rotation' | 'z_rotation') => (e.view.getUint8(O[`${A}.${field}`]) << 8) % TURN;
    return {
        objectId,
        behaviour: header.behaviour,
        modelId: modelIdFor(objectId, header, header.behaviour, 0),
        placement: { x: e.x, y: e.y, z: e.z, yaw: byteAngle('y_rotation'), pitch: byteAngle('x_rotation'), roll: byteAngle('z_rotation'), scale: scaled(header, e.view.getUint8(O[`${A}.scale`]), 1) },
    };
}

/** The collidable objects a level's object maps spawn, in spawn order. */
export function readSolidObjects(entries: readonly MapEntry[], headerOf: HeaderOf): SolidObject[] {
    const out: SolidObject[] = [];
    for (const e of entries) {
        const header = headerOf(e.id);
        const solid = header.behaviour === C.BHV_ANIMATION ? animatedObject(e, headerOf) : isCollidable(header.behaviour) ? placedObject(e, header) : null;
        if (!solid) continue;
        const spawnedHeader = headerOf(solid.objectId);
        if (spawnedHeader.modelType !== C.OBJECT_MODEL_TYPE_3D_MODEL) throw new Error(`object ${solid.objectId} collides but is not a 3D model (type ${spawnedHeader.modelType})`);
        out.push(solid);
    }
    if (out.length > COLLISION_OBJECTS) throw new Error(`${out.length} collidable objects: more than the ${COLLISION_OBJECTS} gCollisionObjects holds`);
    return out;
}

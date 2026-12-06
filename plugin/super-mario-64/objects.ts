/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import { HAS_FORCE, isSurfaceType, LOAD, surfaceKind, type SpecialObject, type Surface, type Vec3 } from './collision.js';
import { ACT_BITS, resolve, type Placement, type Segments, type Sm64Area } from './level-script.js';
import type { MacroPreset, SpecialPresets } from './special-presets.js';

/*
 * The collision of the objects a level places: solid objects (platforms, bridges, Whomp's
 * Fortress's pieces, doors) whose behaviour script loads a collision model. Written from the
 * decomp's code (n64decomp/sm64), not ported:
 *
 * Which objects: those spawned when an area loads (load_area: the collision data's special
 * objects, then its macro objects, then its OBJECT commands), whose behaviour script, run from
 * its start to its first BEGIN_LOOP, gives LOAD_COLLISION_DATA (bhv_cmd_load_collision_data).
 * A script that ends (BREAK, DEACTIVATE) before its loop never loads the model, so it doesn't
 * count. Collision a behaviour's C code picks (obj_set_collision_data, `o->collisionData =`)
 * isn't seen, nor are objects that other objects spawn.
 *
 * Its pose: where the game spawns it (spawn_objects_from_info, spawn_macro_objects,
 * spawn_special_objects), then what its script does before the loop: SET_FLOAT / ADD_FLOAT on
 * oPosX..Z, SET_INT / ADD_INT on its face angles, SCALE (percent / 100), DROP_TO_FLOOR (to the
 * static floor find_floor gives 200 above it, collision.ts staticFloorFinder), and the native
 * inits that move or turn a solid object (NATIVE_POSES). Every native a solid object calls
 * before its loop was read at commit 9921382: the rest are in POSE_NEUTRAL_NATIVES, matched by
 * address. Any other write to the pose, an unread native, or a pose change inside a repeat is
 * refused once the object loads a model.
 *
 * Its triangles: load_object_collision_model skips the model's first word (TERRAIN_LOAD_VERTICES),
 * transforms the vertices (transform_object_vertices), then reads surfaces as the area's are read
 * until TERRAIN_LOAD_CONTINUE. The transform is the object's matrix
 * (obj_build_transform_from_pos_and_angle → mtxf_rotate_zxy_and_translate) with each row scaled
 * (obj_apply_scale_to_matrix), applied to row vectors: v' = v·M, kept as s16s (trunc.w.s, then a
 * halfword store). The game works in f32, so each step here is rounded to f32 too.
 */

/** Where an object sits once its behaviour's init has run. */
export interface Pose {
    position: Vec3;
    /** pitch, yaw, roll in s16 angle units */
    angles: Vec3;
    scale: number;
}

/** A placed object's collision model and pose. */
export interface SolidObject {
    collision: number;
    pose: Pose;
}

const f32 = Math.fround;
const WORD = 4;
const SEGMENT_SHIFT = 24;
const OFFSET_MASK = 0xffffff;
const BEHAVIOUR_SEGMENT = 0x13;
const BYTE = 0xff;
const HALF_MASK = 0xffff;
const PERCENT = 100;
const hex = (n: number) => `0x${n.toString(16)}`;
const s16 = (n: number) => (n << 16) >> 16;

/*
 * gSineTable (include/trig_tables.inc.c): 0x1400 f32s, sin(i · 2π / 0x1000), the cosine table
 * starting 0x400 in. Each entry is the f32 nearest the sine except at multiples of π, which the
 * table holds as exactly 0 (checked against all 5120 of the decomp's entries; a ROM-gated test
 * finds these bytes in the player's ROM). sins and coss index it by the angle's u16 >> 4.
 */
const SINE_ENTRIES = 0x1400;
const COSINE_OFFSET = 0x400;
const HALF_TURN_ENTRIES = 0x800;
const ANGLE_SHIFT = 4;
export const SINE_TABLE: readonly number[] = Array.from({ length: SINE_ENTRIES }, (_, i) =>
    i % HALF_TURN_ENTRIES === 0 ? 0 : f32(Math.sin((i * Math.PI) / HALF_TURN_ENTRIES)),
);
const sineAt = (i: number) => {
    const v = SINE_TABLE[i];
    if (v === undefined) throw new Error(`no sine table entry ${i}`);
    return v;
};
const sins = (angle: number) => sineAt((angle & HALF_MASK) >> ANGLE_SHIFT);
const coss = (angle: number) => sineAt(((angle & HALF_MASK) >> ANGLE_SHIFT) + COSINE_OFFSET);

/** The rows of an object's collision transform: x, y and z axes (each scaled), then translation. */
export function transformRows(pose: Pose): readonly [Vec3, Vec3, Vec3, Vec3] {
    const [sx, cx] = [sins(pose.angles[0]), coss(pose.angles[0])];
    const [sy, cy] = [sins(pose.angles[1]), coss(pose.angles[1])];
    const [sz, cz] = [sins(pose.angles[2]), coss(pose.angles[2])];
    const k = f32(pose.scale);
    const row = (a: number, b: number, c: number): Vec3 => [f32(a * k), f32(b * k), f32(c * k)];
    return [
        row(f32(f32(cy * cz) + f32(f32(sx * sy) * sz)), f32(cx * sz), f32(f32(-sy * cz) + f32(f32(sx * cy) * sz))),
        row(f32(f32(-cy * sz) + f32(f32(sx * sy) * cz)), f32(cx * cz), f32(f32(sy * sz) + f32(f32(sx * cy) * cz))),
        row(f32(cx * sy), -sx, f32(cx * cy)),
        [f32(pose.position[0]), f32(pose.position[1]), f32(pose.position[2])],
    ];
}

/** A model vertex moved by the transform, as the game stores it: each axis truncated to an s16. */
export function transformVertex(rows: ReturnType<typeof transformRows>, v: Vec3): Vec3 {
    const [r0, r1, r2, t] = rows;
    const axis = (i: 0 | 1 | 2) => s16(Math.trunc(f32(f32(f32(f32(v[0] * r0[i]) + f32(v[1] * r1[i])) + f32(v[2] * r2[i])) + t[i])));
    return [axis(0), axis(1), axis(2)];
}

/* load_object_collision_model's vertex buffer: TerrainData vertexData[600], three words a vertex */
const MAX_VERTICES = 200;

/** An object's collision model, at the start of `bytes`, placed by its pose. */
export function objectSurfaces(bytes: Uint8Array, pose: Pose): Surface[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    const word = () => {
        if (at + 2 > bytes.length) throw new Error('object collision runs past its segment');
        const w = view.getInt16(at);
        at += 2;
        return w;
    };
    if (word() !== LOAD.VERTICES) throw new Error('object collision does not start with its vertices');
    const count = word();
    if (count < 0 || count > MAX_VERTICES) throw new Error(`object collision has ${count} vertices; the game's buffer holds ${MAX_VERTICES}`);
    const rows = transformRows(pose);
    const vertices = Array.from({ length: count }, () => transformVertex(rows, [word(), word(), word()]));
    const surfaces: Surface[] = [];
    for (let type = word(); type !== LOAD.CONTINUE; type = word()) {
        if (!isSurfaceType(type)) throw new Error(`object collision: section 0x${type.toString(16)} is not a surface type`);
        const triangles = word();
        for (let i = 0; i < triangles; i++) {
            const corner = () => {
                const v = vertices[word()];
                if (!v) throw new Error(`object collision: a vertex past its ${count}`);
                return v;
            };
            const corners: readonly [Vec3, Vec3, Vec3] = [corner(), corner(), corner()];
            if (HAS_FORCE.has(type)) word();
            const kind = surfaceKind(corners);
            if (kind) surfaces.push({ type, kind, corners });
        }
    }
    return surfaces;
}

/* convert_rotation: a macro or special object's rotation byte, as a yaw */
const QUARTER_TURN_FIXES: ReadonlyMap<number, number> = new Map([
    [0x3f00, 0x4000],
    [0x7f00, 0x8000],
    [0xbf00, 0xc000],
    [0xff00, 0x0000],
]);
export function convertRotation(rotation: number): number {
    const r = ((rotation & BYTE) << 8) & HALF_MASK;
    return s16(QUARTER_TURN_FIXES.get(r) ?? r);
}

/* spawn_macro_objects: preset id + 31 in the low 9 bits, the rotation's top 7 bits above them */
const MACRO_WORDS = 5;
const MACRO_PRESET_MASK = 0x1ff;
const MACRO_PRESET_BASE = 31;
const MACRO_ROTATION_SHIFT = 9;
const MACRO_ROTATION_MASK = 0x7f;
const MACRO_LIST_END = -1;
/* load_area_terrain: a list starting with 0..29 is spawn_macro_objects_hardcoded's format */
const HARDCODED_LIST_END = 30;
const DONT_RESPAWN = C.RESPAWN_INFO_DONT_RESPAWN;

/** The objects a macro object list spawns, as spawn_macro_objects spawns them. */
export function macroPlacements(bytes: Uint8Array, presets: readonly MacroPreset[]): Placement[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const word = (i: number) => {
        if ((i + 1) * 2 > bytes.length) throw new Error('macro object list runs past its segment');
        return view.getInt16(i * 2);
    };
    const first = word(0);
    if (first >= 0 && first < HARDCODED_LIST_END) throw new Error(`macro object list starts with ${first}, the hardcoded list format`);
    const placed: Placement[] = [];
    for (let i = 0; word(i) !== MACRO_LIST_END; i += MACRO_WORDS) {
        const id = (word(i) & MACRO_PRESET_MASK) - MACRO_PRESET_BASE;
        if (id < 0) break;
        const preset = presets[id];
        if (!preset) throw new Error(`macro object preset ${id} is past the table's ${presets.length}`);
        const rotation = ((word(i) >> MACRO_ROTATION_SHIFT) & MACRO_ROTATION_MASK) << 1;
        const raw = word(i + 4);
        const params = preset.param !== 0 ? (raw & 0xff00) + (preset.param & BYTE) : raw;
        if (((params >> 8) & DONT_RESPAWN) === DONT_RESPAWN) continue;
        placed.push({
            behaviour: preset.behaviour,
            model: preset.model,
            position: [word(i + 1), word(i + 2), word(i + 3)],
            angles: [0, convertRotation(rotation), 0],
            /* oBhvParams = ((params & 0xFF) << 16) + (params & 0xFF00): its top byte stays 0 */
            param1: 0,
            param2: params & BYTE,
            acts: ACT_BITS,
        });
    }
    return placed;
}

/* spawn_special_objects: these types spawn with spawn_macro_abs_yrot_2params and _param1 */
const SPTYPE_PARAMS_AND_YROT = 2;
const SPTYPE_DEF_PARAM_AND_YROT = 4;

/** The objects an area's special objects spawn (spawn_special_objects): a null preset spawns none. */
export function specialPlacements(specials: readonly SpecialObject[], presets: SpecialPresets): Placement[] {
    return specials.flatMap(o => {
        const behaviour = presets.behaviours.get(o.preset);
        const type = presets.types.get(o.preset);
        const defParam = presets.defParams.get(o.preset);
        const model = presets.models.get(o.preset);
        if (behaviour === undefined || type === undefined || defParam === undefined || model === undefined) throw new Error(`special object preset 0x${o.preset.toString(16)} is not in the table`);
        /* spawn_macro_abs_yrot_2params sets oBhvParams to params << 16, _param1 to the preset's
         * defParam << 24; neither sets oBhvParams2ndByte */
        const param1 = type === SPTYPE_DEF_PARAM_AND_YROT ? defParam : type === SPTYPE_PARAMS_AND_YROT ? (o.params >>> 8) & BYTE : 0;
        return behaviour === 0 ? [] : [{ behaviour, model, position: o.position, angles: [0, convertRotation(o.rotation), 0], param1, param2: 0, acts: ACT_BITS }];
    });
}

/* behaviour commands (include/behavior_data.h's macros, data/behavior_data.c), by opcode: their
 * length in words, from behavior_script.c's handlers */
const BHV = {
    CALL: 0x02,
    RETURN: 0x03,
    GOTO: 0x04,
    BEGIN_REPEAT: 0x05,
    END_REPEAT: 0x06,
    END_REPEAT_CONTINUE: 0x07,
    BEGIN_LOOP: 0x08,
    BREAK: 0x0a,
    BREAK_UNUSED: 0x0b,
    CALL_NATIVE: 0x0c,
    ADD_FLOAT: 0x0d,
    SET_FLOAT: 0x0e,
    ADD_INT: 0x0f,
    SET_INT: 0x10,
    DEACTIVATE: 0x1d,
    DROP_TO_FLOOR: 0x1e,
    BEGIN_REPEAT_UNUSED: 0x26,
    LOAD_COLLISION_DATA: 0x2a,
    SCALE: 0x32,
} as const;
const BHV_WORDS: readonly number[] = [
    /* 0x00 */ 1, 1, 2, 1, 2, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1,
    /* 0x10 */ 1, 1, 1, 2, 2, 2, 2, 2, 1, 1, 1, 1, 3, 1, 1, 1,
    /* 0x20 */ 1, 1, 1, 2, 1, 1, 1, 2, 1, 3, 2, 3, 3, 1, 2, 2,
    /* 0x30 */ 5, 2, 1, 2, 1, 1, 2, 2,
];
/* commands whose first byte after the opcode names an object field they write */
const FIELD_WRITERS: ReadonlySet<number> = new Set([0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x1f, 0x20, 0x36]);
const REPEATS: ReadonlySet<number> = new Set([BHV.BEGIN_REPEAT, BHV.BEGIN_REPEAT_UNUSED]);
const REPEAT_ENDS: ReadonlySet<number> = new Set([BHV.END_REPEAT, BHV.END_REPEAT_CONTINUE]);
const ENDS: ReadonlySet<number> = new Set([BHV.BREAK, BHV.BREAK_UNUSED, BHV.DEACTIVATE]);
/* a script that runs this far without reaching its loop is not one */
const MAX_COMMANDS = 1024;
/* bhv_cmd_drop_to_floor: find_floor_height(x, y + 200, z) */
const DROP_PROBE_HEIGHT = 200;

type Axis = 0 | 1 | 2;
/** The x, y or z (pitch, yaw or roll) a field index names, counting from `base`, or null. */
function axisOf(field: number, base: number): Axis | null {
    const i = field - base;
    return i === 0 || i === 1 || i === 2 ? i : null;
}

/** A Pose being built, its vectors writable. */
type MutablePose = { -readonly [K in keyof Pose]: Pose[K] extends Vec3 ? [number, number, number] : Pose[K] };
const YAW = 1;
const PITCH = 0;
const QUARTER_TURN = 0x4000;
/* bhv_wf_sliding_platform_init's o->oPosX += 2.0f */
const SLIDING_PLATFORM_NUDGE = 2;
/* bhv_ssl_moving_pyramid_wall_init: how far down each wall starts, by its oBhvParams2ndByte */
const PYRAMID_WALL_DROPS: ReadonlyMap<number, number> = new Map([
    [C.PYRAMID_WALL_BP_POSITION_HIGH, 0],
    [C.PYRAMID_WALL_BP_POSITION_MIDDLE, 256],
    [C.PYRAMID_WALL_BP_POSITION_LOW, 512],
]);

/* the native inits that move or turn a solid object before its loop, by function address */
type NativePose = (pose: MutablePose, param2: number) => void;
const NATIVE_POSES: ReadonlyMap<number, NativePose> = new Map<number, NativePose>([
    [S.bhv_small_bomp_init, p => void (p.angles[YAW] -= QUARTER_TURN)],
    [
        S.bhv_wf_sliding_platform_init,
        p => {
            p.angles[YAW] -= QUARTER_TURN;
            p.position[0] = f32(p.position[0] + SLIDING_PLATFORM_NUDGE);
        },
    ],
    [
        S.bhv_ssl_moving_pyramid_wall_init,
        (p, param2) => {
            const drop = PYRAMID_WALL_DROPS.get(param2);
            if (drop === undefined) throw new Error(`a moving pyramid wall with parameter ${param2}, not a position bhv_ssl_moving_pyramid_wall_init knows`);
            p.position[1] = f32(p.position[1] - drop);
        },
    ],
    /* o->oFaceAnglePitch = 0 (their oMoveAngleYaw writes don't reach the collision) */
    [S.bhv_ttm_rolling_log_init, p => void (p.angles[PITCH] = 0)],
    [S.bhv_lll_rolling_log_init, p => void (p.angles[PITCH] = 0)],
]);

/*
 * The other native functions solid objects call before their loop, read at commit 9921382 and
 * found to leave the position, face angles and scale alone (they set timers, rooms, children and
 * move angles no collision flag copies into the face angles). A native in neither table is unread.
 */
const POSE_NEUTRAL_NATIVES: ReadonlySet<number> = new Set([
    S.bhv_init_room,
    S.bhv_door_init,
    S.bhv_elevator_init,
    S.bhv_water_level_pillar_init,
    S.bhv_platform_normals_init,
    S.bhv_cannon_closed_init,
    S.bhv_large_bomp_init,
    S.bhv_spindel_init,
    S.bhv_pyramid_elevator_init,
    S.bhv_pyramid_top_init,
    S.bhv_castle_cannon_grate_init,
    S.bhv_controllable_platform_init,
    S.bhv_chain_chomp_gate_init,
    S.bhv_ttc_pendulum_init,
    S.bhv_ttc_moving_bar_init,
    S.bhv_ttc_elevator_init,
    S.bhv_ttc_2d_rotator_init,
    S.bhv_horizontal_grindel_init,
    S.bhv_swing_platform_init,
]);

/** The floor height find_floor_height gives at a point, for DROP_TO_FLOOR. */
export type FloorHeight = (x: number, y: number, z: number) => number;

interface Walk {
    pose: MutablePose;
    repeats: number;
    /* why the pose can't be followed, if it can't: it matters only once a model is loaded */
    unfollowed: string | null;
}

/* a command that may change the pose: follow it, or say why it can't be followed */
function followPoseCommand(w: Walk, op: number, field: number, value: number, arg: number, where: string, placement: Placement, floorHeight: FloorHeight): void {
    const { pose } = w;
    if (op === BHV.SCALE) pose.scale = f32(value / PERCENT);
    else if (op === BHV.DROP_TO_FLOOR) {
        if (w.repeats > 0) w.unfollowed ??= `DROP_TO_FLOOR ${where} is in a repeat`;
        else pose.position[1] = f32(floorHeight(pose.position[0], f32(pose.position[1] + DROP_PROBE_HEIGHT), pose.position[2]));
    } else if (op === BHV.CALL_NATIVE) {
        const native = NATIVE_POSES.get(arg);
        if (native && w.repeats > 0) w.unfollowed ??= `native ${hex(arg)} ${where} moves it in a repeat`;
        else if (native) native(pose, placement.param2);
        else if (!POSE_NEUTRAL_NATIVES.has(arg)) w.unfollowed ??= `native ${hex(arg)} ${where} is unread`;
    } else if (FIELD_WRITERS.has(op)) {
        const position = axisOf(field, C.O_POS_INDEX);
        const angle = axisOf(field, C.O_FACE_ANGLE_INDEX);
        if (position === null && angle === null) return;
        const what = `command ${hex(op)} ${where} writes its ${position !== null ? 'position' : 'angle'}`;
        if (w.repeats > 0) w.unfollowed ??= `${what} in a repeat`;
        else if (position !== null && (op === BHV.SET_FLOAT || op === BHV.ADD_FLOAT)) pose.position[position] = f32((op === BHV.ADD_FLOAT ? pose.position[position] : 0) + value);
        else if (angle !== null && (op === BHV.SET_INT || op === BHV.ADD_INT)) pose.angles[angle] = (op === BHV.ADD_INT ? pose.angles[angle] : 0) + value;
        else w.unfollowed ??= what;
    }
}

/**
 * The collision model a placed object loads and its pose then, from its behaviour script (in
 * segment 0x13, `behaviours`), or null when it loads none. `floorHeight` is where a
 * DROP_TO_FLOOR lands.
 */
export function solidObjectOf(behaviours: Uint8Array, placement: Placement, floorHeight: FloorHeight): SolidObject | null {
    const view = new DataView(behaviours.buffer, behaviours.byteOffset, behaviours.byteLength);
    const offsetOf = (address: number) => {
        if (address >>> SEGMENT_SHIFT !== BEHAVIOUR_SEGMENT) throw new Error(`behaviour ${hex(address)} is not in segment 0x13`);
        return address & OFFSET_MASK;
    };
    const w: Walk = { pose: { position: [...placement.position], angles: [...placement.angles], scale: 1 }, repeats: 0, unfollowed: null };
    const stack: number[] = [];
    let at = offsetOf(placement.behaviour);
    let collision: number | null = null;
    for (let n = 0; n < MAX_COMMANDS; n++) {
        if (at + WORD > behaviours.length) throw new Error(`behaviour ${hex(placement.behaviour)} runs past segment 0x13`);
        const op = view.getUint8(at);
        const words = BHV_WORDS[op];
        if (words === undefined) throw new Error(`behaviour ${hex(placement.behaviour)}: unknown command ${hex(op)} at ${hex(at)}`);
        const arg = words > 1 ? view.getUint32(at + WORD) : 0;
        const next = at + words * WORD;
        if (op === BHV.BEGIN_LOOP || ENDS.has(op)) {
            if (op !== BHV.BEGIN_LOOP || collision === null) return null;
            if (w.unfollowed) throw new Error(`behaviour ${hex(placement.behaviour)} loads collision, but ${w.unfollowed}`);
            const { position, angles, scale } = w.pose;
            return { collision, pose: { position, angles: [s16(angles[0]), s16(angles[1]), s16(angles[2])], scale } };
        }
        if (op === BHV.CALL) stack.push(next);
        if (op === BHV.RETURN) {
            const back = stack.pop();
            if (back === undefined) throw new Error(`behaviour ${hex(placement.behaviour)} returns from no call`);
            at = back;
            continue;
        }
        if (op === BHV.CALL || op === BHV.GOTO) {
            at = offsetOf(arg);
            continue;
        }
        if (REPEATS.has(op)) w.repeats++;
        if (REPEAT_ENDS.has(op)) w.repeats--;
        if (op === BHV.LOAD_COLLISION_DATA) collision = arg;
        else followPoseCommand(w, op, view.getUint8(at + 1), view.getInt16(at + 2), arg, `at ${hex(at)}`, placement, floorHeight);
        at = next;
    }
    throw new Error(`behaviour ${hex(placement.behaviour)} does not reach its loop`);
}

/** The objects an area spawns, in load_area's order: special objects, macro objects, then OBJECT commands'. */
export function areaPlacements(area: Sm64Area, specials: readonly SpecialObject[], presets: SpecialPresets, macros: readonly MacroPreset[]): Placement[] {
    return [...specialPlacements(specials, presets), ...(area.macroObjects ? macroPlacements(area.macroObjects, macros) : []), ...area.objects];
}

/** An area's solid objects, each with the model id it is drawn with; `floorHeight` serves DROP_TO_FLOOR. */
export function solidObjects(placements: readonly Placement[], segments: Segments, floorHeight: FloorHeight): Array<SolidObject & { model: number }> {
    const behaviours = segments.get(BEHAVIOUR_SEGMENT);
    if (!behaviours) throw new Error('the behaviour segment (0x13) is not loaded');
    return placements.flatMap(p => {
        const solid = solidObjectOf(behaviours, p, floorHeight);
        return solid ? [{ ...solid, model: p.model }] : [];
    });
}

/** The surfaces of an area's solid objects, each placed by its pose. */
export function solidObjectSurfaces(solids: readonly SolidObject[], segments: Segments): Surface[] {
    return solids.flatMap(solid => objectSurfaces(resolve(segments, solid.collision), solid.pose));
}

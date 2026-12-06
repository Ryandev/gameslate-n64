import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SYMBOLS as S } from './addresses.js';
import type { Vec3 } from './collision.js';
import type { Placement } from './level-script.js';
import {
    convertRotation,
    macroPlacements,
    objectSurfaces,
    SINE_TABLE,
    solidObjectOf,
    solidObjects,
    solidObjectSurfaces,
    specialPlacements,
    transformRows,
    transformVertex,
    type Pose,
} from './objects.js';
import type { MacroPreset, SpecialPresets } from './special-presets.js';

const words16 = (...ws: number[]) => {
    const out = new Uint8Array(ws.length * 2);
    const v = new DataView(out.buffer);
    ws.forEach((w, i) => v.setInt16(i * 2, w));
    return out;
};
const words32 = (...ws: number[]) => {
    const out = new Uint8Array(ws.length * 4);
    const v = new DataView(out.buffer);
    ws.forEach((w, i) => v.setUint32(i * 4, w >>> 0));
    return out;
};

const pose = (angles: Vec3, position: Vec3 = [0, 0, 0], scale = 1): Pose => ({ position, angles, scale });
const moved = (p: Pose, v: Vec3) => transformVertex(transformRows(p), v);

/* s16 angle units: 0x4000 a quarter turn */
const DEG_90 = 0x4000;
const DEG_45 = 0x2000;
const DEG_22_5 = 0x1000;

describe('the object transform (mtxf_rotate_zxy_and_translate, obj_apply_scale_to_matrix)', () => {
    it.each([
        ['no turn', pose([0, 0, 0], [10, 20, 30]), [100, 0, 0], [110, 20, 30]],
        /* yaw θ turns +x towards −z: x' = x·cos θ + z·sin θ, z' = −x·sin θ + z·cos θ */
        ['yaw 90°, +x', pose([0, DEG_90, 0]), [100, 0, 0], [0, 0, -100]],
        ['yaw 90°, +z', pose([0, DEG_90, 0]), [0, 0, 100], [100, 0, 0]],
        ['yaw −90°', pose([0, -DEG_90, 0]), [100, 0, 0], [0, 0, 100]],
        ['yaw 180° (−0x8000)', pose([0, -0x8000, 0]), [100, 0, 50], [-100, 0, -50]],
        /* not a right angle: each axis truncated toward zero, as trunc.w.s does */
        ['yaw 45°', pose([0, DEG_45, 0]), [100, 0, 0], [70, 0, -70]],
        ['yaw 22.5°', pose([0, DEG_22_5, 0]), [1000, 0, 0], [923, 0, -382]],
        ['yaw 22.5° of a negative x', pose([0, DEG_22_5, 0]), [-1000, 0, 0], [-923, 0, 382]],
        /* pitch turns +z down, roll turns +x up */
        ['pitch 90°', pose([DEG_90, 0, 0]), [0, 0, 100], [0, -100, 0]],
        ['roll 90°', pose([0, 0, DEG_90]), [100, 0, 0], [0, 100, 0]],
        /* the order: z, then x, then y (the matrix's rows), so pitch and yaw together aren't commutative */
        ['pitch and yaw 90°', pose([DEG_90, DEG_90, 0]), [100, 200, 300], [200, -300, -100]],
        ['scale 140%, then the move', pose([0, DEG_90, 0], [5, 6, 7], Math.fround(1.4)), [100, 10, 0], [5, 20, -133]],
        /* kept as an s16, as the game stores it */
        ['a vertex past the s16 range', pose([0, 0, 0], [32000, 0, 0]), [1000, 0, 0], [-32536, 0, 0]],
    ])('%s', (_, p, v, expected) => {
        expect(moved(p, [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0])).toEqual(expected);
    });

    it('builds the rows of the game matrix, scaled per row, in f32', () => {
        const [x, y, z, t] = transformRows(pose([0, DEG_45, 0], [1, 2, 3], 2));
        const s = Math.fround(Math.SQRT1_2);
        expect([x, y, z, t]).toEqual([
            [2 * s, 0, -2 * s],
            [0, 2, 0],
            [2 * s, -0, 2 * s],
            [1, 2, 3],
        ]);
    });

    it("holds the game's sine table: exact zeros at multiples of a half turn, ±1 at the quarters", () => {
        expect(SINE_TABLE).toHaveLength(0x1400);
        expect([SINE_TABLE[0], SINE_TABLE[0x400], SINE_TABLE[0x800], SINE_TABLE[0xc00], SINE_TABLE[0x1000]]).toEqual([0, 1, 0, -1, 0]);
    });

    /* f32 bit patterns of gSineTable entries, from include/trig_tables.inc.c */
    it.each([
        [0x001, 0x3ac90fd5],
        [0x200, 0x3f3504f3],
        [0x13ff, 0x3f7fffec],
    ])("holds gSineTable[%i]'s exact f32", (i, bits) => {
        const v = new DataView(new ArrayBuffer(4));
        v.setFloat32(0, SINE_TABLE[i] ?? NaN);
        expect(v.getUint32(0)).toBe(bits);
    });
});

/* a 200-unit square floor around the model's origin, a wall, and a flowing-water floor with a force word */
const MODEL = words16(
    0x40, 5,
    -100, 0, -100,
    100, 0, -100,
    100, 0, 100,
    -100, 0, 100,
    0, 100, -100,
    0x00, 3, 0, 3, 2, 0, 2, 1, 0, 1, 4,
    0x0e, 1, 0, 3, 2, 7,
    0x41,
    0x42,
);

describe('an object collision model (load_object_collision_model)', () => {
    it('reads its vertices placed by the pose, then its surfaces up to TERRAIN_LOAD_CONTINUE', () => {
        const surfaces = objectSurfaces(MODEL, pose([0, DEG_90, 0], [1000, 50, 0]));
        expect(surfaces.map(s => [s.type, s.kind])).toEqual([
            [0, 'floor'],
            [0, 'floor'],
            [0, 'wall'],
            [0x0e, 'floor'],
        ]);
        /* the model's (-100, -100) corner, turned a quarter (x' = z, z' = −x) and moved */
        expect(surfaces[0]?.corners).toEqual([
            [900, 50, 100],
            [1100, 50, 100],
            [1100, 50, -100],
        ]);
    });

    it.each([
        ['a model not starting with its vertices', words16(0x00, 1, 0, 0, 0, 0x41), /does not start with its vertices/],
        ['more vertices than the game buffers', words16(0x40, 201), /201 vertices; the game's buffer holds 200/],
        ['a section that is no surface type', words16(0x40, 0, 0x42), /section 0x42 is not a surface type/],
        ['a vertex past the list', words16(0x40, 1, 0, 0, 0, 0x00, 1, 0, 0, 1, 0x41), /a vertex past its 1/],
        ['a model with no TERRAIN_LOAD_CONTINUE', words16(0x40, 0, 0x00, 0), /runs past its segment/],
    ])('refuses %s', (_, bytes, error) => {
        expect(() => objectSurfaces(bytes, pose([0, 0, 0]))).toThrow(error);
    });
});

/* behaviour commands, as data/behavior_data.c's macros lay them out */
const BEGIN = 0x00000000;
const BEGIN_LOOP = 0x08000000;
const BREAK = 0x0a000000;
const DEACTIVATE = 0x1d000000;
const RETURN = 0x03000000;
const RAND_RSHIFT = 0x13;
const call = (address: number) => [0x02000000, address];
const goto = (address: number) => [0x04000000, address];
const native = (address: number) => [0x0c000000, address];
const collisionAt = (address: number) => [0x2a000000, address];
const field = (op: number, f: number, value: number) => ((op << 24) | (f << 16) | (value & 0xffff)) >>> 0;
const ADD_FLOAT = 0x0d;
const SET_FLOAT = 0x0e;
const ADD_INT = 0x0f;
const SET_INT = 0x10;
const OR_INT = 0x11;
const POS_Y = C.O_POS_INDEX + 1;
const YAW_FIELD = C.O_FACE_ANGLE_INDEX + 1;
const scale = (percent: number) => (0x32000000 | percent) >>> 0;
const MODEL_ADDRESS = 0x07000100;

/* a behaviour segment with these scripts at 0x13000000, 0x13000100, … */
function behaviours(...scripts: number[][]): Uint8Array {
    const out = new Uint8Array(scripts.length * 0x100);
    scripts.forEach((s, i) => out.set(words32(...s), i * 0x100));
    return out;
}
const placed = (behaviour = 0x13000000, param2 = 0, angles: Vec3 = [0, DEG_90, 0]): Placement => ({ behaviour, model: 0, position: [100, 200, 300], angles, param1: 0, param2, acts: 0x3f });
/* a floor 50 below wherever DROP_TO_FLOOR probes from (200 above the object) */
const probes: Vec3[] = [];
const floorBelow = (x: number, y: number, z: number) => {
    probes.push([x, y, z]);
    return y - 250;
};
const solid = (scripts: number[][], p: Placement = placed()) => solidObjectOf(behaviours(...scripts), p, floorBelow);
const DROP_TO_FLOOR = 0x1e000000;

describe("which objects carry collision, and their pose (the behaviour's init)", () => {
    it('loads the model a script names before its loop, at the spawn pose', () => {
        expect(solid([[BEGIN, ...collisionAt(MODEL_ADDRESS), BEGIN_LOOP]])).toEqual({ collision: MODEL_ADDRESS, pose: { position: [100, 200, 300], angles: [0, DEG_90, 0], scale: 1 } });
    });

    it('follows SCALE, SET_/ADD_FLOAT on the position and SET_/ADD_INT on the angles, in order', () => {
        const script = [
            BEGIN,
            ...collisionAt(MODEL_ADDRESS),
            scale(140),
            field(ADD_FLOAT, POS_Y, 1),
            field(SET_FLOAT, C.O_POS_INDEX, -50),
            field(ADD_INT, YAW_FIELD, -0x1000),
            field(SET_INT, C.O_FACE_ANGLE_INDEX, 0xe958),
            /* a field that is no part of the pose */
            field(SET_INT, 0x30, 7),
            BEGIN_LOOP,
        ];
        expect(solid([script])?.pose).toEqual({ position: [-50, 201, 300], angles: [-0x16a8, 0x3000, 0], scale: Math.fround(1.4) });
    });

    it('follows CALL and RETURN, and GOTO into the middle of another script', () => {
        const setYaw = [field(SET_INT, YAW_FIELD, 0x1234), RETURN];
        const common = [BEGIN, ...collisionAt(0x07000200), ...call(0x13000200), BEGIN_LOOP];
        /* a script of its own model that jumps past the other's BEGIN and model */
        const entry = [BEGIN, ...collisionAt(MODEL_ADDRESS), ...goto(0x1300010c)];
        expect(solid([entry, common, setYaw])).toEqual({ collision: MODEL_ADDRESS, pose: { position: [100, 200, 300], angles: [0, 0x1234, 0], scale: 1 } });
    });

    it.each([
        ['a script with no model', [BEGIN, BEGIN_LOOP]],
        ['a script that loads a model, then ends', [BEGIN, ...collisionAt(MODEL_ADDRESS), BREAK]],
        ['a script that despawns its object', [BEGIN, ...collisionAt(MODEL_ADDRESS), DEACTIVATE]],
        /* a pose no rule follows doesn't matter to an object with no collision */
        ['a random yaw with no model', [BEGIN, field(RAND_RSHIFT, YAW_FIELD, 0), 0x00010000, BEGIN_LOOP]],
        ['an unread native with no model', [BEGIN, ...native(0x80300000), BEGIN_LOOP]],
    ])('counts no collision for %s', (_, script) => {
        expect(solid([script])).toBeNull();
    });

    it.each([
        ['Whomp\'s Fortress\'s small bomp (a quarter turn back)', S.bhv_small_bomp_init, 0, [100, 200, 300], 0],
        ["Whomp's Fortress's sliding platform (a quarter turn back, 2 along x)", S.bhv_wf_sliding_platform_init, 0, [102, 200, 300], 0],
        ['the high pyramid wall', S.bhv_ssl_moving_pyramid_wall_init, C.PYRAMID_WALL_BP_POSITION_HIGH, [100, 200, 300], DEG_90],
        ['the middle pyramid wall (256 down)', S.bhv_ssl_moving_pyramid_wall_init, C.PYRAMID_WALL_BP_POSITION_MIDDLE, [100, -56, 300], DEG_90],
        ['the low pyramid wall (512 down)', S.bhv_ssl_moving_pyramid_wall_init, C.PYRAMID_WALL_BP_POSITION_LOW, [100, -312, 300], DEG_90],
        ['a native read to leave the pose alone (bhv_door_init)', S.bhv_door_init, 0, [100, 200, 300], DEG_90],
    ])('follows the native init of %s', (_, address, param2, position, yaw) => {
        const result = solid([[BEGIN, ...collisionAt(MODEL_ADDRESS), ...native(address), BEGIN_LOOP]], placed(0x13000000, param2));
        expect(result?.pose).toEqual({ position, angles: [0, yaw, 0], scale: 1 });
    });

    it.each([
        ["Tall, Tall Mountain's", S.bhv_ttm_rolling_log_init],
        ["Lethal Lava Land's", S.bhv_lll_rolling_log_init],
    ])('levels %s rolling log (o->oFaceAnglePitch = 0)', (_, address) => {
        const result = solid([[BEGIN, ...collisionAt(MODEL_ADDRESS), ...native(address), BEGIN_LOOP]], placed(0x13000000, 0, [0x1000, 0x2000, 0x300]));
        expect(result?.pose.angles).toEqual([0, 0x2000, 0x300]);
    });

    it('wraps a turned yaw to an s16: a small bomp placed at −0x8000 faces 0x4000', () => {
        const result = solid([[BEGIN, ...collisionAt(MODEL_ADDRESS), ...native(S.bhv_small_bomp_init), BEGIN_LOOP]], placed(0x13000000, 0, [0, -0x8000, 0]));
        expect(result?.pose.angles).toEqual([0, 0x4000, 0]);
    });

    it('drops to the floor find_floor_height finds 200 above it, then follows the commands after', () => {
        probes.length = 0;
        const result = solid([[BEGIN, ...collisionAt(MODEL_ADDRESS), DROP_TO_FLOOR, field(ADD_FLOAT, POS_Y, 1), BEGIN_LOOP]]);
        expect(probes).toEqual([[100, 400, 300]]);
        expect(result?.pose.position).toEqual([100, 151, 300]);
    });

    it.each([
        ['an OR on its position', [BEGIN, ...collisionAt(MODEL_ADDRESS), field(OR_INT, C.O_POS_INDEX, 1), BEGIN_LOOP], /writes its position/],
        ['a float written to an angle', [BEGIN, ...collisionAt(MODEL_ADDRESS), field(SET_FLOAT, YAW_FIELD, 1), BEGIN_LOOP], /writes its angle/],
        ['a random angle', [BEGIN, ...collisionAt(MODEL_ADDRESS), field(RAND_RSHIFT, YAW_FIELD, 0), 0x00010000, BEGIN_LOOP], /command 0x13 at 0x\w+ writes its angle/],
        ['a move in a repeat', [BEGIN, ...collisionAt(MODEL_ADDRESS), 0x05000002, field(ADD_FLOAT, POS_Y, 1), 0x06000000, BEGIN_LOOP], /in a repeat/],
        ['a native that turns it in a repeat', [BEGIN, ...collisionAt(MODEL_ADDRESS), 0x05000002, ...native(S.bhv_small_bomp_init), 0x06000000, BEGIN_LOOP], /moves it in a repeat/],
        ['a drop to the floor in a repeat', [BEGIN, ...collisionAt(MODEL_ADDRESS), 0x05000002, DROP_TO_FLOOR, 0x06000000, BEGIN_LOOP], /DROP_TO_FLOOR at 0x\w+ is in a repeat/],
        ['a native nobody read', [BEGIN, ...collisionAt(MODEL_ADDRESS), ...native(0x80300000), BEGIN_LOOP], /native 0x80300000 at 0x\w+ is unread/],
        ['an unknown command', [BEGIN, 0x38000000], /unknown command 0x38/],
        ['a return from no call', [BEGIN, RETURN], /returns from no call/],
        ['a jump out of segment 0x13', [BEGIN, ...goto(0x07000000)], /0x7000000 is not in segment 0x13/],
        ['a script that runs off the segment', [BEGIN], /runs past segment 0x13/],
        ['a script that never reaches its loop', [...goto(0x13000000)], /does not reach its loop/],
    ])('refuses a solid object with %s', (_, script, error) => {
        expect(() => solid([script])).toThrow(error);
    });

    it('refuses a moving pyramid wall of a position its init does not know', () => {
        expect(() => solid([[BEGIN, ...collisionAt(MODEL_ADDRESS), ...native(S.bhv_ssl_moving_pyramid_wall_init), BEGIN_LOOP]], placed(0x13000000, 7))).toThrow(
            /parameter 7, not a position/,
        );
    });

    it('places the collision model each solid object loads, and nothing for the rest, keeping the model id it is drawn with', () => {
        const segments = new Map([
            [0x13, behaviours([BEGIN, ...collisionAt(MODEL_ADDRESS), BEGIN_LOOP], [BEGIN, BEGIN_LOOP])],
            [0x07, new Uint8Array([...new Uint8Array(0x100), ...MODEL])],
        ]);
        const solids = solidObjects([{ ...placed(0x13000000), model: 0x39 }, placed(0x13000100)], segments, floorBelow);
        expect(solids.map(s => [s.model, s.collision, s.pose.position])).toEqual([[0x39, MODEL_ADDRESS, [100, 200, 300]]]);
        expect(solidObjectSurfaces(solids, segments)).toHaveLength(4);
        expect(() => solidObjects([placed()], new Map(), floorBelow)).toThrow(/behaviour segment \(0x13\) is not loaded/);
    });
});

const MACRO_PRESETS: MacroPreset[] = [
    { behaviour: 0x13000000, model: 0, param: 0 },
    { behaviour: 0x13000100, model: 0x16, param: 0x0102 },
];
/* a macro object: the preset id + 31 in the low 9 bits, the rotation's top 7 bits above */
const macro = (preset: number, rotation: number, x: number, y: number, z: number, params: number) => [((rotation >> 1) << 9) | (preset + 31), x, y, z, params];

describe('macro objects (spawn_macro_objects)', () => {
    it("spawns each with its preset's behaviour, its rotation as a yaw, and its parameter's low byte as the second", () => {
        expect(macroPlacements(words16(...macro(0, 0x40, 1, 2, 3, 0x0005), ...macro(1, 0, 4, 5, 6, 0x0305), -1), MACRO_PRESETS)).toEqual([
            { behaviour: 0x13000000, model: 0, position: [1, 2, 3], angles: [0, 0x4000, 0], param1: 0, param2: 5, acts: 0x3f },
            /* a preset with a param replaces the low byte; the high byte never reaches oBhvParams' top byte */
            { behaviour: 0x13000100, model: 0x16, position: [4, 5, 6], angles: [0, 0, 0], param1: 0, param2: 2, acts: 0x3f },
        ]);
    });

    it('skips one already killed (RESPAWN_INFO_DONT_RESPAWN in the high byte), and stops at a preset below 31', () => {
        expect(macroPlacements(words16(...macro(0, 0, 1, 2, 3, 0xff00), ...macro(0, 0, 7, 8, 9, 0), 0x001e, 0, 0, 0, 0, ...macro(0, 0, 1, 1, 1, 0), -1), MACRO_PRESETS)).toEqual([
            { behaviour: 0x13000000, model: 0, position: [7, 8, 9], angles: [0, 0, 0], param1: 0, param2: 0, acts: 0x3f },
        ]);
    });

    it.each([
        ['the hardcoded list format', words16(5, 0, 0, 0, 0, -1), /hardcoded list format/],
        ['a preset past the table', words16(...macro(2, 0, 0, 0, 0, 0), -1), /preset 2 is past the table's 2/],
        ['a list with no end', words16(...macro(0, 0, 0, 0, 0, 0)), /runs past its segment/],
    ])('refuses %s', (_, bytes, error) => {
        expect(() => macroPlacements(bytes, MACRO_PRESETS)).toThrow(error);
    });

    it.each([
        [0x00, 0],
        [0x40, 0x4000],
        [0x80, -0x8000],
        [0x3f, 0x4000],
        [0x7f, -0x8000],
        [0xbf, -0x4000],
        [0xff, 0],
        [0x1ff, 0],
        [0x20, 0x2000],
    ])('converts rotation %i to the yaw %i (convert_rotation)', (rotation, yaw) => {
        expect(convertRotation(rotation)).toBe(yaw);
    });
});

describe('special objects (spawn_special_objects)', () => {
    const presets: SpecialPresets = {
        types: new Map([[0, 1], [5, 1], [6, 2], [7, 4], [0xff, 0]]),
        behaviours: new Map([[0, 0], [5, 0x13000100], [6, 0x13000200], [7, 0x13000300], [0xff, 0]]),
        defParams: new Map([[0, 0], [5, 9], [6, 9], [7, 3], [0xff, 0]]),
        models: new Map([[0, 0], [5, 0x03], [6, 0], [7, 0], [0xff, 0]]),
        at: 0,
    };

    it('spawns each with its preset behaviour, turned by its rotation, and none for a null preset', () => {
        expect(specialPlacements([{ preset: 5, position: [1, 2, 3], rotation: 0x80, params: 0 }, { preset: 0, position: [0, 0, 0], rotation: 0, params: 0 }], presets)).toEqual([
            { behaviour: 0x13000100, model: 0x03, position: [1, 2, 3], angles: [0, -0x8000, 0], param1: 0, param2: 0, acts: 0x3f },
        ]);
    });

    /* SPTYPE_PARAMS_AND_YROT: oBhvParams = params << 16; SPTYPE_DEF_PARAM_AND_YROT: defParam << 24 */
    it("takes the first parameter from a type 2's params word and a type 4's defParam, and no other type's", () => {
        const objects = [
            { preset: 6, position: [0, 0, 0] as const, rotation: 0, params: 0x0a0b },
            { preset: 7, position: [0, 0, 0] as const, rotation: 0, params: 0 },
            { preset: 5, position: [0, 0, 0] as const, rotation: 0, params: 0x0a0b },
        ];
        expect(specialPlacements(objects, presets).map(p => p.param1)).toEqual([0x0a, 3, 0]);
    });

    it('refuses a preset the table lacks', () => {
        expect(() => specialPlacements([{ preset: 9, position: [0, 0, 0], rotation: 0, params: 0 }], presets)).toThrow(/preset 0x9 is not in the table/);
    });
});

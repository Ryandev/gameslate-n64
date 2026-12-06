import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, SIZES } from './addresses.js';
import { mapPathsStarted, readModelScripts, readPathRewards, type ModelScript } from './scripts.js';

/* hand-made files, big-endian s16s as the game reads them */
const s16s = (...values: number[]) => {
    const out = new Uint8Array(values.length * 2);
    values.forEach((v, i) => new DataView(out.buffer).setInt16(i * 2, v));
    return out;
};
const concat = (...parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
};
const zeros = (n: number) => new Uint8Array(n);

/* a condition and a command are four s16 each (CsCond, CsCmd) */
const cond = (op: number) => s16s(op, 1, 2, 3);
const cmd = (op: number, a: number, b: number, c: number) => s16s(op, a, b, c);

describe('the model scripts (scripts.ts)', () => {
    /* two models: the first with two nodes, the second with none */
    const FILE = concat(
        s16s(2),
        s16s(41, 2, 7),
        s16s(1),
        cond(13),
        s16s(2),
        cmd(C.CS_CMD_CAM_PATH_START, 4, 1, 0),
        cmd(C.CS_CMD_SAVE_FLAG_SET, 0x17c, 1, 0),
        s16s(0),
        s16s(1),
        cmd(C.CS_CMD_PLAYER_EVENT, C.PLAYER_EVENT_SPARKLE_MAP_EXIT, 53, 2),
        s16s(9, 0, 0),
    );

    it('reads each model\'s nodes and their commands, skipping the conditions', () => {
        expect(SIZES.CsCmd).toBe(8);
        expect(readModelScripts(FILE, 'test')).toEqual([
            {
                modelId: 41,
                nodes: [
                    [
                        { op: C.CS_CMD_CAM_PATH_START, a: 4, b: 1, c: 0 },
                        { op: C.CS_CMD_SAVE_FLAG_SET, a: 0x17c, b: 1, c: 0 },
                    ],
                    [{ op: C.CS_CMD_PLAYER_EVENT, a: C.PLAYER_EVENT_SPARKLE_MAP_EXIT, b: 53, c: 2 }],
                ],
            },
            { modelId: 9, nodes: [] },
        ]);
    });

    it('reads no further than its count of models, as csScriptLoad does, and none with no file', () => {
        expect(readModelScripts(concat(FILE, s16s(5, 1, 1, 0)), 'test')).toEqual(readModelScripts(FILE, 'test'));
        expect(readModelScripts(null, 'test')).toEqual([]);
    });

    it('refuses a negative count and a file that runs out', () => {
        expect(() => readModelScripts(s16s(-1), 'test')).toThrow(/test: -1 models/);
        expect(() => readModelScripts(s16s(1, 41, -2, 0), 'test')).toThrow(/-2 nodes of model 41/);
        expect(() => readModelScripts(s16s(1, 41, 1, 0, -1), 'test')).toThrow(/-1 conditions/);
        expect(() => readModelScripts(FILE.subarray(0, FILE.length - 8), 'test')).toThrow(/run past/);
        expect(() => readModelScripts(s16s(2, 41, 0, 0), 'test')).toThrow(/runs past/);
    });
});

describe('the camera paths (scripts.ts)', () => {
    /* a point: two bytes (the second its type), two more, then its payload */
    const point = (type: number, payload: Uint8Array) => concat(new Uint8Array([0, type, 0, 0]), payload);
    const command = (op: number, a: number, b: number, c: number) => {
        const out = new Uint8Array(12);
        const v = new DataView(out.buffer);
        v.setInt32(0, op);
        v.setInt16(4, a);
        v.setInt16(6, b);
        v.setInt16(8, c);
        v.setInt16(10, 0);
        return point(C.CAM_POINT_COMMAND, out);
    };
    const REWARD = 41;
    const OTHER_REWARD = 42;
    /* segments in the first and third lists, one zone, three paths, then the points */
    const counts = new Array<number>(0x18).fill(0);
    counts[0] = 1;
    counts[2] = 2;
    const points = [
        /* 0: a spline with two keys */
        concat(new Uint8Array([0, C.CAM_POINT_SPLINE, 0, 0]), s16s(2), zeros(0x14 - 6), zeros(2 * SIZES.CamSplineKeyPos)),
        /* 1: a bare point: no payload, not counted, but it keeps its index */
        new Uint8Array([0, 8, 0, 0]),
        /* 2: the reward */
        command(C.CAM_PATH_CMD_SPAWN_RESOURCE_ACTOR, 16, 18, REWARD),
        /* 3: the same command with no reward */
        command(C.CAM_PATH_CMD_SPAWN_RESOURCE_ACTOR, 16, 18, 0),
        /* 4: another command, whose c isn't a reward */
        command(C.CAM_PATH_CMD_SPAWN_RESOURCE_ACTOR + 1, 0, 0, OTHER_REWARD),
        /* 5: a spline with a look, one key */
        concat(new Uint8Array([0, C.CAM_POINT_SPLINE_LOOK, 0, 0]), s16s(1), zeros(0x20 - 6), zeros(SIZES.CamSplineKeyPosLook)),
        /* 6: a reward a second path holds too */
        command(0x100 | C.CAM_PATH_CMD_SPAWN_RESOURCE_ACTOR, 16, 18, OTHER_REWARD),
    ];
    /* every point counted but the bare one */
    const FILE = concat(
        s16s(...counts),
        zeros(3 * SIZES.CamPathSeg),
        s16s(1),
        zeros(SIZES.CamZoneEntryFull),
        s16s(3),
        s16s(2, 0, 10, 2, 20),
        s16s(2, 3, 5, 4, 5),
        s16s(2, 1, 5, 6, 0),
        s16s(points.length - 1),
        ...points,
    );
    const padded = concat(FILE, zeros(16 - (FILE.length % 16)));

    it('finds each path\'s rewards through its steps, by the points\' indices, the bare one included', () => {
        expect(SIZES.CamPathSeg).toBe(0x12);
        expect(SIZES.CamZoneEntryFull).toBe(0x1c);
        expect(readPathRewards(padded, 'test')).toEqual(
            new Map([
                [0, [REWARD]],
                [2, [OTHER_REWARD]],
            ]),
        );
        expect(readPathRewards(null, 'test')).toEqual(new Map());
    });

    it('refuses anything but padding after its last point, a negative count and a file that runs out', () => {
        expect(() => readPathRewards(concat(FILE, new Uint8Array([0, 1])), 'test')).toThrow(/test: ends at/);
        expect(() => readPathRewards(concat(FILE, zeros(16)), 'test')).toThrow(/test: ends at/);
        expect(() => readPathRewards(FILE.subarray(0, FILE.length - 4), 'test')).toThrow(/run past/);
        const negative = new Uint8Array(FILE);
        new DataView(negative.buffer).setInt16(0x30 + 3 * SIZES.CamPathSeg, -1);
        expect(() => readPathRewards(negative, 'test')).toThrow(/-1 zones/);
    });
});

describe('the camera paths a map table retypes (scripts.ts)', () => {
    const NO_SEGMENTS = s16s(...new Array<number>(0x18).fill(0));
    /* a file with no segments or zones: its paths, then its points */
    const pathFile = (paths: number[][], points: Uint8Array[], counted: number) =>
        concat(NO_SEGMENTS, s16s(0), s16s(paths.length), ...paths.map(p => s16s(p.length, ...p.flatMap(i => [i, 1]))), s16s(counted), ...points);
    const reward = (c: number) => {
        const out = new Uint8Array(4 + 12);
        const v = new DataView(out.buffer);
        v.setUint8(1, C.CAM_POINT_COMMAND);
        v.setInt32(4, C.CAM_PATH_CMD_SPAWN_RESOURCE_ACTOR);
        v.setInt16(12, c);
        return out;
    };
    const bare = new Uint8Array([0, 8, 0, 0]);

    it('hands out nothing from points 48-53, whose types camLoadPathTable sets after the load', () => {
        const at = [47, 48, 53, 54];
        const points = Array.from({ length: 55 }, (_, i) => (at.includes(i) ? reward(i) : bare));
        const padded = (b: Uint8Array) => concat(b, zeros((16 - (b.length % 16)) % 16));
        expect(readPathRewards(padded(pathFile(at.map(i => [i]), points, at.length)), 'test')).toEqual(
            new Map([
                [0, [47]],
                [3, [54]],
            ]),
        );
    });

    it.each([
        ['-1 steps of path 0', concat(NO_SEGMENTS, s16s(0), s16s(1), s16s(-1))],
        ['-1 points', concat(NO_SEGMENTS, s16s(0), s16s(0), s16s(-1))],
        ['-1 keys of point 0', concat(NO_SEGMENTS, s16s(0), s16s(0), s16s(1), new Uint8Array([0, C.CAM_POINT_SPLINE, 0, 0]), s16s(-1))],
    ])('refuses %s', (message, bytes) => {
        expect(() => readPathRewards(bytes, 'test')).toThrow(`test: ${message}`);
    });
});

describe('the paths a model starts (scripts.ts)', () => {
    const start = (path: number) => ({ op: C.CS_CMD_CAM_PATH_START, a: path, b: 1, c: 0 });
    const global = (on: number) => ({ op: C.CS_CMD_CAM_GLOBAL_PATHS_SET, a: on, b: 0, c: 0 });
    const script = (...nodes: ModelScript['nodes']): ModelScript => ({ modelId: 7, nodes });
    const REWARDING = new Set([16]);

    it.each([
        ['a start', script([start(3)]), [3]],
        ['a start after a switch in its node: a global path', script([global(1), start(16)]), []],
        ['a start before the switch', script([start(16), global(1)]), [16]],
        ['a switch turned off again in the node', script([global(1), global(0), start(16)]), [16]],
        ['each node by itself', script([global(1), start(5)], [start(6)]), [6]],
        ['a start after a node that may switch, on a path with no reward', script([global(1)], [start(4)]), [4]],
    ])('%s', (_, s, paths) => {
        expect(mapPathsStarted(s, REWARDING, 'test')).toEqual(paths);
    });

    it('refuses a rewarding path started after a node that may have switched to the global paths', () => {
        expect(() => mapPathsStarted(script([global(1)], [start(16)]), REWARDING, 'test')).toThrow(/model 7 starts path 16 after a node/);
    });
});

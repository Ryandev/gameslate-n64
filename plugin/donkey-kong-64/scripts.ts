/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';

/*
 * What a Donkey Kong 64 map's scripts hand out, read as the game loads them (dk64 decompilation,
 * CC0). Nothing read here is committed.
 *
 * - The placed models' scripts (asset table 0xA, csScriptLoad, 42630_cutscene_interp.c): a count
 *   of models, each its id (the placement's mapObjectId: modelSlotsLoadMap files each model under
 *   gCsModelIds[mapObjectId]), a count of nodes and a word; each node a count of conditions
 *   (CsCond) and those conditions, then a count of commands (CsCmd) and those commands. Each
 *   update runs a model's nodes in order (csStateUpdate). Nothing past the counted models is read.
 * - The map's camera paths (asset table 8, camLoadPathData, 201B0_camera.c): 0x18 counts of
 *   segments, then from 0x30 the segments (CamPathSeg), a count of zones (CamZoneEntryFull), a
 *   count of paths, each a count of steps (a point index and a frame count each), then a count of
 *   points. A point is two bytes (the second its type), two more, then a payload whose size its
 *   type gives; points of the types camLoadPathData has no case for carry none and aren't counted,
 *   but keep their index; the file must end with the last counted point (but for its padding). A command point (CAM_POINT_COMMAND) runs camPathCommandDispatch on its
 *   three words: the command, then a and b, then c and d, each pair of s16 in one word.
 * - CAM_PATH_CMD_SPAWN_RESOURCE_ACTOR (2C910.c) spawns the actor that holds an item up before the
 *   kong (actorPresentBeforePlayerUpdate, C8C10.c), which spawns a golden banana with reward c's
 *   flag (flagLookupIdByIndex: gRewardDropFlags[c - 1], none for 0).
 */

export interface ScriptCommand {
    op: number;
    a: number;
    b: number;
    c: number;
}

export interface ModelScript {
    /** the placement's mapObjectId */
    modelId: number;
    /** each node's commands, nodes in the order an update runs them */
    nodes: ScriptCommand[][];
}

/* asset files are padded to 16 bytes */
const FILE_ALIGN = 16;
/* camLoadPathData: the first 0x18 path lists' counts, then their segments from 0x30 */
const SEGMENT_LISTS = 0x18;
const SEGMENTS_AT = 0x30;
/* a point's two type bytes and two more before its payload (camCopyPathPayload copies from src + 4) */
const POINT_HEAD = 4;
/* a path step: the point's index and its frames, two s16 */
const STEP_BYTES = 4;
/* a command point's payload: three words */
const COMMAND_BYTES = 0xc;
/* the spline points' headers before their keys (camLoadPathData) */
const SPLINE_LOOK_HEAD = 0x20;
const SPLINE_HEAD = 0x14;
/*
 * camLoadPathTable (201B0_camera.c) loads a map's paths, then sets the types of points 48-53 to
 * its own fade, end, look-ahead, keep-eye, blend and wait points: whatever command the file holds
 * at those indices never runs, so it hands out nothing.
 */
const TABLE_RETYPED_FIRST = 48;
const TABLE_RETYPED_LAST = 53;
/* the payload of each point type camLoadPathData copies (its camCopyPathPayload sizes) */
const PAYLOAD_BYTES: ReadonlyMap<number, number> = new Map([
    [C.CAM_POINT_COMMAND, COMMAND_BYTES],
    [C.CAM_POINT_SFX, 2],
    [C.CAM_POINT_ORBIT, 0xe],
    [C.CAM_POINT_ORBIT_SNAP, 0xe],
    [C.CAM_POINT_ORBIT_KEEP_LOOK, 0xe],
    [C.CAM_POINT_FIXED_EYE, 6],
    [C.CAM_POINT_TETHER, 8],
    [C.CAM_POINT_SEGMENT, 0xc],
]);

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** A cursor over big-endian s16s that refuses to run past its bytes. */
function cursor(bytes: Uint8Array, what: string, start = 0) {
    const view = viewOf(bytes);
    let at = start;
    return {
        s16(): number {
            if (at + 2 > view.byteLength) throw new Error(`${what}: runs past its ${view.byteLength} bytes`);
            at += 2;
            return view.getInt16(at - 2);
        },
        count(noun: string): number {
            const n = this.s16();
            if (n < 0) throw new Error(`${what}: ${n} ${noun}`);
            return n;
        },
        skip(bytes: number, count: number) {
            if (count < 0 || at + bytes * count > view.byteLength) throw new Error(`${what}: ${count} records of ${bytes} bytes run past its ${view.byteLength} bytes`);
            at += bytes * count;
        },
        get at() {
            return at;
        },
        view,
    };
}

/** Refuses anything but the zeros that pad a file to 16 bytes after `end`. */
function endsAt(bytes: Uint8Array, end: number, what: string) {
    const tail = bytes.subarray(end);
    if (tail.length >= FILE_ALIGN || tail.some(b => b !== 0)) throw new Error(`${what}: ends at ${end}, not at its end (${bytes.length})`);
}

/** A map's model scripts; none when it has no script file. */
export function readModelScripts(bytes: Uint8Array | null, what: string): ModelScript[] {
    if (!bytes) return [];
    const c = cursor(bytes, what);
    const models = c.count('models');
    const out: ModelScript[] = [];
    for (let m = 0; m < models; m++) {
        const modelId = c.s16();
        const nodes = c.count(`nodes of model ${modelId}`);
        /* csScriptLoad keeps the word after the node count (CsState.unk9C) */
        c.s16();
        const commandsOf: ScriptCommand[][] = [];
        for (let n = 0; n < nodes; n++) {
            const commands: ScriptCommand[] = [];
            /* c.s16() moves the cursor itself, so each count is taken before its records are skipped */
            const conditions = c.count('conditions');
            c.skip(SIZES.CsCond, conditions);
            const count = c.count('commands');
            const first = c.at;
            c.skip(SIZES.CsCmd, count);
            for (let k = 0; k < count; k++) {
                const at = first + k * SIZES.CsCmd;
                commands.push({
                    op: c.view.getUint16(at + O['CsCmd.op']),
                    a: c.view.getInt16(at + O['CsCmd.a']),
                    b: c.view.getInt16(at + O['CsCmd.b']),
                    c: c.view.getInt16(at + O['CsCmd.c']),
                });
            }
            commandsOf.push(commands);
        }
        out.push({ modelId, nodes: commandsOf });
    }
    /* csScriptLoad reads its count of models and no further: map 0x5D's file has 28 bytes past them */
    return out;
}

/** The reward indices each of a map's camera paths hands out, by path index; none when it has no camera file. */
export function readPathRewards(bytes: Uint8Array | null, what: string): Map<number, number[]> {
    const out = new Map<number, number[]>();
    if (!bytes) return out;
    const c = cursor(bytes, what);
    let segments = 0;
    for (let i = 0; i < SEGMENT_LISTS; i++) segments += c.count('segments');
    c.skip(1, SEGMENTS_AT - c.at);
    c.skip(SIZES.CamPathSeg, segments);
    const zones = c.count('zones');
    c.skip(SIZES.CamZoneEntryFull, zones);
    const pathCount = c.count('paths');
    const paths: number[][] = [];
    for (let p = 0; p < pathCount; p++) {
        const steps = c.count(`steps of path ${p}`);
        const points: number[] = [];
        for (let s = 0; s < steps; s++) {
            points.push(c.s16());
            /* the step's frames */
            c.s16();
        }
        paths.push(points);
    }
    const rewardsAt = new Map<number, number[]>();
    let counted = c.count('points');
    for (let point = 0; counted > 0; point++) {
        const start = c.at;
        c.skip(1, POINT_HEAD);
        const type = c.view.getUint8(start + 1);
        const payload = PAYLOAD_BYTES.get(type);
        if (payload !== undefined) {
            const at = c.at;
            c.skip(1, payload);
            if (type === C.CAM_POINT_COMMAND && (c.view.getInt32(at) & 0xff) === C.CAM_PATH_CMD_SPAWN_RESOURCE_ACTOR) {
                /* the third word's high half: camPathCommandDispatch's c */
                const reward = c.view.getInt16(at + 8);
                const retyped = point >= TABLE_RETYPED_FIRST && point <= TABLE_RETYPED_LAST;
                if (reward !== 0 && !retyped) rewardsAt.set(point, [...(rewardsAt.get(point) ?? []), reward]);
            }
        } else if (type === C.CAM_POINT_SPLINE_LOOK || type === C.CAM_POINT_SPLINE) {
            const look = type === C.CAM_POINT_SPLINE_LOOK;
            const keys = c.count(`keys of point ${point}`);
            c.skip(1, (look ? SPLINE_LOOK_HEAD : SPLINE_HEAD) - POINT_HEAD - 2);
            c.skip(look ? SIZES.CamSplineKeyPosLook : SIZES.CamSplineKeyPos, keys);
        } else {
            /* camLoadPathData's default: any other type (look-ahead, wait, end, fade, and 0 in the ROM) carries nothing and isn't counted */
            continue;
        }
        counted--;
    }
    endsAt(bytes, c.at, what);
    paths.forEach((points, p) => {
        const rewards = points.flatMap(point => rewardsAt.get(point) ?? []);
        if (rewards.length > 0) out.set(p, rewards);
    });
    return out;
}

/**
 * The paths a model's script starts on its map's own camera paths: CS_CMD_CAM_PATH_START, unless
 * the update has switched to the global paths (CS_CMD_CAM_GLOBAL_PATHS_SET; csStateEndUpdate
 * switches back after each model). A node runs its commands in order once its conditions hold, so
 * a switch earlier in the same node always applies; one in an earlier node applies only when that
 * node's conditions held, so a start after it is refused when the map's path of that number hands
 * out a reward.
 */
export function mapPathsStarted(script: ModelScript, rewarding: ReadonlySet<number>, what: string): number[] {
    let earlierNodeSwitched = false;
    const out: number[] = [];
    for (const commands of script.nodes) {
        let switched = false;
        for (const cmd of commands) {
            if (cmd.op === C.CS_CMD_CAM_GLOBAL_PATHS_SET) switched = cmd.a !== 0;
            if (cmd.op !== C.CS_CMD_CAM_PATH_START || switched) continue;
            if (earlierNodeSwitched && rewarding.has(cmd.a)) {
                throw new Error(`${what}: model ${script.modelId} starts path ${cmd.a} after a node that may switch to the global paths, so whose path it is isn't known`);
            }
            out.push(cmd.a);
        }
        earlierNodeSwitched ||= commands.some(cmd => cmd.op === C.CS_CMD_CAM_GLOBAL_PATHS_SET && cmd.a !== 0);
    }
    return out;
}

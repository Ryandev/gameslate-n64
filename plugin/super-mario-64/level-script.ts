/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { mio0Decode } from '../mio0.js';
import type { Rom } from '../rom.js';
import { DONT_RESPAWN_MASK } from './levels.js';

/*
 * Where each level's collision data sits in the ROM, found the way the game loads it
 * (src/engine/level_script.c, include/level_commands.h, levels/scripts.c):
 *
 * - The intro ends with EXIT_AND_EXECUTE(0x15, scripts segment ROM start, end,
 *   level_main_scripts_entry). Every such command in the ROM must name the same segment.
 * - level_main_scripts_entry JUMP_LINKs to script_exec_level_table: one JUMP_IF(OP_EQ, level,
 *   script_exec_<level>) per level, each an EXECUTE(0x0E, ROM start, end, level_<level>_entry)
 *   that loads the level's script raw into segment 0x0E.
 * - Before that jump, level_main_scripts_entry loads the segments every level shares: the
 *   behaviour scripts (0x13) and the common actors' data (0x03, 0x04).
 * - A level's script loads its data segments (LOAD_RAW raw, LOAD_MIO0 MIO0-packed), then for each
 *   AREA(index, geo) gives TERRAIN(collision), a segmented address, before END_AREA. MARIO_POS
 *   is where the level starts Mario.
 * - Inside an AREA, OBJECT_WITH_ACTS places an object (level_cmd_place_object: its model, x, y,
 *   z and angles in degrees, which the game turns into s16 angle units as `deg * 0x8000 / 180`,
 *   its behaviour parameter and its behaviour script) for the acts its mask names, and
 *   MACRO_OBJECTS points at the area's macro object list (level_cmd_set_macro_objects).
 * - LOAD_MODEL_FROM_GEO(model, geo) says which geo layout a model id draws, and
 *   LOAD_MODEL_FROM_DL(model, list, layer) which one display list, on which layer
 *   (level_cmd_load_model_from_geo and _dl, which ignore an id of 256 or more): an object is
 *   drawn with its model's. level_main_scripts_entry loads some for every level before the level
 *   table; a level's script loads its own, and JUMP_LINKs to the global scripts (0x15,
 *   script_func_global_N) that load nothing else.
 *
 * A command is an opcode byte and its length in bytes; arguments are big-endian.
 */

const CMD = {
    EXECUTE: 0x00,
    EXIT_AND_EXECUTE: 0x01,
    EXIT: 0x02,
    JUMP: 0x05,
    JUMP_LINK: 0x06,
    RETURN: 0x07,
    JUMP_IF: 0x0c,
    LOAD_RAW: 0x17,
    LOAD_MIO0: 0x18,
    LOAD_MIO0_TEXTURE: 0x1a,
    LOAD_MODEL_FROM_DL: 0x21,
    LOAD_MODEL_FROM_GEO: 0x22,
    AREA: 0x1f,
    END_AREA: 0x20,
    OBJECT: 0x24,
    MARIO_POS: 0x2b,
    TERRAIN: 0x2e,
    MACRO_OBJECTS: 0x39,
} as const;

/*
 * Each command's length in bytes, by opcode (the macros of include/level_commands.h). 0x23
 * (CMD23, unused) is left out: its macro writes opcode 0x22, so its real length is unknown.
 */
const COMMAND_BYTES: ReadonlyMap<number, number> = new Map([
    ...[0x02, 0x03, 0x04, 0x07, 0x08, 0x09, 0x0a, 0x0f, 0x10, 0x13, 0x14, 0x15, 0x19, 0x1b, 0x1c, 0x1d, 0x1e, 0x20].map(op => [op, 0x04] as const),
    ...[0x29, 0x2a, 0x2c, 0x2d, 0x30, 0x31, 0x32, 0x34, 0x35, 0x37, 0x38, 0x3c].map(op => [op, 0x04] as const),
    ...[0x05, 0x06, 0x0b, 0x0e, 0x11, 0x12, 0x1f, 0x21, 0x22, 0x26, 0x27, 0x2e, 0x2f, 0x33, 0x36, 0x39].map(op => [op, 0x08] as const),
    ...[0x0c, 0x0d, 0x17, 0x18, 0x1a, 0x25, 0x28, 0x2b, 0x3a, 0x3b].map(op => [op, 0x0c] as const),
    ...[0x00, 0x01, 0x16].map(op => [op, 0x10] as const),
    [0x24, 0x18] as const,
]);

/*
 * Commands that change where a script goes next, other than the JUMP_LINK and the ends (EXIT,
 * RETURN) a level script is read through: EXECUTE, EXIT_AND_EXECUTE, JUMP, JUMP_LINK_PUSH_ARG,
 * JUMP_N_TIMES, LOOP_BEGIN, LOOP_UNTIL, JUMP_IF, JUMP_LINK_IF, SKIP_IF, SKIP. No level script
 * of the US ROM uses one; a script that does would be read wrong, so it is refused.
 */
const UNFOLLOWED: ReadonlySet<number> = new Set([0x00, 0x01, 0x05, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f]);
const LEVEL_SCRIPT_ENDS: ReadonlySet<number> = new Set([CMD.EXIT, CMD.RETURN]);
/* where a straight read of the scripts segment's flow stops */
const SCRIPT_ENDS: ReadonlySet<number> = new Set([CMD.EXIT, CMD.EXIT_AND_EXECUTE, CMD.JUMP, CMD.RETURN]);

const OP_EQ = 2;
const SCRIPTS_SEGMENT = 0x15;
const LEVEL_SCRIPT_SEGMENT = 0x0e;
const EXECUTE_BYTES = 0x10;
/* a script that runs this far without ending is not a script */
const MAX_COMMANDS = 4096;
const SEGMENT_SHIFT = 24;
const OFFSET_MASK = 0xffffff;
/* level_cmd_place_object: an angle in degrees becomes deg * 0x8000 / 180 */
const HALF_TURN = 0x8000;
const HALF_TURN_DEG = 180;
const BYTE = 0xff;
/* level_cmd_place_object: acts 1..6 test bits 0..5 (1 << (gCurrActNum - 1)), so an object with
 * none of them set is placed in no act */
export const ACT_BITS = 0x3f;
/* OBJECT's acts byte (level_commands.h), which level_cmd_place_object reads as every act, the
 * sixth included: (acts & 1 << (act - 1)) || acts == 0x1F */
const ALL_ACTS = 0x1f;

/** What a model id draws (gLoadedGraphNodes): a geo layout, or one display list on a layer. */
export type Model = { kind: 'geo'; address: number } | { kind: 'list'; address: number; layer: number };
export type Models = ReadonlyMap<number, Model>;

/* level_cmd_load_model_from_dl: the model id in the low 12 bits, the layer above them */
const MODEL_ID_MASK = 0x0fff;
const LAYER_SHIFT = 12;
/* gLoadedGraphNodes holds 256 */
const MODEL_IDS = 256;

/** The model a LOAD_MODEL_FROM_GEO or _DL command loads, and its id; null for another command, or an id the game ignores. */
function modelLoad(op: number, view: DataView): { id: number; model: Model } | null {
    if (op === CMD.LOAD_MODEL_FROM_GEO) {
        const id = view.getInt16(2);
        return id < MODEL_IDS ? { id, model: { kind: 'geo', address: view.getUint32(4) } } : null;
    }
    if (op !== CMD.LOAD_MODEL_FROM_DL) return null;
    const id = view.getUint16(2) & MODEL_ID_MASK;
    return id < MODEL_IDS ? { id, model: { kind: 'list', address: view.getUint32(4), layer: view.getUint16(2) >> LAYER_SHIFT } } : null;
}

/** Segments as the scripts loaded them: their bytes, by segment number. */
export type Segments = ReadonlyMap<number, Uint8Array>;

/** An object as the game spawns it, before its behaviour runs (objects.ts). */
export interface Placement {
    /** its behaviour script, a segmented address (segment 0x13) */
    behaviour: number;
    /** the model id it is drawn with (0 for none); LOAD_MODEL_FROM_GEO says which geo layout that is */
    model: number;
    position: readonly [number, number, number];
    /** pitch, yaw and roll in s16 angle units (0x10000 a turn) */
    angles: readonly [number, number, number];
    /** oBhvParams >> 24 (oBhvParams1stByte) */
    param1: number;
    /** oBhvParams2ndByte */
    param2: number;
    /** the acts it is placed in: bit n - 1 for act n (OBJECT_WITH_ACTS), all six for the rest */
    acts: number;
}

export interface Sm64Area {
    index: number;
    /** the area's geo layout (AREA), a segmented address */
    geo: number;
    /** the area's collision data (TERRAIN), from its start to the end of its segment */
    collision: Uint8Array;
    /** the objects its OBJECT commands place in some act and that spawn on a fresh load */
    objects: Placement[];
    /** its macro object list (MACRO_OBJECTS), from its start to the end of its segment */
    macroObjects: Uint8Array | null;
}

export interface Sm64LevelData {
    areas: Sm64Area[];
    /** MARIO_POS: the area and point the level starts Mario at */
    start: { area: number; x: number; y: number; z: number } | null;
    /** the segments loaded once the level script has run, the shared ones included */
    segments: Segments;
    /** what each model id draws once the level script has run: the shared models, then its own */
    models: Models;
}

export interface LevelScript {
    segment: Uint8Array;
    entry: number;
    /** the segments level_main_scripts_entry loads before it reaches the level table, and the
     * scripts segment (0x15) itself */
    shared: Segments;
    /** the models level_main_scripts_entry loads before the level table */
    models: Models;
}

const hex = (n: number) => `0x${n.toString(16)}`;
const segmentOf = (address: number) => address >>> SEGMENT_SHIFT;

/** The bytes a segmented address points at, to the end of its segment. */
export function resolve(segments: Segments, address: number): Uint8Array {
    const seg = segmentOf(address);
    const bytes = segments.get(seg);
    if (!bytes) throw new Error(`segment ${hex(seg)} is not loaded (address ${hex(address)})`);
    const offset = address & OFFSET_MASK;
    if (offset >= bytes.length) throw new Error(`${hex(address)} is past the end of segment ${hex(seg)}`);
    return bytes.subarray(offset);
}

function romRange(rom: Rom, start: number, end: number): Uint8Array {
    if (start >= end || end > rom.bytes.length) throw new Error(`ROM range ${hex(start)}..${hex(end)} is not in the ROM`);
    return rom.bytes.subarray(start, end);
}

interface Command {
    op: number;
    /** its byte offset from the script's start */
    at: number;
    /** the command's bytes, its opcode and length first */
    view: DataView;
}

/** Each command of a script from the start of `bytes`; the caller stops at the script's end. */
function* commands(bytes: Uint8Array, what: string): Generator<Command> {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    for (let n = 0; n < MAX_COMMANDS; n++) {
        if (at + 2 > bytes.length) throw new Error(`${what} runs past its segment`);
        const op = view.getUint8(at);
        const length = view.getUint8(at + 1);
        const expected = COMMAND_BYTES.get(op);
        if (expected === undefined) throw new Error(`${what}: unknown command ${hex(op)} at offset ${hex(at)}`);
        if (length !== expected) throw new Error(`${what}: command ${hex(op)} at offset ${hex(at)} has length ${length}, not ${expected}`);
        if (at + length > bytes.length) throw new Error(`${what}: command ${hex(op)} at offset ${hex(at)} runs past its segment`);
        yield { op, at, view: new DataView(bytes.buffer, bytes.byteOffset + at, length) };
        at += length;
    }
    throw new Error(`${what} does not end`);
}

/** The scripts segment (0x15) the intro hands over to, from every EXIT_AND_EXECUTE naming it. */
function scriptsSegment(rom: Rom): { bytes: Uint8Array; entry: number } {
    const { view } = rom;
    const found = new Map<string, { start: number; end: number; entry: number }>();
    for (let at = 0; at + EXECUTE_BYTES <= rom.bytes.length; at += 4) {
        if (view.getUint8(at) !== CMD.EXIT_AND_EXECUTE || view.getUint8(at + 1) !== EXECUTE_BYTES) continue;
        if (view.getUint16(at + 2) !== SCRIPTS_SEGMENT) continue;
        const segment = { start: view.getUint32(at + 4), end: view.getUint32(at + 8), entry: view.getUint32(at + 12) };
        if (segmentOf(segment.entry) !== SCRIPTS_SEGMENT || segment.start >= segment.end || segment.end > rom.bytes.length) continue;
        found.set(`${segment.start} ${segment.end} ${segment.entry}`, segment);
    }
    const [only, ...others] = [...found.values()];
    if (!only || others.length > 0) throw new Error(`expected one scripts segment (0x15) in the ROM, found ${found.size}`);
    return { bytes: romRange(rom, only.start, only.end), entry: only.entry };
}

/**
 * Each level's script, by level number: the JUMP_IF(OP_EQ, level, …) commands reached from
 * level_main_scripts_entry whose target EXECUTEs a level script into segment 0x0E. The menus'
 * JUMP_IFs (negative arguments) go elsewhere; one for a level in `levels` must not.
 */
export function levelScripts(rom: Rom, levels: ReadonlySet<number>): Map<number, LevelScript> {
    const scripts = scriptsSegment(rom);
    const segments = new Map([[SCRIPTS_SEGMENT, scripts.bytes]]);
    /* every level script shares this map, filled as the walk passes the loads */
    const shared = new Map<number, Uint8Array>([[SCRIPTS_SEGMENT, scripts.bytes]]);
    const models = new Map<number, Model>();
    const found = new Map<number, LevelScript>();
    const visited = new Set<number>();
    const walk = (address: number) => {
        if (visited.has(address)) return;
        visited.add(address);
        for (const { op, view } of commands(resolve(segments, address), `script ${hex(address)}`)) {
            if (LOADS.has(op) && found.size > 0) throw new Error(`script ${hex(address)} loads a segment after the level table`);
            if (LOADS.has(op)) shared.set(view.getUint16(2), loadSegment(rom, op, view));
            const model = modelLoad(op, view);
            if (model && found.size > 0) throw new Error(`script ${hex(address)} loads a model after the level table`);
            if (model) models.set(model.id, model.model);
            if (op === CMD.JUMP_LINK && segmentOf(view.getUint32(4)) === SCRIPTS_SEGMENT) walk(view.getUint32(4));
            if (op === CMD.JUMP_IF && view.getUint8(2) === OP_EQ) {
                const level = view.getInt32(4);
                const script = levelExecute(rom, resolve(segments, view.getUint32(8)), shared, models);
                if (!script && levels.has(level)) throw new Error(`level ${level}'s JUMP_IF does not EXECUTE a level script into 0x0E`);
                if (script && found.has(level)) throw new Error(`level ${level} is in the level table twice`);
                if (script) found.set(level, script);
            }
            if (SCRIPT_ENDS.has(op)) return;
        }
    };
    walk(scripts.entry);
    if (found.size === 0) throw new Error('found no level table in the scripts segment');
    return found;
}

/* script_exec_<level>: EXECUTE(0x0E, start, end, entry) */
function levelExecute(rom: Rom, bytes: Uint8Array, shared: Segments, models: Models): LevelScript | null {
    if (bytes.length < EXECUTE_BYTES) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, EXECUTE_BYTES);
    if (view.getUint8(0) !== CMD.EXECUTE || view.getUint8(1) !== EXECUTE_BYTES || view.getUint16(2) !== LEVEL_SCRIPT_SEGMENT) return null;
    return { segment: romRange(rom, view.getUint32(4), view.getUint32(8)), entry: view.getUint32(12), shared, models };
}

/* LOAD_RAW / LOAD_MIO0 / LOAD_MIO0_TEXTURE(segment, ROM start, end): the texture load unpacks
 * MIO0 too (level_cmd_load_mio0_texture), into a buffer of its own */
const LOADS: ReadonlySet<number> = new Set([CMD.LOAD_RAW, CMD.LOAD_MIO0, CMD.LOAD_MIO0_TEXTURE]);
const loadSegment = (rom: Rom, op: number, view: DataView) => {
    const bytes = romRange(rom, view.getUint32(4), view.getUint32(8));
    return op === CMD.LOAD_RAW ? bytes : mio0Decode(bytes);
};

/* OBJECT_WITH_ACTS: placed in no act, or already killed, it never spawns */
function placementOf(view: DataView): Placement | null {
    const acts = view.getUint8(2);
    const param = view.getUint32(16);
    if ((acts & ACT_BITS) === 0 || (param & DONT_RESPAWN_MASK) === DONT_RESPAWN_MASK) return null;
    /* C's integer division truncates toward zero, and the result is kept as an s16 */
    const angle = (at: number) => (Math.trunc((view.getInt16(at) * HALF_TURN) / HALF_TURN_DEG) << 16) >> 16;
    return {
        behaviour: view.getUint32(20),
        model: view.getUint8(3),
        position: [view.getInt16(4), view.getInt16(6), view.getInt16(8)],
        angles: [angle(10), angle(12), angle(14)],
        param1: param >>> 24,
        param2: (param >>> 16) & BYTE,
        acts: acts === ALL_ACTS ? ACT_BITS : acts & ACT_BITS,
    };
}

/** A level's areas and their collision, as its script loads them. */
export function readLevel(rom: Rom, script: LevelScript): Sm64LevelData {
    const segments = new Map([...script.shared, [LEVEL_SCRIPT_SEGMENT, script.segment]]);
    const areas: Sm64Area[] = [];
    /* what the open area's OBJECT and MACRO_OBJECTS commands give, kept at its END_AREA */
    let objects: Placement[] = [];
    let macroObjects: Uint8Array | null = null;
    let start: Sm64LevelData['start'] = null;
    const models = new Map(script.models);
    let open: number | null = null;
    let geo = 0;
    const visited = new Set<number>();
    const walk = (address: number) => {
        if (visited.has(address)) return;
        visited.add(address);
        const what = `level script ${hex(address)}`;
        for (const { op, at, view } of commands(resolve(segments, address), what)) {
            if (UNFOLLOWED.has(op)) throw new Error(`${what}: command ${hex(op)} at offset ${hex(at)} changes the script's flow, which this reader doesn't follow`);
            const model = modelLoad(op, view);
            if (LOADS.has(op)) segments.set(view.getUint16(2), loadSegment(rom, op, view));
            else if (model) models.set(model.id, model.model);
            else if (op === CMD.AREA) {
                if (open !== null) throw new Error(`${what}: area ${view.getUint8(2)} starts inside area ${open}`);
                open = view.getUint8(2);
                geo = view.getUint32(4);
                [objects, macroObjects] = [[], null];
            } else if (op === CMD.END_AREA) {
                const ended = open;
                if (ended === null) throw new Error(`${what}: END_AREA outside an area`);
                const area = areas.find(a => a.index === ended);
                if (!area) throw new Error(`${what}: area ${ended} ends without a TERRAIN`);
                [area.objects, area.macroObjects] = [objects, macroObjects];
                open = null;
            } else if (op === CMD.TERRAIN) {
                const index = open;
                if (index === null) throw new Error(`${what}: TERRAIN outside an area`);
                if (areas.some(a => a.index === index)) throw new Error(`${what}: area ${index} has two TERRAINs`);
                areas.push({ index, geo, collision: resolve(segments, view.getUint32(4)), objects: [], macroObjects: null });
            } else if (op === CMD.OBJECT || op === CMD.MACRO_OBJECTS) {
                /* gathered afresh at each AREA, so those outside an area, which the game ignores
                 * (sCurrAreaIndex is -1), are dropped */
                if (op === CMD.MACRO_OBJECTS) macroObjects = resolve(segments, view.getUint32(4));
                const placed = op === CMD.OBJECT ? placementOf(view) : null;
                if (placed) objects.push(placed);
            } else if (op === CMD.MARIO_POS)
                start = { area: view.getUint8(2), x: view.getInt16(6), y: view.getInt16(8), z: view.getInt16(10) };
            /* a level's own sub-scripts (0x0E) may hold areas; the global ones (0x15) load models */
            else if (op === CMD.JUMP_LINK && segmentOf(view.getUint32(4)) === LEVEL_SCRIPT_SEGMENT) walk(view.getUint32(4));
            else if (op === CMD.JUMP_LINK && segmentOf(view.getUint32(4)) === SCRIPTS_SEGMENT) loadGlobalModels(view.getUint32(4));
            if (LEVEL_SCRIPT_ENDS.has(op)) return;
        }
    };
    /* a global script: model loads, then RETURN; anything else would be read wrong here */
    const loadGlobalModels = (address: number) => {
        const what = `global script ${hex(address)}`;
        for (const { op, at, view } of commands(resolve(segments, address), what)) {
            if (op === CMD.RETURN) return;
            if (op !== CMD.LOAD_MODEL_FROM_GEO && op !== CMD.LOAD_MODEL_FROM_DL) throw new Error(`${what}: command ${hex(op)} at offset ${hex(at)}, where only model loads are read`);
            const model = modelLoad(op, view);
            if (model) models.set(model.id, model.model);
        }
    };
    walk(script.entry);
    return { areas, start, segments, models };
}

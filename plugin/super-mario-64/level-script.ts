/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { mio0Decode } from '../mio0.js';
import type { Rom } from '../rom.js';

/*
 * Where each level's collision data sits in the ROM, found the way the game loads it
 * (src/engine/level_script.c, include/level_commands.h, levels/scripts.c):
 *
 * - The intro ends with EXIT_AND_EXECUTE(0x15, scripts segment ROM start, end,
 *   level_main_scripts_entry). Every such command in the ROM must name the same segment.
 * - level_main_scripts_entry JUMP_LINKs to script_exec_level_table: one JUMP_IF(OP_EQ, level,
 *   script_exec_<level>) per level, each an EXECUTE(0x0E, ROM start, end, level_<level>_entry)
 *   that loads the level's script raw into segment 0x0E.
 * - A level's script loads its data segments (LOAD_RAW raw, LOAD_MIO0 MIO0-packed), then for each
 *   AREA(index, geo) gives TERRAIN(collision), a segmented address, before END_AREA. MARIO_POS
 *   is where the level starts Mario.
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
    AREA: 0x1f,
    END_AREA: 0x20,
    MARIO_POS: 0x2b,
    TERRAIN: 0x2e,
} as const;
const OP_EQ = 2;
const SCRIPTS_SEGMENT = 0x15;
const LEVEL_SCRIPT_SEGMENT = 0x0e;
const EXECUTE_BYTES = 0x10;
/* a script that runs this far without ending is not a script */
const MAX_COMMANDS = 4096;
const SEGMENT_SHIFT = 24;
const OFFSET_MASK = 0xffffff;

/** A segment as the level script loaded it: its bytes. */
type Segments = Map<number, Uint8Array>;

export interface Sm64Area {
    index: number;
    /** the area's collision data (TERRAIN), from its start to the end of its segment */
    collision: Uint8Array;
}

export interface Sm64LevelData {
    areas: Sm64Area[];
    /** MARIO_POS: the area and point the level starts Mario at */
    start: { area: number; x: number; y: number; z: number } | null;
}

const hex = (n: number) => `0x${n.toString(16)}`;

/** The bytes a segmented address points at, to the end of its segment. */
function resolve(segments: Segments, address: number): Uint8Array {
    const seg = address >>> SEGMENT_SHIFT;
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
    /** the command's bytes, its opcode and length first */
    view: DataView;
}

/** Each command of a script from the start of `bytes`; the caller stops at the script's end. */
function* commands(bytes: Uint8Array, what: string): Generator<Command> {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    for (let n = 0; n < MAX_COMMANDS; n++) {
        if (at + 2 > bytes.length) throw new Error(`${what} runs past its segment`);
        const length = view.getUint8(at + 1);
        if (length < 4 || at + length > bytes.length) throw new Error(`${what}: command ${hex(view.getUint8(at))} at ${hex(at)} has length ${length}`);
        yield { op: view.getUint8(at), view: new DataView(bytes.buffer, bytes.byteOffset + at, length) };
        at += length;
    }
    throw new Error(`${what} does not end`);
}

const ENDS: ReadonlySet<number> = new Set([CMD.EXIT, CMD.EXIT_AND_EXECUTE, CMD.JUMP, CMD.RETURN]);

/** The scripts segment (0x15) the intro hands over to, from every EXIT_AND_EXECUTE naming it. */
function scriptsSegment(rom: Rom): { bytes: Uint8Array; entry: number } {
    const { view } = rom;
    const found = new Set<string>();
    for (let at = 0; at + EXECUTE_BYTES <= rom.bytes.length; at += 4) {
        if (view.getUint8(at) !== CMD.EXIT_AND_EXECUTE || view.getUint8(at + 1) !== EXECUTE_BYTES) continue;
        if (view.getUint16(at + 2) !== SCRIPTS_SEGMENT) continue;
        const [start, end, entry] = [view.getUint32(at + 4), view.getUint32(at + 8), view.getUint32(at + 12)];
        if (entry >>> SEGMENT_SHIFT !== SCRIPTS_SEGMENT || start >= end || end > rom.bytes.length) continue;
        found.add(`${start} ${end} ${entry}`);
    }
    const [only, ...others] = [...found];
    if (!only || others.length > 0) throw new Error(`expected one scripts segment (0x15) in the ROM, found ${found.size}`);
    const [start = 0, end = 0, entry = 0] = only.split(' ').map(Number);
    return { bytes: romRange(rom, start, end), entry };
}

/**
 * Each level's script, by level number: the JUMP_IF(OP_EQ, level, …) commands reached from
 * level_main_scripts_entry whose target EXECUTEs a level script into segment 0x0E.
 */
export function levelScripts(rom: Rom): Map<number, { segment: Uint8Array; entry: number }> {
    const scripts = scriptsSegment(rom);
    const segments: Segments = new Map([[SCRIPTS_SEGMENT, scripts.bytes]]);
    const levels = new Map<number, { segment: Uint8Array; entry: number }>();
    const visited = new Set<number>();
    const walk = (address: number) => {
        if (visited.has(address)) return;
        visited.add(address);
        for (const { op, view } of commands(resolve(segments, address), `script ${hex(address)}`)) {
            const target = op === CMD.JUMP_LINK ? view.getUint32(4) : op === CMD.JUMP_IF ? view.getUint32(8) : null;
            if (op === CMD.JUMP_LINK && target !== null && target >>> SEGMENT_SHIFT === SCRIPTS_SEGMENT) walk(target);
            if (op === CMD.JUMP_IF && target !== null && view.getUint8(2) === OP_EQ) {
                const level = levelExecute(rom, resolve(segments, target));
                if (level) levels.set(view.getInt32(4), level);
            }
            if (ENDS.has(op)) return;
        }
    };
    walk(scripts.entry);
    if (levels.size === 0) throw new Error('found no level table in the scripts segment');
    return levels;
}

/* script_exec_<level>: EXECUTE(0x0E, start, end, entry) */
function levelExecute(rom: Rom, bytes: Uint8Array): { segment: Uint8Array; entry: number } | null {
    if (bytes.length < EXECUTE_BYTES) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, EXECUTE_BYTES);
    if (view.getUint8(0) !== CMD.EXECUTE || view.getUint8(1) !== EXECUTE_BYTES || view.getUint16(2) !== LEVEL_SCRIPT_SEGMENT) return null;
    return { segment: romRange(rom, view.getUint32(4), view.getUint32(8)), entry: view.getUint32(12) };
}

/** A level's areas and their collision, as its script loads them. */
export function readLevel(rom: Rom, script: { segment: Uint8Array; entry: number }): Sm64LevelData {
    const segments: Segments = new Map([[LEVEL_SCRIPT_SEGMENT, script.segment]]);
    const areas: Sm64Area[] = [];
    let start: Sm64LevelData['start'] = null;
    let area: number | null = null;
    const visited = new Set<number>();
    const walk = (address: number) => {
        if (visited.has(address)) return;
        visited.add(address);
        for (const { op, view } of commands(resolve(segments, address), `level script ${hex(address)}`)) {
            if (op === CMD.LOAD_RAW || op === CMD.LOAD_MIO0) {
                const bytes = romRange(rom, view.getUint32(4), view.getUint32(8));
                segments.set(view.getUint16(2), op === CMD.LOAD_MIO0 ? mio0Decode(bytes) : bytes);
            } else if (op === CMD.AREA) area = view.getUint8(2);
            else if (op === CMD.END_AREA) area = null;
            else if (op === CMD.TERRAIN) {
                if (area === null) throw new Error(`level script ${hex(address)}: TERRAIN outside an area`);
                const index = area;
                if (areas.some(a => a.index === index)) throw new Error(`level script ${hex(address)}: area ${index} has two TERRAINs`);
                areas.push({ index, collision: resolve(segments, view.getUint32(4)) });
            } else if (op === CMD.MARIO_POS)
                start = { area: view.getUint8(2), x: view.getInt16(6), y: view.getInt16(8), z: view.getInt16(10) };
            /* a level's own sub-scripts (0x0E) may hold areas; the global ones (0x15) load models */
            else if (op === CMD.JUMP_LINK && view.getUint32(4) >>> SEGMENT_SHIFT === LEVEL_SCRIPT_SEGMENT) walk(view.getUint32(4));
            if (ENDS.has(op)) return;
        }
    };
    walk(script.entry);
    return { areas, start };
}

import type { Rom } from '../rom.js';
import { SIZES, OFFSETS as O, SYMBOLS as S } from './addresses.js';
import type { DIFFICULTIES } from './data.js';

/*
 * A Wave Race 64 course's buoy layouts, read from the player's ROM the way the game loads them
 * (US rev1, from the triage-Wave-Race-64 decompilation):
 *
 * - D_800DC698[course] is the course's DMA list; its one entry (flag 6) copies a file from the ROM
 *   to D_800D45EC (0x80306800) unpacked (func_80095A28).
 * - D_800D6334, D_800D63AC and D_800D6424 [course] point into that file at the Normal, Hard and
 *   Expert node lists of one rider's race (func_80071E70 picks one by gDifficulty).
 * - A node is 8 bytes: s16 x, s16 z, s16 type, s16 angle in degrees; an angle of -1 ends the list,
 *   and the game keeps at most 64 nodes. func_80071E70 then sorts each type into a class and a lane
 *   (two jump tables), and func_800735EC decides which nodes are buoys.
 */

/* main_segment runs at 0x80046850 from ROM 0x1050: the map's `.main_segment 0x80046850 … load
 * address 0x00001050` (linker-script symbols, which `gameslate-plugin addresses` doesn't read) */
const MAIN_VRAM = 0x80046850;
const MAIN_ROM = 0x1050;
const MAIN_BYTES = 0xa8580;
/* func_80095A28: flag 6 copies a file unpacked to D_800D45EC */
const RAW_COPY = 6;
const NODE_BYTES = 8;
const END_ANGLE = -1;
/* func_80071E70 stops a list at 0x40 nodes */
const MAX_NODES = 64;

export type DifficultyId = (typeof DIFFICULTIES)[number]['id'];

/* the node lists per difficulty, in DIFFICULTIES order */
const LAYOUT_TABLES: Readonly<Record<DifficultyId, number>> = {
    normal: S.D_800D6334,
    hard: S.D_800D63AC,
    expert: S.D_800D6424,
};

export interface CourseNode {
    x: number;
    z: number;
    type: number;
    angleDeg: number;
}

/* jtbl_800E9B70: a node's class (unk98) by type 0-32; anything else is class 0 */
const CLASS_BY_TYPE = [0, 1, 2, 3, 0, 1, 0, 1, 4, 0, 1, 4, 0, 1, 4, 0, 1, 4, 0, 1, 4, 0, 1, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14];
/* jtbl_800E9BF4: a node's lane (unkC0) by type 6-32; types below 6 and above 32 are lane 0 */
const LANE_FROM_6 = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 1, 1, 0, 0, 0, 1, 1, 1, 1];
const FIRST_LANED_TYPE = 6;
/* the types func_80071E70 moves to another lane by course */
const TYPE_26 = 26;
const TYPE_27 = 27;
const LANE_ALTERNATE = 2;
/* unkBC: types 4 and 5 are never drawn */
const HIDDEN_TYPES: ReadonlySet<number> = new Set([4, 5]);
/* func_800735EC: classes 2, 3 and 5 set unk9C, which hides a node; only classes 0-3 set unkC8 */
const CLASS_START = 3;
const BUOY_CLASSES: ReadonlySet<number> = new Set([0, 1]);
/* func_800735EC links the race's next-buoy chain (unkA0) through lanes 0 and 1 only */
const MAIN_LANES = 2;

export const classOf = (type: number): number => CLASS_BY_TYPE[type] ?? 0;

export function laneOf(type: number, course: number): number {
    if (course === 0 && type === TYPE_27) return 1;
    if (course !== 0 && (type === TYPE_26 || type === TYPE_27)) return LANE_ALTERNATE;
    return LANE_FROM_6[type - FIRST_LANED_TYPE] ?? 0;
}

/** On the race's own line: the chain func_800735EC links each node's next buoy through. */
export const onMainLine = (node: CourseNode, course: number) => laneOf(node.type, course) < MAIN_LANES;

/** A buoy the game draws (func_8006CB98 and func_8006CDE8: unk9C clear, unkC8 set): red for class 0, yellow for 1. */
export function buoyColour(node: CourseNode, course: number): 'red' | 'yellow' | null {
    const cls = classOf(node.type);
    if (!BUOY_CLASSES.has(cls) || HIDDEN_TYPES.has(node.type) || !onMainLine(node, course)) return null;
    return cls === 0 ? 'red' : 'yellow';
}

/** The start and finish line: the class-3 node func_80071E70 keeps as D_801BB12C. */
export const isStart = (node: CourseNode) => classOf(node.type) === CLASS_START;

export const romOfMain = (vram: number) => {
    if (vram < MAIN_VRAM || vram >= MAIN_VRAM + MAIN_BYTES) throw new Error(`0x${vram.toString(16)} isn't in main_segment`);
    return vram - MAIN_VRAM + MAIN_ROM;
};

/* the course file: where it sits in the ROM and where the game copies it */
export function courseFile(rom: Rom, course: number) {
    const v = rom.view;
    const loadAt = v.getUint32(romOfMain(S.D_800D45EC));
    const entry = romOfMain(v.getUint32(romOfMain(S.D_800DC698 + course * 4)));
    const start = v.getUint32(entry + O['DmaEntry.segRomStart']);
    const end = v.getUint32(entry + O['DmaEntry.segRomEnd']);
    const flag = v.getUint32(entry + O['DmaEntry.flag']);
    /* the list holds one file and ends with a zero flag */
    const next = v.getUint32(entry + SIZES.DmaEntry + O['DmaEntry.flag']);
    if (flag !== RAW_COPY || next !== 0 || end <= start || end > rom.bytes.length)
        throw new Error(`course ${course}: its DMA list isn't one unpacked file (flag ${flag}, 0x${start.toString(16)}-0x${end.toString(16)})`);
    return { loadAt, start, size: end - start };
}

function readNodes(rom: Rom, at: number, end: number): CourseNode[] {
    const v = rom.view;
    const nodes: CourseNode[] = [];
    for (let o = at; nodes.length < MAX_NODES; o += NODE_BYTES) {
        if (o + NODE_BYTES > end) throw new Error(`a node list runs past its file at 0x${o.toString(16)}`);
        const angleDeg = v.getInt16(o + 6);
        if (angleDeg === END_ANGLE) break;
        nodes.push({ x: v.getInt16(o), z: v.getInt16(o + 2), type: v.getInt16(o + 4), angleDeg });
    }
    return nodes;
}

/** A course's node list for each difficulty (empty where the course has none, e.g. Twilight City
 * on Normal). */
export function readCourseLayouts(rom: Rom, course: number): Record<DifficultyId, CourseNode[]> {
    const file = courseFile(rom, course);
    const layout = (table: number): CourseNode[] => {
        const pointer = rom.view.getUint32(romOfMain(table + course * 4));
        if (pointer === 0) return [];
        const offset = pointer - file.loadAt;
        if (offset < 0 || offset >= file.size)
            throw new Error(`course ${course}: node list 0x${pointer.toString(16)} is outside its file`);
        return readNodes(rom, file.start + offset, file.start + file.size);
    };
    return {
        normal: layout(LAYOUT_TABLES.normal),
        hard: layout(LAYOUT_TABLES.hard),
        expert: layout(LAYOUT_TABLES.expert),
    };
}

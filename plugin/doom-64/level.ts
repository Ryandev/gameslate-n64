import { lumpBytes, type Wad } from './wad.js';

/*
 * A Doom 64 level's lumps, as `P_SetupLevel` loads them (DOOM64-RE `p_setup.c`, the record layouts
 * in `doomdata.h`). Everything is little-endian (the game swaps each field). Doom 64 differs from
 * PC Doom here: vertices are 16.16 fixed point, a line's flags are 32 bits, sectors carry colours
 * and flags, and LEAFS gives each subsector's convex outline (the game fills floors from it).
 */

/* the lumps by their place in the level's WAD (`ML_THINGS` .. `ML_MACROS`), as the game looks them up */
const LUMPS = ['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SEGS', 'SSECTORS', 'NODES', 'SECTORS', 'REJECT', 'BLOCKMAP', 'LEAFS', 'LIGHTS', 'MACROS'] as const;
type LumpName = (typeof LUMPS)[number];
const FIXED_ONE = 65536;
const NO_SIDE = -1;
/* a seg's side: 0 the line's front, 1 its back */
const SEG_SIDES = 2;
/* `ML_TWOSIDED` (`doomdata.h`): the line has a back sidedef */
export const ML_TWOSIDED = 0x4;
/* SPECIALMASK: a line special's action; 256 and up run the level's macro (action - 256) */
export const SPECIAL_ACTION = 0x1ff;
export const FIRST_MACRO = 256;
/* `Modify Sector Flags` (`P_UseSpecialLine` case 220): copies one sector's flags over the sectors
 * with the action's tag */
const MODIFY_SECTOR_FLAGS = 220;

/* record sizes: sizeof(mapthing_t), maplinedef_t, mapsidedef_t, mapvertex_t, mapseg_t, mapsubsector_t, mapsector_t */
const SIZE = { thing: 14, line: 16, side: 12, vertex: 8, seg: 12, subsector: 4, sector: 24 } as const;

export interface Vertex {
    x: number;
    y: number;
}
export interface Line {
    v1: number;
    v2: number;
    flags: number;
    special: number;
    tag: number;
    /** sidedef indices; -1 when there is no side */
    front: number;
    back: number;
}
export interface Sector {
    floor: number;
    ceiling: number;
    special: number;
    tag: number;
    flags: number;
}
export interface Thing {
    x: number;
    y: number;
    z: number;
    angle: number;
    type: number;
    options: number;
    /** the thing id that line and macro actions name it by; 0 for none */
    tid: number;
}
export interface Level {
    name: string;
    vertices: Vertex[];
    lines: Line[];
    /** each sidedef's sector */
    sideSectors: number[];
    sectors: Sector[];
    /** each subsector's convex outline (vertex indices) and its sector */
    leafs: Array<{ vertices: number[]; sector: number }>;
    things: Thing[];
    /** each macro's line-special actions, in order */
    macros: number[][];
    /** the sector tags whose flags an action of the level can overwrite (Modify Sector Flags) */
    flagCopyTags: number[];
}

interface MacroAction {
    tag: number;
    special: number;
}

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

function records<T>(bytes: Uint8Array, size: number, what: string, read: (v: DataView, at: number, index: number) => T): T[] {
    if (bytes.length % size !== 0) throw new Error(`${what}: ${bytes.length} bytes isn't a whole number of ${size}-byte records`);
    const v = viewOf(bytes);
    return Array.from({ length: bytes.length / size }, (_, i) => read(v, i * size, i));
}

function checkIndex(index: number, count: number, what: string): number {
    if (!Number.isInteger(index) || index < 0 || index >= count) throw new Error(`${what} ${index} is outside 0..${count - 1}`);
    return index;
}

function lumpsOf(wad: Wad, name: string): Record<LumpName, Uint8Array> {
    const out: Partial<Record<LumpName, Uint8Array>> = {};
    LUMPS.forEach((lump, i) => {
        const found = wad.lumps[i + 1]?.name;
        if (found !== lump) throw new Error(`${name}: lump ${i + 1} is ${found ?? 'missing'}, not ${lump}`);
        out[lump] = lumpBytes(wad, i + 1);
    });
    const complete = (o: Partial<Record<LumpName, Uint8Array>>): o is Record<LumpName, Uint8Array> => LUMPS.every(l => o[l]);
    if (!complete(out)) throw new Error(`${name}: lumps missing`);
    return out;
}

/* `P_LoadLeafs`: per subsector a count, then (vertex, seg) pairs */
function readLeafs(bytes: Uint8Array, subsectorCount: number, vertexCount: number): number[][] {
    const v = viewOf(bytes);
    const leafs: number[][] = [];
    let at = 0;
    while (at < bytes.length) {
        if (at + 2 > bytes.length) throw new Error('LEAFS ends inside a count');
        const count = v.getInt16(at, true);
        at += 2;
        if (count < 0 || at + count * 4 > bytes.length) throw new Error(`LEAFS: a leaf of ${count} vertices runs past the lump`);
        const vertices: number[] = [];
        for (let i = 0; i < count; i++, at += 4) vertices.push(checkIndex(v.getInt16(at, true), vertexCount, 'leaf vertex'));
        leafs.push(vertices);
    }
    if (leafs.length !== subsectorCount) throw new Error(`LEAFS has ${leafs.length} leafs for ${subsectorCount} subsectors`);
    return leafs;
}

/* `P_LoadMacros`: a count of macros, the total of their actions, then per macro a count n and
 * n + 1 (id, tag, special) records; the last of each is the end mark (its id is set to 0) */
function readMacros(bytes: Uint8Array): MacroAction[][] {
    const v = viewOf(bytes);
    let at = 0;
    const short = () => {
        if (at + 2 > bytes.length) throw new Error('MACROS ends early');
        const value = v.getInt16(at, true);
        at += 2;
        return value;
    };
    const count = short();
    const total = short();
    if (count < 0 || total < 0) throw new Error(`MACROS: ${count} macros of ${total} actions`);
    const macros = Array.from({ length: count }, (_, i) => {
        const actions = short();
        if (actions < 0) throw new Error(`MACROS: macro ${i} has ${actions} actions`);
        const out: MacroAction[] = [];
        for (let j = 0; j <= actions; j++) {
            short();
            const tag = short();
            const special = short();
            if (j < actions) out.push({ tag, special });
        }
        return out;
    });
    if (at !== bytes.length) throw new Error(`MACROS: ${bytes.length - at} bytes left after ${count} macros`);
    const read = macros.reduce((n, m) => n + m.length, 0);
    if (read !== total) throw new Error(`MACROS: the total says ${total} actions, the macros hold ${read}`);
    return macros;
}

export function itemAt<T>(items: readonly T[], index: number, what: string): T {
    const item = items[index];
    if (item === undefined) throw new Error(`no ${what} ${index}`);
    return item;
}

/** A level from its own WAD (the `MAPxx` lump unpacked). */
export function readLevel(wad: Wad, name: string): Level {
    const l = lumpsOf(wad, name);
    const vertices = records(l.VERTEXES, SIZE.vertex, 'VERTEXES', (v, at) => ({
        x: v.getInt32(at, true) / FIXED_ONE,
        y: v.getInt32(at + 4, true) / FIXED_ONE,
    }));
    const sectors = records(l.SECTORS, SIZE.sector, 'SECTORS', (v, at) => ({
        floor: v.getInt16(at, true),
        ceiling: v.getInt16(at + 2, true),
        special: v.getInt16(at + 18, true),
        tag: v.getInt16(at + 20, true),
        flags: v.getInt16(at + 22, true) & 0xffff,
    }));
    const sideSectors = records(l.SIDEDEFS, SIZE.side, 'SIDEDEFS', (v, at) =>
        checkIndex(v.getInt16(at + 10, true), sectors.length, 'sidedef sector'),
    );
    const side = (s: number) => (s === NO_SIDE ? NO_SIDE : checkIndex(s, sideSectors.length, 'line side'));
    const lines = records(l.LINEDEFS, SIZE.line, 'LINEDEFS', (v, at, i): Line => {
        const line = {
            v1: checkIndex(v.getInt16(at, true), vertices.length, 'line vertex'),
            v2: checkIndex(v.getInt16(at + 2, true), vertices.length, 'line vertex'),
            flags: v.getUint32(at + 4, true),
            special: v.getUint16(at + 8, true),
            tag: v.getInt16(at + 10, true),
            front: side(v.getInt16(at + 12, true)),
            back: side(v.getInt16(at + 14, true)),
        };
        if (line.flags & ML_TWOSIDED && line.back === NO_SIDE) throw new Error(`${name}: two-sided line ${i} has no back sidedef`);
        return line;
    });
    const segs = records(l.SEGS, SIZE.seg, 'SEGS', (v, at) => ({
        line: checkIndex(v.getInt16(at + 6, true), lines.length, 'seg line'),
        side: checkIndex(v.getInt16(at + 8, true), SEG_SIDES, 'seg side'),
    }));
    const firstSegs = records(l.SSECTORS, SIZE.subsector, 'SSECTORS', (v, at) =>
        checkIndex(v.getInt16(at + 2, true), segs.length, 'subsector seg'),
    );
    /* `P_GroupLines`: a subsector's sector is its first seg's side's */
    const leafs = readLeafs(l.LEAFS, firstSegs.length, vertices.length).map((leaf, i) => {
        const seg = itemAt(segs, itemAt(firstSegs, i, 'subsector'), 'seg');
        const line = itemAt(lines, seg.line, 'line');
        const sideIndex = seg.side === 0 ? line.front : line.back;
        if (sideIndex === NO_SIDE) throw new Error(`${name}: subsector ${i} starts on a missing side of line ${seg.line}`);
        return { vertices: leaf, sector: itemAt(sideSectors, sideIndex, 'sidedef') };
    });
    const things = records(l.THINGS, SIZE.thing, 'THINGS', (v, at) => ({
        x: v.getInt16(at, true),
        y: v.getInt16(at + 2, true),
        z: v.getInt16(at + 4, true),
        angle: v.getInt16(at + 6, true),
        type: v.getInt16(at + 8, true),
        options: v.getInt16(at + 10, true) & 0xffff,
        tid: v.getInt16(at + 12, true),
    }));
    const macros = readMacros(l.MACROS);
    const flagCopyTags = [...lines, ...macros.flat()].flatMap(a => ((a.special & SPECIAL_ACTION) === MODIFY_SECTOR_FLAGS ? [a.tag] : []));
    return { name, vertices, lines, sideSectors, sectors, leafs, things, macros: macros.map(m => m.map(a => a.special)), flagCopyTags };
}

/** The actions a line runs when triggered: its own, or its macro's. */
export function lineActions(level: Level, line: Line): number[] {
    const action = line.special & SPECIAL_ACTION;
    if (action < FIRST_MACRO) return action ? [action] : [];
    const macro = level.macros[action - FIRST_MACRO];
    if (!macro) throw new Error(`${level.name}: a line runs macro ${action - FIRST_MACRO}, of ${level.macros.length}`);
    return macro.map(s => s & SPECIAL_ACTION);
}

import { mio0Decode } from '../mio0.js';
import type { Rom } from '../rom.js';

/*
 * A Mario Kart 64 course's shape, read from the player's ROM the way the game's load_course reads
 * it (n64decomp/mk64, src/racing/memory.c): gCourseTable names each course's segments; segment 6
 * (MIO0) holds the course data, segment 0xF holds the MIO0 vertices and the packed display lists,
 * which displaylist_unpack turns into segment 7. The collision mesh comes from the display lists
 * course_generate_collision_mesh names (src/racing/render_courses.c): a TrackSections table, or
 * fixed lists for the battle courses. Offsets below are the decomp's symbols in the US ROM, which
 * it builds byte-identical; nothing from the ROM is in this file.
 */

/* gCourseTable: 0x30 bytes per course, in course id order */
const COURSE_TABLE_ROM = 0x122390;
const COURSE_TABLE_ENTRY = 0x30;
export const COURSE_COUNT = 20;
const SEGMENT_OFFSET = 0xffffff;
const PATH_END = -0x8000;

interface CourseFacts {
    /** segment 6 offsets of TrackPathPoint lists (the CPU racing lines) */
    paths: number[];
    /** segment 6 offset of the item boxes (ActorSpawnData) */
    itemBoxes: number;
    /** segment 6 offset of the TrackSections table, if the course has one */
    sections?: number;
    /** segment 7 display lists collided with the default surface */
    extraLists?: number[];
}

/* by course id (mk64-data COURSES) */
export const COURSE_FACTS: readonly CourseFacts[] = [
    /* Mario Raceway also collides with the 1-player track edge lists */
    { paths: [0x57b0], itemBoxes: 0x9498, sections: 0x9650, extraLists: [0x1140, 0x8e8] },
    { paths: [0x47f0], itemBoxes: 0x7250, sections: 0x72d0 },
    { paths: [0x51d0], itemBoxes: 0x9370, sections: 0x93d8 },
    { paths: [0x47f0], itemBoxes: 0xb3d0, sections: 0xb458 },
    { paths: [0xe150, 0xf680, 0x10b58, 0x12090], itemBoxes: 0x18110, sections: 0x18240 },
    { paths: [0x36e8], itemBoxes: 0x7810, sections: 0x79a0 },
    { paths: [0xb1a8, 0xc4b0], itemBoxes: 0x18e78, sections: 0x18fd8 },
    { paths: [0xb828], itemBoxes: 0xdb80, sections: 0xdc28 },
    { paths: [0xa6d0], itemBoxes: 0xfde8, sections: 0xff28 },
    { paths: [0xede8], itemBoxes: 0x143e0, sections: 0x144b8 },
    { paths: [0x3d30], itemBoxes: 0x23ae0, sections: 0x23b68 },
    { paths: [0x6ec0], itemBoxes: 0x22e88, sections: 0x23070 },
    { paths: [0x4de8], itemBoxes: 0x9b80, sections: 0x9c20 },
    { paths: [0x1cf8], itemBoxes: 0x16338, sections: 0x16440 },
    { paths: [0x5908], itemBoxes: 0xcb40, sections: 0xcc38 },
    { paths: [], itemBoxes: 0x38, extraLists: [0x15c0] },
    { paths: [], itemBoxes: 0x80, extraLists: [0x1110, 0x258] },
    { paths: [], itemBoxes: 0x28, extraLists: [0x738] },
    { paths: [0x7620], itemBoxes: 0x13ec0, sections: 0x14338 },
    { paths: [], itemBoxes: 0x58, extraLists: [0x1018, 0x450, 0xac0, 0xb58, 0x230] },
];

export type Vec3 = [number, number, number];

export interface Triangle {
    points: [Vec3, Vec3, Vec3];
    /** SURFACE_TYPE (include/mk64.h); -1 for the default */
    surface: number;
}

export interface CourseShape {
    triangles: Triangle[];
    /** each racing line, in order from the start line */
    paths: Vec3[][];
    /** item boxes and the row (someId) each belongs to */
    itemBoxes: Array<{ at: Vec3; row: number }>;
}

/* A display-list command after unpacking: one per 8-byte Gfx, so its index is its offset / 8. */
export type Command =
    | { op: 'vtx'; index: number; count: number; dest: number }
    | { op: 'tri'; tris: Array<[number, number, number]> }
    | { op: 'dl'; target: number }
    | { op: 'end' }
    | { op: 'other' };

const OTHER: Command = { op: 'other' };

/* PackedOp (memory.c): each opcode's argument bytes and the Gfx commands it unpacks to */
const PG = {
    lightsLast: 0x14,
    vtx1: 0x28,
    tri1: 0x29,
    endDl: 0x2a,
    dl: 0x2b,
    tileCfgG: 0x2c,
    spline3d: 0x30,
    vtxBase: 0x32,
    vtxLast: 0x52,
    tri2: 0x58,
    eof: 0xff,
} as const;
/* opcodes that unpack to one fixed Gfx with no arguments */
const SINGLE = new Set([0x15, 0x16, 0x17, 0x18, 0x19, 0x26, 0x27, 0x2d, 0x2e, 0x2f, 0x53, 0x54, 0x55, 0x56, 0x57]);
const TILE_CFG = new Set([0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f, PG.tileCfgG]);
const TILE_LOAD_FIRST = 0x20;
const TILE_LOAD_LAST = 0x25;

/* three 5-bit vertex indices packed across two bytes (unpack_triangle, not mirrored) */
function tri(b0: number, b1: number): [number, number, number] {
    return [b0 & 0x1f, ((b0 >> 5) & 7) | ((b1 & 3) << 3), (b1 >> 2) & 0x1f];
}

/** displaylist_unpack: the packed stream at `at` as commands. */
export function unpackDisplayLists(packed: Uint8Array, at: number): Command[] {
    const out: Command[] = [];
    let p = at;
    const next = () => {
        if (p >= packed.length) throw new Error('packed display lists run past their segment');
        return packed[p++] ?? 0;
    };
    const others = (n: number) => {
        for (let i = 0; i < n; i++) out.push(OTHER);
    };
    for (;;) {
        const op = next();
        if (op === PG.eof) return out;
        if (op <= PG.lightsLast) others(3);
        else if (SINGLE.has(op)) others(1);
        else if (TILE_CFG.has(op)) {
            p += 2;
            others(3);
        } else if (op >= TILE_LOAD_FIRST && op <= TILE_LOAD_LAST) {
            p += 3;
            others(5);
        } else if (op === PG.vtx1) {
            const index = next() | (next() << 8);
            out.push({ op: 'vtx', index, count: next() & 0x3f, dest: next() & 0x3f });
        } else if (op > PG.vtxBase && op <= PG.vtxLast) {
            out.push({ op: 'vtx', index: next() | (next() << 8), count: op - PG.vtxBase, dest: 0 });
        } else if (op === PG.tri1) {
            out.push({ op: 'tri', tris: [tri(next(), next())] });
        } else if (op === PG.tri2) {
            const [a0, a3, t0] = tri(next(), next());
            const [t2, t1, a2] = tri(next(), next());
            out.push({ op: 'tri', tris: [[a0, a3, t0], [t2, t1, a2]] });
        } else if (op === PG.spline3d) {
            /* unpack_spline_3D: a quad, its fourth index split across the second and third bytes */
            const b0 = next();
            const b1 = next();
            const b2 = next();
            const [t0, a3, a2] = tri(b0, b1);
            const a0 = ((b1 >> 7) & 1) | ((b2 & 0xf) << 1);
            out.push({ op: 'tri', tris: [[a0, t0, a3], [a0, a3, a2]] });
        } else if (op === PG.endDl) out.push({ op: 'end' });
        else if (op === PG.dl) out.push({ op: 'dl', target: (next() | (next() << 8)) });
        /* any other opcode unpacks to nothing (the game's switch skips it) */
    }
}

interface Vertex {
    at: Vec3;
    /** the collision flag decompress_vtx packs from the colour's low bits */
    flag: number;
}

/* CourseVtx: s16 x, y, z, s16 tc[2], s8 ca[4], with no padding (14 bytes) */
const COURSE_VTX_BYTES = 14;
/* every vertex of a triangle flagged 4: the game leaves it out of the collision mesh */
const NO_COLLISION_FLAG = 4;
const VERTEX_BUFFER = 32;
/* generate_collision_mesh's limit on one list */
const MAX_LIST_COMMANDS = 0x1fff;

export function readVertices(bytes: Uint8Array, count: number): Vertex[] {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return Array.from({ length: count }, (_, i) => {
        const o = i * COURSE_VTX_BYTES;
        const c0 = view.getUint8(o + 10);
        const c1 = view.getUint8(o + 11);
        return {
            at: [view.getInt16(o), view.getInt16(o + 2), view.getInt16(o + 4)],
            flag: (c0 & 3) | ((c1 << 2) & 0xc),
        };
    });
}

/** generate_collision_mesh: the triangles a display list (and the lists it calls) draws. */
export function collideList(
    commands: readonly Command[],
    vertices: readonly Vertex[],
    start: number,
    surface: number,
): Triangle[] {
    const buffer: Array<Vertex | undefined> = Array<Vertex | undefined>(VERTEX_BUFFER).fill(undefined);
    const triangles: Triangle[] = [];
    const walk = (from: number, depth: number) => {
        if (depth > 16) throw new Error('display lists call each other too deep');
        for (let i = from; i < from + MAX_LIST_COMMANDS && i < commands.length; i++) {
            const c = commands[i];
            if (!c || c.op === 'end') return;
            if (c.op === 'dl') walk(c.target, depth + 1);
            else if (c.op === 'vtx')
                for (let k = 0; k < c.count; k++) buffer[c.dest + k] = vertices[c.index + k];
            else if (c.op === 'tri')
                for (const [a, b, d] of c.tris) {
                    const v = [buffer[a], buffer[b], buffer[d]];
                    const [v0, v1, v2] = v;
                    if (!v0 || !v1 || !v2) throw new Error(`triangle uses an unloaded vertex at ${i}`);
                    if (v.every(x => x?.flag === NO_COLLISION_FLAG)) continue;
                    triangles.push({ points: [v0.at, v1.at, v2.at], surface });
                }
        }
    };
    walk(start, 0);
    return triangles;
}

/** The y of a triangle's unit normal, signed by its winding as the game's collision is. */
export function normalY([a, b, c]: Triangle['points']): number {
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    return length === 0 ? 0 : ny / length;
}

/* TrackSections flags that make add_collision_triangle skip triangles (collision.c) */
const SKIP_FLAT = 0x8000;
const SKIP_UPRIGHT = 0x2000;
const FLAT_NORMAL_Y = 0.9;
const UPRIGHT_NORMAL_Y = 0.1;

/** Whether the game keeps a section's triangle in its collision mesh, by the section's flags. */
export function sectionKeeps(flags: number, t: Triangle): boolean {
    const ny = Math.abs(normalY(t.points));
    if (flags & SKIP_FLAT && ny > FLAT_NORMAL_Y) return false;
    return !(flags & SKIP_UPRIGHT && ny < UPRIGHT_NORMAL_Y);
}

function readList<T>(view: DataView, at: number, stride: number, read: (o: number) => T | null): T[] {
    const out: T[] = [];
    for (let o = at; o + stride <= view.byteLength; o += stride) {
        const item = read(o);
        if (item === null) return out;
        out.push(item);
    }
    throw new Error(`a list at 0x${at.toString(16)} has no end`);
}

export interface Section {
    /** Gfx index of the display list in segment 7 */
    list: number;
    /** SURFACE_TYPE, a u8 (OUT_OF_BOUNDS is 0xFD) */
    surface: number;
    flags: number;
}

/** A TrackSections table: Gfx* addr, u8 surfaceType, u8 sectionId, u16 flags; ends at a null addr. */
export function readSections(data: DataView, at: number): Section[] {
    return readList(data, at, 8, o => {
        const addr = data.getUint32(o);
        return addr === 0
            ? null
            : { list: (addr & SEGMENT_OFFSET) / 8, surface: data.getUint8(o + 4), flags: data.getUint16(o + 6) };
    });
}

const vec = (view: DataView, o: number): Vec3 => [view.getInt16(o), view.getInt16(o + 2), view.getInt16(o + 4)];

/** One course's collision triangles, racing lines and item boxes. */
export function readCourse(rom: Rom, courseId: number): CourseShape {
    const facts = COURSE_FACTS[courseId];
    if (!facts) throw new Error(`no course ${courseId}`);
    const entry = COURSE_TABLE_ROM + courseId * COURSE_TABLE_ENTRY;
    const u32 = (o: number) => rom.view.getUint32(entry + o);
    const segment6 = mio0Decode(rom.bytes, u32(0x00));
    const segmentF = rom.bytes.subarray(u32(0x08), u32(0x0c));
    const vertices = readVertices(mio0Decode(segmentF, u32(0x18) & SEGMENT_OFFSET), u32(0x1c));
    const commands = unpackDisplayLists(segmentF, u32(0x20) & SEGMENT_OFFSET);
    const data = new DataView(segment6.buffer, segment6.byteOffset, segment6.byteLength);

    const lists: Section[] = [
        ...(facts.extraLists ?? []).map(at => ({ list: at / 8, surface: -1, flags: 0 })),
        ...(facts.sections === undefined ? [] : readSections(data, facts.sections)),
    ];
    const triangles = lists.flatMap(l =>
        collideList(commands, vertices, l.list, l.surface).filter(t => sectionKeeps(l.flags, t)),
    );

    /* TrackPathPoint: s16 x, y, z, u16 section; ActorSpawnData: Vec3s pos, u16 id; both end at x = -0x8000 */
    const paths = facts.paths.map(at => readList(data, at, 8, o => (data.getInt16(o) === PATH_END ? null : vec(data, o))));
    const itemBoxes = readList(data, facts.itemBoxes, 8, o =>
        data.getInt16(o) === PATH_END ? null : { at: vec(data, o), row: data.getUint16(o + 6) },
    );
    return { triangles, paths, itemBoxes };
}

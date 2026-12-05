import type { Rom } from '../rom.js';
import { SYMBOLS as S } from './addresses.js';
import { courseFile, romOfMain } from './course.js';

/*
 * A Wave Race 64 course's land, read from the course file the game copies to 0x80306800 (course.ts):
 * the collision data the riders hit, in the world x/y/z their positions and the buoys use.
 * func_80071E70 points the one-player tables below at the file by gCourseID (two players use
 * D_800D6A5C… and, on two courses, another file: not drawn).
 *
 * - Walls (func_80051A88, func_80051CB4 push a rider out of them): a grid header (D_800D699C),
 *   0x20-byte records (D_800D69CC: f32 x0, z0, normal x, z, tangent x, z, length), u8 index lists
 *   ending in 0 (D_800D69FC) and an s16 grid of byte offsets into them (D_800D6A2C). Record 0 is
 *   unused. A wall runs from (x0, z0) along the tangent for its length.
 * - Ground (func_8007F448 finds the floor under a point): a header (D_800D6B1C), 0x40-byte
 *   records (D_800D6B4C: f32 p0 x, y, z, normal, three edge planes E1, E2, E3, then d), u16
 *   lists (D_800D6B7C; a cell's list starts at the entry it names) ending in 0 and holding
 *   index + 1, and a u16 grid of entry numbers (D_800D6BAC). A point P is inside
 *   when E1·(p0−P) ≥ 0, E2·(p0−P) ≥ 0 and d ≤ E3·(p0−P) < 0, so the corners are p0 and where the
 *   plane meets E1, E3 and E2, E3. A course with no ground (Port Blue) has zero extents in its header.
 *
 * Worked out on 2026-12-03 by reading the tables and the code above; every corner rebuilt this
 * way puts its triangle's centre inside the game's own test, on all nine courses.
 */

const WALL_RECORD_BYTES = 0x20;
const GROUND_RECORD_BYTES = 0x40;
const LIST_END = 0;
/* the header fields read: up to cellsZ at +0x20 (walls) and cellsZ at +0x1C (ground) */
const WALL_HEADER_BYTES = 0x24;
const GROUND_HEADER_BYTES = 0x20;

export type Vec3 = readonly [number, number, number];

export interface Wall {
    x1: number;
    z1: number;
    x2: number;
    z2: number;
}

export interface CourseTerrain {
    walls: Wall[];
    /** triangles, corners in world x, y, z (y up) */
    ground: Array<readonly [Vec3, Vec3, Vec3]>;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const det3 = (a: Vec3, b: Vec3, c: Vec3) =>
    a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);

/** The point where three planes (n · P = k) meet, by Cramer's rule. */
export function meet(planes: readonly [Vec3, Vec3, Vec3], k: Vec3): Vec3 {
    const [a, b, c] = planes;
    const d = det3(a, b, c);
    if (Math.abs(d) < 1e-9) throw new Error('three ground planes do not meet in a point');
    const col = (i: number, row: Vec3, ki: number): Vec3 => [i === 0 ? ki : row[0], i === 1 ? ki : row[1], i === 2 ? ki : row[2]];
    const solve = (i: number) => det3(col(i, a, k[0]), col(i, b, k[1]), col(i, c, k[2])) / d;
    return [solve(0), solve(1), solve(2)];
}

/** A ground record's three corners: p0, then the corners on its first and second edges. */
export function groundCorners(r: readonly number[]): readonly [Vec3, Vec3, Vec3] {
    const at = (i: number): Vec3 => [r[i] ?? NaN, r[i + 1] ?? NaN, r[i + 2] ?? NaN];
    const p0 = at(0);
    const [n, e1, e2, e3] = [at(3), at(6), at(9), at(12)];
    const d = r[15] ?? NaN;
    const corner = (e: Vec3) => meet([n, e, e3], [dot(n, p0), dot(e, p0), dot(e3, p0) - d]);
    return [p0, corner(e1), corner(e2)];
}

interface Tables {
    v: DataView;
    course: number;
    inFile: (table: number) => number;
    check: (at: number, bytes: number, what: string) => number;
}

function tablesOf(rom: Rom, course: number): Tables {
    const file = courseFile(rom, course);
    const v = rom.view;
    const end = file.start + file.size;
    /* a table entry: an address in the copied file, as a ROM offset */
    const inFile = (table: number) => {
        const pointer = v.getUint32(romOfMain(table + course * 4));
        const at = file.start + pointer - file.loadAt;
        if (at < file.start || at >= end) throw new Error(`course ${course}: 0x${pointer.toString(16)} is outside its file`);
        return at;
    };
    const check = (at: number, bytes: number, what: string) => {
        if (at < file.start || at + bytes > end) throw new Error(`course ${course}: ${what} runs past its file`);
        return at;
    };
    return { v, course, inFile, check };
}

export function readCourseTerrain(rom: Rom, course: number): CourseTerrain {
    const tables = tablesOf(rom, course);
    const ground = readGround(tables).map(({ index, record }) => {
        const corners = groundCorners(record);
        if (!corners.flat().every(Number.isFinite)) throw new Error(`course ${course}: ground triangle ${index} has no corners`);
        return corners;
    });
    return { walls: readWalls(tables), ground };
}

/** Each ground record the grid names, as its 16 floats (p0, normal, E1, E2, E3, d). */
export const readGroundRecords = (rom: Rom, course: number) => readGround(tablesOf(rom, course));

function readWalls({ v, course, inFile, check }: Tables): Wall[] {
    const header = check(inFile(S.D_800D699C), WALL_HEADER_BYTES, 'the wall header');
    const h = (offset: number) => v.getInt32(header + offset);
    /* +0 minX, +4 maxX, +8 sizeX, +C minZ, +10 maxZ, +14 sizeZ, +18 cellsX, +20 cellsZ */
    const [minX, maxX, sizeX, minZ, maxZ, sizeZ, cellsX, cellsZ] = [h(0), h(4), h(8), h(0xc), h(0x10), h(0x14), h(0x18), h(0x20)];
    if (minX + sizeX !== maxX || minZ + sizeZ !== maxZ || cellsX <= 0 || cellsZ <= 0)
        throw new Error(`course ${course}: wall grid header is inconsistent`);
    const records = inFile(S.D_800D69CC);
    const lists = inFile(S.D_800D69FC);
    const grid = check(inFile(S.D_800D6A2C), cellsX * cellsZ * 2, 'the wall grid');
    const used = new Set<number>();
    for (let cell = 0; cell < cellsX * cellsZ; cell++) {
        for (let at = lists + v.getInt16(grid + cell * 2); ; at++) {
            const index = v.getUint8(check(at, 1, 'a wall list'));
            if (index === LIST_END) break;
            used.add(index);
        }
    }
    if (used.size === 0) throw new Error(`course ${course}: no walls`);
    return [...used].sort((a, b) => a - b).map(index => {
        const at = check(records + index * WALL_RECORD_BYTES, WALL_RECORD_BYTES, 'a wall');
        const f = (offset: number) => v.getFloat32(at + offset);
        /* +0 x0, +4 z0, +8 normal (unused here), +10 tangent x, +14 tangent z, +18 length */
        const [x0, z0, tx, tz, length] = [f(0), f(4), f(0x10), f(0x14), f(0x18)];
        if (![x0, z0, tx, tz, length].every(Number.isFinite)) throw new Error(`course ${course}: wall ${index} is not a number`);
        return { x1: x0, z1: z0, x2: x0 + tx * length, z2: z0 + tz * length };
    });
}

function readGround({ v, course, inFile, check }: Tables): Array<{ index: number; record: number[] }> {
    const header = check(inFile(S.D_800D6B1C), GROUND_HEADER_BYTES, 'the ground header');
    const h = (offset: number) => v.getInt32(header + offset);
    /* +0 minX, +4 minZ, +8 maxX, +C maxZ, +10 sizeX, +14 sizeZ, +18 cellsX, +1C cellsZ */
    const [minX, minZ, maxX, maxZ, sizeX, sizeZ, cellsX, cellsZ] = [h(0), h(4), h(8), h(0xc), h(0x10), h(0x14), h(0x18), h(0x1c)];
    /* Port Blue's header: every extent 0, though it still names an 8 x 6 grid */
    if ([minX, minZ, maxX, maxZ, sizeX, sizeZ].every(word => word === 0)) return [];
    if (minX + sizeX !== maxX || minZ + sizeZ !== maxZ || cellsX <= 0 || cellsZ <= 0)
        throw new Error(`course ${course}: ground grid header is inconsistent`);
    const records = inFile(S.D_800D6B4C);
    /* func_8007F448 pre-increments from two bytes before the table, so a cell's list starts at
     * the entry the cell names */
    const lists = inFile(S.D_800D6B7C);
    const grid = check(inFile(S.D_800D6BAC), cellsX * cellsZ * 2, 'the ground grid');
    const used = new Set<number>();
    for (let cell = 0; cell < cellsX * cellsZ; cell++) {
        for (let at = lists + v.getUint16(grid + cell * 2) * 2; ; at += 2) {
            const entry = v.getUint16(check(at, 2, 'a ground list'));
            if (entry === LIST_END) break;
            used.add(entry - 1);
        }
    }
    return [...used].sort((a, b) => a - b).map(index => {
        const at = check(records + index * GROUND_RECORD_BYTES, GROUND_RECORD_BYTES, 'a ground triangle');
        return { index, record: Array.from({ length: GROUND_RECORD_BYTES / 4 }, (_, i) => v.getFloat32(at + i * 4)) };
    });
}

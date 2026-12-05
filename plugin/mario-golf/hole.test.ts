import { describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { COURSE_PER_WORLD, holeAssetIdsOffset, readHole, UNDRAWN_KIND } from './hole.js';
import type { Rom } from '../rom.js';

/*
 * A synthetic ROM holding one hole the way the game's files lay it out: the hole builder's table entry,
 * the archive's entries, and the points, triangles and terrain-code files. No game bytes.
 */
const ARCHIVE = 0xe473f0;
/*
 * f_HoleAssetIds[2][5] in the ROM: the table's RAM address 0x802543AC less ovl_02's RAM start 0x8024D800
 * plus its ROM start 0x128580 (build/mariogolf64.map) is 0x12F12C; the entry is (2 × 18 + 5) × 7 u16s on.
 */
const TABLE_ENTRY_2_5 = 0x12f36a;
const FIRST_ASSET = 0x40;
const ROM_BYTES = 0x1000000;

const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];

/* the code map as LZ: two header words, then all literals (a zero control word is 16), then the end */
function lzLiterals(bytes: Uint8Array): number[] {
    const out = [0, 0, 0, 0];
    for (let i = 0; i < bytes.length; i += 32) out.push(0, 0, ...bytes.subarray(i, i + 32));
    return [...out, 0x80, 0, 0, 0];
}

type Point = [number, number, number];
interface Triangle {
    kind: number;
    corners: [Point, Point, Point];
}

function syntheticRom(opts: { codes: Uint8Array; triangles: Triangle[]; tee: Point; cups: Point[]; ids?: number[] }): Rom {
    const bytes = new Uint8Array(ROM_BYTES);
    const view = new DataView(bytes.buffer);
    const ids = opts.ids ?? Array.from({ length: 7 }, (_, i) => FIRST_ASSET + i);
    ids.forEach((id, i) => view.setUint16(TABLE_ENTRY_2_5 + 2 * i, id));
    const points = new Uint8Array(SIZES.HolePoints);
    opts.cups.forEach((p, i) => points.set(p.flatMap(be32), O['HolePoints.cupPositions'] + 12 * i));
    points.set(opts.tee.flatMap(be32), O['HolePoints.teePositions']);
    const triangles = [opts.triangles.length, ...opts.triangles.flatMap(t => [t.kind & 0xff, ...t.corners.flat().flatMap(be16)])];
    const files: Array<[number, ArrayLike<number>]> = [
        [4, points],
        [5, triangles],
        [6, lzLiterals(opts.codes)],
    ];
    let at = 0x1000;
    for (const [kind, file] of files) {
        view.setInt32(ARCHIVE + (FIRST_ASSET + kind) * 8, file.length);
        view.setUint32(ARCHIVE + (FIRST_ASSET + kind) * 8 + 4, at);
        bytes.set(Array.from(file), ARCHIVE + at);
        at += file.length + 1;
    }
    return { buildId: 'NMFE.0', bytes, view };
}

const FAIRWAY = new Uint8Array(C.CODE_GRID_COLUMN_COUNT * C.CODE_GRID_ROW_COUNT).fill(C.TERRAIN_CODE_FAIRWAY);
const ERASED: Triangle = {
    kind: UNDRAWN_KIND,
    corners: [
        [-1, -1, -1],
        [-1, -1, -1],
        [-1, -1, -1],
    ],
};
const POND: Triangle = {
    kind: C.HOLE_TRIANGLE_KIND_FLAT,
    corners: [
        [100, -20, 200],
        [140, -20, 200],
        [100, -20, 260],
    ],
};
const HOLE = { codes: FAIRWAY, triangles: [POND, ERASED], tee: [1600000, -200000, 7000000] as Point, cups: [[2000000, -250000, 1500000] as Point, [2100000, -250000, 1600000] as Point, [0, 0, 0] as Point] };

/* where an asset's archive entry and bytes are, to break one after the ROM is built */
const entryOf = (kind: number) => ARCHIVE + (FIRST_ASSET + kind) * 8;
const fileOf = (rom: Rom, kind: number) => ARCHIVE + rom.view.getUint32(entryOf(kind) + 4);
const POINTS = 4;
const TRIANGLES = 5;
function broken(edit: (rom: Rom) => void): Rom {
    const rom = syntheticRom(HOLE);
    edit(rom);
    return rom;
}

describe("Mario Golf's hole files", () => {
    it("reads a hole's codes, water, tee and cups; skips erased triangles and empty cup slots", () => {
        const hole = readHole(syntheticRom(HOLE), 2, 5, false);
        expect(hole.codes).toEqual(FAIRWAY);
        expect(hole.triangles).toEqual([{ kind: C.HOLE_TRIANGLE_KIND_FLAT, corners: POND.corners.map(p => p.map(v => v * COURSE_PER_WORLD)) }]);
        expect(hole.tee).toEqual([1600000, -200000, 7000000]);
        expect(hole.cups).toEqual([
            [2000000, -250000, 1500000],
            [2100000, -250000, 1600000],
        ]);
    });

    it('keeps a triangle of the undrawn kind with real corners, which the game counts as water', () => {
        const undrawn = { ...POND, kind: UNDRAWN_KIND };
        expect(readHole(syntheticRom({ ...HOLE, triangles: [undrawn] }), 2, 5, false).triangles.map(t => t.kind)).toEqual([UNDRAWN_KIND]);
    });

    it('finds the hole table where the map file puts it', () => {
        expect(holeAssetIdsOffset(2, 5)).toBe(TABLE_ENTRY_2_5);
        /* the first entry is the table's start, 0x12F12C */
        expect(holeAssetIdsOffset(0, 0)).toBe(0x12f12c);
    });

    it.each([
        ['a cup with x zero (AreCupAndTeeSet tests x and z)', [[2000000, -250000, 1500000], [0, -250000, 1600000]], 1],
        ['a cup with z zero', [[2000000, -250000, 1500000], [2100000, -250000, 0]], 1],
        ['all four set', [[1, 0, 1], [2, 0, 2], [3, 0, 3], [4, 0, 4]], 4],
    ] as Array<[string, Point[], number]>)('counts the set cup slots: %s', (_, cups, count) => {
        expect(readHole(syntheticRom({ ...HOLE, cups }), 2, 5, false).cups).toHaveLength(count);
    });

    it('refuses a set cup after an unset slot, which would shift the pins off the slots the round names', () => {
        const gap: Point[] = [[2000000, -250000, 1500000], [0, -250000, 1600000], [2100000, -250000, 1600000]];
        expect(() => readHole(syntheticRom({ ...HOLE, cups: gap }), 2, 5, false)).toThrow(/slots 1010, with a gap/);
    });

    it('shrinks a mini-golf hole as the loader does: a quarter in x and y, an eighth in z, truncated', () => {
        const hole = readHole(syntheticRom(HOLE), 2, 5, true);
        expect(hole.tee).toEqual([400000, -50000, 875000]);
        expect(hole.cups).toEqual([
            [500000, -62500, 187500],
            [525000, -62500, 200000],
        ]);
        expect(hole.triangles[0]?.corners[0]).toEqual([25 * COURSE_PER_WORLD, -5 * COURSE_PER_WORLD, 25 * COURSE_PER_WORLD]);
        expect(hole.triangles[0]?.corners[2]).toEqual([25 * COURSE_PER_WORLD, -5 * COURSE_PER_WORLD, 32 * COURSE_PER_WORLD]);
    });

    it('truncates a negative coordinate toward zero, as the loader stores a float back', () => {
        const hole = readHole(syntheticRom({ ...HOLE, tee: [-21, -21, -21], cups: [[-21, -22, -23]] }), 2, 5, true);
        /* -21 / 4 = -5.25 → -5, not floor's -6; -21 / 8 = -2.625 → -2 */
        expect(hole.tee).toEqual([-5, -5, -2]);
        expect(hole.cups).toEqual([[-5, -5, -2]]);
    });

    it('refuses a hole table entry whose seven assets are not in a row (the table read from the wrong place)', () => {
        expect(() => readHole(syntheticRom({ ...HOLE, ids: [0x40, 0x41, 0x42, 0x43, 0x44, 0x46, 0x45] }), 2, 5, false)).toThrow(/not seven assets in a row/);
    });

    it('refuses an unknown terrain code, an unknown triangle kind, and a hole with no cup', () => {
        const codes = FAIRWAY.slice();
        codes[300] = 13;
        expect(() => readHole(syntheticRom({ ...HOLE, codes }), 2, 5, false)).toThrow(/hold 13/);
        expect(() => readHole(syntheticRom({ ...HOLE, triangles: [{ ...POND, kind: 4 }] }), 2, 5, false)).toThrow(/kind 4/);
        expect(() => readHole(syntheticRom({ ...HOLE, cups: [] }), 2, 5, false)).toThrow(/no cup/);
    });

    it.each([
        ['a hole with no tee (x zero)', syntheticRom({ ...HOLE, tee: [0, -200000, 7000000] }), /no cup or no tee/],
        ['a hole with no tee (z zero)', syntheticRom({ ...HOLE, tee: [1600000, -200000, 0] }), /no cup or no tee/],
        ['an asset of no bytes', broken(rom => rom.view.setInt32(entryOf(POINTS), 0)), /asset 68 \(0 bytes/],
        ['an asset past the archive end', broken(rom => rom.view.setUint32(entryOf(POINTS) + 4, 0x151cd40 - ARCHIVE)), /outside its archive/],
        ['hole points of the wrong size', broken(rom => rom.view.setInt32(entryOf(POINTS), SIZES.HolePoints - 1)), /hole points are 287 bytes, not 288/],
        /* HOLE_TRIANGLE_COUNT records, all in the file: only the game's table size refuses them */
        ['a triangle count the game has no room for', syntheticRom({ ...HOLE, triangles: Array.from({ length: C.HOLE_TRIANGLE_COUNT }, () => POND) }), /\(3041 bytes\) counts 160 triangles/],
        ['a triangle count longer than its file', broken(rom => rom.view.setUint8(fileOf(rom, TRIANGLES), 3)), /\(39 bytes\) counts 3 triangles/],
    ])('refuses %s', (_, rom, message) => {
        expect(() => readHole(rom, 2, 5, false)).toThrow(message);
    });

    it('refuses a hole outside the table', () => {
        expect(() => holeAssetIdsOffset(C.COURSE_RECORD_COUNT, 0)).toThrow(/no hole 1/);
        expect(() => holeAssetIdsOffset(0, C.COURSE_HOLE_COUNT)).toThrow(/no hole 19/);
    });
});

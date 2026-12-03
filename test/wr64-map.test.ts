import fs from 'node:fs';
import { AssetOutputSchema, evaluate, LocationMetaSchema, type GameState } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../plugin/rom.js';
import { SIZES, OFFSETS as O, SYMBOLS as S } from '../plugin/wave-race-64/addresses.js';
import { wr64Extractor } from '../plugin/wave-race-64/assets.js';
import { buoyColour, classOf, laneOf, onMainLine, readCourseLayouts, type CourseNode } from '../plugin/wave-race-64/course.js';
import { courseLandmarks, courseToLocation, type Layouts } from '../plugin/wave-race-64/map.js';
import { readCourseTerrain, type CourseTerrain } from '../plugin/wave-race-64/terrain.js';

const NO_TERRAIN: CourseTerrain = { walls: [], ground: [] };

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

const node = (x: number, z: number, type: number, angleDeg = 0): CourseNode => ({ x, z, type, angleDeg });
const SUNNY_BEACH = 1;

describe('Wave Race 64 course nodes (func_80071E70, func_800735EC)', () => {
    it.each([
        [0, 0],
        [1, 1],
        [3, 3],
        [6, 0],
        [7, 1],
        [8, 4],
        [23, 4],
        [24, 6],
        [32, 14],
        [33, 0],
    ])('puts type %i in class %i', (type, cls) => {
        expect(classOf(type)).toBe(cls);
    });

    it.each([
        [0, SUNNY_BEACH, 0],
        [5, SUNNY_BEACH, 0],
        [6, SUNNY_BEACH, 1],
        [9, SUNNY_BEACH, 2],
        [20, SUNNY_BEACH, 5],
        [23, SUNNY_BEACH, 6],
        [25, SUNNY_BEACH, 1],
        [26, SUNNY_BEACH, 2],
        [27, SUNNY_BEACH, 2],
        [27, 0, 1],
        [28, SUNNY_BEACH, 0],
        [29, SUNNY_BEACH, 1],
    ])('puts type %i on course %i in lane %i', (type, course, lane) => {
        expect(laneOf(type, course)).toBe(lane);
    });

    it.each([
        ['a class-0 node on the main line is a red buoy', 0, 'red'],
        ['a class-1 one is yellow', 1, 'yellow'],
        ['a lane-1 red one too', 6, 'red'],
        ['type 4 is class 0 but never drawn', 4, null],
        ['type 5 likewise', 5, null],
        ['the start line is no buoy', 3, null],
        ['a waypoint (class 4) is no buoy', 8, null],
        ['a class-0 node in another lane is no buoy', 9, null],
    ])('%s', (_, type, colour) => {
        expect(buoyColour(node(0, 0, type), SUNNY_BEACH)).toBe(colour);
    });

    it("keeps the race's line to lanes 0 and 1", () => {
        expect([0, 3, 8, 9, 11].map(t => onMainLine(node(0, 0, t), SUNNY_BEACH))).toEqual([true, true, true, false, false]);
    });
});

/* A synthetic US rev1 ROM: the header, D_800D45EC, one course's DMA list and its file of node lists. */
function syntheticRom(lists: Partial<Record<'normal' | 'hard' | 'expert', number[][]>>, course = SUNNY_BEACH) {
    const bytes = new Uint8Array(0x200000);
    const v = new DataView(bytes.buffer);
    v.setUint32(0, 0x80371240);
    bytes.set([...'NWRE'].map(c => c.charCodeAt(0)), 0x3b);
    bytes[0x3f] = 1;
    /* main_segment: 0x80046850 from ROM 0x1050 */
    const rom = (vram: number) => vram - 0x80046850 + 0x1050;
    const LOAD_AT = 0x80306800;
    const FILE_ROM = 0x180000;
    const DMA_LIST = 0x800e0000;
    v.setUint32(rom(S.D_800D45EC), LOAD_AT);
    v.setUint32(rom(S.D_800DC698 + course * 4), DMA_LIST);
    v.setUint32(rom(DMA_LIST) + O['DmaEntry.segRomStart'], FILE_ROM);
    v.setUint32(rom(DMA_LIST) + O['DmaEntry.segRomEnd'], FILE_ROM + 0x1000);
    v.setUint32(rom(DMA_LIST) + O['DmaEntry.flag'], 6);
    v.setUint32(rom(DMA_LIST) + SIZES.DmaEntry + O['DmaEntry.flag'], 0);
    const tables = { normal: S.D_800D6334, hard: S.D_800D63AC, expert: S.D_800D6424 };
    let at = 8;
    for (const [difficulty, nodes] of Object.entries(lists)) {
        v.setUint32(rom(tables[difficulty as keyof typeof tables] + course * 4), LOAD_AT + at);
        for (const [x, z, type, angle] of nodes) {
            v.setInt16(FILE_ROM + at, x ?? 0);
            v.setInt16(FILE_ROM + at + 2, z ?? 0);
            v.setInt16(FILE_ROM + at + 4, type ?? 0);
            v.setInt16(FILE_ROM + at + 6, angle ?? 0);
            at += 8;
        }
        v.setInt16(FILE_ROM + at + 6, -1);
        at += 8;
    }
    writeTerrain(v, rom, LOAD_AT, FILE_ROM, course);
    return { bytes, rom: readRom(file('wr64.z64', bytes)), v, rom_: rom, FILE_ROM, DMA_LIST };
}

/*
 * One wall, (-1000, -500) to (1000, -500), and one flat ground triangle at y 10 with corners
 * (0, 0), (1000, 0), (0, 1000) in x/z, laid out as terrain.ts reads them: each grid has one cell.
 */
const TERRAIN = { wallHeader: 0x800, wallRecords: 0x840, wallLists: 0x880, wallGrid: 0x890, groundHeader: 0x900, groundRecords: 0x940, groundLists: 0x980, groundGrid: 0x990 };
function writeTerrain(v: DataView, rom: (vram: number) => number, loadAt: number, fileRom: number, course: number) {
    const point = (table: number, offset: number) => v.setUint32(rom(table + course * 4), loadAt + offset);
    const ints = (at: number, values: number[]) => values.forEach((n, i) => v.setInt32(fileRom + at + i * 4, n));
    const floats = (at: number, values: number[]) => values.forEach((n, i) => v.setFloat32(fileRom + at + i * 4, n));
    point(S.D_800D699C, TERRAIN.wallHeader);
    point(S.D_800D69CC, TERRAIN.wallRecords);
    point(S.D_800D69FC, TERRAIN.wallLists);
    point(S.D_800D6A2C, TERRAIN.wallGrid);
    /* minX, maxX, sizeX, minZ, maxZ, sizeZ, cellsX, (row shift), cellsZ */
    ints(TERRAIN.wallHeader, [-2000, 2000, 4000, -2000, 2000, 4000, 1, 0, 1]);
    /* record 1: x0, z0, normal, tangent, length */
    floats(TERRAIN.wallRecords + 0x20, [-1000, -500, 0, 1, 1, 0, 2000, 0]);
    v.setUint8(fileRom + TERRAIN.wallLists, 1);
    v.setInt16(fileRom + TERRAIN.wallGrid, 0);
    point(S.D_800D6B1C, TERRAIN.groundHeader);
    point(S.D_800D6B4C, TERRAIN.groundRecords);
    point(S.D_800D6B7C, TERRAIN.groundLists);
    point(S.D_800D6BAC, TERRAIN.groundGrid);
    /* minX, minZ, maxX, maxZ, sizeX, sizeZ, cellsX, cellsZ */
    ints(TERRAIN.groundHeader, [-2000, -2000, 2000, 2000, 4000, 4000, 1, 1]);
    /* p0, normal (up), E1 (edge along x: inside is +z), E2 (edge along z: inside is +x), E3 (x + z), d */
    floats(TERRAIN.groundRecords, [0, 10, 0, 0, 1, 0, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1000]);
    /* entry 1 is triangle 0; the reader starts one entry after the cell's number */
    v.setUint16(fileRom + TERRAIN.groundLists, 1);
    v.setUint16(fileRom + TERRAIN.groundGrid, 0);
}

const LOOP = [
    [0, 0, 3, 90],
    [1000, 0, 0, 90],
    [1000, 1000, 8, 180],
    [500, 1500, 9, 180],
    [0, 1000, 1, 270],
];

describe('reading a course from the ROM', () => {
    it("reads each difficulty's nodes until the -1 angle", () => {
        const { rom } = syntheticRom({ normal: LOOP, hard: LOOP.slice(0, 3) });
        const layouts = readCourseLayouts(rom, SUNNY_BEACH);
        expect(layouts.normal).toEqual(LOOP.map(([x, z, type, angleDeg]) => ({ x, z, type, angleDeg })));
        expect(layouts.hard).toHaveLength(3);
        expect(layouts.expert).toEqual([]);
    });

    it('stops at 64 nodes, as the game does', () => {
        const long = Array.from({ length: 70 }, (_, i) => [i, 0, 8, 0]);
        const { rom } = syntheticRom({ normal: long });
        expect(readCourseLayouts(rom, SUNNY_BEACH).normal).toHaveLength(64);
    });

    it("refuses a course whose DMA list isn't one unpacked file", () => {
        const { rom, v, rom_, DMA_LIST } = syntheticRom({ normal: LOOP });
        v.setUint32(rom_(DMA_LIST) + O['DmaEntry.flag'], 5);
        expect(() => readCourseLayouts(rom, SUNNY_BEACH)).toThrow(/isn't one unpacked file/);
    });

    it('refuses a node list outside its file', () => {
        const { rom, v, rom_ } = syntheticRom({ normal: LOOP });
        v.setUint32(rom_(S.D_800D63AC + SUNNY_BEACH * 4), 0x80400000);
        expect(() => readCourseLayouts(rom, SUNNY_BEACH)).toThrow(/outside its file/);
    });
});

const layoutsOf = (normal: number[][], hard: number[][], expert: number[][]): Layouts => {
    const nodes = (l: number[][]) => l.map(([x, z, type, angleDeg]) => node(x ?? 0, z ?? 0, type ?? 0, angleDeg ?? 0));
    return { normal: nodes(normal), hard: nodes(hard), expert: nodes(expert) };
};
const state = (difficulty?: string): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'sunny-beach',
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    ...(difficulty ? { difficulty } : {}),
});

describe('a course map', () => {
    const extra = [800, 1200, 1, 0];
    const layouts = layoutsOf(LOOP, [...LOOP, extra], [...LOOP, extra]);
    const { drawing, location } = courseToLocation(layouts, NO_TERRAIN, { course: SUNNY_BEACH, id: 'sunny-beach', name: 'Sunny Beach' });
    const layer = location.map?.layers[0];

    it('is valid', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'sunny-beach', drawing }).success).toBe(true);
    });

    it('pins the start and each buoy once, coloured', () => {
        expect(courseLandmarks(layouts, SUNNY_BEACH).map(p => [p.label, p.world, p.tint])).toEqual([
            ['Start and finish', [0, 0, 0], undefined],
            ['Red buoy', [1000, 0, 0], 'red'],
            ['Yellow buoy', [0, 0, 1000], 'yellow'],
            ['Yellow buoy', [800, 0, 1200], 'yellow'],
        ]);
    });

    it('hides a buoy on the difficulties without it, and shows it when the difficulty is unknown', () => {
        const pin = courseLandmarks(layouts, SUNNY_BEACH).find(p => p.world[0] === 800);
        expect(pin?.context).toBe('No. 3 of 3 on Hard; No. 3 of 3 on Expert.');
        const hidden = (difficulty?: string) => (pin?.hiddenWhen ? evaluate(pin.hiddenWhen, state(difficulty)) === 'met' : false);
        expect([hidden('normal'), hidden('hard'), hidden('expert'), hidden()]).toEqual([true, false, false, false]);
    });

    it('hides every buoy in Stunt Mode, which loads other lists', () => {
        const everywhere = courseLandmarks(layouts, SUNNY_BEACH).find(p => p.world[0] === 1000);
        const stunt = { ...state(), variant: 'stunt' };
        expect(everywhere?.hiddenWhen && evaluate(everywhere.hiddenWhen, stunt)).toBe('met');
        expect(everywhere?.hiddenWhen && evaluate(everywhere.hiddenWhen, { ...state(), variant: 'time_trial' })).toBe('unmet');
    });

    it('draws each distinct node list once, through every lane', () => {
        expect(drawing.layers[0]?.paths).toHaveLength(2);
        expect(drawing.layers[0]?.paths[0]?.split('L')).toHaveLength(LOOP.length);
    });

    it('maps world x/z onto the drawing the way it was drawn', () => {
        const [a, b, c, d, e, f] = layer?.affine ?? [];
        const place = (x: number, z: number) => [(a ?? 0) * x + (b ?? 0) * z + (c ?? 0), (d ?? 0) * x + (e ?? 0) * z + (f ?? 0)];
        const [x0, y0] = place(0, 0);
        const [x1, y1] = place(1000, 1500);
        expect(drawing.layers[1]?.paths[0]?.startsWith(`M${x0} ${y0}`)).toBe(true);
        expect([x1, y1]).toEqual([1000 - 48, drawing.height - 48]);
    });

    it('turns the arrow the way the riders face: +z is down the drawing, +x right', () => {
        const screen = (heading: number) => ((layer?.headingSign ?? 0) * heading + (layer?.headingOffsetDeg ?? 0) + 360) % 360;
        expect([screen(0), screen(90), screen(180), screen(-90)]).toEqual([180, 90, 0, 270]);
    });

    it('refuses a course with no nodes', () => {
        expect(() => courseToLocation(layoutsOf([], [], []), NO_TERRAIN, { course: 0, id: 'x', name: 'X' })).toThrow(/no course nodes/);
    });
});

describe("a course's terrain (the collision data, terrain.ts)", () => {
    it('reads its walls and rebuilds each ground triangle from its planes', () => {
        const terrain = readCourseTerrain(syntheticRom({ normal: LOOP }).rom, SUNNY_BEACH);
        expect(terrain.walls).toEqual([{ x1: -1000, z1: -500, x2: 1000, z2: -500 }]);
        expect(terrain.ground).toHaveLength(1);
        const corners = terrain.ground[0]?.map(c => c.map(n => Math.round(n) + 0));
        expect(corners).toEqual([
            [0, 10, 0],
            [1000, 10, 0],
            [0, 10, 1000],
        ]);
    });

    it('has no ground where the header is all zero (Port Blue)', () => {
        const synth = syntheticRom({ normal: LOOP });
        for (let i = 0; i < 8; i++) synth.v.setInt32(synth.FILE_ROM + TERRAIN.groundHeader + i * 4, 0);
        expect(readCourseTerrain(readRom(file('wr64.z64', synth.bytes)), SUNNY_BEACH).ground).toEqual([]);
    });

    it('refuses a wall grid whose header does not add up', () => {
        const synth = syntheticRom({ normal: LOOP });
        synth.v.setInt32(synth.FILE_ROM + TERRAIN.wallHeader + 4, 1999);
        expect(() => readCourseTerrain(readRom(file('wr64.z64', synth.bytes)), SUNNY_BEACH)).toThrow(/wall grid header/);
    });

    it('refuses a ground list that runs past the file', () => {
        const synth = syntheticRom({ normal: LOOP });
        synth.v.setUint16(synth.FILE_ROM + TERRAIN.groundGrid, 0x7000);
        expect(() => readCourseTerrain(readRom(file('wr64.z64', synth.bytes)), SUNNY_BEACH)).toThrow(/ground list runs past/);
    });

    it('draws land above the water line, and the walls', () => {
        const terrain = readCourseTerrain(syntheticRom({ normal: LOOP }).rom, SUNNY_BEACH);
        const { drawing } = courseToLocation(layoutsOf(LOOP, [], []), terrain, { course: SUNNY_BEACH, id: 'sunny-beach', name: 'Sunny Beach' });
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'sunny-beach', drawing }).success).toBe(true);
        expect(drawing.layers.map(l => l.fill ?? l.stroke)).toEqual(['#c8b070', '#e0b862', '#2a6f9e', '#e2e8f0', '#facc15']);
    });
});

describe('the Wave Race 64 extractor', () => {
    it('says why it has nothing to build without the US rev1 ROM', () => {
        const rev0 = new Uint8Array(0x40);
        rev0.set([0x80, 0x37, 0x12, 0x40]);
        rev0.set([...'NWRE'].map(c => c.charCodeAt(0)), 0x3b);
        expect(wr64Extractor().listAssets([file('wr64 (V1.0).z64', rev0)], 'files')).toEqual({
            assets: [],
            notes: ['wr64 (V1.0).z64 is Wave Race 64 NWRE.0; maps are built from the US rev1 ROM (NWRE.1) only.'],
        });
    });

    it('builds a course from a synthetic ROM', () => {
        const { bytes } = syntheticRom({ normal: LOOP });
        const outputs = wr64Extractor().buildAsset('sunny-beach', [file('wr64.z64', bytes)]);
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
    });
});

/*
 * Against the player's own ROM, when one is given (WR64_ROM=<path to the US rev1 .z64>): nothing
 * from it is committed, so without it these don't run.
 */
const ROM_PATH = process.env.WR64_ROM;
describe.runIf(ROM_PATH)('a US rev1 ROM', () => {
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
    });

    it('builds every course', () => {
        const extractor = wr64Extractor();
        const list = extractor.listAssets([file('wr64.z64', bytes)], 'files');
        expect(list.assets).toHaveLength(9);
        for (const asset of list.assets)
            for (const output of extractor.buildAsset(asset.id, [file('wr64.z64', bytes)]))
                expect(AssetOutputSchema.safeParse(output).success).toBe(true);
    });

    /* Riders read live in RetroArch (mupen64plus-next) on 2026-12-01, a Championship race at Sunny
     * Beach on Normal: player 1 on the start straight, the three CPU riders around the far side */
    it.each([
        ['player 1', -2191, 828],
        ['player 1', 237, 954],
        ['player 1', 3760, 1065],
        ['Ayumi Stewart', 2339, -1268],
        ['Miles Jeter', 174, -1314],
        ['Dave Mariner', -5207, -792],
        ['Dave Mariner', -5862, 385],
        ['Ayumi Stewart', 1139, 897],
    ])('puts %s at (%i, %i) on the band the map draws for Sunny Beach', (_, x, z) => {
        const rom = readRom(file('wr64.z64', bytes));
        const { normal } = readCourseLayouts(rom, SUNNY_BEACH);
        const { drawing, location } = courseToLocation(readCourseLayouts(rom, SUNNY_BEACH), readCourseTerrain(rom, SUNNY_BEACH), {
            course: SUNNY_BEACH,
            id: 'sunny-beach',
            name: 'Sunny Beach',
        });
        const [a, , c, , e, f] = location.map?.layers[0]?.affine ?? [];
        /* on the drawing, and within the band's half width (13 px) plus 2 px of the lanes */
        const u = (a ?? 0) * x + (c ?? 0);
        const v = (e ?? 0) * z + (f ?? 0);
        expect(u).toBeGreaterThan(0);
        expect(u).toBeLessThan(drawing.width);
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(drawing.height);
        const scale = a ?? 1;
        const near = normal.some((p, i) => {
            const q = normal[(i + 1) % normal.length] ?? p;
            const dx = q.x - p.x;
            const dz = q.z - p.z;
            const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz || 1)));
            return Math.hypot(x - p.x - t * dx, z - p.z - t * dz) * scale <= 15;
        });
        expect(near).toBe(true);
    });

    /* the counts the tables gave on 2026-12-03, and Port Blue's empty ground grid */
    it('reads Sunny Beach as 49 walls and 231 ground triangles, and Port Blue with no ground', () => {
        const rom = readRom(file('wr64.z64', bytes));
        const sunny = readCourseTerrain(rom, SUNNY_BEACH);
        expect([sunny.walls.length, sunny.ground.length]).toEqual([49, 231]);
        expect(readCourseTerrain(rom, 5).ground).toEqual([]);
    });

    it.each([
        [-2191, 828],
        [237, 954],
        [3760, 1065],
        [2339, -1268],
        [174, -1314],
        [-5207, -792],
        [-5862, 385],
        [1139, 897],
    ])('keeps the live rider at (%i, %i) off the land it draws', (x, z) => {
        const { ground } = readCourseTerrain(readRom(file('wr64.z64', bytes)), SUNNY_BEACH);
        const side = (a: readonly number[], b: readonly number[]) => ((b[0] ?? 0) - (a[0] ?? 0)) * (z - (a[2] ?? 0)) - ((b[2] ?? 0) - (a[2] ?? 0)) * (x - (a[0] ?? 0));
        const onLand = ground.some(([a, b, c]) => {
            const s = [side(a, b), side(b, c), side(c, a)];
            const inside = s.every(n => n >= 0) || s.every(n => n <= 0);
            return inside && Math.min(a[1], b[1], c[1]) >= 0;
        });
        expect(onLand).toBe(false);
    });

    it('has no Normal course at Twilight City, which the Championship reaches only on Hard', () => {
        expect(readCourseLayouts(readRom(file('wr64.z64', bytes)), 6).normal).toEqual([]);
    });
});

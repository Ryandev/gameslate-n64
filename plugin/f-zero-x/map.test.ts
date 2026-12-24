import fs from 'node:fs';
import { AssetOutputSchema, FloorplanDrawingSchema, floorplanToSvg, LocationMetaSchema } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { fzxExtractor, HUD_ICON_ASSET } from './assets.js';
import { validOutput } from '../valid-output.js';
import {
    COURSE_TABLE_ENTRIES,
    courseAsRaced,
    courseGadgets,
    parseCourse,
    readCourse,
    rotateAbout,
    splinePosition,
    splineTensions,
    trackOutline,
    type Course,
    type TrackSample,
} from './course.js';
import { COLOURS, courseToLocation } from './map.js';
import { readRom } from '../rom.js';
import type { Vec3 } from '../topdown.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

/* An octagon of control points, 2000 across, run anticlockwise seen from above (x right, z down). */
const OCTAGON: Vec3[] = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * 2 * Math.PI;
    /* + 0 turns -0 into 0 */
    return [Math.round(1000 * Math.cos(a)) + 0, 0, Math.round(-1000 * Math.sin(a)) + 0];
});

interface PointSpec {
    pos: Vec3;
    radiusLeft?: number;
    radiusRight?: number;
    shape?: number;
    bank?: number;
    pit?: number;
    dash?: number;
    dirt?: number;
    ice?: number;
    jump?: number;
    landmine?: number;
}

/** A CourseData as the ROM stores it (fzx_course.h), from points we chose. */
function courseBytes(points: readonly PointSpec[], creator: number = C.CREATOR_NINTENDO): Uint8Array {
    const bytes = new Uint8Array(SIZES.CourseData);
    const v = new DataView(bytes.buffer);
    v.setUint8(O['CourseData.creatorId'], creator);
    v.setInt8(O['CourseData.controlPointCount'], points.length);
    points.forEach((p, i) => {
        const cp = O['CourseData.controlPoint'] + i * SIZES.ControlPoint;
        p.pos.forEach((c, k) => v.setFloat32(cp + O['ControlPoint.pos'] + k * 4, c));
        v.setInt16(cp + O['ControlPoint.radiusLeft'], p.radiusLeft ?? 100);
        v.setInt16(cp + O['ControlPoint.radiusRight'], p.radiusRight ?? 100);
        v.setInt32(cp + O['ControlPoint.trackSegmentInfo'], p.shape ?? C.TRACK_SHAPE_ROAD);
        v.setInt16(O['CourseData.bankAngle'] + i * 2, p.bank ?? 0);
        v.setInt8(O['CourseData.pit'] + i, p.pit ?? C.PIT_NONE);
        v.setInt8(O['CourseData.dash'] + i, p.dash ?? C.DASH_NONE);
        v.setInt8(O['CourseData.dirt'] + i, p.dirt ?? C.DIRT_NONE);
        v.setInt8(O['CourseData.ice'] + i, p.ice ?? C.ICE_NONE);
        v.setInt8(O['CourseData.jump'] + i, p.jump ?? C.JUMP_NONE);
        v.setInt8(O['CourseData.landmine'] + i, p.landmine ?? C.LANDMINE_NONE);
    });
    return bytes;
}

const parse = (points: readonly PointSpec[]) => {
    const bytes = courseBytes(points);
    return parseCourse(new DataView(bytes.buffer), 0, 0);
};

const FAR: Vec3 = [99999, 0, 0];

const flatDistance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

describe('F-Zero X course data', () => {
    it('reads each control point: position, radii, shape, bank and pit', () => {
        const course = parse(
            OCTAGON.map((pos, i) => ({
                pos,
                radiusLeft: 100 + i,
                radiusRight: 200 + i,
                shape: (i === 2 ? C.TRACK_SHAPE_PIPE : C.TRACK_SHAPE_ROAD) | 0x10000000,
                bank: i === 3 ? 345 : 0,
                pit: i === 4 ? C.PIT_LEFT : C.PIT_NONE,
            })),
        );
        expect(course.points).toHaveLength(8);
        expect(course.points[2]).toEqual({
            pos: OCTAGON[2],
            radiusLeft: 102,
            radiusRight: 202,
            shape: C.TRACK_SHAPE_PIPE,
            type: 0,
            bank: 0,
            pit: C.PIT_NONE,
            dash: C.DASH_NONE,
            dirt: C.DIRT_NONE,
            ice: C.ICE_NONE,
            jump: C.JUMP_NONE,
            landmine: C.LANDMINE_NONE,
        });
        expect(course.points[3]?.bank).toBe(345);
        expect(course.points[4]?.pit).toBe(C.PIT_LEFT);
    });

    it.each([
        ['another creator', courseBytes(OCTAGON.map(pos => ({ pos })), 1), /no course data/],
        ['too few points', courseBytes(OCTAGON.slice(0, 3).map(pos => ({ pos }))), /no course data/],
        ['a point past the course bounds', courseBytes([...OCTAGON.slice(1), FAR].map(pos => ({ pos }))), /out of range/],
        ['a zero radius', courseBytes(OCTAGON.map(pos => ({ pos, radiusLeft: 0 }))), /out of range/],
    ])('refuses %s', (_, bytes, error) => {
        expect(() => parseCourse(new DataView(bytes.buffer), 0, 7)).toThrow(error);
    });
});

describe('a course as a race lays it out', () => {
    /* a 4000 × 2000 rectangle off the origin; the start line road piece is point 1 */
    const points: PointSpec[] = [
        { pos: [1000, 0, 1000], shape: C.TRACK_SHAPE_ROAD | 2 },
        { pos: [5000, 50, 1000], shape: C.TRACK_SHAPE_ROAD },
        { pos: [5000, 0, 3000], shape: C.TRACK_SHAPE_ROAD | 3 },
        { pos: [1000, 0, 3000], shape: C.TRACK_SHAPE_PIPE, bank: 30, pit: C.PIT_LEFT },
    ];

    it('centres x and z on the middle of the points (func_80074634), and keeps y', () => {
        const raced = courseAsRaced(parse(points));
        expect(raced.points.map(p => p.pos)).toContainEqual([2000, 50, -1000]);
        expect(raced.points.map(p => p.pos)).toContainEqual([-2000, 0, 1000]);
    });

    it('starts after the start line piece (Course_SegmentsInit), each point keeping its bank and pit', () => {
        const raced = courseAsRaced(parse(points));
        expect(raced.points.map(p => p.pos[0])).toEqual([2000, -2000, -2000, 2000]);
        expect(raced.points[1]).toMatchObject({ shape: C.TRACK_SHAPE_PIPE, bank: 30, pit: C.PIT_LEFT });
    });

    it('starts after the last of a run of start line pieces', () => {
        const run = points.map((p, i) => (i === 2 ? { ...p, shape: C.TRACK_SHAPE_ROAD } : p));
        expect(courseAsRaced(parse(run)).points[0]?.pos).toEqual([-2000, 0, 1000]);
    });
});

describe('the course spline (course.c)', () => {
    const tensions = splineTensions(OCTAGON);
    const seg = (i: number) => ({
        prev: OCTAGON[(i + 7) % 8] ?? [0, 0, 0],
        p0: OCTAGON[i] ?? [0, 0, 0],
        p1: OCTAGON[(i + 1) % 8] ?? [0, 0, 0],
        p2: OCTAGON[(i + 2) % 8] ?? [0, 0, 0],
        tension: tensions[i] ?? 0,
    });

    it('gives a regular loop one tension, inside the 0..2 the game accepts', () => {
        expect(new Set(tensions.map(t => t.toFixed(6))).size).toBe(1);
        expect(tensions[0]).toBeGreaterThan(0);
        expect(tensions[0]).toBeLessThan(2);
    });

    it('runs through its control points', () => {
        for (let i = 0; i < 8; i++) {
            const at0 = splinePosition(seg(i), 0);
            const at1 = splinePosition(seg(i), 1);
            OCTAGON[i]?.forEach((c, k) => expect(at0[k]).toBeCloseTo(c));
            OCTAGON[(i + 1) % 8]?.forEach((c, k) => expect(at1[k]).toBeCloseTo(c));
        }
    });

    it('refuses points the game could not tension (two on top of each other)', () => {
        expect(() => splineTensions([[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]])).toThrow(/no tension/);
    });

    /* Matrix_SetAxisRotation's level-axis branch takes up (0,1,0) to (-z sin, cos, x sin) */
    it.each([
        [[1, 0, 0], 0x400, [0, 0, 1]],
        [[0, 0, 1], 0x400, [-1, 0, 0]],
        [[1, 0, 0], 0x800, [0, -1, 0]],
    ] as const)('banks up about %j by %i the way the game does', (axis, angle, expected) => {
        rotateAbout([...axis], angle, [0, 1, 0]).forEach((c, k) => expect(c).toBeCloseTo(expected[k] ?? NaN));
    });
});

describe('the track outline', () => {
    it('puts the edges the radii either side of the centre, on a level course', () => {
        const outline = trackOutline(parse(OCTAGON.map(pos => ({ pos, radiusLeft: 150, radiusRight: 50 }))));
        expect(outline.length).toBeGreaterThan(8);
        for (const s of outline) {
            expect(flatDistance(s.left, s.centre)).toBeCloseTo(150);
            expect(flatDistance(s.right, s.centre)).toBeCloseTo(50);
        }
    });

    it('has the left edge on the left: heading +x along the first side, left is -z', () => {
        const outline = trackOutline(parse([[0, 0, 0], [2000, 0, 0], [2000, 0, 2000], [0, 0, 2000]].map(pos => ({ pos: [pos[0] ?? 0, 0, pos[2] ?? 0] }))));
        const first = outline.filter(s => s.segment === 0);
        const middle = first[Math.floor(first.length / 2)];
        expect(middle?.forward[0]).toBeGreaterThan(0.9);
        expect(middle?.left[2]).toBeLessThan(middle?.right[2] ?? 0);
    });

    it('closes the edges in from above as the track banks to a wall (90°)', () => {
        const outline = trackOutline(parse(OCTAGON.map(pos => ({ pos, bank: 90 }))));
        /* at each control point the up vector is banked fully, so the track stands on its side */
        const atPoints = outline.filter((s, i) => i === 0 || outline[i - 1]?.segment !== s.segment);
        for (const s of atPoints) {
            expect(flatDistance(s.left, s.right)).toBeLessThan(1);
            expect(Math.abs(s.left[1] - s.right[1])).toBeCloseTo(200);
        }
    });

    it('starts at control point 0 and runs through every segment in order', () => {
        const outline = trackOutline(parse(OCTAGON.map(pos => ({ pos }))));
        outline[0]?.centre.forEach((c, k) => expect(c).toBeCloseTo(OCTAGON[0]?.[k] ?? NaN));
        const order = outline.map(s => s.segment).filter((s, i, all) => s !== all[i - 1]);
        expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });
});

describe('F-Zero X course maps', () => {
    const course: Course = parse(
        OCTAGON.map((pos, i) => ({
            pos,
            pit: i === 2 || i === 3 ? C.PIT_BOTH : i === 6 ? C.PIT_RIGHT : C.PIT_NONE,
            shape: i === 5 ? C.TRACK_SHAPE_PIPE : C.TRACK_SHAPE_ROAD,
        })),
    );
    const samples: TrackSample[] = trackOutline(course);
    const { drawing, location } = courseToLocation(course, samples, { id: 'octagon', name: 'Octagon', act: 'Test Cup' });
    const layer = location.map?.layers[0];

    it('is a valid floorplan and location', () => {
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'octagon', drawing }).success).toBe(true);
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(floorplanToSvg(FloorplanDrawingSchema.parse(drawing))).toContain('<svg');
    });

    it('maps world x/z onto the drawing so the whole track fits', () => {
        const [a, b, tx, c, d, ty] = layer?.affine ?? [0, 0, 0, 0, 0, 0];
        const svg = (v: Vec3) => [a * v[0] + b * v[2] + tx, c * v[0] + d * v[2] + ty];
        const all = samples.flatMap(s => [svg(s.left), svg(s.right)]);
        expect(Math.min(...all.map(p => p[0] ?? NaN))).toBeCloseTo(24);
        expect(Math.max(...all.map(p => p[0] ?? NaN))).toBeCloseTo(drawing.width - 24);
        expect(Math.min(...all.map(p => p[1] ?? NaN))).toBeCloseTo(24);
    });

    it('fills the road and the pipe in their own colours', () => {
        const fills = new Set(drawing.layers.flatMap(l => (l.fill ? [l.fill] : [])));
        expect(fills).toEqual(new Set(['#5b6b82', '#7a5f9a']));
    });

    it('pins the start line and each pit area once, in race order', () => {
        expect(layer?.landmarks.map(l => [l.id, l.label, l.kind])).toEqual([
            ['start', 'Start line', 'entry'],
            ['pit_2', 'Pit area', 'poi'],
            ['pit_6', 'Pit area', 'poi'],
        ]);
        expect(layer?.landmarks[0]?.world).toEqual(OCTAGON[0]);
    });

    it('marks both edges of a PIT_BOTH zone and one of a PIT_RIGHT one', () => {
        const pits = drawing.layers.find(l => l.stroke === '#4ade80');
        const perSegment = (segment: number) => samples.filter(s => s.segment === segment).length;
        expect(pits?.paths).toHaveLength(2 * (perSegment(2) + perSegment(3)) + perSegment(6));
    });

    it('turns the arrow by the heading the reader gives, from up the drawing', () => {
        expect([layer?.headingSign, layer?.headingOffsetDeg]).toEqual([1, 0]);
    });

    it('refuses a course with nothing to draw', () => {
        expect(() => courseToLocation(course, [], { id: 'x', name: 'X' })).toThrow(/no track/);
    });

    it('draws boost pads, dirt, ice, jump plates, landmines and borderless drop-offs', () => {
        const rich = parse(
            OCTAGON.map((pos, i) => ({
                pos,
                radiusLeft: 240,
                radiusRight: 240,
                shape:
                    i === 1
                        ? C.TRACK_SHAPE_BORDERLESS_ROAD
                        : i === 2
                          ? C.TRACK_SHAPE_PIPE
                          : C.TRACK_SHAPE_ROAD,
                dash: i === 0 ? C.DASH_MIDDLE : i === 2 ? C.DASH_LEFT : i === 3 ? C.DASH_RIGHT : C.DASH_NONE,
                dirt: i === 4 ? C.DIRT_BOTH : C.DIRT_NONE,
                ice: i === 5 ? C.ICE_MIDDLE : C.ICE_NONE,
                jump: i === 6 ? C.JUMP_LEFT : C.JUMP_NONE,
                landmine: i === 7 ? C.LANDMINE_MIDDLE : i === 1 ? C.LANDMINE_RIGHT : C.LANDMINE_NONE,
            })),
        );
        const gadgets = courseGadgets(rich);
        expect(gadgets.dashes).toHaveLength(3);
        expect(gadgets.jumps).toHaveLength(1);
        /* 6 mines per landmine segment (Course_LandminesInit) */
        expect(gadgets.landmines).toHaveLength(12);

        const built = courseToLocation(rich, trackOutline(rich), { id: 'rich', name: 'Rich' });
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'rich', drawing: built.drawing }).success).toBe(true);
        const fills = new Set(built.drawing.layers.flatMap(l => (l.fill ? [l.fill] : [])));
        expect(fills).toContain(COLOURS.dirt);
        expect(fills).toContain(COLOURS.ice);
        expect(fills).toContain(COLOURS.jump);
        expect(fills).toContain(COLOURS.dash);
        expect(fills).toContain(COLOURS.landmine);
        const strokes = new Set(built.drawing.layers.flatMap(l => (l.stroke ? [l.stroke] : [])));
        expect(strokes).toContain(COLOURS.borderlessEdge);
        expect(built.drawing.layers.find(l => l.fill === COLOURS.dash)?.paths).toHaveLength(3);
        expect(built.drawing.layers.find(l => l.fill === COLOURS.landmine)?.paths).toHaveLength(12);
    });
});

/* a US header (CFZE, version 0) and the course table at the decomp's offset, every entry ours */
function syntheticRom(): Uint8Array {
    const tableAt = 0x2ad1e0;
    const bytes = new Uint8Array(tableAt + 26 * SIZES.CourseData);
    bytes.set([0x80, 0x37, 0x12, 0x40]);
    bytes.set([...'CFZE'].map(ch => ch.charCodeAt(0)), 0x3b);
    const entry = courseBytes(OCTAGON.map(pos => ({ pos })));
    for (let i = 0; i < 26; i++) bytes.set(entry, tableAt + i * SIZES.CourseData);
    return bytes;
}

describe('the F-Zero X extractor', () => {
    it('lists the 24 cup courses and Death Race, by the ids the reader reports, then the icons', () => {
        const list = fzxExtractor().listAssets([file('fzx.z64', syntheticRom())], 'files');
        expect(list.assets).toHaveLength(26);
        expect(list.assets[25]?.id).toBe('hud-icons');
        expect(list.assets[0]).toEqual({ id: 'mute-city', label: 'Mute City map' });
        expect(list.assets[23]?.id).toBe('big-hand');
        expect(list.assets[24]).toEqual({ id: 'death-race', label: 'Death Race map' });
    });

    it('builds a course from the table: a floorplan and a location in its cup', () => {
        const out = fzxExtractor().buildAsset('silence-2', [file('fzx.z64', syntheticRom())]);
        for (const o of out) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
        const location = out.find(o => o.kind === 'location');
        expect(location?.kind === 'location' && location.location).toMatchObject({ name: 'Silence 2', act: 'King Cup' });
    });

    it('says why it has nothing to build without the US ROM', () => {
        const pal = new Uint8Array(0x40);
        pal.set([0x80, 0x37, 0x12, 0x40]);
        pal.set([...'CFZP'].map(ch => ch.charCodeAt(0)), 0x3b);
        expect(fzxExtractor().listAssets([file('fzx (E).z64', pal)], 'files')).toEqual({
            assets: [],
            notes: ['fzx (E).z64 is F-Zero X CFZP.0; maps are built from the US ROM (CFZE.0) only.'],
        });
    });
});

/*
 * Against the player's own ROM, when one is given (FZX_ROM=<path to the US .z64>): nothing from
 * it is committed, so without it these don't run. Run them after changing the decoder.
 */
const ROM_PATH = process.env.FZX_ROM;
describe.runIf(ROM_PATH)('a US F-Zero X ROM', () => {
    /* read only when the block runs: describe bodies run at collection, ROM or not */
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
    });

    it('builds every course and the icons', () => {
        const extractor = fzxExtractor();
        const list = extractor.listAssets([file('fzx.z64', bytes)], 'files');
        expect(list.assets).toHaveLength(COURSE_TABLE_ENTRIES.length + 1);
        expect(list.assets.at(-1)?.id).toBe(HUD_ICON_ASSET);
        for (const asset of list.assets)
            for (const output of extractor.buildAsset(asset.id, [file('fzx.z64', bytes)]))
                expect([output.id, validOutput(output)]).toEqual([output.id, true]);
    });

    /* the race's first segment, read from RAM (D_802C2020) in RetroArch on 2026-12-01 */
    it("lays Mute City out where the race does", () => {
        const course = readCourse(readRom(file('fzx.z64', bytes)), 0);
        expect(course.points[0]?.pos).toEqual([-3562.5, 0, 2602.5]);
        /* Mute City has 4 boost pads along its circuit */
        expect(courseGadgets(course).dashes.length).toBeGreaterThanOrEqual(4);
    });

    it('extracts boost pads, dirt, ice, jumps and landmines from shipped cup courses', () => {
        const rom = readRom(file('fzx.z64', bytes));
        const allCourses = COURSE_TABLE_ENTRIES.map(idx => readCourse(rom, idx));
        expect(allCourses.some(c => c.points.some(p => p.dirt !== C.DIRT_NONE))).toBe(true);
        expect(allCourses.some(c => c.points.some(p => p.ice !== C.ICE_NONE))).toBe(true);
        expect(allCourses.some(c => courseGadgets(c).jumps.length > 0)).toBe(true);
        expect(allCourses.some(c => courseGadgets(c).landmines.length > 0)).toBe(true);
        expect(allCourses.some(c => c.points.some(p => p.shape === C.TRACK_SHAPE_BORDERLESS_ROAD))).toBe(true);
    });

    /* machines' positions (segmentPositionInfo.pos) read live in a Mute City Grand Prix in RetroArch,
     * 2026-12-01: on the grid, down the first straights and in the wide turn */
    it.each([
        [-1296.8, 575.0],
        [-3267.2, 2415.9],
        [-5436.7, 4206.0],
        [-9492.3, 5333.6],
        [-11094.0, 4996.1],
    ])('puts a machine at (%f, %f) on the drawn track', (x, z) => {
        const outline = trackOutline(readCourse(readRom(file('fzx.z64', bytes)), 0));
        const on = outline.some((a, i) => {
            const b = outline[(i + 1) % outline.length];
            if (!b) return false;
            const quad = [a.left, b.left, b.right, a.right];
            const side = (p: Vec3, q: Vec3) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
            const s = quad.map((p, k) => side(p, quad[(k + 1) % 4] ?? p));
            return s.every(v => v >= 0) || s.every(v => v <= 0);
        });
        expect(on).toBe(true);
    });
});

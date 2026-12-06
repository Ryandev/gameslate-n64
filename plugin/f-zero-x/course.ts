import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import type { Rom } from '../rom.js';
import type { Vec3 } from '../topdown.js';
import { append, extent } from '@gameslate/sdk';

/*
 * F-Zero X's courses as the ROM stores them, and the track they make. A course is a CourseData
 * (fzx_course.h): a loop of control points, each with a position, a left and a right radius (the
 * track's half-widths) and a shape, plus a bank angle, pit zone, dash pad, dirt/ice terrain, jump
 * plate and landmines per point. The game joins the points with a cardinal spline whose tension it
 * computes per point (course.c), and places effects/features along each segment (course_gadgets.c).
 */

/*
 * Where the course table starts in the US ROM: the `course_data` segment of the decomp's
 * fzerox.us.rev0.yaml. Course_Load DMAs entry `courseIndex` from it (and `courseIndex - 30` from
 * Death Race on), sizeof(CourseData) apart. The shipped ROM is compressed, so the map's
 * course_data_ROM_START (0x317160) is the uncompressed build's: the yaml gives the shipped offset,
 * and the bytes there match the uncompressed segment byte for byte (checked 2026-12-01).
 */
const COURSE_TABLE_ROM = 0x2ad1e0;
/* the 24 cup courses, then Death Race and the ending's course (COURSE_DEATH_RACE - 30 = 24) */
const CUP_COURSES = 24;
const TABLE_FOR_DEATH_RACE = C.COURSE_DEATH_RACE - 30;
/* the most control points a course holds (CourseData.controlPoint[64]), and the fewest the game
 * builds a spline from (func_80074428) */
const MAX_CONTROL_POINTS = 64;
const MIN_CONTROL_POINTS = 4;
/* the course editor's bounds for a control point (Course_CalculateChecksum, expansion kit) */
const MAX_COORD = 16000;
/* how far apart the outline's points are along the track, in world units */
const SAMPLE_SPACING = 100;
/* Course_SplineGetLengthInfo's step, and Course_SegmentLengthsInit's 50-step chord count */
const LENGTH_STEP_T = 0.05;
const SEGMENT_LENGTH_STEPS = 50;
/* DEG_TO_FZXANG: a full turn is 0x1000 */
const FULL_TURN = 0x1000;
/* Course_FlatDashVerticesInit / Course_JumpsInit dimensions (course_gadgets.c) */
const DASH_OFFSET_MARGIN = 100;
const JUMP_BACK_FROM_END = 100;
const JUMP_LENGTH = 60;

export interface ControlPoint {
    pos: Vec3;
    radiusLeft: number;
    radiusRight: number;
    /** trackSegmentInfo: TRACK_SHAPE_* in TRACK_SHAPE_MASK */
    shape: number;
    /** trackSegmentInfo's piece in its shape (TRACK_TYPE_MASK): 0 on a road is the start line */
    type: number;
    /** degrees */
    bank: number;
    /** PitZone (PIT_NONE is none) */
    pit: number;
    /** DashZone (DASH_NONE is none) */
    dash: number;
    /** Dirt (DIRT_NONE is none) */
    dirt: number;
    /** Ice (ICE_NONE is none) */
    ice: number;
    /** JumpType (JUMP_NONE is none) */
    jump: number;
    /** LandmineType (LANDMINE_NONE is none) */
    landmine: number;
}

export interface Course {
    /** the table entry: 0-23 the cup courses, 24 Death Race */
    index: number;
    points: ControlPoint[];
}

/** One point of the outline: the centre line and the edges either side of it. */
export interface TrackSample {
    /** the control point whose segment this is on */
    segment: number;
    centre: Vec3;
    left: Vec3;
    right: Vec3;
    /** unit vector along the track */
    forward: Vec3;
}

/** A boost pad (dash plate) placed on a segment, with its surface orientation. */
export interface DashPad {
    segment: number;
    origin: Vec3;
    forward: Vec3;
    side: Vec3;
    halfTrackWidth: number;
}

/** A jump ramp plate across full/left/right width near the end of a segment. */
export interface JumpPlate {
    segment: number;
    quad: readonly [Vec3, Vec3, Vec3, Vec3];
}

/** Discrete gadgets placed along a course's segments (course_gadgets.c). */
export interface CourseGadgets {
    dashes: DashPad[];
    jumps: JumpPlate[];
    landmines: Vec3[];
}

/** Table entries the extractor builds: the cup courses and Death Race. */
export const COURSE_TABLE_ENTRIES = [...Array.from({ length: CUP_COURSES }, (_, i) => i), TABLE_FOR_DEATH_RACE];

/* a loop's element, wrapping */
function around<T>(xs: readonly T[], i: number): T {
    const v = xs[((i % xs.length) + xs.length) % xs.length];
    if (v === undefined) throw new Error('an empty loop');
    return v;
}

const finite = (v: Vec3) => v.every(c => Number.isFinite(c) && Math.abs(c) <= MAX_COORD);

/** One CourseData from the table, checked the way the game would refuse it. */
export function parseCourse(view: DataView, at: number, index: number): Course {
    const creator = view.getUint8(at + O['CourseData.creatorId']);
    const count = view.getInt8(at + O['CourseData.controlPointCount']);
    if (creator !== C.CREATOR_NINTENDO || count < MIN_CONTROL_POINTS || count > MAX_CONTROL_POINTS)
        throw new Error(`course ${index}: no course data at 0x${at.toString(16)} (creator ${creator}, ${count} points)`);
    const points: ControlPoint[] = [];
    for (let i = 0; i < count; i++) {
        const cp = at + O['CourseData.controlPoint'] + i * SIZES.ControlPoint;
        const float = (o: number) => view.getFloat32(cp + O['ControlPoint.pos'] + o);
        const pos: Vec3 = [float(0), float(4), float(8)];
        const radiusLeft = view.getInt16(cp + O['ControlPoint.radiusLeft']);
        const radiusRight = view.getInt16(cp + O['ControlPoint.radiusRight']);
        const info = view.getInt32(cp + O['ControlPoint.trackSegmentInfo']);
        if (!finite(pos) || radiusLeft <= 0 || radiusRight <= 0)
            throw new Error(`course ${index}: control point ${i} is out of range`);
        points.push({
            pos,
            radiusLeft,
            radiusRight,
            shape: info & C.TRACK_SHAPE_MASK,
            type: info & C.TRACK_TYPE_MASK,
            bank: view.getInt16(at + O['CourseData.bankAngle'] + i * 2),
            pit: view.getInt8(at + O['CourseData.pit'] + i),
            dash: view.getInt8(at + O['CourseData.dash'] + i),
            dirt: view.getInt8(at + O['CourseData.dirt'] + i),
            ice: view.getInt8(at + O['CourseData.ice'] + i),
            jump: view.getInt8(at + O['CourseData.jump'] + i),
            landmine: view.getInt8(at + O['CourseData.landmine'] + i),
        });
    }
    return { index, points };
}

/*
 * The control point a race starts from (Course_SegmentsInit): find the first start-line road piece
 * (shape and type both 0), walk to the last of the run of them, and start at the point after it.
 */
function raceStart(points: readonly ControlPoint[]): number {
    const isStartPiece = (p: ControlPoint) => p.shape === 0 && p.type === 0;
    let at = Math.max(0, points.findIndex(isStartPiece));
    for (let i = 0; i < points.length; i++) {
        if (!isStartPiece(around(points, at + 1))) break;
        at = (at + 1) % points.length;
    }
    return (at + 1) % points.length;
}

/**
 * The course as a race lays it out, which is where the machines' positions are: centred on the
 * middle of its control points' x and z extent (func_80074634, called by func_800A4DF0) and
 * starting from the point after the start line (Course_SegmentsInit, which rotates pit, dash, dirt,
 * ice, jump and landmine with their segment indices).
 */
export function courseAsRaced(course: Course): Course {
    const x = extent(course.points.map(p => p.pos[0]), 'control point x values');
    const z = extent(course.points.map(p => p.pos[2]), 'control point z values');
    const midX = (x.min + x.max) / 2;
    const midZ = (z.min + z.max) / 2;
    const start = raceStart(course.points);
    const points = course.points.map((_, i) => {
        const p = around(course.points, start + i);
        const pos: Vec3 = [p.pos[0] - midX, p.pos[1], p.pos[2] - midZ];
        return { ...p, pos };
    });
    return { index: course.index, points };
}

/** A course from the ROM's table as a race lays it out (US ROM: the caller checks the build id). */
export function readCourse(rom: Rom, index: number): Course {
    const at = COURSE_TABLE_ROM + index * SIZES.CourseData;
    if (at + SIZES.CourseData > rom.bytes.length) throw new Error(`course ${index}: past the end of the ROM`);
    return courseAsRaced(parseCourse(rom.view, at, index));
}

/* ---- the spline (course.c) ---- */

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const length = (a: Vec3) => Math.sqrt(dot(a, a));
const unit = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t));
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/* func_8009DB28's root of one side's quadratic, -1 when it has none */
function tensionRoot(c: number, half: number, sq: number, quarter: number, chord: number): number {
    const v = quarter - chord;
    const disc = sq - v * c;
    if (disc < 0) return -1;
    const root = Math.sqrt(disc);
    const v2 = v * 2;
    if (v2 < -0.1) return (half - root) / v2;
    if (v2 > 0.1) return (half + root) / v2;
    return -1;
}

/**
 * Each point's tension (func_8009DB28 and Course_SplineCalculateTensions): the mean of two roots,
 * each of which must lie in 0..2. The game ignores a failure and keeps stale tensions; a course
 * read here that fails is not one the game ships, so it throws.
 */
export function splineTensions(points: readonly Vec3[]): number[] {
    return points.map((p0, i) => {
        const prev = around(points, i - 1);
        const next = around(points, i + 1);
        const next2 = around(points, i + 2);
        const d = sub(p0, next);
        const s = add(sub(prev, next2), d);
        const quarter = dot(s, s) / 16;
        const half = dot(d, s) * 0.75;
        const c = dot(d, d) * 9;
        const a1 = tensionRoot(c, half, half * half, quarter, dot(sub(next, prev), sub(next, prev)));
        const a2 = tensionRoot(c, half, half * half, quarter, dot(sub(next2, p0), sub(next2, p0)));
        if (a1 < 0 || a1 > 2 || a2 < 0 || a2 > 2) throw new Error(`control point ${i}: the spline has no tension`);
        return (a1 + a2) * 0.5;
    });
}

interface Segment {
    prev: Vec3;
    p0: Vec3;
    p1: Vec3;
    p2: Vec3;
    tension: number;
}

/** Course_SplineGetPosition */
export function splinePosition({ prev, p0, p1, p2, tension: k }: Segment, t: number): Vec3 {
    const t2 = t * t;
    const t3 = t2 * t;
    const w0 = (2 * t2 - t - t3) * k;
    const w1 = (2 - k) * t3 + (k - 3) * t2 + 1;
    const w2 = (k - 2) * t3 + (3 - 2 * k) * t2 + k * t;
    const w3 = (t3 - t2) * k;
    return add(add(scale(prev, w0), scale(p0, w1)), add(scale(p1, w2), scale(p2, w3)));
}

/** Course_SplineGetTangent (not normalised) */
export function splineTangent({ prev, p0, p1, p2, tension: k }: Segment, t: number): Vec3 {
    const t2 = t * t;
    const w0 = (4 * t - 1 - 3 * t2) * k;
    const w1 = (6 - 3 * k) * t2 + (2 * k - 6) * t;
    const w2 = (3 * k - 6) * t2 + (6 - 4 * k) * t + k;
    const w3 = (3 * t2 - 2 * t) * k;
    return add(add(scale(prev, w0), scale(p0, w1)), add(scale(p1, w2), scale(p2, w3)));
}

/**
 * Matrix_SetAxisRotation (math.c) applied to a vector as func_80074CE4 does (v · M, rows by
 * columns), for a rotation of `angle` (0x1000 a turn) about `axis`. Its four branches give the
 * same rotation; this is the general one, which holds for any axis.
 */
export function rotateAbout(axis: Vec3, angle: number, v: Vec3): Vec3 {
    const radians = (angle / FULL_TURN) * 2 * Math.PI;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const [x, y, z] = unit(axis);
    /* Rodrigues' formula, signed as the game's matrix: about a level axis (x, 0, z) it takes up
     * (0, 1, 0) to (m[1][0], m[1][1], m[1][2]) = (-z sin, cos, x sin), which is axis × up */
    const k = cross([x, y, z], v);
    const along = scale([x, y, z], dot([x, y, z], v) * (1 - cos));
    return add(add(scale(v, cos), scale(k, sin)), along);
}

/* func_80074CE4: the up vector at a control point, level across the track, then banked */
function upAt(seg: Segment, bankDeg: number): Vec3 {
    const tangent = unit(splineTangent(seg, 0));
    const right: Vec3 =
        tangent[0] * tangent[0] + tangent[2] * tangent[2] !== 0 ? unit([tangent[2], 0, -tangent[0]]) : [0, 0, tangent[1]];
    const baseUp = unit(scale(cross(right, tangent), -1));
    /* DEG_TO_FZXANG: integer division, as C truncates */
    return rotateAbout(tangent, Math.trunc((bankDeg * FULL_TURN) / 360), baseUp);
}

const segmentsOf = (points: readonly ControlPoint[]): Segment[] => {
    const tensions = splineTensions(points.map(p => p.pos));
    const pos = (i: number) => around(points, i).pos;
    return tensions.map((tension, i) => ({ prev: pos(i - 1), p0: pos(i), p1: pos(i + 1), p2: pos(i + 2), tension }));
};

/* Course_SegmentLengthsInit: 50-chord arc length of one segment */
function segmentLength(seg: Segment, untilT = 1): number {
    const steps = Math.max(1, Math.ceil(untilT * SEGMENT_LENGTH_STEPS));
    let total = 0;
    let last = splinePosition(seg, 0);
    for (let i = 1; i <= steps; i++) {
        const here = splinePosition(seg, (i / steps) * untilT);
        total += length(sub(here, last));
        last = here;
    }
    return total;
}

/*
 * Points along one segment, with how far along its length each is (0..1): what the game
 * interpolates the up vector and the radii by (Course_SplineGetLengthInfo, racer.c).
 */
function samplesAlong(seg: Segment): Array<{ t: number; proportion: number }> {
    const ts: number[] = [];
    for (let t = 0; t < 1; t += LENGTH_STEP_T) ts.push(t);
    ts.push(1);
    const cumulative: number[] = [];
    let total = 0;
    let last = splinePosition(seg, 0);
    for (const t of ts) {
        const here = splinePosition(seg, t);
        total += length(sub(here, last));
        cumulative.push(total);
        last = here;
    }
    total ||= 1;
    const count = Math.max(2, Math.ceil(total / SAMPLE_SPACING));
    const out: Array<{ t: number; proportion: number }> = [];
    /* each sample at an even share of the length, found between the length steps */
    for (let s = 0; s < count; s++) {
        const want = (s / count) * total;
        let i = 1;
        while (i < cumulative.length - 1 && (cumulative[i] ?? 0) < want) i++;
        const c0 = cumulative[i - 1] ?? 0;
        const c1 = cumulative[i] ?? total;
        const f = c1 > c0 ? (want - c0) / (c1 - c0) : 0;
        out.push({ t: (ts[i - 1] ?? 0) + f * ((ts[i] ?? 1) - (ts[i - 1] ?? 0)), proportion: want / total });
    }
    return out;
}

/**
 * The track as a loop of samples, starting at the course's first point (as raced: the start line) and running the
 * way the race does. Edges sit the point's radius either side along the basis' side vector
 * (Course_SplineGetBasis: z = up × forward, positive to the left).
 */
export function trackOutline(course: Course): TrackSample[] {
    const segs = segmentsOf(course.points);
    const ups = segs.map((seg, i) => upAt(seg, around(course.points, i).bank));
    return segs.flatMap((seg, i) => {
        const here = around(course.points, i);
        const next = around(course.points, i + 1);
        return samplesAlong(seg).map(({ t, proportion }) => {
            const centre = splinePosition(seg, t);
            const forward = unit(splineTangent(seg, t));
            const up = lerp(around(ups, i), around(ups, i + 1), proportion);
            const side = unit(cross(up, forward));
            const radiusLeft = here.radiusLeft + (next.radiusLeft - here.radiusLeft) * proportion;
            const radiusRight = here.radiusRight + (next.radiusRight - here.radiusRight) * proportion;
            return {
                segment: i,
                centre,
                left: add(centre, scale(side, radiusLeft)),
                right: add(centre, scale(side, -radiusRight)),
                forward,
            };
        });
    });
}

/* ---- gadgets along segments (course_gadgets.c) ---- */

interface BasisAt {
    pos: Vec3;
    mid: Vec3;
    forward: Vec3;
    side: Vec3;
    up: Vec3;
    width: number;
}

/* Course_SegmentDashInit's angle around forward for curved cross-sections (course_gadgets.c:2885-2957) */
function curvedDashAngleDeg(shape: number, dash: number): number | null {
    if (shape === C.TRACK_SHAPE_HALF_PIPE) return dash === C.DASH_LEFT ? 45 : dash === C.DASH_RIGHT ? 315 : 0;
    if (shape === C.TRACK_SHAPE_PIPE) return dash === C.DASH_LEFT ? 157.5 : dash === C.DASH_RIGHT ? 247.5 : 22.5;
    if (shape === C.TRACK_SHAPE_CYLINDER) return dash === C.DASH_LEFT ? 337.5 : dash === C.DASH_RIGHT ? 67.5 : 202.5;
    return null;
}

function dashOnSegment(
    i: number,
    here: ControlPoint,
    next: ControlPoint,
    segLen: number,
    magAt: (t: number) => number,
    basisAt: (t: number) => BasisAt,
): DashPad | null {
    if (here.dash === C.DASH_NONE) return null;
    const t = clamp01(segLen / 2 / magAt(0));
    const b = basisAt(t);
    const width0 = here.radiusLeft + here.radiusRight;
    const widthAtT = width0 + (next.radiusLeft + next.radiusRight - width0) * t;
    const angleDeg = curvedDashAngleDeg(here.shape, here.dash);
    if (angleDeg !== null) {
        /* Course_CurvedDashVerticesInit: rotate side/up around forward, place on inner/outer wall */
        const fzxAng = Math.trunc((angleDeg * FULL_TURN) / 360);
        const rotSide = unit(rotateAbout(b.forward, fzxAng, b.side));
        const rotUp = unit(rotateAbout(b.forward, fzxAng, b.up));
        return {
            segment: i,
            origin: add(b.mid, scale(rotUp, 5 - b.width / 2)),
            forward: b.forward,
            side: rotSide,
            halfTrackWidth: b.width / 2,
        };
    }
    const offset = Math.max(0, widthAtT / 2 - DASH_OFFSET_MARGIN);
    const lat = here.dash === C.DASH_LEFT ? offset : here.dash === C.DASH_RIGHT ? -offset : 0;
    return {
        segment: i,
        origin: add(b.mid, scale(b.side, lat)),
        forward: b.forward,
        side: b.side,
        halfTrackWidth: b.width / 2,
    };
}

function jumpOnSegment(
    i: number,
    here: ControlPoint,
    next: ControlPoint,
    magAt: (t: number) => number,
    basisAt: (t: number) => BasisAt,
): JumpPlate | null {
    if (here.jump === C.JUMP_NONE) return null;
    /* Course_JumpsInit: 100 units before the end of the segment, 60 units deep */
    const t = clamp01(1 - JUMP_BACK_FROM_END / magAt(1));
    const b = basisAt(t);
    const w0 = here.radiusLeft + here.radiusRight;
    const w = w0 + (next.radiusLeft + next.radiusRight - w0) * t;
    const c0 = (here.radiusLeft - here.radiusRight) / 2;
    const cVar = (next.radiusLeft - next.radiusRight) / 2 - c0;
    const shift = here.jump === C.JUMP_LEFT ? w / 4 : here.jump === C.JUMP_RIGHT ? -w / 4 : 0;
    const halfPlate = (here.jump === C.JUMP_ALL ? w : w / 2) / 2;
    const back = add(b.pos, scale(b.side, c0 + cVar * t + shift));
    const front = add(back, scale(b.forward, JUMP_LENGTH));
    return {
        segment: i,
        quad: [
            add(back, scale(b.side, halfPlate)),
            add(front, scale(b.side, halfPlate)),
            add(front, scale(b.side, -halfPlate)),
            add(back, scale(b.side, -halfPlate)),
        ],
    };
}

function landminesOnSegment(
    here: ControlPoint,
    next: ControlPoint,
    segLen: number,
    magAt: (t: number) => number,
    basisAt: (t: number) => BasisAt,
): Vec3[] {
    if (here.landmine === C.LANDMINE_NONE) return [];
    const w0 = here.radiusLeft + here.radiusRight;
    const wVar = next.radiusLeft + next.radiusRight - w0;
    const c0 = (here.radiusLeft - here.radiusRight) / 2;
    const cVar = (next.radiusLeft - next.radiusRight) / 2 - c0;
    const at = (t: number, frac: number): Vec3 => {
        const tc = clamp01(t);
        const b = basisAt(tc);
        return add(b.pos, scale(b.side, c0 + cVar * tc + frac * (w0 + wVar * tc)));
    };
    if (here.landmine === C.LANDMINE_MIDDLE) {
        /* Course_LandminesInit: 2-1-2-1 diamond pattern spaced by length / 5 */
        const step = segLen / 5;
        const t1 = step / magAt(0);
        const t2 = t1 + step / magAt(clamp01(t1));
        const t3 = t2 + step / magAt(clamp01(t2));
        const t4 = t3 + step / magAt(clamp01(t3));
        return [at(t1, -0.25), at(t1, 0.25), at(t2, 0), at(t3, -0.25), at(t3, 0.25), at(t4, 0)];
    }
    /* LANDMINE_LEFT / LANDMINE_RIGHT: 6 alternating mines spaced by length / 6 */
    const sign = here.landmine === C.LANDMINE_LEFT ? 1 : -1;
    const step = segLen / 6;
    const out: Vec3[] = [at(0, sign * 0.125)];
    let t = 0;
    for (let k = 1; k < 6; k++) {
        t += step / magAt(clamp01(t));
        out.push(at(t, sign * (k % 2 === 1 ? 0.375 : 0.125)));
    }
    return out;
}

/** Boost pads, jump plates, and landmines placed along the course (course_gadgets.c). */
export function courseGadgets(course: Course): CourseGadgets {
    const segs = segmentsOf(course.points);
    const ups = segs.map((seg, i) => upAt(seg, around(course.points, i).bank));
    const dashes: DashPad[] = [];
    const jumps: JumpPlate[] = [];
    const landmines: Vec3[] = [];
    segs.forEach((seg, i) => {
        const here = around(course.points, i);
        const next = around(course.points, i + 1);
        if (here.dash === C.DASH_NONE && here.jump === C.JUMP_NONE && here.landmine === C.LANDMINE_NONE) return;
        const totalLen = segmentLength(seg) || 1;
        const magAt = (t: number) => length(splineTangent(seg, t)) || 1;
        const basisAt = (t: number): BasisAt => {
            const pos = splinePosition(seg, t);
            const forward = unit(splineTangent(seg, t));
            const prop = clamp01(segmentLength(seg, t) / totalLen);
            const rawUp = lerp(around(ups, i), around(ups, i + 1), prop);
            const side = unit(cross(rawUp, forward));
            const up = unit(cross(forward, side));
            const rL = here.radiusLeft + (next.radiusLeft - here.radiusLeft) * prop;
            const rR = here.radiusRight + (next.radiusRight - here.radiusRight) * prop;
            return { pos, mid: add(pos, scale(side, (rL - rR) / 2)), forward, side, up, width: rL + rR };
        };
        const dash = dashOnSegment(i, here, next, totalLen, magAt, basisAt);
        if (dash) dashes.push(dash);
        const jump = jumpOnSegment(i, here, next, magAt, basisAt);
        if (jump) jumps.push(jump);
        append(landmines, landminesOnSegment(here, next, totalLen, magAt, basisAt));
    });
    return { dashes, jumps, landmines };
}

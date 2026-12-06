import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { courseGadgets, type Course, type DashPad, type TrackSample } from './course.js';
import { affineOf, lighten, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 } from '../topdown.js';
import { extent } from '../arrays.js';

/*
 * A course's floorplan: the track ribbon from above (centre line, edges at each control point's
 * radii), coloured by its shape, with dirt/rough strips, ice zones, guardrail vs borderless edges,
 * pit-zone edges, jump plates, boost pads (dash chevrons), landmines, and the start line.
 * World x runs right and z down, as the machine's position reads.
 */

const HYSTERESIS_MS = 500;
/* half the start line's length beyond the track's edges, in drawing pixels */
const START_LINE_OVERHANG_PX = 4;
/* the track is shaded in this many height bands, higher ones lighter and drawn later */
const HEIGHT_BANDS = 4;
const BAND_LIGHTEN = 0.14;
/* Course_SegmentDirtInit / Course_SegmentIceInit: inner/outer edge distance from track centre */
const TERRAIN_INNER = 100;
const TERRAIN_OUTER = 5000;
/* Course_FlatDashVerticesInit: 50 half-width, 150 length, with minimum pixel legibility */
const DASH_HALF_WIDTH = 50;
const DASH_MIN_HALF_PX = 3.2;
const MINE_RADIUS = 22;
const MINE_MIN_RADIUS_PX = 2.4;

/* TRACK_SHAPE_*: what the machine drives on */
const SHAPE_COLOURS: ReadonlyArray<{ shapes: readonly number[]; colour: string }> = [
    { shapes: [C.TRACK_SHAPE_ROAD, C.TRACK_SHAPE_WALLED_ROAD, C.TRACK_SHAPE_BORDERLESS_ROAD], colour: '#5b6b82' },
    { shapes: [C.TRACK_SHAPE_PIPE, C.TRACK_SHAPE_TUNNEL], colour: '#7a5f9a' },
    { shapes: [C.TRACK_SHAPE_CYLINDER, C.TRACK_SHAPE_HALF_PIPE], colour: '#4f7f8a' },
    /* a gap the machine flies over */
    { shapes: [C.TRACK_SHAPE_AIR], colour: '#2a3240' },
];
export const COLOURS = {
    background: '#0b1018',
    edge: '#cbd5e1',
    borderlessEdge: '#fb923c',
    line: '#f8fafc',
    start: '#facc15',
    pit: '#4ade80',
    dirt: '#b4773a',
    ice: '#38bdf8',
    jump: '#e879f9',
    jumpOutline: '#fdf4ff',
    dash: '#fde047',
    dashOutline: '#ea580c',
    landmine: '#ef4444',
    landmineOutline: '#450a0a',
};

export type FzxLocation = LocalManifest['locations'][string];

const colourOf = (shape: number) => SHAPE_COLOURS.find(g => g.shapes.includes(shape))?.colour ?? '#5b6b82';

const polyPath = (p: Projection, pts: readonly Vec3[]) => `M${pts.map(v => svgAt(p, v)).join('L')}Z`;

/* the quad from one sample to the next */
const quadPath = (p: Projection, a: TrackSample, b: TrackSample) => polyPath(p, [a.left, b.left, b.right, a.right]);

type Pair = [TrackSample, TrackSample];

/* each sample with the next, round the loop */
const pairs = (samples: readonly TrackSample[]): Pair[] =>
    samples.flatMap((a, i) => {
        const b = samples[(i + 1) % samples.length];
        const pair: Pair[] = b ? [[a, b]] : [];
        return pair;
    });

/* Track quads by height band, then by shape: a bridge or a loop's top draws over what's below. */
function ribbonLayers(p: Projection, course: Course, samples: readonly TrackSample[]): FloorplanLayer[] {
    const quads = pairs(samples);
    const heightOf = ([a, b]: Pair) => (a.centre[1] + b.centre[1]) / 2;
    const { min: low, max: high } = extent(quads.map(heightOf), 'track heights');
    const span = Math.max(1, high - low);
    const bandOf = (q: Pair) =>
        Math.min(HEIGHT_BANDS - 1, Math.floor(((heightOf(q) - low) / span) * HEIGHT_BANDS));
    const shapeOf = ([a]: Pair) => course.points[a.segment]?.shape ?? C.TRACK_SHAPE_ROAD;
    const layers: FloorplanLayer[] = [];
    for (let band = 0; band < HEIGHT_BANDS; band++)
        for (const g of SHAPE_COLOURS) {
            const inBand = quads.filter(q => bandOf(q) === band && colourOf(shapeOf(q)) === g.colour);
            if (inBand.length === 0) continue;
            const fill = lighten(g.colour, band * BAND_LIGHTEN);
            layers.push({
                fill,
                fillRule: 'nonzero',
                /* stroked in its own fill so neighbouring quads leave no hairline gaps */
                stroke: fill,
                strokeWidth: 1,
                lineCap: 'round',
                paths: [inBand.map(([a, b]) => quadPath(p, a, b)).join('')],
            });
        }
    return layers;
}

/* Lateral [rightEdgeDistance, leftEdgeDistance] bands from track midpoint (course_gadgets.c:2078-2263) */
function lateralBands(
    value: number,
    codes: { none: number; both: number; left: number; right: number; middle: number },
): Array<[number, number]> {
    if (value === codes.none) return [];
    if (value === codes.left) return [[TERRAIN_INNER, TERRAIN_OUTER]];
    if (value === codes.right) return [[-TERRAIN_OUTER, -TERRAIN_INNER]];
    if (value === codes.both) return [[-TERRAIN_OUTER, -TERRAIN_INNER], [TERRAIN_INNER, TERRAIN_OUTER]];
    if (value === codes.middle) return [[-TERRAIN_INNER, TERRAIN_INNER]];
    return [];
}

function sampleBandEdges(s: TrackSample, r0: number, l0: number): [Vec3, Vec3] | null {
    const dx = s.left[0] - s.right[0];
    const dy = s.left[1] - s.right[1];
    const dz = s.left[2] - s.right[2];
    const width = Math.hypot(dx, dy, dz);
    const half = width / 2;
    const r = Math.max(-half, r0);
    const l = Math.min(half, l0);
    if (l <= r || width <= 0) return null;
    const mid: Vec3 = [(s.left[0] + s.right[0]) / 2, (s.left[1] + s.right[1]) / 2, (s.left[2] + s.right[2]) / 2];
    const ux = dx / width;
    const uy = dy / width;
    const uz = dz / width;
    return [
        [mid[0] + ux * l, mid[1] + uy * l, mid[2] + uz * l],
        [mid[0] + ux * r, mid[1] + uy * r, mid[2] + uz * r],
    ];
}

/* Dirt or ice surface strips clipped to the segment's half-width (Course_TerrainEffectVerticesInit) */
function terrainPaths(
    p: Projection,
    samples: readonly TrackSample[],
    bandsAt: (segment: number) => Array<[number, number]>,
): string[] {
    return pairs(samples).flatMap(([a, b]) =>
        bandsAt(a.segment).flatMap(([r0, l0]) => {
            const ea = sampleBandEdges(a, r0, l0);
            const eb = sampleBandEdges(b, r0, l0);
            if (!ea || !eb) return [];
            return [polyPath(p, [ea[0], eb[0], eb[1], ea[1]])];
        }),
    );
}

/* Guardrail vs borderless drop-off edges */
function edgeLayers(p: Projection, course: Course, samples: readonly TrackSample[]): FloorplanLayer[] {
    const guarded: string[] = [];
    const borderless: string[] = [];
    for (const [a, b] of pairs(samples)) {
        const shape = course.points[a.segment]?.shape ?? C.TRACK_SHAPE_ROAD;
        if (shape === C.TRACK_SHAPE_AIR) continue;
        const segPaths = [`M${svgAt(p, a.left)}L${svgAt(p, b.left)}`, `M${svgAt(p, a.right)}L${svgAt(p, b.right)}`];
        if (shape === C.TRACK_SHAPE_BORDERLESS_ROAD) borderless.push(...segPaths);
        else guarded.push(...segPaths);
    }
    return [
        ...(guarded.length
            ? [{ stroke: COLOURS.edge, strokeWidth: 1, strokeOpacity: 0.7, lineCap: 'round' as const, paths: guarded }]
            : []),
        ...(borderless.length
            ? [{ stroke: COLOURS.borderlessEdge, strokeWidth: 1.5, strokeOpacity: 0.85, lineCap: 'butt' as const, paths: borderless }]
            : []),
    ];
}

const line = (p: Projection, points: readonly Vec3[]) => `M${points.map(v => svgAt(p, v)).join('L')}Z`;

/* the edges by the pit zones, on the sides PitZone names */
function pitPaths(p: Projection, course: Course, samples: readonly TrackSample[]): string[] {
    return pairs(samples).flatMap(([a, b]) => {
        const pit = course.points[a.segment]?.pit ?? C.PIT_NONE;
        if (pit === C.PIT_NONE) return [];
        const left = pit !== C.PIT_RIGHT ? [`M${svgAt(p, a.left)}L${svgAt(p, b.left)}`] : [];
        const right = pit !== C.PIT_LEFT ? [`M${svgAt(p, a.right)}L${svgAt(p, b.right)}`] : [];
        return [...left, ...right];
    });
}

/* 6-vertex chevron arrow matching Course_FlatDashVerticesInit (course_gadgets.c:1288-1341) */
function dashChevronPath(p: Projection, dash: DashPad): string {
    const halfW = Math.min(Math.max(DASH_HALF_WIDTH, DASH_MIN_HALF_PX / p.scale), Math.max(25, dash.halfTrackWidth * 0.85));
    const len = halfW * 3;
    const notch = halfW;
    /* if a pipe/cylinder wall stands vertically, keep a level 2D side vector so the chevron stays legible from above */
    const sideHoriz = Math.hypot(dash.side[0], dash.side[2]);
    const fwdHoriz = Math.hypot(dash.forward[0], dash.forward[2]) || 1;
    const side: Vec3 =
        sideHoriz >= 0.4 ? dash.side : [dash.forward[2] / fwdHoriz, 0, -dash.forward[0] / fwdHoriz];
    const at = (along: number, across: number): Vec3 => [
        dash.origin[0] + dash.forward[0] * along + side[0] * across,
        dash.origin[1] + dash.forward[1] * along + side[1] * across,
        dash.origin[2] + dash.forward[2] * along + side[2] * across,
    ];
    return polyPath(p, [
        at(0, halfW),
        at(len - notch, halfW),
        at(len, 0),
        at(len - notch, -halfW),
        at(0, -halfW),
        at(notch, 0),
    ]);
}

function mineDiamondPath(p: Projection, m: Vec3): string {
    const r = Math.max(MINE_RADIUS, MINE_MIN_RADIUS_PX / p.scale);
    return polyPath(p, [
        [m[0], m[1], m[2] - r],
        [m[0] + r, m[1], m[2]],
        [m[0], m[1], m[2] + r],
        [m[0] - r, m[1], m[2]],
    ]);
}

/* the start line, edge to edge across the first sample */
function startLine(p: Projection, first: TrackSample): string {
    const across = [first.left[0] - first.right[0], first.left[2] - first.right[2]];
    const width = Math.hypot(across[0] ?? 0, across[1] ?? 0) || 1;
    const over = START_LINE_OVERHANG_PX / p.scale / width;
    const beyond = (from: Vec3, sign: number): Vec3 => [
        from[0] + sign * (across[0] ?? 0) * over,
        from[1],
        from[2] + sign * (across[1] ?? 0) * over,
    ];
    return `M${svgAt(p, beyond(first.left, 1))}L${svgAt(p, beyond(first.right, -1))}`;
}

/** The course drawn from above. */
export function courseToDrawing(course: Course, samples: readonly TrackSample[], p: Projection): FloorplanDrawing {
    const [first] = samples;
    const dirt = terrainPaths(p, samples, seg =>
        lateralBands(course.points[seg]?.dirt ?? C.DIRT_NONE, {
            none: C.DIRT_NONE,
            both: C.DIRT_BOTH,
            left: C.DIRT_LEFT,
            right: C.DIRT_RIGHT,
            middle: C.DIRT_MIDDLE,
        }),
    );
    const ice = terrainPaths(p, samples, seg =>
        lateralBands(course.points[seg]?.ice ?? C.ICE_NONE, {
            none: C.ICE_NONE,
            both: C.ICE_BOTH,
            left: C.ICE_LEFT,
            right: C.ICE_RIGHT,
            middle: C.ICE_MIDDLE,
        }),
    );
    const pits = pitPaths(p, course, samples);
    const gadgets = courseGadgets(course);
    const jumps = gadgets.jumps.map(j => polyPath(p, j.quad));
    const dashes = gadgets.dashes.map(d => dashChevronPath(p, d));
    const mines = gadgets.landmines.map(m => mineDiamondPath(p, m));
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            ...ribbonLayers(p, course, samples),
            ...(dirt.length ? [{ fill: COLOURS.dirt, fillRule: 'nonzero' as const, paths: [dirt.join('')] }] : []),
            ...(ice.length ? [{ fill: COLOURS.ice, fillRule: 'nonzero' as const, paths: [ice.join('')] }] : []),
            ...edgeLayers(p, course, samples),
            ...(pits.length ? [{ stroke: COLOURS.pit, strokeWidth: 3, lineCap: 'butt' as const, paths: pits }] : []),
            {
                stroke: COLOURS.line,
                strokeWidth: 1,
                strokeOpacity: 0.35,
                lineCap: 'round',
                paths: [line(p, samples.map(s => s.centre))],
            },
            ...(jumps.length
                ? [
                      { fill: COLOURS.jump, fillRule: 'nonzero' as const, paths: jumps },
                      { stroke: COLOURS.jumpOutline, strokeWidth: 1, lineCap: 'round' as const, paths: jumps },
                  ]
                : []),
            ...(dashes.length
                ? [
                      { stroke: COLOURS.dashOutline, strokeWidth: 1.6, lineCap: 'round' as const, paths: dashes },
                      { fill: COLOURS.dash, fillRule: 'nonzero' as const, paths: dashes },
                  ]
                : []),
            ...(mines.length
                ? [
                      { stroke: COLOURS.landmineOutline, strokeWidth: 1.2, lineCap: 'round' as const, paths: mines },
                      { fill: COLOURS.landmine, fillRule: 'nonzero' as const, paths: mines },
                  ]
                : []),
            ...(first ? [{ stroke: COLOURS.start, strokeWidth: 4, lineCap: 'butt' as const, paths: [startLine(p, first)] }] : []),
        ],
    };
}

const round = (v: Vec3): Vec3 => [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];

/** Pins: the start line and each pit zone (a run of control points with one), in race order. */
export function courseLandmarks(course: Course, samples: readonly TrackSample[]): MapLandmark[] {
    const [first] = samples;
    const pits: Array<{ from: number; samples: TrackSample[] }> = [];
    for (const s of samples) {
        if ((course.points[s.segment]?.pit ?? C.PIT_NONE) === C.PIT_NONE) continue;
        const last = pits[pits.length - 1];
        const lastSample = last?.samples[last.samples.length - 1];
        if (last && lastSample && (lastSample.segment === s.segment || lastSample.segment + 1 === s.segment))
            last.samples.push(s);
        else pits.push({ from: s.segment, samples: [s] });
    }
    return [
        ...(first ? [{ id: 'start', label: 'Start line', world: round(first.centre), kind: 'entry' as const, spoilerFree: true }] : []),
        ...pits.map((pit, i) => ({
            id: `pit_${pit.from}`,
            label: 'Pit area',
            world: round(pit.samples[Math.floor(pit.samples.length / 2)]?.centre ?? [0, 0, 0]),
            kind: 'poi' as const,
            spoilerFree: true,
            context: `Pit area ${i + 1}: drive through it to refill energy.`,
        })),
    ];
}

/** A course's floorplan and its location (one layer, world x/z to the drawing). */
export function courseToLocation(
    course: Course,
    samples: readonly TrackSample[],
    opts: { id: string; name: string; act?: string },
): { drawing: FloorplanDrawing; location: FzxLocation } {
    if (samples.length < 2) throw new Error(`${opts.id}: no track to draw`);
    const p = projectionFor(samples.flatMap(s => [s.left, s.right]));
    const location: FzxLocation = {
        name: opts.name,
        ...(opts.act ? { act: opts.act } : {}),
        map: {
            viewBox: [p.width, p.height],
            hysteresisMs: HYSTERESIS_MS,
            layers: [
                {
                    id: opts.id,
                    name: opts.name,
                    priority: 1,
                    rooms: [],
                    svg: `maps/${opts.id}.svg`,
                    affine: affineOf(p),
                    /* the reader gives the heading clockwise from up the drawing (f-zero-x.ts) */
                    headingOffsetDeg: 0,
                    headingSign: 1,
                    landmarks: padWithCalibration(p, courseLandmarks(course, samples)),
                },
            ],
        },
    };
    return { drawing: courseToDrawing(course, samples, p), location };
}

import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C } from './fzx-addresses.js';
import type { Course, TrackSample } from './fzx-course.js';
import { affineOf, lighten, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 } from './topdown.js';

/*
 * A course's floorplan: the track ribbon from above (centre line, edges at each control point's
 * radii), coloured by its shape, with the pit zones' edges, the start line and pins at the start
 * and each pit zone. World x runs right and z down, as the machine's position reads.
 */

const HYSTERESIS_MS = 500;
/* half the start line's length beyond the track's edges, in drawing pixels */
const START_LINE_OVERHANG_PX = 4;
/* the track is shaded in this many height bands, higher ones lighter and drawn later */
const HEIGHT_BANDS = 4;
const BAND_LIGHTEN = 0.14;

/* TRACK_SHAPE_*: what the machine drives on */
const SHAPE_COLOURS: ReadonlyArray<{ shapes: readonly number[]; colour: string }> = [
    { shapes: [C.TRACK_SHAPE_ROAD, C.TRACK_SHAPE_WALLED_ROAD, C.TRACK_SHAPE_BORDERLESS_ROAD], colour: '#5b6b82' },
    { shapes: [C.TRACK_SHAPE_PIPE, C.TRACK_SHAPE_TUNNEL], colour: '#7a5f9a' },
    { shapes: [C.TRACK_SHAPE_CYLINDER, C.TRACK_SHAPE_HALF_PIPE], colour: '#4f7f8a' },
    /* a gap the machine flies over */
    { shapes: [C.TRACK_SHAPE_AIR], colour: '#2a3240' },
];
const COLOURS = {
    background: '#0b1018',
    edge: '#cbd5e1',
    line: '#f8fafc',
    start: '#facc15',
    pit: '#4ade80',
};

export type FzxLocation = LocalManifest['locations'][string];

const colourOf = (shape: number) => SHAPE_COLOURS.find(g => g.shapes.includes(shape))?.colour ?? '#5b6b82';

/* the quad from one sample to the next */
const quadPath = (p: Projection, a: TrackSample, b: TrackSample) =>
    `M${svgAt(p, a.left)}L${svgAt(p, b.left)}L${svgAt(p, b.right)}L${svgAt(p, a.right)}Z`;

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
    const heights = quads.map(heightOf);
    const low = Math.min(...heights);
    const span = Math.max(1, Math.max(...heights) - low);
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
    const pits = pitPaths(p, course, samples);
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            ...ribbonLayers(p, course, samples),
            {
                stroke: COLOURS.edge,
                strokeWidth: 1,
                strokeOpacity: 0.7,
                lineCap: 'round',
                paths: [line(p, samples.map(s => s.left)), line(p, samples.map(s => s.right))],
            },
            ...(pits.length ? [{ stroke: COLOURS.pit, strokeWidth: 3, lineCap: 'butt' as const, paths: pits }] : []),
            {
                stroke: COLOURS.line,
                strokeWidth: 1,
                strokeOpacity: 0.35,
                lineCap: 'round',
                paths: [line(p, samples.map(s => s.centre))],
            },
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

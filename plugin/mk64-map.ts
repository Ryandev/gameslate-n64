import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { normalY, type CourseShape, type Triangle, type Vec3 } from './mk64-course.js';

/*
 * A course's floorplan: its collision floors from above, coloured by surface, walls as lines, the
 * racing line faintly over them, and pins at the start line and each row of item boxes. World x
 * runs right and z down, as the kart's position reads.
 */

const VIEW_WIDTH = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 500;
/*
 * The web turns the player arrow (pointing up at 0°) clockwise by the heading plus this. A kart
 * at yaw θ drives along (-sin θ, cos θ) in world x/z (live, 2026-11-30: yaw 180° drove towards
 * -z, steering left to 86° drove towards -x), which on this drawing is θ + 180° from up.
 */
const HEADING_OFFSET_DEG = 180;
const MIN_LANDMARKS = 3;
/* a floor faces up at least this much; anything steeper is a wall */
const FLOOR_NORMAL_Y = 0.3;
/* half the start line's length, in drawing pixels */
const START_LINE_HALF_PX = 12;
/* floors are shaded in this many height bands, higher ones lighter and drawn later */
const HEIGHT_BANDS = 4;
const BAND_LIGHTEN = 0.14;

/* SURFACE_TYPE groups, drawn bottom to top */
const SURFACE_GROUPS: ReadonlyArray<{ colour: string; surfaces: readonly number[] }> = [
    /* CLIFF, OUT_OF_BOUNDS */
    { colour: '#323946', surfaces: [0x0c, 0xfd] },
    /* GRASS */
    { colour: '#2f6b3c', surfaces: [0x08] },
    /* SAND_OFFROAD, DIRT_OFFROAD, SNOW_OFFROAD */
    { colour: '#5e5040', surfaces: [0x07, 0x0d, 0x0b] },
    /* WET_SAND */
    { colour: '#6f5f3e', surfaces: [0x0a] },
    /* SAND */
    { colour: '#a68b52', surfaces: [0x03] },
    /* DIRT, CAVE */
    { colour: '#8a6440', surfaces: [0x02, 0x0f] },
    /* SNOW, ICE */
    { colour: '#bcd3e3', surfaces: [0x05, 0x09] },
];
/* everything else is road: asphalt, stone, bridges, train track, ramps, the default */
const ROAD_COLOUR = '#5b6b82';
const COLOURS = {
    background: '#0b1018',
    wall: '#94a3b8',
    line: '#f8fafc',
    start: '#facc15',
};

export type Mk64Location = LocalManifest['locations'][string];

interface Projection {
    scale: number;
    minX: number;
    minZ: number;
    width: number;
    height: number;
}

function projectionFor(points: readonly Vec3[]): Projection {
    const xs = points.map(p => p[0]);
    const zs = points.map(p => p[2]);
    const minX = Math.min(...xs);
    const minZ = Math.min(...zs);
    const scale = (VIEW_WIDTH - 2 * PADDING) / Math.max(1, Math.max(...xs) - minX);
    const height = Math.ceil((Math.max(...zs) - minZ) * scale + 2 * PADDING);
    return { scale, minX, minZ, width: VIEW_WIDTH, height };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const at = (p: Projection, v: Vec3) =>
    `${fmt(PADDING + (v[0] - p.minX) * p.scale)} ${fmt(PADDING + (v[2] - p.minZ) * p.scale)}`;

const triPath = (p: Projection, t: Triangle) => `M${t.points.map(v => at(p, v)).join('L')}Z`;

/* a wall seen from above: the longest of its edges */
function wallPath(p: Projection, [a, b, c]: Triangle['points']): string {
    const edges: Array<[Vec3, Vec3]> = [[a, b], [b, c], [c, a]];
    const flat = (e: [Vec3, Vec3]) => Math.hypot(e[0][0] - e[1][0], e[0][2] - e[1][2]);
    const [from, to] = edges.reduce((best, e) => (flat(e) > flat(best) ? e : best));
    return `M${at(p, from)}L${at(p, to)}`;
}

/* a colour moved towards white by `amount` (0..1) */
function lighten(hex: string, amount: number): string {
    const channel = (i: number) => {
        const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
        return Math.round(c + (255 - c) * amount)
            .toString(16)
            .padStart(2, '0');
    };
    return `#${channel(0)}${channel(1)}${channel(2)}`;
}

const heightOf = (t: Triangle) => (t.points[0][1] + t.points[1][1] + t.points[2][1]) / 3;

/* Floors by height band, then by surface: a bridge or an upper deck draws over what's below. */
function floorLayers(p: Projection, floors: readonly Triangle[]): FloorplanLayer[] {
    const heights = floors.map(heightOf);
    const low = Math.min(...heights);
    const span = Math.max(1, Math.max(...heights) - low);
    const bandOf = (t: Triangle) => Math.min(HEIGHT_BANDS - 1, Math.floor(((heightOf(t) - low) / span) * HEIGHT_BANDS));
    const grouped = new Set(SURFACE_GROUPS.flatMap(g => g.surfaces));
    const groups = [
        ...SURFACE_GROUPS.map(g => ({ colour: g.colour, has: (t: Triangle) => g.surfaces.includes(t.surface) })),
        { colour: ROAD_COLOUR, has: (t: Triangle) => !grouped.has(t.surface) },
    ];
    const layers: FloorplanLayer[] = [];
    for (let band = 0; band < HEIGHT_BANDS; band++)
        for (const g of groups) {
            const tris = floors.filter(t => bandOf(t) === band && g.has(t));
            if (tris.length > 0)
                layers.push({
                    fill: lighten(g.colour, band * BAND_LIGHTEN),
                    fillRule: 'nonzero',
                    paths: [tris.map(t => triPath(p, t)).join('')],
                });
        }
    return layers;
}

/* a short line across the track at the first racing-line point, square to its direction */
function startLine(p: Projection, path: readonly Vec3[]): string | null {
    const [a, b] = path;
    if (!a || !b) return null;
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const length = Math.hypot(dx, dz) || 1;
    const half = START_LINE_HALF_PX / p.scale;
    const nx = (-dz / length) * half;
    const nz = (dx / length) * half;
    return `M${at(p, [a[0] - nx, a[1], a[2] - nz])}L${at(p, [a[0] + nx, a[1], a[2] + nz])}`;
}

/** The course drawn from above. */
export function courseToDrawing(shape: CourseShape, p: Projection): FloorplanDrawing {
    /* a floor faces up; one facing down is a ceiling or an overhang's underside, left out */
    const floors = shape.triangles.filter(t => normalY(t.points) >= FLOOR_NORMAL_Y);
    const walls = shape.triangles.filter(t => Math.abs(normalY(t.points)) < FLOOR_NORMAL_Y);
    const start = shape.paths[0] ? startLine(p, shape.paths[0]) : null;
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            ...floorLayers(p, floors),
            { stroke: COLOURS.wall, strokeWidth: 1, strokeOpacity: 0.7, lineCap: 'round', paths: walls.map(t => wallPath(p, t.points)) },
            {
                stroke: COLOURS.line,
                strokeWidth: 1.5,
                strokeOpacity: 0.5,
                lineCap: 'round',
                paths: shape.paths.map(path => `M${path.map(v => at(p, v)).join('L')}Z`),
            },
            ...(start ? [{ stroke: COLOURS.start, strokeWidth: 4, lineCap: 'butt' as const, paths: [start] }] : []),
        ],
    };
}

const centroid = (points: readonly Vec3[]): Vec3 => {
    const n = points.length || 1;
    const sum = points.reduce<Vec3>((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
    return [Math.round(sum[0] / n), Math.round(sum[1] / n), Math.round(sum[2] / n)];
};

/** Pins: the start line and each row of item boxes, in race order. */
export function courseLandmarks(shape: CourseShape): MapLandmark[] {
    const start = shape.paths[0]?.[0];
    const rows = new Map<number, Vec3[]>();
    for (const box of shape.itemBoxes) rows.set(box.row, [...(rows.get(box.row) ?? []), box.at]);
    const pins: MapLandmark[] = [
        ...(start ? [{ id: 'start', label: 'Start line', world: start, kind: 'entry' as const, spoilerFree: true }] : []),
        ...[...rows.entries()].map(([row, boxes], i) => ({
            id: `item_boxes_${row}`,
            label: 'Item boxes',
            world: centroid(boxes),
            kind: 'poi' as const,
            spoilerFree: true,
            context: `Item box row ${i + 1}: ${boxes.length} boxes.`,
        })),
    ];
    return pins;
}

/* The schema wants three landmarks per layer; a course with fewer gets its corners. */
function padWithCalibration(p: Projection, pins: MapLandmark[]): MapLandmark[] {
    const maxX = p.minX + (p.width - 2 * PADDING) / p.scale;
    const maxZ = p.minZ + (p.height - 2 * PADDING) / p.scale;
    const corners: Vec3[] = [[p.minX, 0, p.minZ], [maxX, 0, p.minZ], [p.minX, 0, maxZ]];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map((world, i) => ({ id: `corner_${i}`, label: 'Map corner', world, kind: 'calibration' as const })),
    ];
}

/** A course's floorplan and its location (one layer, world x/z to the drawing). */
export function courseToLocation(
    shape: CourseShape,
    opts: { id: string; name: string; act?: string },
): { drawing: FloorplanDrawing; location: Mk64Location } {
    if (shape.triangles.length === 0) throw new Error(`${opts.id}: no collision triangles`);
    const p = projectionFor(shape.triangles.flatMap(t => t.points));
    const location: Mk64Location = {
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
                    affine: [p.scale, 0, PADDING - p.scale * p.minX, 0, p.scale, PADDING - p.scale * p.minZ],
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: 1,
                    landmarks: padWithCalibration(p, courseLandmarks(shape)),
                },
            ],
        },
    };
    return { drawing: courseToDrawing(shape, p), location };
}

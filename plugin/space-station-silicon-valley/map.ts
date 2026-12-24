import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { CELL_UNITS, GRID_X0, GRID_Z0, HEIGHT_UNITS, pointAt, POINTS_X, POINTS_Z, WATER_UNITS, type Terrain } from './level.js';
import { lighten, padWithCorners, type Vec3 } from '../topdown.js';

/*
 * A level seen from above, drawn from its terrain grid (level.ts): each 64-unit cell shaded by the
 * height of its top surface (the ground, or a raised surface where there is one), water where it
 * stands over the ground, and the walls the edge flags raise. The game renders (x, z, height) as
 * GBI (x, y, z) with z up the screen from above (`guLookAtReflect` takes x, z, y), so world x runs
 * right and z up, as the player sees it.
 */

export type SsvLocation = LocalManifest['locations'][string];

const VIEW_WIDTH = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 500;
const BANDS = 8;
const CELLS_X = POINTS_X - 1;
const CELLS_Z = POINTS_Z - 1;
/*
 * The web turns the arrow (up at 0°) clockwise by sign × heading + offset. An animal moves along
 * (sin θ, cos θ) in (x, z) (`xVelocity += … SIN(yRotation)`, `zVelocity += … COS(yRotation)`), and
 * with z drawn up that is θ clockwise from up: sign 1, offset 0.
 */
export const HEADING_SIGN = 1;
export const HEADING_OFFSET_DEG = 0;

const COLOURS = {
    background: '#14161a',
    low: '#2e3b33',
    water: '#2f6fa8',
    wall: '#f2e6c9',
    raised: '#101010',
};

/** World units → drawing pixels, with z up. */
export interface Projection {
    scale: number;
    minX: number;
    maxZ: number;
    width: number;
    height: number;
}

export function levelProjection(): Projection {
    const minX = GRID_X0 * CELL_UNITS;
    const spanX = CELLS_X * CELL_UNITS;
    const spanZ = CELLS_Z * CELL_UNITS;
    const scale = (VIEW_WIDTH - 2 * PADDING) / spanX;
    return { scale, minX, maxZ: (GRID_Z0 + CELLS_Z) * CELL_UNITS, width: VIEW_WIDTH, height: Math.ceil(spanZ * scale + 2 * PADDING) };
}

/** The layer's affine: world (x, z) to drawing (u, v). */
export const affineOf = (p: Projection): [number, number, number, number, number, number] => [
    p.scale,
    0,
    PADDING - p.scale * p.minX,
    0,
    -p.scale,
    PADDING + p.scale * p.maxZ,
];

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const u = (p: Projection, x: number) => PADDING + (x - p.minX) * p.scale;
const v = (p: Projection, z: number) => PADDING + (p.maxZ - z) * p.scale;
/* cell (i, j)'s world corner */
const cellX = (i: number) => (GRID_X0 + i) * CELL_UNITS;
const cellZ = (j: number) => (GRID_Z0 + j) * CELL_UNITS;

/** A cell's four corners' mean of one field. */
function mean(t: Terrain, i: number, j: number, field: 'floor' | 'upper' | 'water'): number {
    return (pointAt(t, i, j)[field] + pointAt(t, i + 1, j)[field] + pointAt(t, i, j + 1)[field] + pointAt(t, i + 1, j + 1)[field]) / 4;
}

/** The height of a cell's top surface, in world units. */
export function cellTop(t: Terrain, i: number, j: number): number {
    const ground = mean(t, i, j, 'floor') * HEIGHT_UNITS;
    return pointAt(t, i, j).structure ? Math.max(ground, mean(t, i, j, 'upper') * HEIGHT_UNITS) : ground;
}

/** Water covers a cell whose water line is above its ground. */
export const cellWet = (t: Terrain, i: number, j: number) => mean(t, i, j, 'water') * WATER_UNITS > mean(t, i, j, 'floor') * HEIGHT_UNITS;

/*
 * Runs of cells along x that a test accepts, a run carried down the rows while the next row has
 * the same one, one rectangle path each (fewer paths, and no hairline seams between rows).
 */
function runs(p: Projection, take: (i: number, j: number) => boolean): string[] {
    const paths: string[] = [];
    let open = new Map<string, { start: number; end: number; j0: number }>();
    const close = (r: { start: number; end: number; j0: number }, j1: number) => {
        const [x0, x1, z0, z1] = [u(p, cellX(r.start)), u(p, cellX(r.end)), v(p, cellZ(r.j0)), v(p, cellZ(j1))];
        paths.push(`M${fmt(x0)} ${fmt(z1)}H${fmt(x1)}V${fmt(z0)}H${fmt(x0)}Z`);
    };
    for (let j = 0; j <= CELLS_Z; j++) {
        const next = new Map<string, { start: number; end: number; j0: number }>();
        let start = -1;
        for (let i = 0; j < CELLS_Z && i <= CELLS_X; i++) {
            const inRun = i < CELLS_X && take(i, j);
            if (inRun && start < 0) start = i;
            if (!inRun && start >= 0) {
                const key = `${start}-${i}`;
                next.set(key, open.get(key) ?? { start, end: i, j0: j });
                open.delete(key);
                start = -1;
            }
        }
        for (const r of open.values()) close(r, j);
        open = next;
    }
    return paths;
}

/** Each cell's height band, by rank, so one deep pit doesn't flatten the rest. */
export function heightBands(t: Terrain): number[][] {
    const tops = [...new Set(Array.from({ length: CELLS_X * CELLS_Z }, (_, k) => cellTop(t, Math.floor(k / CELLS_Z), k % CELLS_Z)))].sort((a, b) => a - b);
    const band = new Map(tops.map((h, rank) => [h, Math.min(BANDS - 1, Math.floor((rank * BANDS) / tops.length))]));
    return Array.from({ length: CELLS_X }, (_, i) => Array.from({ length: CELLS_Z }, (_, j) => band.get(cellTop(t, i, j)) ?? 0));
}

/* edge flag → the cell edge it walls (the high nibble: west, east, south, north) */
const WALL_EDGES: ReadonlyArray<{ bit: number; edge: (i: number, j: number) => [number, number, number, number] }> = [
    { bit: 0x10, edge: (i, j) => [cellX(i), cellZ(j), cellX(i), cellZ(j + 1)] },
    { bit: 0x20, edge: (i, j) => [cellX(i + 1), cellZ(j), cellX(i + 1), cellZ(j + 1)] },
    { bit: 0x40, edge: (i, j) => [cellX(i), cellZ(j), cellX(i + 1), cellZ(j)] },
    { bit: 0x80, edge: (i, j) => [cellX(i), cellZ(j + 1), cellX(i + 1), cellZ(j + 1)] },
];

function wallPaths(t: Terrain, p: Projection): string[] {
    const paths: string[] = [];
    for (let i = 0; i < CELLS_X; i++)
        for (let j = 0; j < CELLS_Z; j++) {
            const flags = pointAt(t, i, j).edges;
            for (const { bit, edge } of WALL_EDGES) {
                if (!(flags & bit)) continue;
                const [x0, z0, x1, z1] = edge(i, j);
                paths.push(`M${fmt(u(p, x0))} ${fmt(v(p, z0))}L${fmt(u(p, x1))} ${fmt(v(p, z1))}`);
            }
        }
    return paths;
}

/** The drawing: height bands, water, then walls. */
export function terrainToDrawing(t: Terrain, p: Projection): FloorplanDrawingOutput {
    const bands = heightBands(t);
    const bandOf = (i: number, j: number) => bands[i]?.[j] ?? 0;
    const ground: FloorplanLayer[] = Array.from({ length: BANDS }, (_, b) => ({
        fill: lighten(COLOURS.low, b / (BANDS - 1) * 0.7),
        paths: runs(p, (i, j) => bandOf(i, j) === b && !(cellWet(t, i, j) && !pointAt(t, i, j).structure)),
    }));
    const water: FloorplanLayer = { fill: COLOURS.water, paths: runs(p, (i, j) => cellWet(t, i, j) && !pointAt(t, i, j).structure) };
    const raised: FloorplanLayer = { stroke: COLOURS.raised, strokeWidth: 0.6, strokeOpacity: 0.5, paths: runs(p, (i, j) => pointAt(t, i, j).structure !== 0) };
    const walls: FloorplanLayer = { stroke: COLOURS.wall, strokeWidth: 1.5, lineCap: 'round', paths: wallPaths(t, p) };
    return { width: p.width, height: p.height, background: COLOURS.background, layers: [...ground.filter(l => l.paths.length), water, raised, walls] };
}

/** A level's floorplan and its location (one layer, the whole terrain grid), with its pins. */
export function terrainToLocation(t: Terrain, opts: { id: string; name: string; pins?: MapLandmark[] }): { drawing: FloorplanDrawingOutput; location: SsvLocation } {
    const p = levelProjection();
    const corners: Vec3[] = [
        [cellX(0), 0, cellZ(0)],
        [cellX(CELLS_X), 0, cellZ(0)],
        [cellX(0), 0, cellZ(CELLS_Z)],
    ];
    const location: SsvLocation = {
        name: opts.name,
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
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: HEADING_SIGN,
                    landmarks: padWithCorners(opts.pins ?? [], corners, i => `corner-${i}`),
                },
            ],
        },
    };
    return { drawing: terrainToDrawing(t, p), location };
}

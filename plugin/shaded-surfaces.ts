/*
 * The shading by height of a map drawn whole, as one layer, from the triangles the player collides
 * with (HEIGHTS-06 to HEIGHTS-09): the ground and slopes shaded, walls as lines at the player's
 * height, and what covers the ground (water, lava) in its own colour with no ground under it.
 */
import type { FloorplanDrawingOutput, FloorplanLayer } from '@gameslate/sdk';
import { fanOf, heightsOf, looseSides, outlineLayers, type Polygon, type WallLine } from './shaded-ground.js';
import { svgAt, type Projection, type Vec3 } from './topdown.js';

/* a wall leaning back more than this (its unit normal's y) is a slope, seen from above: ground */
const SLOPE_NORMAL_Y = 0.15;
/* the grid the water over a piece of ground is looked up on: cells across the map */
const CELLS = 32;
/* a scrap of ground smaller than this (square units of the 1000-wide drawing) is left out */
const SCRAP = 0.01;
/* ground within this of the water's height (the game's units) is level with it, so over it */
const FLUSH = 0.001;

export interface Cover {
    fill: string;
    surfaces: readonly Polygon[];
    /** hides ground level with it too, as lava laid on a floor does; water leaves a dock level with it dry */
    hidesLevel?: boolean;
}

export interface ShadedMap {
    ground: readonly Polygon[];
    walls: readonly Polygon[];
    /** what hides the ground under it, the first drawn undermost */
    covers: readonly Cover[];
    /** where the shading stops changing, in the game's units */
    reach: number;
}

/* How far a polygon faces up, from 1 (level) to -1 (a level ceiling), by its winding. */
function facing([a, b, c]: Polygon): number {
    if (!a || !b || !c) return 0;
    const [u, v] = [
        [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const,
        [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const,
    ];
    const up = u[2] * v[0] - u[0] * v[2];
    const length = Math.hypot(u[1] * v[2] - u[2] * v[1], up, u[0] * v[1] - u[1] * v[0]);
    return length === 0 ? 0 : up / length;
}

/* A wall from above: its longest side, and the heights it stands between. */
function wallLine(wall: Polygon): WallLine | null {
    let line: WallLine['line'] | null = null;
    let longest = 0;
    wall.forEach((to, i) => {
        const from = wall.at(i - 1);
        const length = from ? Math.hypot(to[0] - from[0], to[2] - from[2]) : 0;
        if (from && length > longest) [line, longest] = [[from, to], length];
    });
    const heights = wall.map(v => v[1]);
    /* spread-ok: a triangle's three corners */
    return line && { line, low: Math.min(...heights), high: Math.max(...heights) };
}

/* Walls that stand over one line (a rectangle's two triangles, or a storey on another) as one. */
function wallLines(walls: readonly Polygon[]): WallLine[] {
    const lines = new Map<string, WallLine[]>();
    /* lowest first, so one that joins two others comes between them */
    const found = walls.flatMap(w => wallLine(w) ?? []).sort((a, b) => a.low - b.low);
    for (const wall of found) {
        const key = wall.line
            .map(v => `${v[0]},${v[2]}`)
            .sort()
            .join(' ');
        const over = lines.get(key) ?? [];
        lines.set(key, over);
        const touching = over.find(w => wall.low <= w.high);
        if (touching) touching.high = Math.max(touching.high, wall.high);
        else over.push(wall);
    }
    return [...lines.values()].flat();
}

type Triangle = readonly [Vec3, Vec3, Vec3];
interface CoverTriangle {
    cover: Triangle;
    hidesLevel: boolean;
}

/* How high over a triangle's plane a corner is, 0 when level with it; the triangle isn't upright. */
function heightOver([a, b, c]: Triangle): (v: Vec3) => number {
    const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    return v => {
        const s = ((b[2] - c[2]) * (v[0] - c[0]) + (c[0] - b[0]) * (v[2] - c[2])) / area;
        const t = ((c[2] - a[2]) * (v[0] - c[0]) + (a[0] - c[0]) * (v[2] - c[2])) / area;
        const over = v[1] - (s * a[1] + t * b[1] + (1 - s - t) * c[1]);
        return Math.abs(over) < FLUSH ? 0 : over;
    };
}

/* Twice a polygon's area from above, positive or negative by which way round its corners run. */
const areaOf = ([first, ...rest]: Polygon): number =>
    rest.reduce((sum, b, i) => {
        const a = rest[i - 1];
        return first && a ? sum + (a[0] - first[0]) * (b[2] - first[2]) - (b[0] - first[0]) * (a[2] - first[2]) : sum;
    }, 0);

const between = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/* The two parts of a convex polygon: where `side` is zero or above, and the rest. */
function cut(polygon: Polygon, side: (v: Vec3) => number): [Polygon, Polygon] {
    const at = polygon.map(side);
    if (at.every(n => n >= 0)) return [polygon, []];
    if (at.every(n => n <= 0)) return [[], polygon];
    const parts: [Vec3[], Vec3[]] = [[], []];
    polygon.forEach((to, i) => {
        const from = polygon.at(i - 1) ?? to;
        const [f, t] = [at.at(i - 1) ?? 0, at[i] ?? 0];
        if ((f < 0 && t > 0) || (f > 0 && t < 0)) {
            const crossing = between(from, to, f / (f - t));
            parts[0].push(crossing);
            parts[1].push(crossing);
        }
        if (t >= 0) parts[0].push(to);
        if (t <= 0) parts[1].push(to);
    });
    return parts;
}

/* What is left of a piece of ground beside a covering triangle, and over it. */
function besides(polygon: Polygon, { cover, hidesLevel }: CoverTriangle): Polygon[] {
    const way = Math.sign(areaOf(cover));
    const left: Polygon[] = [];
    let under = polygon;
    cover.forEach((to, i) => {
        const from = cover.at(i - 1) ?? to;
        const [outside, inside] = cut(under, v => -way * ((from[0] - v[0]) * (to[2] - v[2]) - (to[0] - v[0]) * (from[2] - v[2])));
        left.push(outside);
        under = inside;
    });
    const height = heightOver(cover);
    const [over, covered] = cut(under, hidesLevel ? v => height(v) - FLUSH : height);
    /* a piece the cover only touches stays whole */
    return covered.length < 3 ? [polygon] : [...left, over].filter(part => part.length >= 3);
}

const boxOf = (polygon: Polygon) => {
    const [xs, zs] = [polygon.map(v => v[0]), polygon.map(v => v[2])];
    /* spread-ok: a piece of a triangle, a few corners */
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
};

/* The ground nothing covers: cut along the waterline, and where the water ends over lower ground. */
function uncovered(p: Projection, ground: readonly Polygon[], covers: readonly Cover[]): Polygon[] {
    const triangles = covers
        .flatMap(c => c.surfaces.flatMap(fanOf).map((cover): CoverTriangle => ({ cover, hidesLevel: c.hidesLevel ?? false })))
        .filter(t => areaOf(t.cover) !== 0);
    if (triangles.length === 0) return [...ground];
    const size = Math.max(p.width, p.height) / p.scale / CELLS;
    const cellsOf = (polygon: Polygon): string[] => {
        const { x0, x1, z0, z1 } = boxOf(polygon);
        const out: string[] = [];
        for (let i = Math.floor((x0 - p.minX) / size); i <= Math.floor((x1 - p.minX) / size); i++)
            for (let j = Math.floor((z0 - p.minZ) / size); j <= Math.floor((z1 - p.minZ) / size); j++) out.push(`${i},${j}`);
        return out;
    };
    const cells = new Map<string, CoverTriangle[]>();
    for (const t of triangles)
        for (const cell of cellsOf(t.cover)) {
            const had = cells.get(cell);
            if (had) had.push(t);
            else cells.set(cell, [t]);
        }
    const scrap = SCRAP / (p.scale * p.scale);
    return ground.flatMap(polygon => {
        const near = new Set(cellsOf(polygon).flatMap(cell => cells.get(cell) ?? []));
        let pieces: Polygon[] = [polygon];
        for (const cover of near) {
            const c = boxOf(cover.cover);
            pieces = pieces.flatMap(piece => {
                const b = boxOf(piece);
                if (b.x0 >= c.x1 || b.x1 <= c.x0 || b.z0 >= c.z1 || b.z1 <= c.z0) return [piece];
                return besides(piece, cover).filter(part => part === piece || Math.abs(areaOf(part)) > scrap);
            });
        }
        return pieces;
    });
}

const pathOf = (p: Projection, polygon: Polygon) => `M${polygon.map(v => svgAt(p, v)).join('L')}Z`;

/**
 * A flat drawing given its shading: `flat` holds its ground (and water) layers and its walls',
 * which a device that can't shade still draws. The player's height must be the ground's under them.
 */
export function shadedDrawing(
    p: Projection,
    flat: { background: string; ground: readonly FloorplanLayer[]; walls: readonly FloorplanLayer[] },
    { ground, walls, covers, reach }: ShadedMap,
): FloorplanDrawingOutput {
    const isUpright = (polygon: Polygon) => Math.abs(facing(polygon)) < SLOPE_NORMAL_Y;
    /* a game may call the face of a step its ground */
    const level = ground.filter(g => !isUpright(g));
    const slopes = walls.filter(w => facing(w) >= SLOPE_NORMAL_Y);
    const upright = [...ground, ...walls].filter(isUpright);
    const shown = uncovered(p, [...level, ...slopes], covers);
    return {
        width: p.width,
        height: p.height,
        background: flat.background,
        layers: [
            ...covers.filter(c => c.surfaces.length > 0).map(c => ({ fill: c.fill, paths: c.surfaces.map(s => pathOf(p, s)) })),
            ...outlineLayers(p, { ground: looseSides(shown), above: [] }),
            ...flat.ground.map((l): FloorplanLayer => ({ ...l, ground: true })),
            ...flat.walls.map((l): FloorplanLayer => ({ ...l, walls: true })),
        ],
        heights: heightsOf(p, { ground: shown, walls: wallLines(upright), lift: 0, reach }),
    };
}

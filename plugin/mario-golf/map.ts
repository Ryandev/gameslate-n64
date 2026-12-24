import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark, MapLayer } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { UNDRAWN_KIND, type Hole, type HoleTriangle, type Vec3 } from './hole.js';
import { padWithCorners } from '../topdown.js';

/*
 * A hole seen from above: its terrain codes (the code map GetSurface reads, 256 by 512 texels), the
 * water the hole's flat triangles lay over it, its walls, and pins at the tee and the cup positions.
 * Course z runs down and x runs left: seen from above with the tee below the cup, as the round's camera
 * looks down the hole, +x is on the left (the mini-golf holes, drawn in the shapes of their numbers,
 * read the right way round only so). A main course's texel is GROUND_TEXEL_SIZE course units a side
 * (GetSurface: column = x / GROUND_TEXEL_SIZE). Mini golf's ground is MINI_GOLF_GROUND_SIZE a side
 * over the same texels, so a texel is twice as wide as it is long, and GetMiniGolfSurface looks a
 * code up half a texel back (src/course/terrain.c); the drawing follows both, so the affine stays a
 * plain scale and headings turn true.
 */

const HYSTERESIS_MS = 500;
/* drawing units along a texel's shorter side */
const TEXEL_UNITS = 4;
/* texels left around what a location's holes use */
const MARGIN_TEXELS = 6;
/*
 * The web turns the arrow (up at 0°) clockwise by sign × heading + offset. A shot at binary angle θ
 * heads along (cos θ, sin θ) in course x/z (StartPlayerShot's atan2(dz, dx), PlaceTargetPoint),
 * which on this drawing (x mirrored) is (-cos θ, sin θ): 270° - θ clockwise from up.
 */
export const HEADING_SIGN = -1;
export const HEADING_OFFSET_DEG = 270;
const WALL_WIDTH = 3;

const COLOURS = {
    outOfBounds: '#34412f',
    water: '#3a7bd5',
    wall: '#5a3d2b',
};
/* drawn bottom to top; out of bounds is a layer too, since a 0.4.3 core paints no backdrop (MAP-08) */
export const TERRAIN_COLOURS: ReadonlyArray<readonly [number, string]> = [
    [C.TERRAIN_CODE_OUT_OF_BOUNDS, COLOURS.outOfBounds],
    [C.TERRAIN_CODE_DEEP_ROUGH, '#2f6b2f'],
    [C.TERRAIN_CODE_ROUGH, '#3f8a3a'],
    [C.TERRAIN_CODE_SEMI_ROUGH, '#4f9e45'],
    [C.TERRAIN_CODE_FAIRWAY, '#6cc25a'],
    [C.TERRAIN_CODE_GREEN_EDGE, '#8bd67a'],
    [C.TERRAIN_CODE_GREEN, '#a6e88f'],
    [C.TERRAIN_CODE_TEE_GROUND, '#7fd3a0'],
    [C.TERRAIN_CODE_BUNKER, '#e8d9a0'],
    [C.TERRAIN_CODE_WASTE_AREA, '#d6c48a'],
    [C.TERRAIN_CODE_BARE_GROUND, '#b08a5a'],
    [C.TERRAIN_CODE_NO_DROP_GROUND, '#9c7b55'],
    [C.TERRAIN_CODE_CART_WAY, '#bdbdb5'],
    [C.TERRAIN_CODE_ROCK, '#8a8178'],
];

export type MgLocation = LocalManifest['locations'][string];

/** How a course's course units fall on its texels. */
export interface Ground {
    /** course units along a texel, in x and in z */
    texelX: number;
    texelZ: number;
    /** the texel a point reads is (x / texelX - shift, z / texelZ - shift) */
    shift: number;
}

export const MAIN_GROUND: Ground = { texelX: C.GROUND_TEXEL_SIZE, texelZ: C.GROUND_TEXEL_SIZE, shift: 0 };
export const MINI_GOLF_GROUND: Ground = {
    texelX: C.MINI_GOLF_GROUND_SIZE / C.CODE_GRID_COLUMN_COUNT,
    texelZ: C.MINI_GOLF_GROUND_SIZE / C.CODE_GRID_ROW_COUNT,
    shift: 0.5,
};

/** The texels a location draws: [first column, first row, last column + 1, last row + 1]. */
export type Window = [number, number, number, number];

/** A course's drawing frame: course units to drawing units. */
export interface Frame {
    ground: Ground;
    window: Window;
    /** drawing units per course unit */
    scale: number;
    width: number;
    height: number;
}

/*
 * Rings are Ring Shot's, not ground. Some mini-golf holes also hold shaded triangles whose corners
 * all stand at x 0, z 0 (Luigi's Garden's 4th: a wall at the grid's corner, no wider than a point
 * from above, which DrawHoleTriangles skips as shorter than SHADED_EDGE_LENGTH_MIN): they neither
 * draw nor widen the map.
 */
const isDrawn = (t: HoleTriangle) =>
    t.kind !== C.HOLE_TRIANGLE_KIND_RING && !t.corners.every(p => p[0] === t.corners[0][0] && p[2] === t.corners[0][2]);

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/* the texel a course point reads, unrounded */
const texelOf = (g: Ground, x: number, z: number): [number, number] => [x / g.texelX - g.shift, z / g.texelZ - g.shift];

/** The texels the holes use (anything but out of bounds, water, walls, tee and cups), with a margin. */
export function windowOf(ground: Ground, holes: readonly Hole[]): Window {
    const cols = C.CODE_GRID_COLUMN_COUNT;
    const rows = C.CODE_GRID_ROW_COUNT;
    let c0: number = cols;
    let r0: number = rows;
    let c1 = 0;
    let r1 = 0;
    const take = (c: number, r: number) => {
        c0 = Math.min(c0, Math.floor(c));
        r0 = Math.min(r0, Math.floor(r));
        c1 = Math.max(c1, Math.floor(c) + 1);
        r1 = Math.max(r1, Math.floor(r) + 1);
    };
    for (const hole of holes) {
        hole.codes.forEach((code, i) => {
            if (code !== C.TERRAIN_CODE_OUT_OF_BOUNDS) take(i % cols, Math.floor(i / cols));
        });
        const points = [hole.tee, ...hole.cups, ...hole.triangles.filter(isDrawn).flatMap(t => t.corners)];
        for (const p of points) {
            const [c, r] = texelOf(ground, p[0], p[2]);
            take(c, r);
        }
    }
    if (c1 <= c0) throw new Error("Mario Golf's holes have no ground in bounds");
    return [clamp(c0 - MARGIN_TEXELS, 0, cols), clamp(r0 - MARGIN_TEXELS, 0, rows), clamp(c1 + MARGIN_TEXELS, 0, cols), clamp(r1 + MARGIN_TEXELS, 0, rows)];
}

export function frameOf(ground: Ground, window: Window): Frame {
    const scale = TEXEL_UNITS / Math.min(ground.texelX, ground.texelZ);
    return {
        ground,
        window,
        scale,
        width: (window[2] - window[0]) * ground.texelX * scale,
        height: (window[3] - window[1]) * ground.texelZ * scale,
    };
}

/** The layer's affine: course x/z to drawing x/y. */
export function affineOf(f: Frame): MapLayer['affine'] {
    /* x is mirrored: the window's last column is the drawing's left edge */
    const originX = (f.window[2] + f.ground.shift) * f.ground.texelX;
    const originZ = (f.window[1] + f.ground.shift) * f.ground.texelZ;
    return [-f.scale, 0, f.scale * originX, 0, f.scale, -f.scale * originZ];
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

/* a course point on the drawing */
function at(f: Frame, p: Vec3): string {
    const [a, b, tx, c, d, ty] = affineOf(f);
    return `${fmt(a * p[0] + b * p[2] + tx)} ${fmt(c * p[0] + d * p[2] + ty)}`;
}

/*
 * The outline of the window's texels holding one code, as closed loops of texel edges. Each texel
 * edge facing another code is one directed edge (clockwise round the texel); every corner then has
 * as many edges in as out, so following any unused one closes a loop. Filled even-odd, the loops
 * draw the region exactly however a corner two regions touch at is followed.
 */
export function codeOutline(codes: Uint8Array, code: number, window: Window): Array<Array<[number, number]>> {
    const cols = C.CODE_GRID_COLUMN_COUNT;
    const [c0, r0, c1, r1] = window;
    const inside = (c: number, r: number) => c >= c0 && c < c1 && r >= r0 && r < r1 && codes[r * cols + c] === code;
    const key = ([c, r]: readonly [number, number]) => r * (cols + 1) + c;
    const out = new Map<number, Array<[number, number]>>();
    const add = (from: [number, number], to: [number, number]) => {
        const list = out.get(key(from)) ?? [];
        list.push(to);
        out.set(key(from), list);
    };
    for (let r = r0; r < r1; r++)
        for (let c = c0; c < c1; c++) {
            if (!inside(c, r)) continue;
            if (!inside(c, r - 1)) add([c, r], [c + 1, r]);
            if (!inside(c + 1, r)) add([c + 1, r], [c + 1, r + 1]);
            if (!inside(c, r + 1)) add([c + 1, r + 1], [c, r + 1]);
            if (!inside(c - 1, r)) add([c, r + 1], [c, r]);
        }
    const loops: Array<Array<[number, number]>> = [];
    for (const [startKey, ends] of out) {
        while (ends.length > 0) {
            const start: [number, number] = [startKey % (cols + 1), Math.floor(startKey / (cols + 1))];
            const loop: Array<[number, number]> = [start];
            let next = ends.pop();
            while (next && key(next) !== startKey) {
                loop.push(next);
                next = out.get(key(next))?.pop();
            }
            if (!next) throw new Error(`Mario Golf's code ${code} outline doesn't close at ${loop.at(-1)?.join(',')}`);
            loops.push(loop);
        }
    }
    return loops;
}

/** A loop of texel corners as path data, one H or V per straight run. */
export function loopPath(f: Frame, loop: ReadonlyArray<[number, number]>): string {
    const u = (c: number) => fmt((f.window[2] - c) * f.ground.texelX * f.scale);
    const v = (r: number) => fmt((r - f.window[1]) * f.ground.texelZ * f.scale);
    const [first] = loop;
    if (!first) return '';
    let d = `M${u(first[0])} ${v(first[1])}`;
    loop.forEach((p, i) => {
        const after = loop[(i + 1) % loop.length] ?? first;
        const turn = loop[(i + 2) % loop.length] ?? first;
        /* the corner after this edge is kept only where the outline turns */
        if (after[0] === p[0] && turn[0] !== after[0]) d += `V${v(after[1])}`;
        else if (after[1] === p[1] && turn[1] !== after[1]) d += `H${u(after[0])}`;
    });
    return `${d}Z`;
}

const triangleFootprint = (f: Frame, t: HoleTriangle) => `M${t.corners.map(p => at(f, p)).join('L')}Z`;

function terrainLayers(f: Frame, codes: Uint8Array): FloorplanLayer[] {
    return TERRAIN_COLOURS.map(([code, colour]) => ({
        fill: colour,
        fillRule: 'evenodd' as const,
        paths: [codeOutline(codes, code, f.window).map(loop => loopPath(f, loop)).join('')].filter(d => d.length > 0),
    })).filter(layer => layer.paths.length > 0);
}

/** A hole's drawing: terrain, then water (flat triangles and the undrawn ones the ball still hits), waterfalls (upright ones) and walls (shaded ones). */
export function holeDrawing(f: Frame, hole: Hole): FloorplanDrawingOutput {
    const of = (...kinds: number[]) => hole.triangles.filter(t => isDrawn(t) && kinds.includes(t.kind)).map(t => triangleFootprint(f, t));
    return {
        width: f.width,
        height: f.height,
        background: COLOURS.outOfBounds,
        layers: [
            ...terrainLayers(f, hole.codes),
            { fill: COLOURS.water, paths: of(C.HOLE_TRIANGLE_KIND_FLAT, UNDRAWN_KIND) },
            { stroke: COLOURS.water, strokeWidth: WALL_WIDTH, lineCap: 'round' as const, paths: of(C.HOLE_TRIANGLE_KIND_UPRIGHT) },
            { stroke: COLOURS.wall, strokeWidth: WALL_WIDTH, lineCap: 'round' as const, paths: of(C.HOLE_TRIANGLE_KIND_SHADED) },
        ].filter(layer => layer.paths.length > 0),
    };
}

/** A course point as the map's world point: course y grows downward, the map's upward. */
export const worldOf = (p: Vec3): [number, number, number] => [p[0], -p[1], p[2]];

function holeLandmarks(layerId: string, hole: Hole): MapLandmark[] {
    return [
        { id: `${layerId}.tee`, label: 'Tee', world: worldOf(hole.tee), kind: 'entry' },
        ...hole.cups.map(
            (cup, i): MapLandmark => ({
                id: `${layerId}.cup-${i + 1}`,
                label: hole.cups.length > 1 ? `Cup position ${i + 1}` : 'Cup',
                world: worldOf(cup),
                kind: 'poi',
            }),
        ),
    ];
}

/* a hole with one cup gets the drawing's corners, in course units through the affine's inverse */
function padLandmarks(f: Frame, layerId: string, pins: MapLandmark[]): MapLandmark[] {
    const [a, , tx, , d, ty] = affineOf(f);
    const drawingCorners: Array<[number, number]> = [
        [0, 0],
        [f.width, 0],
        [0, f.height],
    ];
    const corners = drawingCorners.map(([u, v]): Vec3 => [(u - tx) / a, 0, (v - ty) / d]);
    return padWithCorners(pins, corners, i => `${layerId}.corner-${i}`);
}

export const holeLayerId = (locationId: string, hole: number) => `${locationId}.hole-${String(hole + 1).padStart(2, '0')}`;

/** A course's drawings and its location: one layer a hole, picked by the hole as the position's room. */
export function courseToLocation(
    opts: { id: string; name: string; ground: Ground },
    holes: readonly Hole[],
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: MgLocation } {
    const f = frameOf(opts.ground, windowOf(opts.ground, holes));
    const layers = holes.map((hole, i): MapLayer => {
        const id = holeLayerId(opts.id, i);
        return {
            id,
            name: `Hole ${i + 1}`,
            priority: i + 1,
            rooms: [i],
            svg: `maps/${id}.svg`,
            affine: affineOf(f),
            headingOffsetDeg: HEADING_OFFSET_DEG,
            headingSign: HEADING_SIGN,
            landmarks: padLandmarks(f, id, holeLandmarks(id, hole)),
        };
    });
    return {
        drawings: holes.map((hole, i) => ({ id: holeLayerId(opts.id, i), drawing: holeDrawing(f, hole) })),
        location: { name: opts.name, map: { viewBox: [f.width, f.height], hysteresisMs: HYSTERESIS_MS, layers } },
    };
}

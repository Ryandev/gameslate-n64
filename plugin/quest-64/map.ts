import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { chestFlag, spiritFlag } from './found.js';
import { Q64_MAPS } from './maps.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { NO_THINGS, type Spot, type SubmapThings } from './things.js';
import type { Point, Submap } from './walls.js';
import { append, extent } from '@gameslate/sdk';

/*
 * A Quest 64 map's floorplans: one layer per submap (gCurrentSubmap, which the reader reports as
 * the room), each its walkable floor polygon (stitched from closed wall boundaries and open gate
 * mouths, with evenodd cutouts for interior buildings/pillars) and its collision walls from above,
 * world x right and z down.
 */

const VIEW = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 300;
/*
 * The web turns the arrow (up at 0°) clockwise by headingSign × heading + offset. Brian faces
 * (sin θ, cos θ) in world x/z at posrot.rot.y θ (checked live: he walks the way his rot.y points),
 * which on this drawing (z down) is 180° − θ clockwise from up.
 */
const HEADING_SIGN = -1;
const HEADING_OFFSET_DEG = 180;
const MIN_LANDMARKS = 3;

export const COLOURS = {
    background: '#101418',
    floor: '#283440',
    walls: '#d2dce6',
};
const WALL_WIDTH = 3;
const SNAP_PX = 1.5;
const MIN_LOOP_AREA_PX2 = 9;

export type Q64Location = LocalManifest['locations'][string];

interface Fit {
    scale: number;
    /** drawing = world × scale + offset, per axis */
    dx: number;
    dz: number;
}

/** The fit that centres these points in the square. */
function fitOf(points: readonly Point[]): Fit {
    const x = extent(points.map(p => p[0]), 'x values to fit');
    const z = extent(points.map(p => p[1]), 'z values to fit');
    const [minX, maxX, minZ, maxZ] = [x.min, x.max, z.min, z.max];
    const scale = (VIEW - 2 * PADDING) / Math.max(1, maxX - minX, maxZ - minZ);
    return { scale, dx: VIEW / 2 - scale * ((minX + maxX) / 2), dz: VIEW / 2 - scale * ((minZ + maxZ) / 2) };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const project = (f: Fit, [x, z]: Point): Point => [x * f.scale + f.dx, z * f.scale + f.dz];
const fmtPt = ([u, v]: Point) => `${fmt(u)} ${fmt(v)}`;
const at = (f: Fit, p: Point) => fmtPt(project(f, p));
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function polygonArea2(pts: readonly Point[]): number {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (a && b) sum += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(sum) * 0.5;
}

/*
 * Stitches a submap's projected wall polylines into closed floor loops:
 * 1. Already-closed loops (houses, pillars, closed rooms) are kept intact.
 * 2. Open chains that share endpoints (within SNAP_PX) are joined end-to-end.
 * 3. Remaining open endpoints (road/doorway mouths) pair greedily with their nearest open partner
 *    to close the perimeter; degenerate 0-area open fences are dropped by MIN_LOOP_AREA_PX2.
 */
function floorLoopPaths(f: Fit, walls: readonly Point[][]): string[] {
    const loops: Point[][] = [];
    const open: Point[][] = [];
    for (const raw of walls) {
        if (raw.length < 2) continue;
        const pts = raw.map(p => project(f, p));
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (!first || !last) continue;
        if (pts.length >= 4 && dist(first, last) <= SNAP_PX) {
            loops.push(pts.slice(0, -1));
        } else {
            open.push(pts);
        }
    }

    /* Join chains that meet at shared endpoints first, then bridge nearest open gate mouths. */
    while (open.length > 0) {
        let cur = open.pop();
        if (!cur || cur.length < 2) continue;
        let closed = false;
        while (!closed) {
            const head = cur[0];
            const tail = cur.at(-1);
            if (!head || !tail) break;
            if (cur.length >= 3 && dist(head, tail) <= SNAP_PX) {
                loops.push(cur.slice(0, -1));
                closed = true;
                break;
            }
            let bestIdx = -1;
            type JoinMode = 'tail-head' | 'tail-tail' | 'head-tail' | 'head-head';
            let bestMode: JoinMode = 'tail-head';
            let bestDist = dist(head, tail);
            for (let i = 0; i < open.length; i++) {
                const oHead = open[i]?.[0];
                const oTail = open[i]?.at(-1);
                if (!oHead || !oTail) continue;
                const candidates: ReadonlyArray<[number, JoinMode]> = [
                    [dist(tail, oHead), 'tail-head'],
                    [dist(tail, oTail), 'tail-tail'],
                    [dist(head, oTail), 'head-tail'],
                    [dist(head, oHead), 'head-head'],
                ];
                for (const [d, mode] of candidates) {
                    if (d < bestDist) {
                        bestDist = d;
                        bestIdx = i;
                        bestMode = mode;
                    }
                }
            }
            if (bestIdx < 0) {
                /* Closing cur's own head<->tail is shorter than jumping to any other open chain */
                loops.push(cur);
                closed = true;
                break;
            }
            const [picked] = open.splice(bestIdx, 1);
            if (!picked) break;
            const skipSnap = bestDist <= SNAP_PX ? 1 : 0;
            if (bestMode === 'tail-head') append(cur, picked.slice(skipSnap));
            else if (bestMode === 'tail-tail') append(cur, [...picked].reverse().slice(skipSnap));
            else if (bestMode === 'head-tail') cur = picked.slice(0, picked.length - skipSnap).concat(cur);
            else cur = [...picked].reverse().slice(0, picked.length - skipSnap).concat(cur);
        }
    }

    return loops
        .filter(pts => pts.length >= 3 && polygonArea2(pts) >= MIN_LOOP_AREA_PX2)
        .map(pts => `M${pts.map(fmtPt).join('L')}Z`);
}

function drawingOf(f: Fit, submap: Submap): FloorplanDrawing {
    const floorPaths = floorLoopPaths(f, submap.walls);
    const wallLayer: FloorplanLayer = {
        stroke: COLOURS.walls,
        strokeWidth: WALL_WIDTH,
        lineCap: 'round',
        paths: submap.walls.filter(l => l.length > 1).map(l => `M${l.map(p => at(f, p)).join('L')}`),
    };
    return {
        width: VIEW,
        height: VIEW,
        background: COLOURS.background,
        layers: [
            ...(floorPaths.length > 0
                ? [{ fill: COLOURS.floor, fillRule: 'evenodd' as const, paths: [floorPaths.join('')] }]
                : []),
            wallLayer,
        ],
    };
}

const placeName = (map: number) => Q64_MAPS.get(map)?.[1] ?? `map ${map}`;
const areaName = (submap: number) => `Area ${submap + 1}`;

function doorPins(map: number, currentSubmap: number, submap: Submap): MapLandmark[] {
    return submap.doors.flatMap((d, k) =>
        /* skip self-looping sandstorm/room warps (e.g. Dindom Dries) that re-enter the same submap */
        d.map === map && d.submap === currentSubmap
            ? []
            : [
                  {
                      id: `door-${k}`,
                      label: d.map === map ? `To ${areaName(d.submap)}` : `To ${placeName(d.map)}`,
                      world: [d.x, 0, d.z],
                      kind: 'exit' as const,
                  },
              ],
    );
}

const at0 = (p: Spot): [number, number, number] => [p.x, 0, p.z];

/** What the submap holds, a spirit or chest ticked by its own bit. None names what a chest or a person gives. */
const thingPins = (things: SubmapThings): MapLandmark[] => [
    ...things.spirits.map(
        (s): MapLandmark => ({ id: `spirit-${s.number}`, label: 'Spirit', category: PIN_CATEGORIES.spirits, world: at0(s), kind: 'poi', collectedBy: { flag: spiritFlag(s.number) } }),
    ),
    ...things.chests.map(
        (c): MapLandmark => ({ id: `chest-${c.number}`, label: 'Chest', category: PIN_CATEGORIES.chests, world: at0(c), kind: 'poi', collectedBy: { flag: chestFlag(c.number) } }),
    ),
    ...things.inns.map(
        (p, i): MapLandmark => ({ id: `inn-${i + 1}`, label: 'Rest and save', category: PIN_CATEGORIES.inns, world: at0(p), kind: 'poi', context: 'Talk to them to rest and save.' }),
    ),
    ...things.givers.map(
        (p, i): MapLandmark => ({
            id: `giver-${i + 1}`,
            label: 'Someone with a gift',
            category: PIN_CATEGORIES.givers,
            world: at0(p),
            kind: 'poi',
            context: 'Talk to them for an item. They give another once your pouch has none of it.',
        }),
    ),
];

/* The schema wants three landmarks per layer; a submap with fewer doors gets corners of its square. */
function padded(f: Fit, pins: MapLandmark[]): MapLandmark[] {
    const world = (u: number, v: number): [number, number, number] => [(u - f.dx) / f.scale, 0, (v - f.dz) / f.scale];
    const corners = [world(0, 0), world(VIEW, 0), world(0, VIEW)];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map((w, i) => ({ id: `corner-${i}`, label: 'Map corner', world: w, kind: 'calibration' as const })),
    ];
}

/** A map's floorplans (one per submap) and its location. */
export function mapToLocation(
    opts: { id: string; map: number; name: string },
    submaps: readonly Submap[],
    /** by submap; none for a map drawn from its walls alone */
    things: readonly SubmapThings[] = [],
): { drawings: Array<{ id: string; drawing: FloorplanDrawing }>; location: Q64Location } {
    if (submaps.length === 0) throw new Error(`${opts.id}: no submaps`);
    const layerId = (s: number) => (submaps.length === 1 ? opts.id : `${opts.id}-area-${s + 1}`);
    const layers = submaps.map((submap, s) => {
        const points = [...submap.walls.flat(), ...submap.doors.map((d): Point => [d.x, d.z])];
        if (points.length === 0) throw new Error(`${opts.id} submap ${s}: nothing to draw`);
        return { s, submap, fit: fitOf(points) };
    });
    return {
        drawings: layers.map(({ s, submap, fit }) => ({ id: layerId(s), drawing: drawingOf(fit, submap) })),
        location: {
            name: opts.name,
            map: {
                viewBox: [VIEW, VIEW],
                hysteresisMs: HYSTERESIS_MS,
                layers: layers.map(({ s, submap, fit }) => ({
                    id: layerId(s),
                    name: submaps.length === 1 ? opts.name : areaName(s),
                    priority: s + 1,
                    rooms: [s],
                    svg: `maps/${layerId(s)}.svg`,
                    affine: [fit.scale, 0, fit.dx, 0, fit.scale, fit.dz],
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: HEADING_SIGN,
                    landmarks: padded(fit, [...doorPins(opts.map, s, submap), ...thingPins(things[s] ?? NO_THINGS)]),
                })),
            },
        },
    };
}

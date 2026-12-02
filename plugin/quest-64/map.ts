import type { FloorplanDrawing, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { Q64_MAPS } from './maps.js';
import type { Point, Submap } from './walls.js';

/*
 * A Quest 64 map's floorplans: one layer per submap (gCurrentSubmap, which the reader reports as
 * the room), each its collision walls from above, world x right and z down. Submaps are separate
 * spaces with their own coordinates (a town and the road round the monastery, a house's rooms), so
 * each is fitted into the same square on its own.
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

const COLOURS = { background: '#101418', walls: '#c8d2dc' };
const WALL_WIDTH = 3;

export type Q64Location = LocalManifest['locations'][string];

interface Fit {
    scale: number;
    /** drawing = world × scale + offset, per axis */
    dx: number;
    dz: number;
}

/** The fit that centres these points in the square. */
function fitOf(points: readonly Point[]): Fit {
    const xs = points.map(p => p[0]);
    const zs = points.map(p => p[1]);
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const scale = (VIEW - 2 * PADDING) / Math.max(1, maxX - minX, maxZ - minZ);
    return { scale, dx: VIEW / 2 - scale * ((minX + maxX) / 2), dz: VIEW / 2 - scale * ((minZ + maxZ) / 2) };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const at = (f: Fit, [x, z]: Point) => `${fmt(x * f.scale + f.dx)} ${fmt(z * f.scale + f.dz)}`;

function drawingOf(f: Fit, submap: Submap): FloorplanDrawing {
    return {
        width: VIEW,
        height: VIEW,
        background: COLOURS.background,
        layers: [
            {
                stroke: COLOURS.walls,
                strokeWidth: WALL_WIDTH,
                lineCap: 'round',
                paths: submap.walls.filter(l => l.length > 1).map(l => `M${l.map(p => at(f, p)).join('L')}`),
            },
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
                    landmarks: padded(fit, doorPins(opts.map, s, submap)),
                })),
            },
        },
    };
}

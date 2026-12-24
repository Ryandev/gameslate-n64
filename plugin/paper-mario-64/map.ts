import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import type { FloorTri, Pm64Room, Point2 } from './hit.js';
import { extent } from '@gameslate/sdk';
import { itemPins } from './pins.js';

/*
 * A Paper Mario area's floorplans: one layer per unique room (`gGameStatus.mapID`, reported as
 * `position.roomId` in plugin/paper-mario-64/source.ts), drawn from above with world x right (+X)
 * and z down (+Z).
 *
 * Heading: add_vec2D_polar (src/43F0.c:680) moves by (+r sin θ, -r cos θ) for yaw θ, so curYaw 0°
 * walks North (-Z, up), 90° East (+X, right), 180° South (+Z, down) -> headingSign = 1, offset = 0.
 */

const VIEW = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 300;
const HEADING_SIGN = 1;
const HEADING_OFFSET_DEG = 0;
const MIN_LANDMARKS = 3;
const WALL_WIDTH = 2.5;
const ENTRY_MARGIN = 128;

const COLOURS = {
    background: '#101418',
    floorLow: '#232c33',
    floorMid: '#2e3a42',
    floorHigh: '#3a4952',
    walls: '#d2dbe4',
};

export type Pm64Location = LocalManifest['locations'][string];

interface Fit {
    scale: number;
    dx: number;
    dz: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
}

function fitOf(points: readonly Point2[]): Fit {
    const x = extent(points.map(p => p[0]), 'x values to fit');
    const z = extent(points.map(p => p[1]), 'z values to fit');
    const [minX, maxX, minZ, maxZ] = [x.min, x.max, z.min, z.max];
    const scale = (VIEW - 2 * PADDING) / Math.max(1, maxX - minX, maxZ - minZ);
    return {
        scale,
        dx: VIEW / 2 - scale * ((minX + maxX) / 2),
        dz: VIEW / 2 - scale * ((minZ + maxZ) / 2),
        minX,
        maxX,
        minZ,
        maxZ,
    };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const ptAt = (f: Fit, [x, z]: Point2) => `${fmt(x * f.scale + f.dx)} ${fmt(z * f.scale + f.dz)}`;
const triPath = (f: Fit, [a, b, c]: readonly [Point2, Point2, Point2]) => `M${ptAt(f, a)}L${ptAt(f, b)}L${ptAt(f, c)}Z`;

function floorLayers(f: Fit, floors: readonly FloorTri[]): FloorplanLayer[] {
    /* a room with no floor triangles has nothing to band */
    const { min: minY, max: maxY } = floors.length > 0 ? extent(floors.map(t => t.y), 'floor heights') : { min: 0, max: 0 };
    const span = maxY - minY;
    const low: string[] = [];
    const mid: string[] = [];
    const high: string[] = [];
    for (const t of floors) {
        const p = triPath(f, t.pts);
        if (span < 25 || t.y < minY + span / 3) low.push(p);
        else if (t.y < minY + (2 * span) / 3) mid.push(p);
        else high.push(p);
    }
    const groups: ReadonlyArray<[string, string[]]> = [
        [COLOURS.floorLow, low],
        [COLOURS.floorMid, mid],
        [COLOURS.floorHigh, high],
    ];
    return groups.flatMap(([fill, paths]) => (paths.length > 0 ? [{ fill, paths }] : []));
}

function drawingOf(f: Fit, room: Pm64Room): FloorplanDrawingOutput {
    const wallPaths = room.walls.map(([a, b]) => `M${ptAt(f, a)}L${ptAt(f, b)}`);
    return {
        width: VIEW,
        height: VIEW,
        background: COLOURS.background,
        layers: [
            ...floorLayers(f, room.floors),
            ...(wallPaths.length > 0
                ? [{ stroke: COLOURS.walls, strokeWidth: WALL_WIDTH, lineCap: 'round' as const, paths: wallPaths }]
                : []),
        ],
    };
}

/* Filters out distant off-mesh cutscene/train spawn entries (e.g. hos_04, omo_17, dgb_07). */
function entryPins(f: Fit, room: Pm64Room): MapLandmark[] {
    const pins: MapLandmark[] = [];
    room.entries.forEach((e, i) => {
        if (
            e.x < f.minX - ENTRY_MARGIN ||
            e.x > f.maxX + ENTRY_MARGIN ||
            e.z < f.minZ - ENTRY_MARGIN ||
            e.z > f.maxZ + ENTRY_MARGIN
        ) {
            return;
        }
        pins.push({
            id: `entry-${i}`,
            label: `Entrance ${i + 1}`,
            world: [Math.round(e.x * 10) / 10, Math.round(e.y * 10) / 10, Math.round(e.z * 10) / 10],
            kind: 'exit' as const,
        });
    });
    return pins;
}

function padded(f: Fit, pins: MapLandmark[]): MapLandmark[] {
    const world = (u: number, v: number): [number, number, number] => [(u - f.dx) / f.scale, 0, (v - f.dz) / f.scale];
    const corners = [world(0, 0), world(VIEW, 0), world(0, VIEW)];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map((w, i) => ({
            id: `corner-${i}`,
            label: 'Map corner',
            world: w,
            kind: 'calibration' as const,
        })),
    ];
}

/** Builds all room floorplans and the multi-layer location metadata for one Paper Mario area. */
export function areaToLocation(
    opts: { id: string; name: string },
    rooms: readonly Pm64Room[],
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: Pm64Location } {
    if (rooms.length === 0) throw new Error(`${opts.id}: no rooms`);
    /* Merge vanilla duplicate room entries sharing the same code (e.g. kkj_26 at indices 20 & 21) */
    const grouped: Array<{ room: Pm64Room; mapIndices: number[] }> = [];
    const byCode = new Map<string, { room: Pm64Room; mapIndices: number[] }>();
    for (const r of rooms) {
        const existing = byCode.get(r.code);
        if (existing) {
            existing.mapIndices.push(r.mapIndex);
        } else {
            const entry = { room: r, mapIndices: [r.mapIndex] };
            byCode.set(r.code, entry);
            grouped.push(entry);
        }
    }
    const layerId = (r: Pm64Room) => (grouped.length === 1 ? opts.id : `${opts.id}-${r.code.replace(/_/g, '-')}`);
    const built = grouped.map(({ room, mapIndices }) => {
        const geomPts: Point2[] = [...room.floors.flatMap(t => t.pts), ...room.walls.flat()];
        const pts: Point2[] = geomPts.length > 0 ? geomPts : room.entries.map((e): Point2 => [e.x, e.z]);
        if (pts.length === 0) throw new Error(`${opts.id} (${room.code}): nothing to draw`);
        return { room, mapIndices, id: layerId(room), fit: fitOf(pts) };
    });
    return {
        drawings: built.map(({ room, id, fit }) => ({ id, drawing: drawingOf(fit, room) })),
        location: {
            name: opts.name,
            map: {
                viewBox: [VIEW, VIEW],
                hysteresisMs: HYSTERESIS_MS,
                layers: built.map(({ room, mapIndices, id, fit }, idx) => ({
                    id,
                    name: grouped.length === 1 ? opts.name : `${opts.name} (${room.code})`,
                    priority: idx + 1,
                    rooms: mapIndices,
                    svg: `maps/${id}.svg`,
                    affine: [fit.scale, 0, fit.dx, 0, fit.scale, fit.dz],
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: HEADING_SIGN,
                    landmarks: [...padded(fit, entryPins(fit, room)), ...itemPins(room.placements)],
                })),
            },
        },
    };
}

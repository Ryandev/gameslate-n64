import type { FloorplanDrawingOutput, LocalManifest, MapLandmark } from '@gameslate/sdk';
import type { EnvironmentRegion, Surface, Vec3 } from './collision.js';
import type { VisualTriangle } from './display-lists.js';
import { floorLayers } from './floors.js';
import { roomOf, type Sm64Level } from './levels.js';
import { extent } from '@gameslate/sdk';

/*
 * A Super Mario 64 place's maps: one layer per area of each of its levels, chosen by the
 * `roomId` the reader reports (levels.ts roomOf: the level and gCurrAreaIndex). Each is drawn
 * from above, world x right and z down, from the area's collision surfaces (collision.ts): its
 * floors in the game's own colours, shaded by height, with water, gas, lava and quicksand in
 * their own (floors.ts), and the walls' footprints as lines.
 *
 * Heading: Mario moves along (sins(faceAngle[1]), coss(faceAngle[1])) in x/z (mario_step.c), so
 * a heading θ faces (sin θ, cos θ), which on this drawing (z down) is 180° − θ from up.
 */

const VIEW = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 300;
const HEADING_SIGN = -1;
const HEADING_OFFSET_DEG = 180;
const MIN_LANDMARKS = 3;
const WALL_WIDTH = 1;

/* surface types (include/surface_terrains.h) */
const SURFACE_DEATH_PLANE = 0x0a;
const SURFACE_INTANGIBLE = 0x12;
const SURFACE_CAMERA_BOUNDARY = 0x72;
/* not drawn: the void's death floor, and surfaces Mario passes through */
const UNDRAWN: ReadonlySet<number> = new Set([SURFACE_DEATH_PLANE, SURFACE_INTANGIBLE, SURFACE_CAMERA_BOUNDARY]);

const COLOURS = {
    background: '#0f1720',
    walls: '#dde4ec',
};

export type Sm64Location = LocalManifest['locations'][string];

export interface Sm64AreaMap {
    level: Sm64Level;
    area: number;
    surfaces: readonly Surface[];
    /** the water and gas boxes the area's collision data gives */
    regions: readonly EnvironmentRegion[];
    /** MARIO_POS, when the level starts Mario in this area */
    start: Vec3 | null;
    /** what the area places for a player to find (pins.ts) */
    pins: readonly MapLandmark[];
    /** the triangles the game draws there, in their colours (display-lists.ts) */
    look: readonly VisualTriangle[];
}

interface Fit {
    scale: number;
    dx: number;
    dz: number;
}

/** A square fit of these x/z points, centred. */
export function fitOf(points: ReadonlyArray<readonly [number, number]>): Fit {
    if (points.length === 0) throw new Error('nothing to fit');
    const x = extent(points.map(p => p[0]), 'x values to fit');
    const z = extent(points.map(p => p[1]), 'z values to fit');
    const [minX, maxX, minZ, maxZ] = [x.min, x.max, z.min, z.max];
    const scale = (VIEW - 2 * PADDING) / Math.max(1, maxX - minX, maxZ - minZ);
    return { scale, dx: VIEW / 2 - scale * ((minX + maxX) / 2), dz: VIEW / 2 - scale * ((minZ + maxZ) / 2) };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const at = (f: Fit, v: Vec3) => `${fmt(v[0] * f.scale + f.dx)} ${fmt(v[2] * f.scale + f.dz)}`;
const triPath = (f: Fit, t: readonly [Vec3, Vec3, Vec3]) => `M${t.map(v => at(f, v)).join('L')}Z`;

const drawn = (surfaces: readonly Surface[]) => surfaces.filter(s => s.kind !== 'ceiling' && !UNDRAWN.has(s.type));

/* the drawing schema's cap on layers, less the walls' */
const MAX_FLOOR_LAYERS = 99;

/** An area drawn from above: its floors (floors.ts) in the colours `look` gives them, then its walls. */
export function areaToDrawing(f: Fit, surfaces: readonly Surface[], regions: readonly EnvironmentRegion[], look: readonly VisualTriangle[]): FloorplanDrawingOutput {
    const shown = drawn(surfaces);
    const walls = shown.filter(s => s.kind === 'wall').map(s => triPath(f, s.corners));
    const floors = floorLayers(t => triPath(f, t), shown.filter(s => s.kind === 'floor'), regions, look);
    if (floors.length > MAX_FLOOR_LAYERS) throw new Error(`${floors.length} floor layers: more than the drawing holds`);
    return {
        width: VIEW,
        height: VIEW,
        background: COLOURS.background,
        layers: [
            ...floors,
            ...(walls.length > 0 ? [{ stroke: COLOURS.walls, strokeWidth: WALL_WIDTH, strokeOpacity: 0.55, lineCap: 'round' as const, paths: walls }] : []),
        ],
    };
}

/* The schema wants three landmarks a layer: short of that, the drawing's corners. */
function padded(f: Fit, pins: MapLandmark[]): MapLandmark[] {
    const world = (u: number, v: number): [number, number, number] => [(u - f.dx) / f.scale, 0, (v - f.dz) / f.scale];
    const corners = [world(0, 0), world(VIEW, 0), world(0, VIEW)];
    return [
        ...pins,
        ...corners
            .slice(0, Math.max(0, MIN_LANDMARKS - pins.length))
            .map((w, i): MapLandmark => ({ id: `corner-${i}`, label: 'Map corner', world: w, kind: 'calibration' })),
    ];
}

const startPin = (start: Vec3 | null): MapLandmark[] =>
    start ? [{ id: 'start', label: "Mario's start", world: [start[0], start[1], start[2]], kind: 'entry', spoilerFree: true }] : [];

const layerIdOf = (a: Sm64AreaMap) => `${a.level.key}-area-${a.area}`;

/** A place's floorplans, one per area, and its location with a layer for each. */
export function placeToLocation(
    place: { id: string; name: string },
    areas: readonly Sm64AreaMap[],
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: Sm64Location } {
    if (areas.length === 0) throw new Error(`${place.id}: no areas`);
    const levels = new Set(areas.map(a => a.level.num)).size;
    const nameOf = (a: Sm64AreaMap) => {
        if (areas.length === 1) return place.name;
        const named = a.level.areaNames?.[a.area];
        if (named) return named;
        const inLevel = areas.filter(b => b.level.num === a.level.num).length;
        const level = levels > 1 ? a.level.name : place.name;
        return inLevel > 1 ? `${level}, area ${a.area}` : level;
    };
    const built = areas.map(a => {
        const shown = drawn(a.surfaces);
        if (shown.length === 0) throw new Error(`${place.id}: area ${a.area} of level ${a.level.num} has nothing to draw`);
        const points = shown.flatMap(s => s.corners.map((v): [number, number] => [v[0], v[2]]));
        return { a, id: layerIdOf(a), fit: fitOf(points) };
    });
    return {
        drawings: built.map(({ a, id, fit }) => ({ id, drawing: areaToDrawing(fit, a.surfaces, a.regions, a.look) })),
        location: {
            name: place.name,
            map: {
                viewBox: [VIEW, VIEW],
                hysteresisMs: HYSTERESIS_MS,
                layers: built.map(({ a, id, fit }, i) => ({
                    id,
                    name: nameOf(a),
                    priority: i + 1,
                    rooms: [roomOf(a.level.num, a.area)],
                    svg: `maps/${id}.svg`,
                    affine: [fit.scale, 0, fit.dx, 0, fit.scale, fit.dz],
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: HEADING_SIGN,
                    landmarks: padded(fit, [...startPin(a.start), ...a.pins]),
                })),
            },
        },
    };
}

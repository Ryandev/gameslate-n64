import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { gasLevelAt, waterLevelAt, type EnvironmentRegion, type Surface, type Vec3 } from './collision.js';
import { roomOf, type Sm64Level } from './levels.js';
import { extent } from '@gameslate/sdk';

/*
 * A Super Mario 64 place's maps: one layer per area of each of its levels, chosen by the
 * `roomId` the reader reports (levels.ts roomOf: the level and gCurrAreaIndex). Each is drawn
 * from above, world x right and z down, from the area's collision surfaces (collision.ts):
 * floors shaded in height bands by rank and drawn low to high so upper floors sit over lower ones,
 * lava and quicksand in their own colours, and the walls' footprints as lines.
 *
 * Water and poison gas: a ground floor whose centre lies under the water's surface, as the game's
 * own query finds it there (collision.ts waterLevelAt: the first water box holding the point),
 * is drawn as water, and one under the gas's top as gas. Floors above the surface keep their
 * band, so islands and bridges stay ground, and a pool is never hidden by a same-band floor
 * beside it. Lava and quicksand keep their own colours: their type is what Mario touches.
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
const SURFACE_BURNING = 0x01;
const SURFACE_DEATH_PLANE = 0x0a;
const SURFACE_INTANGIBLE = 0x12;
const SURFACE_CAMERA_BOUNDARY = 0x72;
const QUICKSAND: ReadonlySet<number> = new Set([0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x2d]);
/* not drawn: the void's death floor, and surfaces Mario passes through */
const UNDRAWN: ReadonlySet<number> = new Set([SURFACE_DEATH_PLANE, SURFACE_INTANGIBLE, SURFACE_CAMERA_BOUNDARY]);

const COLOURS = {
    background: '#0f1720',
    floors: ['#2c3e33', '#3b5443', '#4d6b55', '#628869'],
    lava: '#d9542b',
    quicksand: '#c9a35a',
    water: '#2f6f9f',
    gas: '#9bb53a',
    walls: '#dde4ec',
    start: '#facc15',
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
const triPath = (f: Fit, t: Surface['corners']) => `M${t.map(v => at(f, v)).join('L')}Z`;
const meanY = (s: Surface) => (s.corners[0][1] + s.corners[1][1] + s.corners[2][1]) / 3;

const drawn = (surfaces: readonly Surface[]) => surfaces.filter(s => s.kind !== 'ceiling' && !UNDRAWN.has(s.type));

type FloorStyle = 'ground' | 'lava' | 'quicksand' | 'water' | 'gas';

/** How a floor is drawn: by its type, then by the water or gas over its centre. */
export function styleOf(s: Surface, regions: readonly EnvironmentRegion[]): FloorStyle {
    if (s.type === SURFACE_BURNING) return 'lava';
    if (QUICKSAND.has(s.type)) return 'quicksand';
    const x = (s.corners[0][0] + s.corners[1][0] + s.corners[2][0]) / 3;
    const z = (s.corners[0][2] + s.corners[1][2] + s.corners[2][2]) / 3;
    const y = meanY(s);
    const water = waterLevelAt(regions, x, z);
    if (water !== null && y < water) return 'water';
    const gas = gasLevelAt(regions, x, z);
    return gas !== null && y < gas ? 'gas' : 'ground';
}

/* the drawing schema's cap on layers, less the walls' */
const MAX_FLOOR_LAYERS = 99;
const STYLE_ORDER: readonly FloorStyle[] = ['ground', 'lava', 'quicksand', 'water', 'gas'];

/**
 * Floors drawn low to high by height rank, each in its height band's colour (lava and quicksand
 * in their own): a run of floors that share a colour is one layer, so a raised platform is never
 * painted over by lower lava. Floors at one height go ground first.
 */
function floorLayers(f: Fit, floors: readonly Surface[], regions: readonly EnvironmentRegion[]): FloorplanLayer[] {
    const styled = floors.map(s => ({ s, style: styleOf(s, regions) }));
    const ranked = styled.sort((a, b) => meanY(a.s) - meanY(b.s) || STYLE_ORDER.indexOf(a.style) - STYLE_ORDER.indexOf(b.style));
    const layers: FloorplanLayer[] = [];
    ranked.forEach(({ s, style }, i) => {
        const band = COLOURS.floors[Math.floor((i * COLOURS.floors.length) / ranked.length)];
        if (!band) throw new Error(`no height band for floor ${i}`);
        const fill = style === 'ground' ? band : COLOURS[style];
        const last = layers.at(-1);
        if (last?.fill === fill) last.paths.push(triPath(f, s.corners));
        else layers.push({ fill, paths: [triPath(f, s.corners)] });
    });
    if (layers.length > MAX_FLOOR_LAYERS) throw new Error(`${layers.length} floor layers: more than the drawing holds`);
    return layers;
}

/** An area drawn from above. */
export function areaToDrawing(f: Fit, surfaces: readonly Surface[], regions: readonly EnvironmentRegion[]): FloorplanDrawing {
    const shown = drawn(surfaces);
    const walls = shown.filter(s => s.kind === 'wall').map(s => triPath(f, s.corners));
    return {
        width: VIEW,
        height: VIEW,
        background: COLOURS.background,
        layers: [
            ...floorLayers(f, shown.filter(s => s.kind === 'floor'), regions),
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

const layerIdOf = (a: Sm64AreaMap) => `${a.level.key}-area-${a.area}`;

/** A place's floorplans, one per area, and its location with a layer for each. */
export function placeToLocation(
    place: { id: string; name: string },
    areas: readonly Sm64AreaMap[],
): { drawings: Array<{ id: string; drawing: FloorplanDrawing }>; location: Sm64Location } {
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
        drawings: built.map(({ a, id, fit }) => ({ id, drawing: areaToDrawing(fit, a.surfaces, a.regions) })),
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
                    landmarks: padded(
                        fit,
                        a.start ? [{ id: 'start', label: "Mario's start", world: [a.start[0], a.start[1], a.start[2]], kind: 'entry', spoilerFree: true }] : [],
                    ),
                })),
            },
        },
    };
}

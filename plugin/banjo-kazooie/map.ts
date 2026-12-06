import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { affineOf, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 as PlanePoint } from '../topdown.js';
import type { BkSurface, Vec3 } from './collision.js';
import type { BkMap } from './map-reader.js';

/*
 * A Banjo-Kazooie map, drawn from above (world x right, z down) from the surfaces Banjo touches
 * (collision.ts), the map's models and its model props (props.ts) alike: floors and water shaded by height rank and drawn low to high, so a ledge sits
 * over the ground under it, and walls as lines. Ceilings are left out. A map is one place with
 * no rooms the game tells apart, so it is one layer.
 *
 * Heading: Banjo walks along (sin θ, cos θ) in x/z for a yaw of θ degrees: __baphysics_update_normal
 * (ba/physics.c) turns the target speed (0, 0, v) by func_80256D0C(0, θ, …) (ml.c), which gives
 * x = v sin θ, z = v cos θ, and normal physics aims at the yaw yaw_deg turns towards. On this
 * drawing (z down) that faces 180° − θ from up.
 */

const HYSTERESIS_MS = 300;
const HEADING_OFFSET_DEG = 180;
const HEADING_SIGN = -1;
const WALL_WIDTH = 1;
/* the drawing schema's cap on layers, less the walls' */
const MAX_FLOOR_LAYERS = 99;

const COLOURS = {
    background: '#121a14',
    ground: ['#33402c', '#46583b', '#5c714c', '#768d61'],
    water: '#2f6f9f',
    walls: '#e2e8f0',
};

export type BkLocation = LocalManifest['locations'][string];

const meanY = (s: BkSurface) => (s.corners[0][1] + s.corners[1][1] + s.corners[2][1]) / 3;
const plain = (v: Vec3): PlanePoint => [v[0], v[1], v[2]];
const triPath = (p: Projection, t: BkSurface['corners']) => `M${t.map(v => svgAt(p, plain(v))).join('L')}Z`;

/** Floors and water low to high, each run of one colour a layer: floors by height band, water blue. */
function floorLayers(p: Projection, floors: readonly BkSurface[]): FloorplanLayer[] {
    const ranked = [...floors].sort((a, b) => meanY(a) - meanY(b) || (a.kind === b.kind ? 0 : a.kind === 'water' ? -1 : 1));
    const layers: FloorplanLayer[] = [];
    ranked.forEach((s, i) => {
        const band = COLOURS.ground[Math.floor((i * COLOURS.ground.length) / ranked.length)];
        if (!band) throw new Error(`no height band for floor ${i}`);
        const fill = s.kind === 'water' ? COLOURS.water : band;
        const last = layers.at(-1);
        if (last?.fill === fill) last.paths.push(triPath(p, s.corners));
        else layers.push({ fill, paths: [triPath(p, s.corners)] });
    });
    if (layers.length > MAX_FLOOR_LAYERS) throw new Error(`${layers.length} floor layers: more than the drawing holds`);
    return layers;
}

/** A map drawn from above. */
export function mapToDrawing(p: Projection, surfaces: readonly BkSurface[]): FloorplanDrawing {
    const walls = surfaces.filter(s => s.kind === 'wall').map(s => triPath(p, s.corners));
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            ...floorLayers(p, surfaces.filter(s => s.kind === 'floor' || s.kind === 'water')),
            ...(walls.length > 0 ? [{ stroke: COLOURS.walls, strokeWidth: WALL_WIDTH, strokeOpacity: 0.5, lineCap: 'round' as const, paths: walls }] : []),
        ],
    };
}

/*
 * A pin per exit node, sorted by exit. An exit marked twice (a few maps mark exits 0x5B and up
 * more than once) keeps every node: which one the game picks depends on a cube filter
 * (func_80305C30) that isn't read here.
 */
function exitLandmarks(map: BkMap): MapLandmark[] {
    const seen = new Map<number, number>();
    return [...map.exits]
        .sort((a, b) => a.exit - b.exit)
        .map(e => {
            const repeat = seen.get(e.exit) ?? 0;
            seen.set(e.exit, repeat + 1);
            return {
                id: repeat === 0 ? `exit-${e.exit}` : `exit-${e.exit}-${repeat + 1}`,
                label: `Entrance ${e.exit}`,
                world: [e.x, e.y, e.z],
                kind: 'entry',
                spoilerFree: true,
            };
        });
}

/** A place's floorplan and its location, one layer for the whole map. */
export function mapToLocation(place: { id: string; name: string }, map: BkMap): { drawing: FloorplanDrawing; location: BkLocation } {
    const shown = [...map.surfaces, ...map.props].filter(s => s.kind !== 'ceiling');
    if (shown.length === 0) throw new Error(`${place.id}: nothing to draw`);
    const p = projectionFor(shown.flatMap(s => s.corners.map(plain)));
    return {
        drawing: mapToDrawing(p, shown),
        location: {
            name: place.name,
            map: {
                viewBox: [p.width, p.height],
                hysteresisMs: HYSTERESIS_MS,
                layers: [
                    {
                        id: place.id,
                        name: place.name,
                        priority: 1,
                        rooms: [],
                        svg: `maps/${place.id}.svg`,
                        affine: affineOf(p),
                        headingOffsetDeg: HEADING_OFFSET_DEG,
                        headingSign: HEADING_SIGN,
                        landmarks: padWithCalibration(p, exitLandmarks(map)),
                    },
                ],
            },
        },
    };
}

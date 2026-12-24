import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { affineOf, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 as PlanePoint } from '../topdown.js';
import type { DkrLevel } from './level.js';
import type { DkrSurface, Vec3 } from './level-model.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { balloonFlag } from './source.js';

/*
 * A Diddy Kong Racing place's map, drawn from above (world x right, z down) from the surfaces a
 * racer touches, the level model's (level-model.ts) and the collidable objects' where they spawn
 * (solid-objects.ts), drawn alike: ground and water shaded by height rank and drawn low to high,
 * so a bridge sits over the road under it, and walls as lines. Ceilings are left out.
 *
 * Heading: a racer moves along −(sin θ, cos θ) for its yaw θ. Its velocity is
 * Object_Racer.velocity (negative going forward) along local z, turned by vec3f_rotate
 * (math_util.c), and turn_head_towards_object (racer.c) looks straight ahead at
 * arctan2_f(dx, dz) = θ + 0x8000. On this drawing (z down) that faces −θ from up.
 *
 * A mirrored race (Adventure Two, the mirror magic code) flips only the screen (camera.c): the
 * world and the racer's position are unchanged, so it is shown on the level as built, as Mario
 * Kart 64 does.
 */

const HUB = 'central-area';
const HYSTERESIS_MS = 300;
const HEADING_OFFSET_DEG = 0;
const HEADING_SIGN = -1;
const WALL_WIDTH = 1;
/* the drawing schema's cap on layers, less the walls' */
const MAX_FLOOR_LAYERS = 99;

const COLOURS = {
    background: '#101822',
    ground: ['#3a3328', '#4f4535', '#675a43', '#827255'],
    water: '#2f6f9f',
    walls: '#e2e8f0',
};

export type DkrLocation = LocalManifest['locations'][string];

const meanY = (s: DkrSurface) => (s.corners[0][1] + s.corners[1][1] + s.corners[2][1]) / 3;
const plain = (v: Vec3): PlanePoint => [v[0], v[1], v[2]];
const triPath = (p: Projection, t: DkrSurface['corners']) => `M${t.map(v => svgAt(p, plain(v))).join('L')}Z`;

/** Ground and water low to high, each run of one colour a layer: ground by its height band, water blue. */
function floorLayers(p: Projection, floors: readonly DkrSurface[]): FloorplanLayer[] {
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

/** A level drawn from above. */
export function levelToDrawing(p: Projection, surfaces: readonly DkrSurface[]): FloorplanDrawingOutput {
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

const startLandmarks = (level: DkrLevel): MapLandmark[] =>
    level.starts.map(s => ({
        id: `start-${s.entrance}`,
        label: s.entrance === 0 ? 'Start' : `Start from entrance ${s.entrance}`,
        world: [s.x, s.y, s.z],
        kind: 'entry',
        spoilerFree: true,
    }));

/*
 * Central Area's only (source.ts, HUB_BALLOONS). Smokey's two races' object maps hold one each too,
 * but the 47 are the hub's seven and two a track, and a boss race's own flags aren't saved.
 */
const balloonLandmarks = (level: DkrLevel): MapLandmark[] =>
    level.balloons.map(b => ({
        id: `balloon-${b.id}`,
        label: 'Golden Balloon',
        category: PIN_CATEGORIES.balloons,
        world: [b.x, b.y, b.z],
        kind: 'poi',
        collectedBy: { flag: balloonFlag(b.id) },
    }));

/** A place's floorplan and its location, one layer for the whole level. */
export function levelToLocation(place: { id: string; name: string }, level: DkrLevel): { drawing: FloorplanDrawingOutput; location: DkrLocation } {
    const shown = [...level.surfaces, ...level.objects.flatMap(o => o.surfaces)].filter(s => s.kind !== 'ceiling');
    if (shown.length === 0) throw new Error(`${place.id}: nothing to draw`);
    const p = projectionFor(shown.flatMap(s => s.corners.map(plain)));
    return {
        drawing: levelToDrawing(p, shown),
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
                        landmarks: padWithCalibration(p, [...startLandmarks(level), ...(place.id === HUB ? balloonLandmarks(level) : [])]),
                    },
                ],
            },
        },
    };
}

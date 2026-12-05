import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { affineOf, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 as PlanePoint } from '../topdown.js';
import type { DkrLevel } from './level.js';
import type { DkrSurface, Vec3 } from './level-model.js';
import { ROOM_AS_BUILT, ROOM_MIRRORED } from './tracks.js';

/*
 * A Diddy Kong Racing place's map, drawn from above (world x right, z down) from the surfaces a
 * racer touches (level-model.ts): ground and water shaded by height rank and drawn low to high,
 * so a bridge sits over the road under it, and walls as lines. Ceilings are left out.
 *
 * Heading: a racer moves along −(sin θ, cos θ) for its yaw θ. Its velocity is
 * Object_Racer.velocity (negative going forward) along local z, turned by vec3f_rotate
 * (math_util.c), and turn_head_towards_object (racer.c) looks straight ahead at
 * arctan2_f(dx, dz) = θ + 0x8000. On this drawing (z down) that faces −θ from up.
 *
 * A race the game mirrors (source.ts isMirrored) flips only the screen, so the world and the
 * racer's position stay as they are: the mirrored layer draws the world with x negated, its
 * affine negates x to match, and the heading turns the other way.
 */

const HYSTERESIS_MS = 300;
const HEADING_OFFSET_DEG = 0;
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
const mirror = (v: Vec3): PlanePoint => [-v[0], v[1], v[2]];
const plain = (v: Vec3): PlanePoint => [v[0], v[1], v[2]];
const triPath = (p: Projection, t: DkrSurface['corners'], flip: (v: Vec3) => PlanePoint) => `M${t.map(v => svgAt(p, flip(v))).join('L')}Z`;

/** Ground and water low to high, each run of one colour a layer: ground by its height band, water blue. */
function floorLayers(p: Projection, floors: readonly DkrSurface[], flip: (v: Vec3) => PlanePoint): FloorplanLayer[] {
    const ranked = [...floors].sort((a, b) => meanY(a) - meanY(b) || (a.kind === b.kind ? 0 : a.kind === 'water' ? -1 : 1));
    const layers: FloorplanLayer[] = [];
    ranked.forEach((s, i) => {
        const band = COLOURS.ground[Math.floor((i * COLOURS.ground.length) / ranked.length)];
        if (!band) throw new Error(`no height band for floor ${i}`);
        const fill = s.kind === 'water' ? COLOURS.water : band;
        const last = layers.at(-1);
        if (last?.fill === fill) last.paths.push(triPath(p, s.corners, flip));
        else layers.push({ fill, paths: [triPath(p, s.corners, flip)] });
    });
    if (layers.length > MAX_FLOOR_LAYERS) throw new Error(`${layers.length} floor layers: more than the drawing holds`);
    return layers;
}

/** A level drawn from above, as built or mirrored. */
export function levelToDrawing(p: Projection, surfaces: readonly DkrSurface[], mirrored: boolean): FloorplanDrawing {
    const flip = mirrored ? mirror : plain;
    const walls = surfaces.filter(s => s.kind === 'wall').map(s => triPath(p, s.corners, flip));
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            ...floorLayers(p, surfaces.filter(s => s.kind === 'floor' || s.kind === 'water'), flip),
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

/** A place's floorplans (as built, and mirrored for a race) and its location with a layer for each. */
export function levelToLocation(
    place: { id: string; name: string },
    level: DkrLevel,
): { drawings: Array<{ id: string; drawing: FloorplanDrawing }>; location: DkrLocation } {
    const shown = level.surfaces.filter(s => s.kind !== 'ceiling');
    if (shown.length === 0) throw new Error(`${place.id}: nothing to draw`);
    const points = shown.flatMap(s => s.corners.map(plain));
    const asBuilt = projectionFor(points);
    const mirrored = projectionFor(points.map(v => mirror(v)));
    const pins = startLandmarks(level);
    const builtAffine = affineOf(asBuilt);
    const [mirrorScale, , mirrorDx, , mirrorScaleZ, mirrorDz] = affineOf(mirrored);
    /* the mirrored drawing's x is −world x */
    const mirroredAffine: [number, number, number, number, number, number] = [-mirrorScale, 0, mirrorDx, 0, mirrorScaleZ, mirrorDz];
    const layers = [
        {
            id: place.id,
            name: place.name,
            rooms: [ROOM_AS_BUILT],
            affine: builtAffine,
            headingSign: -1 as const,
            landmarks: padWithCalibration(asBuilt, pins),
            drawing: levelToDrawing(asBuilt, shown, false),
        },
        ...(level.race
            ? [
                  {
                      id: `${place.id}-mirrored`,
                      name: `${place.name} (mirrored)`,
                      rooms: [ROOM_MIRRORED],
                      affine: mirroredAffine,
                      headingSign: 1 as const,
                      landmarks: padWithCalibration(mirrored, pins).map(l => (l.kind === 'calibration' ? { ...l, world: mirror(l.world) } : l)),
                      drawing: levelToDrawing(mirrored, shown, true),
                  },
              ]
            : []),
    ];
    return {
        drawings: layers.map(l => ({ id: l.id, drawing: l.drawing })),
        location: {
            name: place.name,
            map: {
                viewBox: [asBuilt.width, asBuilt.height],
                hysteresisMs: HYSTERESIS_MS,
                layers: layers.map((l, i) => ({
                    id: l.id,
                    name: l.name,
                    priority: i + 1,
                    rooms: l.rooms,
                    svg: `maps/${l.id}.svg`,
                    affine: l.affine,
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: l.headingSign,
                    landmarks: l.landmarks,
                })),
            },
        },
    };
}

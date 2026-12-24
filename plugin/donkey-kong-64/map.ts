import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { shadedDrawing } from '../shaded-surfaces.js';
import { affineOf, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 as PlanePoint } from '../topdown.js';
import type { FloorSurface, Surface, Vec3 } from './collision.js';
import type { DkMapData } from './map-reader.js';

/*
 * A Donkey Kong 64 map, drawn from above (world x right, z down) from its collision
 * (collision.ts) and the floors of the objects it places (objects.ts): floors, water and hazards
 * shaded by height rank and drawn low to high, so a ledge or a platform sits over the ground
 * under it, and walls as lines. A map is one place with no rooms the
 * game tells apart, so it is one layer.
 * The app shades the floors by height round the player (shaded-surfaces.ts); these bands are for a
 * device that can't.
 *
 * Heading: a kong at yaw θ (a 12-bit angle, shown in degrees) moves along (sin θ, cos θ) in x/z:
 * actorApplyVelocity (src/global/69E60_actor_physics.c) adds speed × mathSinF(moveYaw) to x and
 * × mathCosF(moveYaw) to z, and mathSinF reads a quarter-wave sine table over 4096 steps a turn
 * (0 at 0, 1 at 1024). On this drawing (z down) that faces 180° − θ from up.
 */

const HYSTERESIS_MS = 300;
const HEADING_OFFSET_DEG = 180;
const HEADING_SIGN = -1;
const WALL_WIDTH = 1;
/* where the shading stops changing (world units), chosen by eye in the app over seven of its maps */
const HEIGHTS_REACH = 600;
/* bands of height rank: each draws at most three layers (water, ground, hazards) */
const HEIGHT_BANDS = 8;

const COLOURS = {
    background: '#14180f',
    ground: ['#3d3a24', '#565232', '#706b42', '#8c8656'],
    water: '#2f6f9f',
    hazard: '#a8452f',
    walls: '#e2e8f0',
};

export type DkLocation = LocalManifest['locations'][string];

const meanY = (s: Surface) => (s.corners[0][1] + s.corners[1][1] + s.corners[2][1]) / 3;
const plain = (v: Vec3): PlanePoint => [v[0], v[1], v[2]];
const triPath = (p: Projection, t: Surface['corners']) => `M${t.map(v => svgAt(p, plain(v))).join('L')}Z`;
/* at one height, water under ground, hazards over both */
const KIND_ORDER: Readonly<Record<FloorSurface['kind'], number>> = { water: 0, floor: 1, hazard: 2 };
const isFloor = (s: Surface): s is FloorSurface => s.kind !== 'wall';

/*
 * Floors, water and hazards in HEIGHT_BANDS bands of height rank, low to high; in each band water,
 * then ground (coloured by band), then hazards. A layer per colour run would overflow the drawing:
 * Jungle Japes' rivers and ledges interleave into more than 99 runs.
 */
function floorLayers(p: Projection, floors: readonly FloorSurface[]): FloorplanLayer[] {
    const ranked = [...floors].sort((a, b) => meanY(a) - meanY(b) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
    const bands = Array.from({ length: HEIGHT_BANDS }, (): Record<FloorSurface['kind'], string[]> => ({ water: [], floor: [], hazard: [] }));
    ranked.forEach((s, i) => {
        const band = bands[Math.floor((i * HEIGHT_BANDS) / ranked.length)];
        if (!band) throw new Error(`floor ${i} has no height band`);
        band[s.kind].push(triPath(p, s.corners));
    });
    return bands.flatMap((band, i) => {
        const ground = COLOURS.ground[Math.floor((i * COLOURS.ground.length) / HEIGHT_BANDS)];
        if (!ground) throw new Error(`no colour for height band ${i}`);
        return [
            { fill: COLOURS.water, paths: band.water },
            { fill: ground, paths: band.floor },
            { fill: COLOURS.hazard, paths: band.hazard },
        ].filter(l => l.paths.length > 0);
    });
}

/** A map drawn from above. */
export function mapToDrawing(p: Projection, surfaces: readonly Surface[]): FloorplanDrawingOutput {
    const of = (kind: Surface['kind']) => surfaces.filter(s => s.kind === kind).map(s => s.corners.map(plain));
    const walls = surfaces.filter(s => s.kind === 'wall').map(s => triPath(p, s.corners));
    return shadedDrawing(
        p,
        {
            background: COLOURS.background,
            ground: floorLayers(p, surfaces.filter(isFloor)),
            walls: walls.length > 0 ? [{ stroke: COLOURS.walls, strokeWidth: WALL_WIDTH, strokeOpacity: 0.5, lineCap: 'round', paths: walls }] : [],
        },
        {
            ground: of('floor'),
            walls: of('wall'),
            covers: [
                { fill: COLOURS.water, surfaces: of('water') },
                { fill: COLOURS.hazard, surfaces: of('hazard'), hidesLevel: true },
            ],
            reach: HEIGHTS_REACH,
        },
    );
}

/* A pin per spawn point: where the kong arrives by that exit number, named by where its loading zones lead (exits.ts) */
const exitLandmarks = (map: DkMapData): MapLandmark[] =>
    map.exits.map(e => ({
        id: `exit-${e.exit}`,
        label: map.exitLabels.get(e.exit) ?? `Entrance ${e.exit}`,
        world: [e.x, e.y, e.z],
        kind: 'entry',
        spoilerFree: true,
    }));

/**
 * A place's floorplan and its location, one layer for the whole map, framed on all its surfaces
 * (walls too, which bound the spawn points). Object floors are drawn among the map's own, by height.
 */
export function mapToLocation(place: { id: string; name: string }, map: DkMapData): { drawing: FloorplanDrawingOutput; location: DkLocation } {
    /* the map's own floors, not the objects': a map with none is a misread, however many platforms it places */
    if (!map.surfaces.some(isFloor)) throw new Error(`${place.id}: no floor to draw`);
    const surfaces = [...map.surfaces, ...map.objects];
    const p = projectionFor(surfaces.flatMap(s => s.corners.map(plain)));
    return {
        drawing: mapToDrawing(p, surfaces),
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
                        landmarks: padWithCalibration(p, [...exitLandmarks(map), ...map.collectibles]),
                    },
                ],
            },
        },
    };
}

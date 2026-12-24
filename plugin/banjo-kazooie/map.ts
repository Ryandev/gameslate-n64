/*! Derived from banjo.decomp/banjo-kazooie (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { shadedDrawing } from '../shaded-surfaces.js';
import { affineOf, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 as PlanePoint } from '../topdown.js';
import type { BkSurface, Vec3 } from './collision.js';
import type { BkMap } from './map-reader.js';
import type { BkWarpNode } from './setup.js';
import { warpLabel } from './warps.js';

/*
 * A Banjo-Kazooie map, drawn from above (world x right, z down) from the surfaces Banjo touches
 * (collision.ts), the map's models and its model props (props.ts) alike: floors and water shaded by height rank and drawn low to high, so a ledge sits
 * over the ground under it, and walls as lines. Ceilings are left out. A map is one place with
 * no rooms the game tells apart, so it is one layer.
 * The app shades the floors by height round the player (shaded-surfaces.ts); these bands are for a
 * device that can't.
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
/* where the shading stops changing (world units), chosen by eye in the app over six of its places */
const HEIGHTS_REACH = 2000;
/* the drawing schema's cap on layers, less the walls' and the shading's own two (the water, the ground's edge) */
const MAX_FLOOR_LAYERS = 97;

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
export function mapToDrawing(p: Projection, surfaces: readonly BkSurface[]): FloorplanDrawingOutput {
    const of = (kind: BkSurface['kind']) => surfaces.filter(s => s.kind === kind).map(s => s.corners.map(plain));
    const walls = surfaces.filter(s => s.kind === 'wall').map(s => triPath(p, s.corners));
    return shadedDrawing(
        p,
        {
            background: COLOURS.background,
            ground: floorLayers(p, surfaces.filter(s => s.kind === 'floor' || s.kind === 'water')),
            walls: walls.length > 0 ? [{ stroke: COLOURS.walls, strokeWidth: WALL_WIDTH, strokeOpacity: 0.5, lineCap: 'round', paths: walls }] : [],
        },
        { ground: of('floor'), walls: of('wall'), covers: [{ fill: COLOURS.water, surfaces: of('water') }], reach: HEIGHTS_REACH },
    );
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

/* two nodes' boxes overlap: one doorway. A box is position ± radius on each axis, as func_80307CA0 (gccube.c) tests Banjo against it */
const overlap = (a: BkWarpNode, b: BkWarpNode) =>
    Math.abs(a.x - b.x) < a.radius + b.radius && Math.abs(a.y - b.y) < a.radius + b.radius && Math.abs(a.z - b.z) < a.radius + b.radius;

/** A warp's nodes in groups whose boxes chain together, each group in file order. */
function doorways(nodes: readonly BkWarpNode[]): BkWarpNode[][] {
    const groups: BkWarpNode[][] = [];
    for (const node of nodes) {
        const touching = groups.filter(g => g.some(n => overlap(n, node)));
        const merged = [...touching.flat(), node];
        for (const g of touching) groups.splice(groups.indexOf(g), 1);
        groups.push(merged);
    }
    return groups;
}

/*
 * A pin per doorway of each warp that moves Banjo, labelled with where it leads (warps.ts), at
 * the mean of its nodes: a door is often several overlapping boxes of one warp. Sorted by warp.
 */
function warpLandmarks(map: BkMap): MapLandmark[] {
    const byWarp = new Map<number, BkWarpNode[]>();
    for (const node of map.warps) byWarp.set(node.warp, [...(byWarp.get(node.warp) ?? []), node]);
    return [...byWarp]
        .sort(([a], [b]) => a - b)
        .flatMap(([warp, nodes]) => {
            const label = warpLabel(warp);
            if (label === null) return [];
            return doorways(nodes).map((group, i): MapLandmark => {
                const mean = (axis: 'x' | 'y' | 'z') => Math.round(group.reduce((sum, n) => sum + n[axis], 0) / group.length);
                return { id: i === 0 ? `warp-${warp}` : `warp-${warp}-${i + 1}`, label, world: [mean('x'), mean('y'), mean('z')], kind: 'exit' };
            });
        });
}

/**
 * A place's floorplan and its location, one layer for the whole map. The drawing is framed on the
 * warp pins too: a room's way out often sits just past its walls (17 rooms in the US ROM).
 */
export function mapToLocation(place: { id: string; name: string }, map: BkMap): { drawing: FloorplanDrawingOutput; location: BkLocation } {
    const shown = [...map.surfaces, ...map.props].filter(s => s.kind !== 'ceiling');
    if (shown.length === 0) throw new Error(`${place.id}: nothing to draw`);
    const warps = warpLandmarks(map);
    const p = projectionFor([...shown.flatMap(s => s.corners.map(plain)), ...warps.map(w => w.world)]);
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
                        landmarks: padWithCalibration(p, [...exitLandmarks(map), ...warps, ...map.collectibles]),
                    },
                ],
            },
        },
    };
}

/*
 * Ground the app shades by its height relative to the player (the core's MAP-65 to MAP-92), shared
 * by the games whose maps are drawn from the floors the player stands on: world x right, z down.
 */
import { encodeHeights, type FloorplanLayer } from '@gameslate/sdk';
import { pxAt, svgAt, type Projection, type Vec3 } from './topdown.js';

export type Segment = readonly [from: Vec3, to: Vec3];
/** A floor's corners, in order; convex. */
export type Polygon = readonly Vec3[];

export const SHADED_COLOURS = {
    /* round the shaded ground, whose darkest grey it keeps apart from the page */
    edge: '#6e7586',
    /* a floor above, where nothing lies under it */
    above: '#3a4354',
};

/** A polygon as the fan of triangles from its first corner. */
export function fanOf([first, ...rest]: Polygon): Array<[Vec3, Vec3, Vec3]> {
    return rest.flatMap((to, i): Array<[Vec3, Vec3, Vec3]> => {
        const from = rest[i - 1];
        return first && from ? [[first, from, to]] : [];
    });
}

/** The same for the same corners in any order. */
export const cornersKey = (corners: readonly Vec3[]): string =>
    corners
        .map(v => v.join())
        .sort()
        .join(' ');

/** A polygon's sides, less those seen end on. */
export const sidesOf = (polygon: Polygon): Segment[] =>
    polygon.flatMap((to, i): Segment[] => {
        const from = polygon.at(i - 1);
        return !from || (from[0] === to[0] && from[2] === to[2]) ? [] : [[from, to]];
    });

/** The sides no other polygon shares: one at another height is another side. */
export function looseSides(polygons: readonly Polygon[]): Segment[] {
    const sides = new Map<string, Segment | null>();
    /* a polygon held twice would count as sharing every side */
    const once = new Map(polygons.map(p => [cornersKey(p), p]));
    for (const side of [...once.values()].flatMap(sidesOf)) {
        const key = cornersKey(side);
        sides.set(key, sides.has(key) ? null : side);
    }
    return [...sides.values()].filter(side => side !== null);
}

/** Lines as one path, or none. */
export const linePaths = (p: Projection, lines: readonly Segment[]): string[] =>
    lines.length === 0 ? [] : [lines.map(([a, b]) => `M${svgAt(p, a)}L${svgAt(p, b)}`).join('')];

/** The quiet lines drawn under the shaded ground: round it, and round what lies above. */
export const outlineLayers = (p: Projection, ground: readonly Polygon[], above: readonly Polygon[]): FloorplanLayer[] => [
    ...(above.length > 0 ? [{ stroke: SHADED_COLOURS.above, strokeWidth: 1, paths: linePaths(p, looseSides(above)) }] : []),
    { stroke: SHADED_COLOURS.edge, strokeWidth: 2, lineCap: 'round', paths: linePaths(p, looseSides(ground)) },
];

/**
 * A drawing's heights. `lift` is how far over the ground the game gives the player's height, so
 * the ground they stand on is at their height; `reach` is where the shading stops changing.
 */
export function heightsOf(
    p: Projection,
    { ground, walls, lift, reach }: { ground: readonly Polygon[]; walls: readonly Segment[]; lift: number; reach: number },
): { data: Uint8Array; reach: number } {
    return {
        data: encodeHeights({
            triangles: ground.flatMap(fanOf).map(t => t.flatMap(v => [...pxAt(p, v), v[1] + lift])),
            walls: walls.map(([a, b]) => [...pxAt(p, a), ...pxAt(p, b), Math.min(a[1], b[1]) + lift, Math.max(a[1], b[1]) + lift]),
        }),
        reach,
    };
}

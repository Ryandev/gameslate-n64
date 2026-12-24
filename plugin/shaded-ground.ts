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

/* more corners than any map has; its square is still a whole number in a double */
const SIDE_KEY = 2 ** 26;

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
    /* a corner's number: comparing those is what keeps a map of 25,000 triangles quick to build */
    const corners = new Map<string, number>();
    const numberOf = (v: Vec3): number => {
        const key = `${v[0]},${v[1]},${v[2]}`;
        const known = corners.get(key) ?? corners.size;
        corners.set(key, known);
        return known;
    };
    const sides = new Map<number, Segment | null>();
    /* a polygon held twice would count as sharing every side */
    const seen = new Set<string>();
    for (const polygon of polygons) {
        const same = polygon
            .map(numberOf)
            .sort((a, b) => a - b)
            .join();
        if (seen.has(same)) continue;
        seen.add(same);
        for (const side of sidesOf(polygon)) {
            const [a, b] = [numberOf(side[0]), numberOf(side[1])];
            const key = Math.min(a, b) * SIDE_KEY + Math.max(a, b);
            sides.set(key, sides.has(key) ? null : side);
        }
    }
    return [...sides.values()].filter(side => side !== null);
}

/** Lines as one path, or none. */
export const linePaths = (p: Projection, lines: readonly Segment[]): string[] =>
    lines.length === 0 ? [] : [lines.map(([a, b]) => `M${svgAt(p, a)}L${svgAt(p, b)}`).join('')];

/** The quiet lines drawn under the shaded ground: round it, and round what lies above. */
export const outlineLayers = (p: Projection, { ground, above }: { ground: readonly Segment[]; above: readonly Segment[] }): FloorplanLayer[] => [
    ...(above.length > 0 ? [{ stroke: SHADED_COLOURS.above, strokeWidth: 1, paths: linePaths(p, above) }] : []),
    { stroke: SHADED_COLOURS.edge, strokeWidth: 2, lineCap: 'round', paths: linePaths(p, ground) },
];

/** A line of the shaded map, and the heights it stands between. */
export interface WallLine {
    line: Segment;
    low: number;
    high: number;
}

/**
 * A drawing's heights. `lift` is how far over the ground the game gives the player's height, so
 * the ground they stand on is at their height; `reach` is where the shading stops changing.
 */
export function heightsOf(
    p: Projection,
    { ground, walls, lift, reach }: { ground: readonly Polygon[]; walls: readonly WallLine[]; lift: number; reach: number },
): { data: Uint8Array; reach: number } {
    return {
        data: encodeHeights({
            triangles: ground.flatMap(fanOf).map(t => t.flatMap(v => [...pxAt(p, v), v[1] + lift])),
            walls: walls.map(({ line: [a, b], low, high }) => [...pxAt(p, a), ...pxAt(p, b), low + lift, high + lift]),
        }),
        reach,
    };
}

import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import type { Triangle } from './model.js';
import { affineOf, padWithCorners, PADDING, projectionFor, svgAt, type Projection, type Vec3 } from '../topdown.js';
import { extent } from '@gameslate/sdk';

/*
 * A map seen from above: the floors of its model (the triangles that face up), x to the right and
 * z downward, in bands by height, each band over the ones below it, so an upper floor covers what
 * runs beneath it. Walls and ceilings are left out. For a right-handed, y-up world this is the
 * view from above, unmirrored.
 *
 * Heading: a facing θ looks along (sin θ, cos θ) in x/z (addresses.ts, playerYaw), so 0 points
 * down this drawing and 90 right. The web turns the arrow (up at 0°) clockwise by
 * sign × heading + offset: 180 - θ.
 */

export const HEADING_SIGN = -1;
export const HEADING_OFFSET_DEG = 180;
const HYSTERESIS_MS = 500;
/* a floor faces up at least this much (the y of its unit normal); steeper is a wall */
export const FLOOR_MIN_NORMAL_Y = 0.1;
const BANDS = ['#3b3f2e', '#4a5236', '#5b663e', '#6f7a46', '#87904f', '#a0a45c', '#b8b46c', '#d0c47e'];
const BACKGROUND = '#1b1c22';

export type BmhLocation = LocalManifest['locations'][string];

/** The y of a triangle's unit normal, wound as the game winds its floors. */
export function normalY([a, b, c]: Triangle): number {
    const [ux, uy, uz]: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz]: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    return length === 0 ? 0 : ny / length;
}

/** The triangles drawn as floor. */
export const floorsOf = (triangles: readonly Triangle[]): Triangle[] => triangles.filter(t => normalY(t) >= FLOOR_MIN_NORMAL_Y);

const meanY = (t: Triangle) => (t[0][1] + t[1][1] + t[2][1]) / 3;

/** The band a floor's height falls in, from the map's lowest floor to its highest. */
export function bandOf(y: number, lowest: number, highest: number): number {
    if (highest <= lowest) return 0;
    return Math.min(BANDS.length - 1, Math.floor(((y - lowest) / (highest - lowest)) * BANDS.length));
}

function floorLayers(floors: readonly Triangle[], p: Projection): FloorplanLayer[] {
    const { min: lowest, max: highest } = extent(floors.map(meanY), 'floor heights');
    const bands: string[][] = BANDS.map(() => []);
    for (const t of floors) bands[bandOf(meanY(t), lowest, highest)]?.push(`M${t.map(v => svgAt(p, v)).join('L')}Z`);
    return BANDS.flatMap((fill, i) => {
        const paths = bands[i] ?? [];
        return paths.length ? [{ fill, fillRule: 'nonzero' as const, paths: [paths.join('')] }] : [];
    });
}

/** A map's drawing and location from its model's triangles: one layer, its floors, and its pins. */
export function mapToLocation(triangles: readonly Triangle[], opts: { id: string; name: string; pins: readonly MapLandmark[] }): { drawing: FloorplanDrawingOutput; location: BmhLocation } {
    const floors = floorsOf(triangles);
    if (floors.length === 0) throw new Error(`${opts.name}: the model has no floors`);
    const p = projectionFor(floors.flat());
    const maxX = p.minX + (p.width - 2 * PADDING) / p.scale;
    const maxZ = p.minZ + (p.height - 2 * PADDING) / p.scale;
    const corners: Vec3[] = [
        [p.minX, 0, p.minZ],
        [maxX, 0, p.minZ],
        [p.minX, 0, maxZ],
    ];
    return {
        drawing: { width: p.width, height: p.height, background: BACKGROUND, layers: floorLayers(floors, p) },
        location: {
            name: opts.name,
            map: {
                viewBox: [p.width, p.height],
                hysteresisMs: HYSTERESIS_MS,
                layers: [
                    {
                        id: opts.id,
                        name: opts.name,
                        priority: 1,
                        rooms: [],
                        svg: `maps/${opts.id}.svg`,
                        affine: affineOf(p),
                        headingOffsetDeg: HEADING_OFFSET_DEG,
                        headingSign: HEADING_SIGN,
                        landmarks: padWithCorners([...opts.pins], corners, i => `${opts.id}.corner-${i}`),
                    },
                ],
            },
        },
    };
}

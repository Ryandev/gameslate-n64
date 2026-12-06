import type { MapLandmark } from '@gameslate/sdk';

/*
 * A course seen from above, shared by the racing games' maps: world x runs right and z down, scaled
 * to fit a drawing VIEW_WIDTH wide, and the layer's affine is exactly the mapping the drawing used.
 */

export type Vec3 = [number, number, number];

const VIEW_WIDTH = 1000;
export const PADDING = 24;
const MIN_LANDMARKS = 3;

export interface Projection {
    scale: number;
    minX: number;
    minZ: number;
    width: number;
    height: number;
}

/* a loop, not Math.min(...xs): the sandbox's QuickJS takes at most 65535 arguments a call, and a big map has more corners */
function extent(values: readonly number[], axis: string): { min: number; max: number } {
    /* both would frame the drawing on NaN or infinite pixels */
    if (values.length === 0) throw new Error('no points to frame the drawing on');
    let [min, max] = [Infinity, -Infinity];
    for (const v of values) {
        if (!Number.isFinite(v)) throw new Error(`a point to frame has ${axis} ${v}`);
        if (v < min) min = v;
        if (v > max) max = v;
    }
    return { min, max };
}

/** The projection that fits these points into the drawing. */
export function projectionFor(points: readonly Vec3[]): Projection {
    const x = extent(points.map(p => p[0]), 'x');
    const z = extent(points.map(p => p[2]), 'z');
    const [minX, minZ] = [x.min, z.min];
    const scale = (VIEW_WIDTH - 2 * PADDING) / Math.max(1, x.max - minX);
    const height = Math.ceil((z.max - minZ) * scale + 2 * PADDING);
    return { scale, minX, minZ, width: VIEW_WIDTH, height };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

/** A world point in drawing coordinates. */
export const pxAt = (p: Projection, v: Vec3): [number, number] => [PADDING + (v[0] - p.minX) * p.scale, PADDING + (v[2] - p.minZ) * p.scale];

/** A world point as SVG path coordinates. */
export const svgAt = (p: Projection, v: Vec3) => {
    const [x, y] = pxAt(p, v);
    return `${fmt(x)} ${fmt(y)}`;
};

/** The layer's affine: world x/z to drawing x/y, as svgAt draws them. */
export const affineOf = (p: Projection): [number, number, number, number, number, number] => [
    p.scale,
    0,
    PADDING - p.scale * p.minX,
    0,
    p.scale,
    PADDING - p.scale * p.minZ,
];

/** A colour moved towards white by `amount` (0..1). */
export function lighten(hex: string, amount: number): string {
    const channel = (i: number) => {
        const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
        return Math.round(c + (255 - c) * amount)
            .toString(16)
            .padStart(2, '0');
    };
    return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/** The schema wants three landmarks a layer: pins short of that get calibration pins at these world points. */
export function padWithCorners(pins: MapLandmark[], corners: readonly Vec3[], idOf: (i: number) => string): MapLandmark[] {
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map(
            (world, i): MapLandmark => ({
                id: idOf(i),
                label: 'Map corner',
                world,
                kind: 'calibration',
            }),
        ),
    ];
}

/* A course with fewer than three pins gets its corners. */
export function padWithCalibration(p: Projection, pins: MapLandmark[]): MapLandmark[] {
    const maxX = p.minX + (p.width - 2 * PADDING) / p.scale;
    const maxZ = p.minZ + (p.height - 2 * PADDING) / p.scale;
    const corners: Vec3[] = [
        [p.minX, 0, p.minZ],
        [maxX, 0, p.minZ],
        [p.minX, 0, maxZ],
    ];
    return padWithCorners(pins, corners, i => `corner_${i}`);
}

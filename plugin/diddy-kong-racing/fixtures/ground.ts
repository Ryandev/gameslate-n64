import type { DkrSurface } from '../level-model.js';

/** How far a point is above each floor or water triangle under it. */
export function groundDrops(surfaces: readonly DkrSurface[], s: { x: number; y: number; z: number }): number[] {
    return surfaces
        .filter(t => t.kind === 'floor' || t.kind === 'water')
        .flatMap(({ corners: [a, b, c] }) => {
            const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
            if (d === 0) return [];
            const u = ((s.x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (s.z - a[2])) / d;
            const v = ((b[0] - a[0]) * (s.z - a[2]) - (s.x - a[0]) * (b[2] - a[2])) / d;
            if (u < 0 || v < 0 || u + v > 1) return [];
            return [s.y - (a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))];
        });
}

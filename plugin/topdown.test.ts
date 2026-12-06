import { describe, expect, it } from 'vitest';
import { PADDING, projectionFor, pxAt, type Vec3 } from './topdown.js';

describe('the top-down projection (topdown.ts)', () => {
    it('fits the points\' x and z extent into the drawing, whatever their order', () => {
        const points: Vec3[] = [
            [50, 9, -20],
            [-150, 0, 80],
            [250, -3, 30],
        ];
        const p = projectionFor(points);
        expect(p).toMatchObject({ minX: -150, minZ: -20, width: 1000 });
        expect(pxAt(p, [-150, 0, -20])).toEqual([PADDING, PADDING]);
        expect(pxAt(p, [250, 0, 80])[0]).toBeCloseTo(1000 - PADDING, 9);
        expect(p.height).toBe(Math.ceil(100 * p.scale + 2 * PADDING));
    });

    it('refuses no points, and a point whose x or z is not a finite number', () => {
        expect(() => projectionFor([])).toThrow(/no x values to frame the drawing on/);
        for (const bad of [Number.NaN, Infinity, -Infinity]) {
            expect(() => projectionFor([[0, 0, 0], [bad, 0, 5]])).toThrow(new RegExp(`x values to frame the drawing on include ${bad}`));
            expect(() => projectionFor([[0, 0, 0], [5, 0, bad]])).toThrow(new RegExp(`z values to frame the drawing on include ${bad}`));
        }
        /* a height that isn't a number doesn't frame anything */
        expect(projectionFor([[0, Number.NaN, 0], [10, 0, 10]]).minX).toBe(0);
    });

    /* the sandbox's QuickJS refuses a call of more than 65535 arguments, as Math.min(...xs) would make */
    it('frames more points than a call takes arguments', () => {
        const points = Array.from({ length: 300_000 }, (_, i): Vec3 => [i % 1000, 0, Math.floor(i / 1000)]);
        points.push([-5, 0, 400]);
        const p = projectionFor(points);
        expect([p.minX, p.minZ]).toEqual([-5, 0]);
        expect(pxAt(p, [999, 0, 0])[0]).toBeCloseTo(1000 - PADDING, 9);
    });
});

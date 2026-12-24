import { decodeHeights, isValidAssetOutput } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import type { Polygon } from './shaded-ground.js';
import { shadedDrawing, type ShadedMap } from './shaded-surfaces.js';
import { projectionFor, type Vec3 } from './topdown.js';

/* the drawing at the game's own scale: a frame 952 units wide, 24 in from its edge */
const FRAME = projectionFor([
    [0, 0, 0],
    [952, 0, 952],
]);
const rect = (x0: number, z0: number, x1: number, z1: number, y: number, to = y): Polygon => [
    [x0, y, z0],
    [x0, y, z1],
    [x1, to, z1],
    [x1, to, z0],
];

function shaded(map: Partial<ShadedMap>) {
    const flat = { background: '#101010', ground: [{ fill: '#123456', paths: ['M0 0L1 0L1 1Z'] }], walls: [{ stroke: '#ffffff', paths: ['M0 0L1 0'] }] };
    const drawing = shadedDrawing(FRAME, flat, { ground: [], walls: [], covers: [], reach: 500, ...map });
    const heights = drawing.heights;
    if (!heights) throw new Error('no heights');
    const { triangles, walls } = decodeHeights(heights.data);
    const rows = (all: Float32Array, size: number) => Array.from({ length: all.length / size }, (_, i) => [...all.subarray(i * size, (i + 1) * size)].map(n => Math.round(n * 100) / 100));
    const at = (u = 0, v = 0): [number, number] => [u - 24, v - 24];
    /* each triangle as three corners in the game's own units */
    const ground = rows(triangles, 9).map(t => [0, 3, 6].map((k): Vec3 => [at(t[k])[0], t[k + 2] ?? NaN, at(0, t[k + 1])[1]]));
    return {
        drawing,
        ground,
        area: Math.round(ground.reduce((sum, [a, b, c]) => sum + (a && b && c ? Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2 : NaN), 0)),
        /* what is over a spot, by height */
        over: (x: number, z: number) =>
            ground.flatMap(([a, b, c]) => {
                if (!a || !b || !c) return [];
                const side = (p: Vec3, q: Vec3) => (x - q[0]) * (p[2] - q[2]) - (p[0] - q[0]) * (z - q[2]);
                const d = [side(a, b), side(b, c), side(c, a)];
                return d.every(n => n > 0) || d.every(n => n < 0) ? [Math.min(a[1], b[1], c[1])] : [];
            }),
        walls: rows(walls, 6).map(([u0, v0, u1, v1, low, high]) => ({ ends: [at(u0, v0).join(), at(u1, v1).join()].sort(), low, high })),
    };
}
const water = (...surfaces: Polygon[]) => [{ fill: '#0000ff', surfaces }];

describe('a whole map shaded by height', () => {
    it('HEIGHTS-06: hands over all the ground at its own height, one over another too', () => {
        const { ground, area, over, drawing } = shaded({ ground: [rect(0, 0, 200, 100, 10), rect(0, 0, 100, 100, 300)] });
        expect(ground).toHaveLength(4);
        expect(area).toBe(30_000);
        expect(over(40, 50).sort()).toEqual([10, 300]);
        expect(drawing.heights?.reach).toBe(500);
        expect(isValidAssetOutput({ kind: 'floorplan', id: 'x', drawing })).toBe(true);
    });

    it('HEIGHTS-07: leaves no ground under water, by however little of it the water lies over', () => {
        const pool = [rect(410, 410, 420, 420, 20), rect(420, 410, 430, 425, 20)];
        const { area, over } = shaded({ ground: [rect(0, 0, 952, 952, 0)], covers: water(...pool) });
        expect(area).toBe(952 * 952 - 100 - 150);
        expect([over(415, 417), over(425, 423), over(415, 423), over(300, 310)]).toEqual([[], [], [0], [0]]);
    });

    it('HEIGHTS-07: cuts a beach along the waterline', () => {
        /* from 100 down to -100 over 200 units, the sea at 0 */
        const { area, over, ground } = shaded({ ground: [rect(100, 0, 300, 100, 100, -100)], covers: water(rect(0, 0, 952, 952, 0)) });
        expect(area).toBe(10_000);
        expect(over(250, 50)).toEqual([]);
        expect(over(150, 52)).toHaveLength(1);
        expect(Math.min(...ground.flat().map(v => v[1]))).toBe(0);
    });

    it('HEIGHTS-07: keeps a bridge over the water, and ground beside it at any depth', () => {
        const { over, area, ground } = shaded({
            ground: [rect(100, 0, 200, 300, 50), rect(300, 0, 400, 100, -500)],
            covers: water(rect(0, 100, 300, 200, 0)),
        });
        expect(over(150, 160)).toEqual([50]);
        expect(area).toBe(30_000 + 10_000);
        /* and in one piece */
        expect(ground).toHaveLength(4);
    });

    it('HEIGHTS-07: keeps a dock level with the water, sloping water too', () => {
        for (const to of [50, 57.3]) {
            const dock = rect(100, 100, 200, 200, 50 + (to - 50) / 10, 50 + (to - 50) / 5);
            expect(shaded({ ground: [dock], covers: water(rect(0, 0, 1000, 1000, 50, to)) }).area).toBe(10_000);
        }
    });

    it('HEIGHTS-07: draws the water where it lies, and the edge round the ground it leaves', () => {
        const layers = (covers: ShadedMap['covers']) => shaded({ ground: [rect(0, 0, 100, 100, 0)], covers }).drawing.layers;
        const wet = layers(water(rect(50, 0, 100, 100, 10)));
        expect(wet[0]).toEqual({ fill: '#0000ff', paths: ['M74 24L74 124L124 124L124 24Z'] });
        /* the edge's segments, each end once: a square's four sides, and half the square's */
        const corners = (path = '') => [...new Set(path.match(/[\d.]+ [\d.]+/g))].sort();
        expect(corners(layers([])[0]?.paths.join(''))).toEqual(['124 124', '124 24', '24 124', '24 24']);
        const half = corners(wet[1]?.paths.join(''));
        expect(half).toEqual(expect.arrayContaining(['24 124', '24 24', '74 124', '74 24']));
        expect(half.filter(c => c.startsWith('124'))).toEqual([]);
    });

    it('HEIGHTS-07: keeps a sliver of shore, on a map drawn small too', () => {
        const big = projectionFor([[0, 0, 0], [9520, 0, 9520]]);
        /* 10 by 200 of the game's units left dry: 20 square units of the drawing */
        const drawing = shadedDrawing(big, { background: '#101010', ground: [], walls: [] }, { ground: [rect(0, 0, 100, 200, 0)], walls: [], covers: water(rect(10, 0, 100, 200, 5)), reach: 500 });
        const { triangles } = decodeHeights(drawing.heights?.data ?? new Uint8Array());
        const us = [...triangles].filter((_, i) => i % 3 === 0);
        expect([us.length > 0, Math.round(Math.max(...us) * 10) / 10]).toEqual([true, 25]);
    });

    it('HEIGHTS-07: covers ground whichever way round the water is wound, and cuts under two waters', () => {
        const sea = rect(0, 0, 100, 100, 10);
        for (const w of [sea, [...sea].reverse()]) expect(shaded({ ground: [rect(0, 0, 100, 100, 0)], covers: water(w) }).ground).toEqual([]);
        const covers = [...water(rect(0, 0, 50, 100, 10)), { fill: '#ff0000', surfaces: [rect(50, 0, 80, 100, 5)] }];
        const both = shaded({ ground: [rect(0, 0, 100, 100, 0)], covers });
        expect(both.area).toBe(2000);
        expect(both.drawing.layers.slice(0, 2).map(l => l.fill)).toEqual(['#0000ff', '#ff0000']);
    });

    it('HEIGHTS-08: draws a wall once, by the line it stands on and the heights it spans', () => {
        const wall = (low: number, high: number): Polygon[] => [
            [[0, low, 50], [100, low, 50], [100, high, 50]],
            [[0, low, 50], [100, high, 50], [0, high, 50]],
        ];
        const line = ['0,50', '100,50'];
        expect(shaded({ walls: wall(0, 80) }).walls).toEqual([{ ends: line, low: 0, high: 80 }]);
        expect(shaded({ walls: [...wall(0, 80), ...wall(80, 200)] }).walls).toEqual([{ ends: line, low: 0, high: 200 }]);
        /* the one between comes last */
        expect(shaded({ walls: [...wall(120, 200), ...wall(0, 80), ...wall(80, 120)] }).walls).toEqual([{ ends: line, low: 0, high: 200 }]);
        /* the longest side, whichever it is */
        const corners: Polygon = [[0, 0, 50], [30, 50, 50], [100, 0, 50]];
        for (const i of [0, 1, 2]) expect(shaded({ walls: [[...corners.slice(i), ...corners.slice(0, i)]] }).walls).toEqual([{ ends: line, low: 0, high: 50 }]);
        /* a window between: two walls */
        expect(shaded({ walls: [...wall(0, 80), ...wall(120, 200)] }).walls.map(w => [w.low, w.high])).toEqual([[0, 80], [120, 200]]);
    });

    it('HEIGHTS-08: takes a slope too steep to stand on for ground, and an overhang for neither', () => {
        /* 100 up over 40 along: a normal's y of 0.37 */
        const slope = rect(0, 0, 40, 100, 0, 100);
        const up = shaded({ walls: [slope] });
        expect([up.area, up.walls]).toEqual([4000, []]);
        const under = shaded({ walls: [[...slope].reverse()] });
        expect([under.area, under.walls]).toEqual([0, []]);
        /* 100 up over 10 along: a normal's y of 0.1 */
        const steep = shaded({ walls: [rect(0, 0, 10, 100, 0, 100), [...rect(0, 200, 10, 300, 0, 100)].reverse()] });
        expect(steep.area).toBe(0);
        expect(steep.walls).toHaveLength(2);
        /* 100 up over 20 along, a normal's y of 0.196: a slope still */
        expect(shaded({ walls: [rect(0, 0, 20, 100, 0, 100)] }).area).toBe(2000);
        /* the game's own ground, as upright: a step's face */
        const step = shaded({ ground: [rect(0, 0, 10, 100, 0, 100), rect(10, 0, 50, 100, 100)] });
        expect([step.area, step.walls.map(w => [w.low, w.high])]).toEqual([4000, [[0, 100]]]);
    });

    it("HEIGHTS-09: keeps the flat map's layers over the waters' and the ground's edge, for a device that can't shade", () => {
        const { drawing } = shaded({ ground: [rect(0, 0, 100, 100, 0)], covers: [...water(rect(200, 0, 300, 100, 0)), { fill: '#ff0000', surfaces: [] }] });
        expect(drawing.background).toBe('#101010');
        expect(drawing.layers.map(l => [l.fill ?? l.stroke, l.ground, l.walls])).toEqual([
            ['#0000ff', undefined, undefined],
            ['#6e7586', undefined, undefined],
            ['#123456', true, undefined],
            ['#ffffff', undefined, true],
        ]);
    });
});

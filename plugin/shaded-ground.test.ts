import { decodeHeights } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { heightsOf, looseSides, outlineLayers, type Polygon } from './shaded-ground.js';
import { projectionFor, type Vec3 } from './topdown.js';

const square = (x: number, y: number): Vec3[] => [
    [x, y, 0],
    [x + 100, y, 0],
    [x + 100, y, 100],
    [x, y, 100],
];
/* each side's ends, "x,z", either way round */
const sides = (polygons: readonly Polygon[]) =>
    looseSides(polygons)
        .map(ends => ends.map(v => `${v[0]},${v[2]}`).sort().join(' '))
        .sort();
const [LEFT, TOP, RIGHT, BOTTOM] = ['0,0 0,100', '0,0 100,0', '100,0 100,100', '0,100 100,100'];

describe('shaded ground', () => {
    it('HEIGHTS-04: finds no side where two tiles meet, whichever way each runs', () => {
        expect(sides([square(0, 0)])).toEqual([LEFT, TOP, BOTTOM, RIGHT].sort());
        expect(sides([square(0, 0), square(100, 0)])).not.toContain(RIGHT);
        expect(sides([square(0, 0), square(100, 0).reverse()])).toHaveLength(6);
    });

    it('HEIGHTS-04: keeps the sides of two tiles at different heights, and of a tile held twice', () => {
        expect(sides([square(0, 0), square(100, 300)])).toHaveLength(8);
        expect(sides([square(0, 0), square(0, 0)])).toHaveLength(4);
    });

    it('HEIGHTS-04: leaves out a side seen end on', () => {
        const upright: Vec3[] = [
            [0, 0, 0],
            [100, 0, 0],
            [100, 50, 0],
        ];
        expect(sides([upright])).toEqual([TOP, TOP]);
    });

    it('HEIGHTS-01, HEIGHTS-04: writes each corner at its place, lifted, and each line with the heights it spans', () => {
        const ground = [square(0, 10)];
        const p = projectionFor(ground.flat());
        const { data, reach } = heightsOf(p, { ground, walls: [{ line: [[0, 40, 0], [100, 10, 0]], low: 10, high: 40 }], lift: 5, reach: 700 });
        const { triangles, walls } = decodeHeights(data);
        /* 1000 wide with a margin of 24 */
        expect([...triangles]).toEqual([
            ...[24, 24, 15, 976, 24, 15, 976, 976, 15],
            ...[24, 24, 15, 976, 976, 15, 24, 976, 15],
        ]);
        expect([...walls]).toEqual([24, 24, 976, 24, 15, 45]);
        expect(reach).toBe(700);
    });

    it('HEIGHTS-03: lists the line round what lies above before the one round the ground, or leaves it out', () => {
        const ground = [square(0, 0)];
        const p = projectionFor(ground.flat());
        expect(outlineLayers(p, { ground: looseSides(ground), above: looseSides([square(0, 400)]) }).map(l => l.stroke)).toEqual(['#3a4354', '#6e7586']);
        expect(outlineLayers(p, { ground: looseSides(ground), above: [] }).map(l => l.stroke)).toEqual(['#6e7586']);
    });
});

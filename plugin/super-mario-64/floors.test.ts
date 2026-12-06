import { describe, expect, it } from 'vitest';
import type { Surface, Vec3 } from './collision.js';
import type { Rgb, VisualTriangle } from './display-lists.js';
import { FALLBACK, floorLayers, HAZARD_COLOURS, heightOn, paletteOf, shade } from './floors.js';

/* a floor triangle facing up, over x and z from `from` to `from + size`, at height y */
const tri = (y: number, from = 0, size = 1000): readonly [Vec3, Vec3, Vec3] => [
    [from, y, from],
    [from, y, from + size],
    [from + size, y, from + size],
];
const floor = (y: number, type = 0): Surface => ({ type, kind: 'floor', corners: tri(y) });
const drawn = (y: number, colour: Rgb): VisualTriangle => ({ corners: tri(y, 100, 500), colour });
const path = (t: readonly [Vec3, Vec3, Vec3]) => t.map(v => v.join(',')).join(' ');
const GRASS: Rgb = [40, 160, 40];
const DIRT: Rgb = [150, 90, 40];

describe("an area's floors, coloured as the game draws them (floors.ts)", () => {
    it("draws a triangle the game draws on a floor in its own colour, in that floor's band, over the floor's fallback", () => {
        const layers = floorLayers(path, [floor(0)], [], [drawn(30, GRASS)]);
        expect(layers).toEqual([
            { fill: shade(FALLBACK, 0), paths: [path(tri(0))] },
            { fill: shade(GRASS, 0), paths: [path(tri(30, 100, 500))] },
        ]);
    });

    it('leaves out a drawn triangle too far above or below any floor, and one facing down', () => {
        const down: VisualTriangle = { corners: [tri(0, 100, 500)[0], tri(0, 100, 500)[2], tri(0, 100, 500)[1]], colour: GRASS };
        expect(floorLayers(path, [floor(0)], [], [drawn(50, GRASS), drawn(-50, GRASS), down]).map(l => l.fill)).toEqual([shade(FALLBACK, 0)]);
    });

    it("draws a triangle over lava as lava, and one under the water as water, whatever its texture", () => {
        const water = [{ id: 0, kind: 'water' as const, x1: -2000, z1: -2000, x2: 2000, z2: 2000, y: 500 }];
        const both = [path(tri(0)), path(tri(0, 100, 500))];
        expect(floorLayers(path, [floor(0, 0x01)], [], [drawn(0, GRASS)])).toEqual([{ fill: HAZARD_COLOURS.lava, paths: both }]);
        expect(floorLayers(path, [floor(0)], water, [drawn(0, GRASS)])).toEqual([{ fill: HAZARD_COLOURS.water, paths: both }]);
    });

    it('draws a triangle on the nearest floor in height: ground 5 above it, not lava 25 below', () => {
        const layers = floorLayers(path, [floor(0, 0x01), floor(30)], [], [drawn(25, GRASS)]);
        /* lava in band 0, the ground in band 3, and the grass on the ground's band */
        expect(layers.map(l => l.fill)).toEqual([HAZARD_COLOURS.lava, shade(FALLBACK, 3), shade(GRASS, 3)]);
    });

    /* the castle's flat roof: a large drawn triangle whose centre lies where the floor beneath is
     * far higher (the central tower), or where there is none */
    it("draws a triangle whose centre has no floor at its height by a corner third's, in that floor's band", () => {
        const big: readonly [Vec3, Vec3, Vec3] = [
            [0, 0, 0],
            [0, 0, 900],
            [900, 0, 900],
        ];
        /* a floor 1500 up under its centre (300, 600), and the roof's own floor at its first corner only */
        const tower: Surface = { type: 0, kind: 'floor', corners: tri(1500, 200, 500) };
        const roof: Surface = { type: 0, kind: 'floor', corners: [[-100, 0, -100], [-100, 0, 400], [400, 0, 400]] };
        const layers = floorLayers(path, [roof, tower], [], [{ corners: big, colour: DIRT }]);
        expect(layers).toEqual([
            { fill: shade(FALLBACK, 0), paths: [path(roof.corners)] },
            { fill: shade(DIRT, 0), paths: [path(big)] },
            { fill: shade(FALLBACK, 3), paths: [path(tower.corners)] },
        ]);
    });

    it('finds the floor under a triangle at negative coordinates, across grid cells', () => {
        const below: Surface = { type: 0, kind: 'floor', corners: tri(0, -3000, 2600) };
        const t: VisualTriangle = { corners: tri(10, -2900, 200), colour: DIRT };
        expect(floorLayers(path, [below], [], [t]).map(l => l.fill)).toEqual([shade(FALLBACK, 0), shade(DIRT, 0)]);
    });

    it('shades each band by height, a hazard first in its band and the game colours last', () => {
        const floors = [0, 100, 200, 300, 400, 500].map(y => floor(y));
        floors[0] = floor(0, 0x01);
        const layers = floorLayers(path, [...floors, floor(510)], [], [drawn(510, DIRT)]);
        /* seven floors in six bands: band 0 holds the lava at 0 and the floor at 100; the dirt lies on the floor at 510 */
        expect(layers.map(l => l.fill)).toEqual([HAZARD_COLOURS.lava, ...[0, 1, 2, 3, 4, 5].map(band => shade(FALLBACK, band)), shade(DIRT, 5)]);
    });
});

describe('the palette', () => {
    it('merges the nearest colours, weighted by the area they cover, until it is small enough', () => {
        const { palette, of } = paletteOf(
            [
                { rgb: [0, 200, 0], weight: 3 },
                { rgb: [0, 204, 0], weight: 1 },
                { rgb: [200, 0, 0], weight: 1 },
            ],
            2,
        );
        expect(palette).toEqual([
            [0, 201, 0],
            [200, 0, 0],
        ]);
        expect([of([0, 204, 0]), of([200, 0, 0])]).toEqual([0, 1]);
        expect(() => of([1, 2, 3])).toThrow(/was not given/);
    });

    it('shades the lowest band darkest and the highest lightest', () => {
        expect([shade([100, 100, 100], 0), shade([100, 100, 100], 5), shade([250, 0, 0], 5)]).toEqual(['#3c3c3c', '#6e6e6e', '#ff0000']);
    });
});

describe('the height of a floor over a point', () => {
    it('is the plane at the point inside the triangle in plan, and none outside', () => {
        const slope: readonly [Vec3, Vec3, Vec3] = [
            [0, 0, 0],
            [0, 0, 100],
            [100, 100, 100],
        ];
        expect([heightOn(slope, 10, 50), heightOn(slope, 90, 10)]).toEqual([10, null]);
    });
});

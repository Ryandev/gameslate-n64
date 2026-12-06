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

    /*
     * The castle's flat roof: a large drawn triangle whose centre lies where the floor beneath is
     * far higher (the central tower), or where there is none, finds its floor by a corner third's
     * centre, tried in corner order after its own. The big triangle (0,0)-(0,900)-(900,900) has
     * its centre at (300, 600) and its corner thirds' at (150, 300), (150, 750) and (600, 750).
     */
    const BIG: readonly [Vec3, Vec3, Vec3] = [
        [0, 0, 0],
        [0, 0, 900],
        [900, 0, 900],
    ];
    /* a small floor triangle at height y with (x, z) inside it */
    const around = (x: number, z: number, y = 0): Surface => ({ type: 0, kind: 'floor', corners: [[x - 60, y, z - 120], [x - 60, y, z + 60], [x + 60, y, z + 60]] });
    it.each([
        ['under its first corner, the floor under its centre 1500 up', [around(150, 300), around(300, 600, 1500)], 0],
        ['under its second corner only', [around(150, 750)], 0],
        ['under its third corner only', [around(600, 750)], 0],
        /* the centre's floor ranks higher than the corner's, so the band says which was taken */
        ['under its centre and a corner: the centre', [around(150, 300, -10), around(300, 600, 10)], 3],
    ])('draws a large triangle by its floor %s', (_, floors, band) => {
        const fills = floorLayers(path, floors, [], [{ corners: BIG, colour: DIRT }]).map(l => l.fill);
        expect(fills).toContain(shade(DIRT, band));
        expect(fills.filter(f => f === shade(DIRT, 0) || f === shade(DIRT, 3))).toHaveLength(1);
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

    /* the castle tower's stone ledges over the red roof below them, both in the top band; one
     * floor, each colour drawn on it, the first listed first in the palette */
    const sliver: VisualTriangle = { corners: tri(38, 100, 10), colour: DIRT };
    it.each([
        ['the palette-first colour higher', [drawn(30, GRASS), drawn(-30, DIRT)], [DIRT, GRASS]],
        ['the palette-first colour lower', [drawn(-30, GRASS), drawn(30, DIRT)], [GRASS, DIRT]],
        /* dirt's mean height is 4 by pieces, about -30 by area: a sliver up high doesn't lift it over the grass at 0 */
        ['a colour mostly lower, with a sliver higher', [drawn(-30, DIRT), sliver, drawn(0, GRASS)], [DIRT, GRASS]],
    ])("draws a band's colours by their height weighted by area, the higher over the lower: %s", (_, look, order) => {
        expect(floorLayers(path, [floor(0)], [], look).map(l => l.fill)).toEqual([shade(FALLBACK, 0), ...order.map(c => shade(c, 0))]);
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

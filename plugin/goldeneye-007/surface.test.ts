import { describe, expect, it } from 'vitest';
import type { StanTile, Vec3 } from './stan.js';
import { shownOnFloors } from './surface.js';

const tile = (room: number, points: Vec3[]): StanTile => ({ room, points });
/* a 300 by 300 tile, level or sloping along x from one height to another */
const square = (room: number, x: number, z: number, y: number, to = y): StanTile =>
    tile(room, [
        [x, y, z],
        [x + 300, to, z],
        [x + 300, to, z + 300],
        [x, y, z + 300],
    ]);

const floors = (...own: StanTile[][]) => shownOnFloors(own.map(tiles => ({ tiles })));
const roomsOf = (tiles: readonly StanTile[] = []) => tiles.map(t => t.room).sort((a, b) => a - b);

describe('what a floor of the map shows', () => {
    it("HEIGHTS-02, HEIGHTS-03: its own ground and what's lower, with what lies over it an outline", () => {
        const [low, high] = floors([square(1, 0, 0, 0)], [square(2, 0, 0, 400)]);
        expect([roomsOf(low?.ground), roomsOf(low?.above)]).toEqual([[1], [2]]);
        expect([roomsOf(high?.ground), roomsOf(high?.above)]).toEqual([[1, 2], []]);
    });

    it('HEIGHTS-02: a room of another floor that lies over none of its own, however high', () => {
        const [low] = floors([square(1, 0, 0, 0)], [square(2, 3000, 0, 900)]);
        expect(roomsOf(low?.ground)).toEqual([1, 2]);
    });

    it('HEIGHTS-02: a road that runs on at its own height, over its own tunnel', () => {
        const [low] = floors(
            [square(1, 0, 0, 0), square(2, 300, 0, -400)],
            [square(3, 300, 0, 0), square(3, 600, 0, 0)],
        );
        expect(roomsOf(low?.ground)).toEqual([1, 2, 3, 3]);
        expect(low?.above).toEqual([]);
    });

    it('HEIGHTS-02, HEIGHTS-03: the foot of the stairs up, but not the landing over it', () => {
        const [low] = floors(
            [square(1, 0, 0, 0), square(2, 900, 0, 0)],
            [square(3, 300, 0, 0, 180), square(3, 600, 0, 180, 400), square(3, 900, 0, 400)],
        );
        expect(low?.ground.map(t => t.points[0]?.[0])).toEqual([0, 900, 300, 600]);
        expect(low?.above.map(t => t.points[0]?.[0])).toEqual([900]);
    });

    it('HEIGHTS-02: judges a climb from the highest ground it joins', () => {
        const ramp = tile(2, [
            [300, 0, 0],
            [600, 300, 0],
            [600, 300, 300],
            [500, 300, 400],
            [300, 0, 300],
        ]);
        const corner = tile(2, [
            [600, 300, 300],
            [600, 300, 400],
            [500, 300, 400],
        ]);
        /* the ramp joins the low ground and the ledge, and the corner only the ramp */
        const [low] = floors([square(1, 0, 0, 0), square(1, 600, 0, 300), square(1, 400, 200, -100)], [ramp, corner]);
        expect(low?.above).toEqual([]);
        const [without] = floors([square(1, 0, 0, 0), square(1, 400, 200, -100)], [ramp, corner]);
        expect(without?.above).toEqual([corner]);
    });

    it('HEIGHTS-03: hides no room for lying over a far-off drop', () => {
        const over = (drop: number) => roomsOf(floors([square(1, 0, 0, -drop), square(1, 5000, 0, 0)], [square(2, 0, 0, 0)])[0]?.ground);
        expect([8700, 2100, 1900].map(over)).toEqual([[1, 1, 2], [1, 1, 2], [1, 1]]);
    });

    it('HEIGHTS-02: takes ground a step below for the same floor', () => {
        const [low] = floors([square(1, 0, 0, 0)], [square(2, 0, 0, 190)]);
        expect(roomsOf(low?.ground)).toEqual([1, 2]);
    });

    it('HEIGHTS-02, HEIGHTS-03: three floors, each with the ones under it', () => {
        const shown = floors([square(1, 0, 0, 0)], [square(2, 0, 0, 400)], [square(3, 0, 0, 800)]);
        expect(shown.map(s => [roomsOf(s.ground), roomsOf(s.above)])).toEqual([
            [[1], [2, 3]],
            [[1, 2], [3]],
            [[1, 2, 3], []],
        ]);
    });
});

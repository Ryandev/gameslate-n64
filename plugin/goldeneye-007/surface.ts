/*
 * What a floor of a stage's map shows of the stage, as ground shaded by height or as the outline of
 * a floor above (GE-08, GE-09). A floor of the map holds rooms that don't lie over each other, not
 * rooms of one height: Dam's road runs on over its own tunnels, from one map floor to the next.
 */
import { cornersKey, fanOf, sidesOf } from '../shaded-ground.js';
import type { StanTile, Vec3 } from './stan.js';

/** What lies on this much higher than the ground beside it is a floor above, not a step or a slope. */
const CLIMB = 200;
/* ground further down than this is no floor to hide: Cradle's sea, the foot of Dam's wall */
const NO_FLOOR = 2000;
/* the grid the ground under a spot is looked up on, in world units */
const CELL = 500;

type Triangle = readonly [Vec3, Vec3, Vec3];

const heightsAt = (tile: StanTile) => tile.points.map(v => v[1]);
/* spread-ok: a stand tile has at most ten points */
const lowest = (tile: StanTile) => Math.min(...heightsAt(tile));

/* The height of a triangle at a spot inside it, seen from above, or null. */
function heightIn([a, b, c]: Triangle, x: number, z: number): number | null {
    const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (area === 0) return null;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area;
    const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area;
    return u < 0 || v < 0 || u + v > 1 ? null : u * a[1] + v * b[1] + (1 - u - v) * c[1];
}

/* Whether tiles have ground a floor or more below a spot, seen straight down. */
function groundBelow(tiles: readonly StanTile[]): (spot: Vec3) => boolean {
    const cells = new Map<string, Triangle[]>();
    const cell = (n: number) => Math.floor(n / CELL);
    for (const t of tiles.flatMap(tile => fanOf(tile.points))) {
        const [xs, zs] = [t.map(v => v[0]), t.map(v => v[2])];
        /* spread-ok: a triangle's three corners */
        for (let i = cell(Math.min(...xs)); i <= cell(Math.max(...xs)); i++)
            /* spread-ok: a triangle's three corners */
            for (let j = cell(Math.min(...zs)); j <= cell(Math.max(...zs)); j++) {
                const key = `${i},${j}`;
                const had = cells.get(key);
                if (had) had.push(t);
                else cells.set(key, [t]);
            }
    }
    return ([x, y, z]) =>
        (cells.get(`${cell(x)},${cell(z)}`) ?? []).some(t => {
            const drop = y - (heightIn(t, x, z) ?? y);
            return drop > CLIMB && drop < NO_FLOOR;
        });
}

const middleOf = ([a, b, c]: Triangle): Vec3 => [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];

/* What joins on to a floor's own tiles, side by side, without climbing off it. */
function joinedTo(own: readonly StanTile[], neighbours: (tile: StanTile) => readonly StanTile[]): Set<StanTile> {
    const joined = new Set<StanTile>(own);
    /* from the highest ground down, so a tile is judged by the highest it's reached from */
    for (const start of [...own].sort((a, b) => lowest(b) - lowest(a))) {
        const limit = lowest(start) + CLIMB;
        const next = [start];
        for (let tile = next.pop(); tile; tile = next.pop())
            for (const n of neighbours(tile))
                if (!joined.has(n) && lowest(n) <= limit) {
                    joined.add(n);
                    next.push(n);
                }
    }
    return joined;
}

function neighboursOf(tiles: readonly StanTile[]): (tile: StanTile) => StanTile[] {
    const bySide = new Map<string, StanTile[]>();
    for (const tile of tiles)
        for (const side of sidesOf(tile.points)) {
            const key = cornersKey(side);
            bySide.set(key, [...(bySide.get(key) ?? []), tile]);
        }
    return tile => sidesOf(tile.points).flatMap(side => bySide.get(cornersKey(side)) ?? []);
}

export interface Shown {
    /** the ground shaded by its height */
    ground: StanTile[];
    /** what lies over the floor's own ground, a floor or more up */
    above: StanTile[];
}

/**
 * Per floor (its own tiles, as `floorsOf` gives them): the ground it shows, which is its own, what
 * joins on to it without climbing, and every room that lies nowhere over it; and what lies above.
 */
export function shownOnFloors(floors: ReadonlyArray<{ tiles: readonly StanTile[] }>): Shown[] {
    const all = floors.flatMap(f => f.tiles);
    const neighbours = neighboursOf(all);
    return floors.map(({ tiles: own }) => {
        const joined = joinedTo(own, neighbours);
        const isOver = groundBelow(own);
        const over = new Set(all.filter(t => !joined.has(t) && fanOf(t.points).some(tri => isOver(middleOf(tri)))).map(t => t.room));
        const isAbove = (t: StanTile) => !joined.has(t) && over.has(t.room);
        return { ground: all.filter(t => !isAbove(t)), above: all.filter(isAbove) };
    });
}

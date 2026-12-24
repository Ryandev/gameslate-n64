import type { FloorplanDrawingOutput, LocalManifest, MapLandmark, MapLayer } from '@gameslate/sdk';
import { CELL_WORLD_UNITS, cellWordAt, GRID_CELLS, heightAt, TERRAIN_OBJECT_BIT, type LevelGround } from './terrain.js';
import { padWithCorners, type Vec3 } from '../topdown.js';

/*
 * A level seen from above, as the game's own level map draws it (func_80095F08_A4EB8 in
 * bodyharvest-decomp, read for what it shows): one square per height-map cell, x to the right and
 * z downward (the map fills its texture row by row with z rising, and places markers at
 * (x, 255 - z) in a frame whose y runs up). A corner below the water table is water, a terrain
 * object (a road, a wall, a path) is grey, and the rest is land, shaded here by height band.
 *
 * Heading: the game moves a vehicle along (cos θ, sin θ) in x/z for its direction θ (a 16-bit
 * angle; the velocity update in 108BF0.c), so on this drawing θ = 0 points right and θ = 90°
 * down: the arrow (up at 0°) turns clockwise by θ + 90°.
 */

export const HEADING_SIGN = 1;
export const HEADING_OFFSET_DEG = 90;
const HYSTERESIS_MS = 500;
/** drawing units along a cell */
export const CELL_DRAW_UNITS = 4;
export const DRAWING_SIZE = GRID_CELLS * CELL_DRAW_UNITS;
/* height steps a land band spans */
const BAND_STEPS = 8;

const COLOURS = {
    water: '#2f6fbf',
    terrainObject: '#8c8c8c',
};
/* the lowest band is drawn under every land cell (the core paints no backdrop, MAP-08); each band above it starts BAND_STEPS higher */
const LOWEST_LAND = '#3d6b35';
const HIGHER_LAND = ['#4b7d3a', '#5b8f3f', '#6f9c45', '#87a64e', '#9c9f5c', '#a99470', '#b8ab98'];

export type BhLocation = LocalManifest['locations'][string];

/** The layer's affine: world x/z to drawing x/y (a cell's square is from its corner to the next). */
export function affine(): MapLayer['affine'] {
    const scale = CELL_DRAW_UNITS / CELL_WORLD_UNITS;
    const origin = (GRID_CELLS / 2) * CELL_DRAW_UNITS;
    return [scale, 0, origin, 0, scale, origin];
}

/** Where an affine (sa, sb, tx, sc, sd, ty) puts a world point (x, z) on the drawing. */
export function project(a: readonly number[], x: number, z: number): [number, number] {
    const [sa, sb, tx, sc, sd, ty] = a;
    if (a.length !== 6 || sa === undefined || sb === undefined || tx === undefined || sc === undefined || sd === undefined || ty === undefined)
        throw new Error(`Body Harvest: an affine has 6 terms, not ${a.length}`);
    return [sa * x + sb * z + tx, sc * x + sd * z + ty];
}

/** The cells a predicate picks, as one path of row runs (one path, so no seams between rows). */
export function cellsPath(pick: (column: number, row: number) => boolean): string {
    /* pieces joined once: QuickJS copies the whole string on every += */
    const runs: string[] = [];
    for (let row = 0; row < GRID_CELLS; row++) {
        let column = 0;
        while (column < GRID_CELLS) {
            if (!pick(column, row)) {
                column++;
                continue;
            }
            const start = column;
            while (column < GRID_CELLS && pick(column, row)) column++;
            const u0 = start * CELL_DRAW_UNITS;
            const u1 = column * CELL_DRAW_UNITS;
            const v0 = row * CELL_DRAW_UNITS;
            runs.push(`M${u0} ${v0}H${u1}V${v0 + CELL_DRAW_UNITS}H${u0}Z`);
        }
    }
    return runs.join('');
}

export type CellKind = 'water' | 'terrain-object' | 'land';

/** What the game's map draws a cell as: water first, then terrain objects, then land. */
export function cellKind(ground: LevelGround, column: number, row: number): CellKind {
    if (heightAt(ground, column, row) < ground.waterHeight) return 'water';
    return cellWordAt(ground, column, row) & TERRAIN_OBJECT_BIT ? 'terrain-object' : 'land';
}

/** A level's drawing: land bands (each over the ones below it), then water and terrain objects. */
export function groundDrawing(ground: LevelGround): FloorplanDrawingOutput {
    const lowest = { fill: LOWEST_LAND, paths: [cellsPath((c, r) => cellKind(ground, c, r) !== 'water')] };
    const bands = HIGHER_LAND.map((fill, i) => ({
        fill,
        paths: [cellsPath((c, r) => cellKind(ground, c, r) !== 'water' && heightAt(ground, c, r) >= (i + 1) * BAND_STEPS)],
    }));
    return {
        width: DRAWING_SIZE,
        height: DRAWING_SIZE,
        /* sdk 0.4.2 requires a backdrop; a 0.4.3 core ignores it, so the lowest band is drawn too */
        background: LOWEST_LAND,
        layers: [
            lowest,
            ...bands,
            { fill: COLOURS.water, paths: [cellsPath((c, r) => cellKind(ground, c, r) === 'water')] },
            { fill: COLOURS.terrainObject, paths: [cellsPath((c, r) => cellKind(ground, c, r) === 'terrain-object')] },
        ].filter(layer => (layer.paths[0] ?? '').length > 0),
    };
}

/* the grid's corners in world units, as calibration pins */
const CORNERS: Vec3[] = [
    [-(GRID_CELLS / 2) * CELL_WORLD_UNITS, 0, -(GRID_CELLS / 2) * CELL_WORLD_UNITS],
    [(GRID_CELLS / 2) * CELL_WORLD_UNITS, 0, -(GRID_CELLS / 2) * CELL_WORLD_UNITS],
    [-(GRID_CELLS / 2) * CELL_WORLD_UNITS, 0, (GRID_CELLS / 2) * CELL_WORLD_UNITS],
];

/** A level's drawing and its location: one layer, the whole height map, with its pins (corners if fewer than three). */
export function levelToLocation(ground: LevelGround, opts: { id: string; name: string; pins: MapLandmark[] }): { drawing: FloorplanDrawingOutput; location: BhLocation } {
    return {
        drawing: groundDrawing(ground),
        location: {
            name: opts.name,
            map: {
                viewBox: [DRAWING_SIZE, DRAWING_SIZE],
                hysteresisMs: HYSTERESIS_MS,
                layers: [
                    {
                        id: opts.id,
                        name: opts.name,
                        priority: 1,
                        rooms: [],
                        svg: `maps/${opts.id}.svg`,
                        affine: affine(),
                        headingOffsetDeg: HEADING_OFFSET_DEG,
                        headingSign: HEADING_SIGN,
                        landmarks: padWithCorners(opts.pins, CORNERS, i => `${opts.id}.corner-${i}`),
                    },
                ],
            },
        },
    };
}

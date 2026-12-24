import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { COLLISION_STEP, type GridCell, type Hm64Grid } from './grid.js';

/*
 * A Harvest Moon 64 map's floorplan: world x runs right (East, +X) and z runs down (South, +Z),
 * matching map.c's convertWorldToTileCoordinates:
 *   tileX = (x + originX) / tileSizeX,  tileZ = (z + originZ) / tileSizeZ
 *
 * Each non-empty tile is shaded by its terrain band (water/barrier, low ground, terrace, high
 * structure/cliff), and tile edges with a >= 24-unit step (entity.c:1755's collision bound) or
 * bordering void are stroked as crisp walls.
 */

const VIEW = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 300;
/*
 * directionsToYValues (graphic.c:672) defines world compass directions CW from South (+Z):
 * hm64State converts direction d to ((d + 4) % 8) * 45 degrees CW from North (-Z, up on this map).
 */
const HEADING_SIGN = 1;
const HEADING_OFFSET_DEG = 0;
const MIN_LANDMARKS = 3;
const WALL_WIDTH = 2.5;

const COLOURS = {
    background: '#101418',
    barrier: '#162636',
    ground: '#222b28',
    terrace: '#2d3833',
    structure: '#3c464e',
    walls: '#cfd8e2',
};

export type Hm64Location = LocalManifest['locations'][string];

interface Fit {
    scale: number;
    dx: number;
    dz: number;
}

function fitGrid(grid: Hm64Grid): Fit {
    let minGx = grid.width;
    let maxGx = -1;
    let minGz = grid.height;
    let maxGz = -1;
    for (let gz = 0; gz < grid.height; gz++) {
        for (let gx = 0; gx < grid.width; gx++) {
            if (!grid.cells[gz * grid.width + gx]) continue;
            if (gx < minGx) minGx = gx;
            if (gx + 1 > maxGx) maxGx = gx + 1;
            if (gz < minGz) minGz = gz;
            if (gz + 1 > maxGz) maxGz = gz + 1;
        }
    }
    if (maxGx < 0) throw new Error('map grid has no non-empty tiles');
    const minX = minGx * grid.tileSizeX - grid.originX;
    const maxX = maxGx * grid.tileSizeX - grid.originX;
    const minZ = minGz * grid.tileSizeZ - grid.originZ;
    const maxZ = maxGz * grid.tileSizeZ - grid.originZ;
    const scale = (VIEW - 2 * PADDING) / Math.max(1, maxX - minX, maxZ - minZ);
    return {
        scale,
        dx: VIEW / 2 - scale * ((minX + maxX) / 2),
        dz: VIEW / 2 - scale * ((minZ + maxZ) / 2),
    };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

type Band = 'barrier' | 'ground' | 'terrace' | 'structure';

/* Modal non-barrier height on the map (e.g. 96 on Farm/Ranch/Village where riverbeds sit at 0; 0 indoors). */
function baselineHeight(grid: Hm64Grid): number {
    const counts = new Map<number, number>();
    let bestH = 0;
    let bestN = 0;
    for (const cell of grid.cells) {
        if (!cell || cell.barrier) continue;
        const n = (counts.get(cell.height) ?? 0) + 1;
        counts.set(cell.height, n);
        if (n > bestN || (n === bestN && cell.height < bestH)) {
            bestN = n;
            bestH = cell.height;
        }
    }
    return bestH;
}

function bandOf(cell: GridCell, groundBase: number): Band {
    if (cell.barrier) return 'barrier';
    const rel = cell.height - groundBase;
    if (rel < COLLISION_STEP) return 'ground';
    if (rel < 64) return 'terrace';
    return 'structure';
}

function bandPaths(grid: Hm64Grid, f: Fit, target: Band, groundBase: number): string[] {
    const sx = (gx: number) => fmt((gx * grid.tileSizeX - grid.originX) * f.scale + f.dx);
    const sz = (gz: number) => fmt((gz * grid.tileSizeZ - grid.originZ) * f.scale + f.dz);
    const paths: string[] = [];
    for (let gz = 0; gz < grid.height; gz++) {
        let gx = 0;
        while (gx < grid.width) {
            const cell = grid.cells[gz * grid.width + gx];
            if (!cell || bandOf(cell, groundBase) !== target) {
                gx++;
                continue;
            }
            let end = gx + 1;
            while (end < grid.width) {
                const next = grid.cells[gz * grid.width + end];
                if (!next || bandOf(next, groundBase) !== target) break;
                end++;
            }
            const x0 = sx(gx);
            paths.push(`M${x0} ${sz(gz)}H${sx(end)}V${sz(gz + 1)}H${x0}Z`);
            gx = end;
        }
    }
    return paths;
}

function isStepEdge(a: GridCell | null | undefined, b: GridCell | null | undefined): boolean {
    if (!a && !b) return false;
    if (!a || !b) return true;
    if (a.barrier !== b.barrier) return true;
    return Math.abs(a.height - b.height) >= COLLISION_STEP;
}

function wallPaths(grid: Hm64Grid, f: Fit): string[] {
    const cellAt = (gx: number, gz: number): GridCell | null =>
        gx < 0 || gz < 0 || gx >= grid.width || gz >= grid.height ? null : (grid.cells[gz * grid.width + gx] ?? null);
    const sx = (gx: number) => fmt((gx * grid.tileSizeX - grid.originX) * f.scale + f.dx);
    const sz = (gz: number) => fmt((gz * grid.tileSizeZ - grid.originZ) * f.scale + f.dz);
    const paths: string[] = [];
    /* horizontal step edges along row boundary gz */
    for (let gz = 0; gz <= grid.height; gz++) {
        let gx = 0;
        while (gx < grid.width) {
            if (!isStepEdge(cellAt(gx, gz - 1), cellAt(gx, gz))) {
                gx++;
                continue;
            }
            let end = gx + 1;
            while (end < grid.width && isStepEdge(cellAt(end, gz - 1), cellAt(end, gz))) end++;
            paths.push(`M${sx(gx)} ${sz(gz)}H${sx(end)}`);
            gx = end;
        }
    }
    /* vertical step edges along column boundary gx */
    for (let gx = 0; gx <= grid.width; gx++) {
        let gz = 0;
        while (gz < grid.height) {
            if (!isStepEdge(cellAt(gx - 1, gz), cellAt(gx, gz))) {
                gz++;
                continue;
            }
            let end = gz + 1;
            while (end < grid.height && isStepEdge(cellAt(gx - 1, end), cellAt(gx, end))) end++;
            paths.push(`M${sx(gx)} ${sz(gz)}V${sz(end)}`);
            gz = end;
        }
    }
    return paths;
}

function drawingOf(grid: Hm64Grid, f: Fit): FloorplanDrawingOutput {
    const groundBase = baselineHeight(grid);
    const bands: ReadonlyArray<[Band, string]> = [
        ['barrier', COLOURS.barrier],
        ['ground', COLOURS.ground],
        ['terrace', COLOURS.terrace],
        ['structure', COLOURS.structure],
    ];
    const fillLayers: FloorplanLayer[] = bands.flatMap(([band, fill]) => {
        const paths = bandPaths(grid, f, band, groundBase);
        return paths.length > 0 ? [{ fill, paths }] : [];
    });
    return {
        width: VIEW,
        height: VIEW,
        background: COLOURS.background,
        layers: [
            ...fillLayers,
            {
                stroke: COLOURS.walls,
                strokeWidth: WALL_WIDTH,
                lineCap: 'round',
                paths: wallPaths(grid, f),
            },
        ],
    };
}

function padded(f: Fit, pins: MapLandmark[]): MapLandmark[] {
    const world = (u: number, v: number): [number, number, number] => [(u - f.dx) / f.scale, 0, (v - f.dz) / f.scale];
    const corners = [world(0, 0), world(VIEW, 0), world(0, VIEW)];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map((w, i) => ({
            id: `corner-${i}`,
            label: 'Map corner',
            world: w,
            kind: 'calibration' as const,
        })),
    ];
}

/** Builds a Harvest Moon 64 location's floorplan and metadata from its parsed tile grid. */
export function gridToLocation(
    opts: { id: string; name: string },
    grid: Hm64Grid,
): { drawing: FloorplanDrawingOutput; location: Hm64Location } {
    const fit = fitGrid(grid);
    const pins: MapLandmark[] = grid.pins.map(p => ({
        id: p.id,
        label: p.label,
        world: [p.x, 0, p.z],
        kind: p.kind,
    }));
    return {
        drawing: drawingOf(grid, fit),
        location: {
            name: opts.name,
            map: {
                viewBox: [VIEW, VIEW],
                hysteresisMs: HYSTERESIS_MS,
                layers: [
                    {
                        id: opts.id,
                        name: opts.name,
                        priority: 1,
                        rooms: [],
                        svg: `maps/${opts.id}.svg`,
                        affine: [fit.scale, 0, fit.dx, 0, fit.scale, fit.dz],
                        headingOffsetDeg: HEADING_OFFSET_DEG,
                        headingSign: HEADING_SIGN,
                        landmarks: padded(fit, pins),
                    },
                ],
            },
        },
    };
}

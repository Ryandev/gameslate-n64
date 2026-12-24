import { extent, type FloorplanDrawingOutput, type FloorplanLayer, type LocalManifest, type MapLandmark } from '@gameslate/sdk';
import type { Triangle } from './dlist.js';
import { padWithCorners, type Vec3 } from '../topdown.js';

/*
 * A stage seen from above, one layer a map id (the reader's roomId): each map's floors (the
 * triangles facing up as the game winds them), x to the right and z downward, in bands by height
 * with higher floors drawn over lower ones. Walls and ceilings are left out. Each map is fitted
 * into the same square, so a stage's maps share the location's viewBox.
 *
 * Heading: the reader sends the game's yaw θ in degrees, and he faces (cos θ, −sin θ) in x and z
 * (addresses.ts `PLAYER_MODEL.yaw`), which is (cos θ, −sin θ) on this drawing. The web turns its
 * arrow (up at 0°) clockwise by sign × heading + offset, so 90 − θ.
 */

export const HEADING_SIGN = -1;
export const HEADING_OFFSET_DEG = 90;
export const VIEW = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 500;
/* a floor faces up at least this much (the y of its unit normal); steeper is a wall */
export const FLOOR_MIN_NORMAL_Y = 0.1;
const BANDS = ['#2c2a33', '#38343f', '#46404c', '#554d59', '#655b67', '#776a74', '#8a7a81', '#9e8b8e'];
const BACKGROUND = '#121016';

export type CvlodLocation = LocalManifest['locations'][string];

/** One map of a stage: its id (the roomId), every triangle it draws and its pins (pins.ts). */
export interface StageMap {
    map: number;
    triangles: readonly Triangle[];
    pins: readonly MapLandmark[];
}

/** The y of a triangle's unit normal, wound as the game winds its floors. */
export function normalY([a, b, c]: Triangle): number {
    const [ux, uy, uz]: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz]: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    return length === 0 ? 0 : ny / length;
}

/** The triangles drawn as floor. */
export const floorsOf = (triangles: readonly Triangle[]): Triangle[] => triangles.filter(t => normalY(t) >= FLOOR_MIN_NORMAL_Y);

const meanY = (t: Triangle) => (t[0][1] + t[1][1] + t[2][1]) / 3;

/** The band a floor's height falls in, from the map's lowest floor to its highest. */
export function bandOf(y: number, lowest: number, highest: number): number {
    if (highest <= lowest) return 0;
    return Math.min(BANDS.length - 1, Math.floor(((y - lowest) / (highest - lowest)) * BANDS.length));
}

/** World x/z to drawing u/v: [a, b, c, d, e, f] as u = a·x + b·z + c, v = d·x + e·z + f. */
export type Affine = [number, number, number, number, number, number];

/** The affine that fits these floors, centred, into the square. */
export function fitFloors(floors: readonly Triangle[]): Affine {
    const points = floors.flat();
    const x = extent(
        points.map(p => p[0]),
        'x values to fit the map on',
    );
    const z = extent(
        points.map(p => p[2]),
        'z values to fit the map on',
    );
    const scale = (VIEW - 2 * PADDING) / Math.max(1, x.max - x.min, z.max - z.min);
    const left = (VIEW - (x.max - x.min) * scale) / 2;
    const top = (VIEW - (z.max - z.min) * scale) / 2;
    return [scale, 0, left - scale * x.min, 0, scale, top - scale * z.min];
}

export const project = (a: Affine, x: number, z: number): [number, number] => [a[0] * x + a[1] * z + a[2], a[3] * x + a[4] * z + a[5]];

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

function floorLayers(floors: readonly Triangle[], a: Affine): FloorplanLayer[] {
    const { min: lowest, max: highest } = extent(floors.map(meanY), 'floor heights');
    const bands: string[][] = BANDS.map(() => []);
    for (const t of floors) bands[bandOf(meanY(t), lowest, highest)]?.push(`M${t.map(v => project(a, v[0], v[2]).map(fmt).join(' ')).join('L')}Z`);
    return BANDS.flatMap((fill, i): FloorplanLayer[] => {
        const paths = bands[i] ?? [];
        return paths.length ? [{ fill, fillRule: 'nonzero', paths: [paths.join('')] }] : [];
    });
}

const mapHex = (map: number) => `0x${map.toString(16).padStart(2, '0')}`;

/** A layer's id: the stage's id and the map's. */
export const layerId = (stage: string, map: number) => `${stage}-map-${map.toString(16).padStart(2, '0')}`;

/** A stage's drawings, one a map, and its location with a layer a map. */
export function stageToLocation(
    maps: readonly StageMap[],
    opts: { id: string; name: string },
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: CvlodLocation } {
    if (maps.length === 0) throw new Error(`${opts.name}: no maps`);
    const fitted = maps.map(m => {
        const floors = floorsOf(m.triangles);
        if (floors.length === 0) throw new Error(`${opts.name}: map ${mapHex(m.map)} draws no floor`);
        return { ...m, floors, affine: fitFloors(floors) };
    });
    return {
        drawings: fitted.map(m => ({
            id: layerId(opts.id, m.map),
            drawing: { width: VIEW, height: VIEW, background: BACKGROUND, layers: floorLayers(m.floors, m.affine) },
        })),
        location: {
            name: opts.name,
            map: {
                viewBox: [VIEW, VIEW],
                hysteresisMs: HYSTERESIS_MS,
                layers: fitted.map((m, i) => {
                    const toWorld = (u: number, v: number): Vec3 => [(u - m.affine[2]) / m.affine[0], 0, (v - m.affine[5]) / m.affine[4]];
                    const corners = [toWorld(PADDING, PADDING), toWorld(VIEW - PADDING, PADDING), toWorld(PADDING, VIEW - PADDING)];
                    const id = layerId(opts.id, m.map);
                    return {
                        id,
                        name: maps.length === 1 ? opts.name : `${opts.name} (map ${mapHex(m.map)})`,
                        priority: i + 1,
                        rooms: [m.map],
                        svg: `maps/${id}.svg`,
                        affine: m.affine,
                        headingOffsetDeg: HEADING_OFFSET_DEG,
                        headingSign: HEADING_SIGN,
                        landmarks: padWithCorners([...m.pins], corners, k => `${id}.corner-${k}`),
                    };
                }),
            },
        },
    };
}

import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { goneBit, goneSet, type YsCourseSpec } from './courses.js';
import type { YsRoom, YsTileKind } from './level.js';
import type { Vec3 } from '../topdown.js';

/*
 * Vector side-scrolling room floorplans for Yoshi's Story (`NYSE.0`):
 * - World coordinates have +X right and +Y down (`0..widthPx`, `0..heightPx`), mapped directly to
 *   `(world.x = x, world.z = y)` so Yoshi, enemies, and landmarks project without Y-inversion.
 * - Contiguous horizontal runs of 16x16 tiles are merged per row into compact rectangles, topped
 *   with a bright walkable grass/ledge cap along exposed top surfaces and backed by a warm slate
 *   storybook mat (`#1b2938`) so stages never render over a black void.
 */

const VIEW_W = 1600;
const VIEW_H = 720;
const PAD_PX = 36;
const TILE_PX = 16;
const GRID_WORLD_STEP = 256; // 1 super-block (16 tiles)
const HYSTERESIS_MS = 250;
const MIN_LANDMARKS = 3;
const MAX_ASPECT_BOOST = 1.75;

export const COLOURS = {
    background: '#0f1722',
    stageMat: '#1b2938',
    stageGrid: '#233548',
    stageBorder: '#354e68',
    waterFill: '#1e3a5f',
    waterCap: '#38bdf8',
    solidFill: '#334a63',
    slopeFill: '#3f5b78',
    topCap: '#86efac',
    platform: '#facc15',
    warpMarker: '#c084fc',
    melonMarker: '#fde047',
};

export type YsLocation = LocalManifest['locations'][string];

interface RoomFit {
    scaleX: number;
    scaleY: number;
    dx: number;
    dy: number;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const rectPath = (x0: number, y0: number, x1: number, y1: number): string =>
    `M${fmt(x0)} ${fmt(y0)}H${fmt(x1)}V${fmt(y1)}H${fmt(x0)}Z`;

function discPath(cx: number, cy: number, r: number): string {
    const pts: string[] = [];
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 2 * Math.PI;
        pts.push(`${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`);
    }
    return `M${pts.join('L')}Z`;
}

function fitRoom(room: YsRoom): RoomFit {
    const availW = VIEW_W - PAD_PX * 2;
    const availH = VIEW_H - PAD_PX * 2;
    const baseScale = Math.min(availW / room.widthPx, availH / room.heightPx);
    /* Wide 14:1 horizontal ribbons get a gentle vertical stretch so platforms stay legible at 1x zoom */
    const maxScaleY = availH / room.heightPx;
    const scaleX = baseScale;
    const scaleY = room.widthPx / room.heightPx > 5 ? Math.min(maxScaleY, baseScale * MAX_ASPECT_BOOST) : baseScale;
    const drawW = room.widthPx * scaleX;
    const drawH = room.heightPx * scaleY;
    return {
        scaleX,
        scaleY,
        dx: (VIEW_W - drawW) / 2,
        dy: (VIEW_H - drawH) / 2,
    };
}

function mergedRowRuns(
    room: YsRoom,
    fit: RoomFit,
    match: (kind: YsTileKind) => boolean,
    heightFactor = 1,
): string[] {
    const paths: string[] = [];
    for (let ty = 0; ty < room.tilesY; ty++) {
        let tx = 0;
        while (tx < room.tilesX) {
            const k = room.tiles[ty * room.tilesX + tx] ?? 'empty';
            if (!match(k)) {
                tx++;
                continue;
            }
            const startTx = tx;
            while (tx < room.tilesX && match(room.tiles[ty * room.tilesX + tx] ?? 'empty')) tx++;
            const x0 = fit.dx + startTx * TILE_PX * fit.scaleX;
            const x1 = fit.dx + tx * TILE_PX * fit.scaleX;
            const y0 = fit.dy + ty * TILE_PX * fit.scaleY;
            const y1 = fit.dy + (ty + heightFactor) * TILE_PX * fit.scaleY;
            paths.push(rectPath(x0, y0, x1, Math.max(y0 + 2, y1)));
        }
    }
    return paths;
}

function exposedSurfaceCaps(
    room: YsRoom,
    fit: RoomFit,
    isSurface: (kind: YsTileKind) => boolean,
): string[] {
    const caps: string[] = [];
    const isOpenAbove = (tx: number, ty: number): boolean => {
        if (ty === 0) return true;
        const above = room.tiles[(ty - 1) * room.tilesX + tx] ?? 'empty';
        return above === 'empty' || above === 'platform';
    };
    for (let ty = 0; ty < room.tilesY; ty++) {
        let tx = 0;
        while (tx < room.tilesX) {
            const k = room.tiles[ty * room.tilesX + tx] ?? 'empty';
            if (!isSurface(k) || !isOpenAbove(tx, ty)) {
                tx++;
                continue;
            }
            const startTx = tx;
            while (
                tx < room.tilesX &&
                isSurface(room.tiles[ty * room.tilesX + tx] ?? 'empty') &&
                isOpenAbove(tx, ty)
            ) {
                tx++;
            }
            const x0 = fit.dx + startTx * TILE_PX * fit.scaleX;
            const x1 = fit.dx + tx * TILE_PX * fit.scaleX;
            const y = fit.dy + ty * TILE_PX * fit.scaleY;
            caps.push(`M${fmt(x0)} ${fmt(y)}H${fmt(x1)}`);
        }
    }
    return caps;
}

/** Builds a single area room's `FloorplanDrawingOutput`. */
export function roomToDrawing(room: YsRoom, fit: RoomFit): FloorplanDrawingOutput {
    const left = fit.dx;
    const top = fit.dy;
    const right = fit.dx + room.widthPx * fit.scaleX;
    const bottom = fit.dy + room.heightPx * fit.scaleY;
    const matRect = rectPath(left, top, right, bottom);

    const gridPaths: string[] = [];
    for (let wx = GRID_WORLD_STEP; wx < room.widthPx; wx += GRID_WORLD_STEP) {
        const u = fit.dx + wx * fit.scaleX;
        gridPaths.push(`M${fmt(u)} ${fmt(top)}V${fmt(bottom)}`);
    }
    for (let wy = GRID_WORLD_STEP; wy < room.heightPx; wy += GRID_WORLD_STEP) {
        const v = fit.dy + wy * fit.scaleY;
        gridPaths.push(`M${fmt(left)} ${fmt(v)}H${fmt(right)}`);
    }

    const waterRects = mergedRowRuns(room, fit, k => k === 'water');
    const waterCaps = exposedSurfaceCaps(room, fit, k => k === 'water');
    const solidRects = mergedRowRuns(room, fit, k => k === 'solid');
    const slopeRects = mergedRowRuns(room, fit, k => k === 'slope');
    const platformRects = mergedRowRuns(room, fit, k => k === 'platform', 0.4);
    const groundCaps = exposedSurfaceCaps(room, fit, k => k === 'solid' || k === 'slope');

    const warpGlyphs: string[] = [];
    const melonGlyphs: string[] = [];
    for (const f of room.features) {
        const cx = fit.dx + f.x * fit.scaleX;
        const cy = fit.dy + f.y * fit.scaleY;
        if (cx < left || cx > right || cy < top || cy > bottom) continue;
        if (f.kind === 'warp-vase' || f.kind === 'warp-pipe' || f.kind === 'door' || f.kind === 'miss-warp') {
            warpGlyphs.push(discPath(cx, cy, 4));
        } else if (f.kind === 'melon' || f.kind === 'held-melon') {
            melonGlyphs.push(discPath(cx, cy, 2.8));
        }
    }

    const layers: FloorplanLayer[] = [{ fill: COLOURS.stageMat, paths: [matRect] }];
    if (gridPaths.length > 0) layers.push({ stroke: COLOURS.stageGrid, strokeWidth: 1, paths: gridPaths });
    if (waterRects.length > 0) layers.push({ fill: COLOURS.waterFill, paths: waterRects });
    if (waterCaps.length > 0) layers.push({ stroke: COLOURS.waterCap, strokeWidth: 2, paths: waterCaps });
    if (solidRects.length > 0) layers.push({ fill: COLOURS.solidFill, paths: solidRects });
    if (slopeRects.length > 0) layers.push({ fill: COLOURS.slopeFill, paths: slopeRects });
    if (groundCaps.length > 0) layers.push({ stroke: COLOURS.topCap, strokeWidth: 2.2, lineCap: 'round', paths: groundCaps });
    if (platformRects.length > 0) layers.push({ fill: COLOURS.platform, paths: platformRects });
    if (melonGlyphs.length > 0) layers.push({ fill: COLOURS.melonMarker, paths: melonGlyphs });
    if (warpGlyphs.length > 0) layers.push({ stroke: COLOURS.warpMarker, strokeWidth: 2, paths: warpGlyphs });
    layers.push({ stroke: COLOURS.stageBorder, strokeWidth: 2, paths: [matRect] });

    return {
        width: VIEW_W,
        height: VIEW_H,
        background: COLOURS.background,
        layers,
    };
}

/* a feature kind with no pin: the switch below fails to compile until the new kind gets a case */
function unpinned(feature: never): never {
    throw new Error(`no pin for a placed feature: ${JSON.stringify(feature)}`);
}

function roomLandmarks(room: YsRoom, roomOrder: number): MapLandmark[] {
    const pins: MapLandmark[] = [
        {
            id: 'start',
            label: roomOrder === 0 ? 'Stage Start' : `Area ${roomOrder + 1} Entry`,
            world: [Math.round(room.spawnX), 0, Math.round(room.spawnY)],
            kind: 'entry',
            spoilerFree: true,
        },
    ];

    let melonIdx = 0;
    let heldIdx = 0;
    let heartIdx = 0;
    let warpIdx = 0;
    for (const f of room.features) {
        const world: Vec3 = [Math.round(f.x), 0, Math.round(f.y)];
        switch (f.kind) {
            case 'start':
                break;
            case 'miss-warp':
                pins.push({ id: `misswarp-${warpIdx++}`, label: f.label, world, kind: 'poi', spoilerFree: true });
                break;
            case 'warp-vase':
            case 'warp-pipe':
            case 'door':
            case 'exit':
                pins.push({ id: `warp-${warpIdx++}`, label: f.label, world, kind: 'exit', spoilerFree: true });
                break;
            case 'special-heart':
            case 'heart-fruit':
                pins.push({ id: `heart-${heartIdx++}`, label: f.label, world, kind: 'poi', spoilerFree: false });
                break;
            case 'melon':
                melonIdx++;
                pins.push({
                    id: `melon-${melonIdx}`,
                    label: `Melon ${melonIdx}`,
                    world,
                    kind: 'poi',
                    spoilerFree: false,
                    collectedBy: { bit: { set: goneSet(room.areaId), ...goneBit(f.entryIndex) } },
                });
                break;
            case 'held-melon':
                heldIdx++;
                pins.push({
                    id: `held-melon-${heldIdx}`,
                    label: f.label,
                    world,
                    kind: 'poi',
                    spoilerFree: false,
                    /* nothing in RAM says this one was eaten, so its pin claims no collected state */
                    ...(f.record === 'entry'
                        ? { collectedBy: { bit: { set: goneSet(room.areaId), ...goneBit(f.entryIndex) } } }
                        : {}),
                });
                break;
            default:
                return unpinned(f);
        }
    }

    const corners: Vec3[] = [
        [0, 0, 0],
        [room.widthPx, 0, 0],
        [0, 0, room.heightPx],
    ];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map((world, i) => ({
            id: `cal-${i}`,
            label: 'Map corner',
            world,
            kind: 'calibration' as const,
            spoilerFree: true,
        })),
    ];
}

/** Converts a Yoshi's Story course's area rooms into `FloorplanDrawingOutput`s and its `LocalManifest` location. */
export function courseToLocation(
    spec: YsCourseSpec,
    rooms: readonly YsRoom[],
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: YsLocation } {
    if (rooms.length === 0) throw new Error(`${spec.id}: no rooms`);
    const layerId = (idx: number) => (rooms.length === 1 ? spec.id : `${spec.id}-area-${idx + 1}`);
    const fitted = rooms.map((room, idx) => ({ room, idx, fit: fitRoom(room) }));

    return {
        drawings: fitted.map(({ room, idx, fit }) => ({
            id: layerId(idx),
            drawing: roomToDrawing(room, fit),
        })),
        location: {
            name: spec.name,
            act: spec.pageTitle,
            map: {
                viewBox: [VIEW_W, VIEW_H],
                hysteresisMs: HYSTERESIS_MS,
                layers: fitted.map(({ room, idx, fit }) => ({
                    id: layerId(idx),
                    name: rooms.length === 1 ? spec.name : `Area ${idx + 1}`,
                    priority: idx + 1,
                    rooms: [room.areaId],
                    svg: `maps/${layerId(idx)}.svg`,
                    affine: [fit.scaleX, 0, fit.dx, 0, fit.scaleY, fit.dy],
                    headingOffsetDeg: 0,
                    headingSign: 1,
                    landmarks: roomLandmarks(room, idx),
                })),
            },
        },
    };
}

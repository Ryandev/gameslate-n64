import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import type { ObjectInit, Vec3 } from './level.js';
import { extent } from '@gameslate/sdk';
import { PIN_CATEGORIES, type Sf64PinCategory } from './pin-categories.js';

/*
 * A level's map, seen from above: x runs right and z down, the way Fox's position reads, so an
 * on-rails level is a flight corridor flown bottom to top (forward is -z) and an all-range arena
 * is a square combat radar. On-rails z spans up to ~200,000 units vs ~3,500 across, so scaleZ is
 * compressed to at most MAX_RAILS_HEIGHT so the corridor fills the viewport as a readable flight
 * chart instead of a sub-pixel ribbon.
 */

const VIEW_WIDTH = 1000;
const MAX_RAILS_HEIGHT = 2200;
const PADDING = 24;
const HYSTERESIS_MS = 500;
const MIN_LANDMARKS = 3;
/* an all-range arena's grid, in world units, and on-rails sector spacing in drawing units */
const GRID_STEP = 2000;
const RAILS_GRID_PX = 180;
/* marks are a fixed size on the drawing, in its units */
const SCENERY_HALF = 7;
const ENEMY_HALF = 4;
const BOSS_HALF = 11;
/*
 * Fox at heading θ (Player.rot.y + yRot_114, as HUD_RadarMarks_Setup reads it) flies along
 * (-sin θ, -cos θ) in world x/z (Player_MoveArwing360: RotateY(θ + 180°) of +z). On this drawing
 * that is up at θ = 0 and left at 90°, so the arrow turns by -θ.
 */
const HEADING_SIGN = -1;
const HEADING_OFFSET_DEG = 0;

/* ObjectId ranges (include/sf64object.h, tools/probe-sf64.c) */
const ACTOR_START = 176;
const BOSS_START = 292;
const ITEM_START = 322;
const ITEM_END = 339;
const ACTOR_EVENT_ID = 1000;

/* the items worth a pin, by ObjectId */
const ITEM_PINS: Readonly<Record<number, { label: string; category: Sf64PinCategory }>> = {
    322: { label: 'Laser upgrade', category: PIN_CATEGORIES.supplies },
    323: { label: 'Checkpoint', category: PIN_CATEGORIES.checkpoints },
    324: { label: 'Silver ring', category: PIN_CATEGORIES.rings },
    325: { label: 'Silver star', category: PIN_CATEGORIES.rings },
    327: { label: 'Bomb', category: PIN_CATEGORIES.supplies },
    335: { label: '1UP', category: PIN_CATEGORIES.supplies },
    336: { label: 'Gold ring', category: PIN_CATEGORIES.rings },
    337: { label: 'Wing repair', category: PIN_CATEGORIES.supplies },
};

export const COLOURS = {
    background: '#0c1219',
    outerFloor: '#172331',
    floor: '#213246',
    centerLane: '#293e57',
    grid: '#364e69',
    bound: '#6485a8',
    startLine: '#4ade80',
    endLine: '#fb923c',
    scenery: '#8ca3bc',
    enemy: '#6e3f4d',
    boss: '#fb923c',
};

export type ObjectKind = 'scenery' | 'enemy' | 'boss' | 'item' | 'other';

/** What an ObjectInit places, by its id's range. */
export function kindOf(id: number): ObjectKind {
    if (id >= ACTOR_EVENT_ID) return 'enemy';
    if (id < ACTOR_START) return 'scenery';
    if (id < BOSS_START) return 'enemy';
    if (id < ITEM_START) return 'boss';
    if (id < ITEM_END) return 'item';
    return 'other';
}

/** An object where the level puts it. */
export interface Placed {
    init: ObjectInit;
    world: Vec3;
}

/** One layout, by the roomId the reader gives Fox: on rails (gLevelMode 0), all-range (1), or a
 * warp zone (2: gLevelPhase 1 of a level with one, flown on rails). */
export type LayoutRoom = 0 | 1 | 2;
export interface ModeLayout {
    mode: LayoutRoom;
    placed: Placed[];
    /** the arena's half-width, all-range only: the map shows its edge */
    bound?: number;
}

interface Box {
    minX: number;
    minZ: number;
    maxX: number;
    maxZ: number;
}

/*
 * Fox turns back only once past the arena's edge (Player_CheckBounds360 starts the U-turn there):
 * TAS 7190 read him at x 14012 in Katina's 12500 arena, U-turning. The map reaches this far past it.
 */
const ARENA_OVERSHOOT = 1.25;

/* The objects' extent, and an all-range arena's edge with room to overshoot it. */
function boxOf(layout: ModeLayout): Box {
    const b = layout.bound === undefined ? undefined : layout.bound * ARENA_OVERSHOOT;
    const xs = [...layout.placed.map(p => p.world[0]), ...(b === undefined ? [] : [-b, b])];
    const zs = [...layout.placed.map(p => p.world[2]), ...(b === undefined ? [] : [-b, b])];
    if (xs.length === 0) throw new Error('an on-rails layout with no objects');
    const [x, z] = [extent(xs, 'object x values'), extent(zs, 'object z values')];
    return { minX: x.min, minZ: z.min, maxX: x.max, maxZ: z.max };
}

/** World x/z onto a drawing: independent X and Z scales so long corridors stay readable. */
export interface Projection {
    scaleX: number;
    scaleZ: number;
    minX: number;
    minZ: number;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const toDrawing = (p: Projection, x: number, z: number): [number, number] => [
    PADDING + (x - p.minX) * p.scaleX,
    PADDING + (z - p.minZ) * p.scaleZ,
];
const rectPath = (x0: number, y0: number, x1: number, y1: number) =>
    `M${fmt(x0)} ${fmt(y0)}H${fmt(x1)}V${fmt(y1)}H${fmt(x0)}Z`;

const square = (p: Projection, [x, , z]: Vec3, half: number) => {
    const [u, v] = toDrawing(p, x, z);
    return `M${fmt(u - half)} ${fmt(v - half)}h${half * 2}v${half * 2}h${-half * 2}Z`;
};

function marks(p: Projection, placed: readonly Placed[], kind: ObjectKind, half: number, fill: string): FloorplanLayer[] {
    const paths = placed.filter(o => kindOf(o.init.id) === kind).map(o => square(p, o.world, half));
    return paths.length > 0 ? [{ fill, paths: [paths.join('')] }] : [];
}

function arenaLayers(p: Projection, box: Box, bound: number): FloorplanLayer[] {
    const [ox0, oy0] = toDrawing(p, box.minX, box.minZ);
    const [ox1, oy1] = toDrawing(p, box.maxX, box.maxZ);
    const [ax0, ay0] = toDrawing(p, -bound, -bound);
    const [ax1, ay1] = toDrawing(p, bound, bound);
    const [cx, cy] = toDrawing(p, 0, 0);
    const lines: string[] = [];
    for (let at = -bound; at <= bound; at += GRID_STEP) {
        const [u1, v1] = toDrawing(p, at, -bound);
        const [u2, v2] = toDrawing(p, at, bound);
        const [u3, v3] = toDrawing(p, -bound, at);
        const [u4, v4] = toDrawing(p, bound, at);
        lines.push(`M${fmt(u1)} ${fmt(v1)}L${fmt(u2)} ${fmt(v2)}`, `M${fmt(u3)} ${fmt(v3)}L${fmt(u4)} ${fmt(v4)}`);
    }
    lines.push(`M${fmt(cx)} ${fmt(ay0)}L${fmt(cx)} ${fmt(ay1)}`, `M${fmt(ax0)} ${fmt(cy)}L${fmt(ax1)} ${fmt(cy)}`);
    return [
        { fill: COLOURS.outerFloor, paths: [rectPath(ox0, oy0, ox1, oy1)] },
        { fill: COLOURS.floor, paths: [rectPath(ax0, ay0, ax1, ay1)] },
        { stroke: COLOURS.grid, strokeWidth: 1, paths: lines },
        { stroke: COLOURS.bound, strokeWidth: 2.5, paths: [rectPath(ax0, ay0, ax1, ay1)] },
    ];
}

function corridorLayers(p: Projection, box: Box, height: number): FloorplanLayer[] {
    const left = PADDING;
    const right = VIEW_WIDTH - PADDING;
    const top = PADDING;
    const bottom = height - PADDING;
    const [axisU] = toDrawing(p, 0, box.minZ);
    const clampedAxis = Math.max(left + 80, Math.min(right - 80, axisU));
    const laneHalf = (right - left) * 0.26;
    const laneL = Math.max(left, clampedAxis - laneHalf);
    const laneR = Math.min(right, clampedAxis + laneHalf);
    const gridLines: string[] = [`M${fmt(clampedAxis)} ${fmt(top)}V${fmt(bottom)}`];
    for (let y = bottom - RAILS_GRID_PX; y > top + 20; y -= RAILS_GRID_PX) {
        gridLines.push(`M${fmt(left)} ${fmt(y)}H${fmt(right)}`);
    }
    return [
        { fill: COLOURS.floor, paths: [rectPath(left, top, right, bottom)] },
        { fill: COLOURS.centerLane, paths: [rectPath(laneL, top, laneR, bottom)] },
        { stroke: COLOURS.grid, strokeWidth: 1, paths: gridLines },
        { stroke: COLOURS.bound, strokeWidth: 2, paths: [`M${fmt(left)} ${fmt(top)}V${fmt(bottom)}`, `M${fmt(right)} ${fmt(top)}V${fmt(bottom)}`] },
        { stroke: COLOURS.startLine, strokeWidth: 3, lineCap: 'butt', paths: [`M${fmt(left)} ${fmt(bottom)}H${fmt(right)}`] },
        { stroke: COLOURS.endLine, strokeWidth: 3, lineCap: 'butt', paths: [`M${fmt(left)} ${fmt(top)}H${fmt(right)}`] },
    ];
}

/** One mode's drawing, `height` tall (a location's layers share its viewBox). */
export function layoutDrawing(layout: ModeLayout, p: Projection, height: number, box: Box = boxOf(layout)): FloorplanDrawingOutput {
    return {
        width: VIEW_WIDTH,
        height,
        background: COLOURS.background,
        layers: [
            ...(layout.bound === undefined ? corridorLayers(p, box, height) : arenaLayers(p, box, layout.bound)),
            ...marks(p, layout.placed, 'scenery', SCENERY_HALF, COLOURS.scenery),
            ...marks(p, layout.placed, 'enemy', ENEMY_HALF, COLOURS.enemy),
            ...marks(p, layout.placed, 'boss', BOSS_HALF, COLOURS.boss),
        ],
    };
}

/** Pins: the items worth one, in the order the level reaches them. */
export function layoutLandmarks(layout: ModeLayout): MapLandmark[] {
    return layout.placed.flatMap((o, i): MapLandmark[] => {
        const pin = ITEM_PINS[o.init.id];
        if (!pin) return [];
        /* spread, so the category is written once, in ITEM_PINS, where pin-categories.test.ts reads it */
        return [{
            ...pin,
            id: `${pin.category}-${i}`,
            world: [Math.round(o.world[0]), Math.round(o.world[1]), Math.round(o.world[2])],
            kind: 'poi',
            spoilerFree: true,
        }];
    });
}

/* The schema wants three landmarks per layer; a layout with fewer gets its corners. */
function padWithCorners(box: Box, pins: MapLandmark[]): MapLandmark[] {
    const corners: Vec3[] = [[box.minX, 0, box.minZ], [box.maxX, 0, box.minZ], [box.minX, 0, box.maxZ]];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map((world, i) => ({ id: `corner-${i}`, label: 'Map corner', world, kind: 'calibration' as const })),
    ];
}

export type Sf64Location = LocalManifest['locations'][string];

const MODE_NAMES = ['On rails', 'All-range', 'Warp zone'] as const;
const MODE_IDS = ['rails', 'all-range', 'warp'] as const;

/**
 * A level's floorplans (one per mode it flies in) and its location. Each layer is chosen by
 * Fox's roomId (LayoutRoom), which the reader sets from gLevelMode and gLevelPhase.
 */
export function levelToLocation(
    opts: { id: string; name: string },
    layouts: readonly ModeLayout[],
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: Sf64Location } {
    if (layouts.length === 0) throw new Error(`${opts.id}: nothing to draw`);
    const rawParts = layouts.map(layout => {
        const box = boxOf(layout);
        const scaleX = (VIEW_WIDTH - 2 * PADDING) / Math.max(1, box.maxX - box.minX);
        const naturalH = Math.ceil((box.maxZ - box.minZ) * scaleX + 2 * PADDING);
        const targetH = layout.bound !== undefined ? VIEW_WIDTH : Math.min(MAX_RAILS_HEIGHT, Math.max(VIEW_WIDTH, naturalH));
        return { layout, box, scaleX, targetH };
    });
    const height = extent(rawParts.map(x => x.targetH), 'mode drawing heights').max;
    const parts = rawParts.map(x => {
        const scaleZ =
            x.layout.bound !== undefined
                ? x.scaleX
                : (height - 2 * PADDING) / Math.max(1, x.box.maxZ - x.box.minZ);
        const p: Projection = { scaleX: x.scaleX, scaleZ, minX: x.box.minX, minZ: x.box.minZ };
        return { ...x, p };
    });
    const layerId = (mode: LayoutRoom) => (layouts.length === 1 ? opts.id : `${opts.id}-${MODE_IDS[mode]}`);
    return {
        drawings: parts.map(x => ({ id: layerId(x.layout.mode), drawing: layoutDrawing(x.layout, x.p, height, x.box) })),
        location: {
            name: opts.name,
            map: {
                viewBox: [VIEW_WIDTH, height],
                hysteresisMs: HYSTERESIS_MS,
                layers: parts.map(x => ({
                    id: layerId(x.layout.mode),
                    name: layouts.length === 1 ? opts.name : `${opts.name} (${MODE_NAMES[x.layout.mode]})`,
                    priority: x.layout.mode + 1,
                    rooms: [x.layout.mode],
                    svg: `maps/${layerId(x.layout.mode)}.svg`,
                    affine: [x.p.scaleX, 0, PADDING - x.p.scaleX * x.p.minX, 0, x.p.scaleZ, PADDING - x.p.scaleZ * x.p.minZ],
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: HEADING_SIGN,
                    landmarks: padWithCorners(x.box, layoutLandmarks(x.layout)),
                })),
            },
        },
    };
}

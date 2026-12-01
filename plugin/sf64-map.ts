import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import type { ObjectInit, Vec3 } from './sf64-level.js';

/*
 * A level's map, seen from above: x runs right and z down, the way Fox's position reads, so an
 * on-rails level is a long strip flown bottom to top (forward is -z) and an all-range arena is a
 * square. Scenery, enemies and bosses are marks where the level's own object list places them;
 * items (gold rings, supplies, checkpoints) are pins.
 */

const VIEW_WIDTH = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 500;
const MIN_LANDMARKS = 3;
/* an all-range arena's grid, in world units */
const GRID_STEP = 2000;
/* marks are a fixed size on the drawing, in its units */
const SCENERY_HALF = 4;
const ENEMY_HALF = 2.5;
const BOSS_HALF = 9;
/*
 * Fox at heading θ (Player.rot.y + yRot_114, as HUD_RadarMarks_Setup reads it) flies along
 * (-sin θ, -cos θ) in world x/z (Player_MoveArwing360: RotateY(θ + 180°) of +z). On this drawing
 * that is up at θ = 0 and left at 90°, so the arrow turns by -θ.
 */
const HEADING_SIGN = -1;
const HEADING_OFFSET_DEG = 0;

/* ObjectId ranges (include/sf64object.h, tools/probe-sf64.c) */
const SPRITE_START = 161;
const ACTOR_START = 176;
const BOSS_START = 292;
const ITEM_START = 322;
const ITEM_END = 339;
const ACTOR_EVENT_ID = 1000;

/* the items worth a pin, by ObjectId */
const ITEM_PINS: Readonly<Record<number, { label: string; category: string }>> = {
    322: { label: 'Laser upgrade', category: 'supplies' },
    323: { label: 'Checkpoint', category: 'checkpoints' },
    324: { label: 'Silver ring', category: 'rings' },
    325: { label: 'Silver star', category: 'rings' },
    327: { label: 'Bomb', category: 'supplies' },
    335: { label: '1UP', category: 'supplies' },
    336: { label: 'Gold ring', category: 'rings' },
    337: { label: 'Wing repair', category: 'supplies' },
};

const COLOURS = {
    background: '#060914',
    grid: '#1e293b',
    bound: '#475569',
    scenery: '#64748b',
    enemy: '#f87171',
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
    return { minX: Math.min(...xs), minZ: Math.min(...zs), maxX: Math.max(...xs), maxZ: Math.max(...zs) };
}

/** World x/z onto a drawing: scale and offset. */
export interface Projection {
    scale: number;
    minX: number;
    minZ: number;
}

const projectionOf = (box: Box): Projection => ({
    scale: (VIEW_WIDTH - 2 * PADDING) / Math.max(1, box.maxX - box.minX),
    minX: box.minX,
    minZ: box.minZ,
});

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const toDrawing = (p: Projection, x: number, z: number): [number, number] => [
    PADDING + (x - p.minX) * p.scale,
    PADDING + (z - p.minZ) * p.scale,
];

const square = (p: Projection, [x, , z]: Vec3, half: number) => {
    const [u, v] = toDrawing(p, x, z);
    return `M${fmt(u - half)} ${fmt(v - half)}h${half * 2}v${half * 2}h${-half * 2}Z`;
};

function marks(p: Projection, placed: readonly Placed[], kind: ObjectKind, half: number, fill: string): FloorplanLayer[] {
    const paths = placed.filter(o => kindOf(o.init.id) === kind).map(o => square(p, o.world, half));
    return paths.length > 0 ? [{ fill, paths: [paths.join('')] }] : [];
}

function arenaLines(p: Projection, bound: number): FloorplanLayer[] {
    const lines: string[] = [];
    for (let at = -bound; at <= bound; at += GRID_STEP) {
        const [u1, v1] = toDrawing(p, at, -bound);
        const [u2, v2] = toDrawing(p, at, bound);
        const [u3, v3] = toDrawing(p, -bound, at);
        const [u4, v4] = toDrawing(p, bound, at);
        lines.push(`M${fmt(u1)} ${fmt(v1)}L${fmt(u2)} ${fmt(v2)}`, `M${fmt(u3)} ${fmt(v3)}L${fmt(u4)} ${fmt(v4)}`);
    }
    const [a, b] = toDrawing(p, -bound, -bound);
    const [c, d] = toDrawing(p, bound, bound);
    return [
        { stroke: COLOURS.grid, strokeWidth: 1, paths: lines },
        { stroke: COLOURS.bound, strokeWidth: 3, paths: [`M${fmt(a)} ${fmt(b)}H${fmt(c)}V${fmt(d)}H${fmt(a)}Z`] },
    ];
}

/** One mode's drawing, `height` tall (a location's layers share its viewBox). */
export function layoutDrawing(layout: ModeLayout, p: Projection, height: number): FloorplanDrawing {
    return {
        width: VIEW_WIDTH,
        height,
        background: COLOURS.background,
        layers: [
            ...(layout.bound === undefined ? [] : arenaLines(p, layout.bound)),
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
        return [{
            id: `${pin.category}-${i}`,
            label: pin.label,
            world: [Math.round(o.world[0]), Math.round(o.world[1]), Math.round(o.world[2])],
            kind: 'poi',
            category: pin.category,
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
): { drawings: Array<{ id: string; drawing: FloorplanDrawing }>; location: Sf64Location } {
    if (layouts.length === 0) throw new Error(`${opts.id}: nothing to draw`);
    const parts = layouts.map(layout => {
        const box = boxOf(layout);
        const p = projectionOf(box);
        return { layout, box, p, height: Math.ceil((box.maxZ - box.minZ) * p.scale + 2 * PADDING) };
    });
    const height = Math.max(...parts.map(x => x.height));
    const layerId = (mode: LayoutRoom) => (layouts.length === 1 ? opts.id : `${opts.id}-${MODE_IDS[mode]}`);
    return {
        drawings: parts.map(x => ({ id: layerId(x.layout.mode), drawing: layoutDrawing(x.layout, x.p, height) })),
        location: {
            name: opts.name,
            map: {
                viewBox: [VIEW_WIDTH, height],
                hysteresisMs: HYSTERESIS_MS,
                layers: parts.map((x, i) => ({
                    id: layerId(x.layout.mode),
                    name: MODE_NAMES[x.layout.mode],
                    priority: i + 1,
                    rooms: [x.layout.mode],
                    svg: `maps/${layerId(x.layout.mode)}.svg`,
                    affine: [x.p.scale, 0, PADDING - x.p.scale * x.p.minX, 0, x.p.scale, PADDING - x.p.scale * x.p.minZ],
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: HEADING_SIGN,
                    landmarks: padWithCorners(x.box, layoutLandmarks(x.layout)),
                })),
            },
        },
    };
}

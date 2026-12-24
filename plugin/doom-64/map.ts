import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { itemAt, lineActions, ML_TWOSIDED, type Level, type Line, type Sector, type Vertex } from './level.js';
import { MS_SECRET } from './addresses.js';
import { keyPin, pickupPin, secretPins } from './pins.js';
import { extent } from '@gameslate/sdk';

/*
 * A Doom 64 level as the automap draws it (DOOM64-RE `am_main.c`, `AM_DrawLine`): walls, the lines
 * that do something, and the floors (each subsector's leaf outline, as the textured automap fills
 * them). World x is Doom x and world z is Doom y, as the live position reports them; Doom's +y is
 * north, drawn up.
 */

const VIEW_WIDTH = 1000;
const PADDING = 24;
const HYSTERESIS_MS = 500;
const MIN_LANDMARKS = 3;
/*
 * The web turns the player arrow (pointing up at 0°) clockwise by headingSign·heading + offset.
 * Doom 64's angles run anticlockwise from east (`P_Thrust` moves along (cos, sin); `AM_DrawThings`
 * points the automap arrow the same way, with +y up), so east must turn 90° and north 0°.
 */
const HEADING_SIGN = -1;
const HEADING_OFFSET_DEG = 90;

/* line flags (`doomdata.h`) */
const ML_SECRET = 0x20;
const ML_DONTDRAW = 0x80;
const ML_HIDEAUTOMAPTRIGGER = 0x2000000;
/* a line special's key locks (`MLU_RED`, `MLU_BLUE`, `MLU_YELLOW`) */
const KEY_LOCKS = [
    { bit: 0x200, key: 'red' },
    { bit: 0x400, key: 'blue' },
    { bit: 0x800, key: 'yellow' },
] as const;
type Key = (typeof KEY_LOCKS)[number]['key'];
/* sector flags: the three damage floors, and `MS_HIDESSECTOR` (left off the automap) */
const MS_DAMAGE = 0x40 | 0x80 | 0x100;
const MS_HIDESSECTOR = 0x200;
/* line actions (`P_UseSpecialLine`): 52 exits, 124 is the secret exit */
const EXIT = 52;
const SECRET_EXIT = 124;
/* thing type 1 is the player's start (`P_SpawnMapThing`) */
const PLAYER_START = 1;

const COLOURS = {
    background: '#0b0d12',
    floor: '#2a1f1c',
    secretFloor: '#3a2350',
    damageFloor: '#4a2a12',
    step: '#8a5c30',
    wall: '#c0392b',
    trigger: '#cccc00',
    exit: '#4ade80',
    secretExit: '#c084fc',
};
const KEY_COLOURS: Record<Key, string> = { red: '#f87171', blue: '#60a5fa', yellow: '#facc15' };

export type D64Location = LocalManifest['locations'][string];

/** Map units → drawing pixels. */
export interface Projection {
    scale: number;
    minX: number;
    maxY: number;
    width: number;
    height: number;
}

export function projectionFor(vertices: readonly Vertex[]): Projection {
    const x = extent(vertices.map(v => v.x), 'vertex x values');
    const y = extent(vertices.map(v => v.y), 'vertex y values');
    const [minX, maxY] = [x.min, y.max];
    const scale = (VIEW_WIDTH - 2 * PADDING) / Math.max(1, x.max - minX);
    const height = Math.ceil(Math.max(1, maxY - y.min) * scale + 2 * PADDING);
    return { scale, minX, maxY, width: VIEW_WIDTH, height };
}

/** The layer's affine [a, b, tx, c, d, ty] for world (x = Doom x, z = Doom y). */
export const affineOf = (p: Projection): [number, number, number, number, number, number] => [
    p.scale,
    0,
    PADDING - p.scale * p.minX,
    0,
    -p.scale,
    PADDING + p.scale * p.maxY,
];

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const at = (p: Projection, v: Vertex) => `${fmt(PADDING + (v.x - p.minX) * p.scale)} ${fmt(PADDING + (p.maxY - v.y) * p.scale)}`;

export type LineGroup = 'step' | 'wall' | 'trigger' | `key-${Key}` | 'exit' | 'secretExit';

/* what a line does, in the automap's colours; undefined for a line that does nothing */
function specialGroup(level: Level, line: Line): LineGroup | undefined {
    const actions = lineActions(level, line);
    if (actions.includes(SECRET_EXIT)) return 'secretExit';
    if (actions.includes(EXIT)) return 'exit';
    const lock = KEY_LOCKS.find(k => line.special & k.bit);
    if (lock) return `key-${lock.key}`;
    return actions.length > 0 ? 'trigger' : undefined;
}

/* what a line is built as: a one-sided wall, or a step between two sectors of different heights */
function structuralGroup(level: Level, line: Line): LineGroup | undefined {
    if (!(line.flags & ML_TWOSIDED)) return 'wall';
    const front = itemAt(level.sectors, itemAt(level.sideSectors, line.front, 'sidedef'), 'sector');
    const back = itemAt(level.sectors, itemAt(level.sideSectors, line.back, 'sidedef'), 'sector');
    return front.floor !== back.floor || front.ceiling !== back.ceiling ? 'step' : undefined;
}

/*
 * The automap's colours: a secret line passes for a wall, and a line flagged to hide what it does
 * (`ML_HIDEAUTOMAPTRIGGER`) draws as what it is built as, so neither gives a secret away.
 */
export function lineGroup(level: Level, line: Line): LineGroup | undefined {
    if (line.flags & ML_DONTDRAW) return undefined;
    if (line.flags & ML_SECRET) return 'wall';
    const special = line.flags & ML_HIDEAUTOMAPTRIGGER ? undefined : specialGroup(level, line);
    return special ?? structuralGroup(level, line);
}

const STROKES: Record<LineGroup, Pick<FloorplanLayer, 'stroke' | 'strokeWidth' | 'strokeOpacity'>> = {
    step: { stroke: COLOURS.step, strokeWidth: 1, strokeOpacity: 0.6 },
    wall: { stroke: COLOURS.wall, strokeWidth: 1.5 },
    trigger: { stroke: COLOURS.trigger, strokeWidth: 2 },
    'key-red': { stroke: KEY_COLOURS.red, strokeWidth: 3 },
    'key-blue': { stroke: KEY_COLOURS.blue, strokeWidth: 3 },
    'key-yellow': { stroke: KEY_COLOURS.yellow, strokeWidth: 3 },
    exit: { stroke: COLOURS.exit, strokeWidth: 3 },
    secretExit: { stroke: COLOURS.secretExit, strokeWidth: 3 },
};
/* draw order, bottom to top */
const GROUP_ORDER: readonly LineGroup[] = ['step', 'wall', 'trigger', 'key-red', 'key-blue', 'key-yellow', 'exit', 'secretExit'];

function vertex(level: Level, index: number): Vertex {
    const v = level.vertices[index];
    if (!v) throw new Error(`${level.name}: no vertex ${index}`);
    return v;
}

function lineLayers(level: Level, p: Projection): FloorplanLayer[] {
    const groups = new Map<LineGroup, string[]>();
    for (const line of level.lines) {
        const group = lineGroup(level, line);
        if (!group) continue;
        groups.set(group, [...(groups.get(group) ?? []), `M${at(p, vertex(level, line.v1))}L${at(p, vertex(level, line.v2))}`]);
    }
    return GROUP_ORDER.flatMap(group => {
        const paths = groups.get(group);
        return paths ? [{ ...STROKES[group], lineCap: 'round' as const, paths: [paths.join('')] }] : [];
    });
}

/** A sector's floor colour; undefined for a sector the automap leaves out (`MS_HIDESSECTOR`). */
export function floorFill(sector: Sector): string | undefined {
    if (sector.flags & MS_HIDESSECTOR) return undefined;
    if (sector.flags & MS_SECRET) return COLOURS.secretFloor;
    return sector.flags & MS_DAMAGE ? COLOURS.damageFloor : COLOURS.floor;
}

function floorLayers(level: Level, p: Projection): FloorplanLayer[] {
    const byFill = new Map<string, string[]>();
    for (const leaf of level.leafs) {
        const fill = floorFill(itemAt(level.sectors, leaf.sector, 'sector'));
        if (!fill || leaf.vertices.length < 3) continue;
        const d = `M${leaf.vertices.map(i => at(p, vertex(level, i))).join('L')}Z`;
        byFill.set(fill, [...(byFill.get(fill) ?? []), d]);
    }
    return [COLOURS.floor, COLOURS.damageFloor, COLOURS.secretFloor].flatMap(fill => {
        const paths = byFill.get(fill);
        return paths ? [{ fill, fillRule: 'nonzero' as const, paths: [paths.join('')] }] : [];
    });
}

/** The level drawn from above. */
export function levelToDrawing(level: Level, p: Projection): FloorplanDrawingOutput {
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [...floorLayers(level, p), ...lineLayers(level, p)],
    };
}

const midpoint = (a: Vertex, b: Vertex): [number, number, number] => [Math.round((a.x + b.x) / 2), 0, Math.round((a.y + b.y) / 2)];

/** Pins: the player's start, each exit, each key and pickup, and each secret area. */
export function levelLandmarks(level: Level, levelId: string): MapLandmark[] {
    const pins: MapLandmark[] = [];
    const start = level.things.find(t => t.type === PLAYER_START);
    if (start) pins.push({ id: 'start', label: 'Start', world: [start.x, 0, start.y], kind: 'entry', spoilerFree: true });
    level.lines.forEach((line, i) => {
        const actions = lineActions(level, line);
        const secret = actions.includes(SECRET_EXIT);
        if (!secret && !actions.includes(EXIT)) return;
        pins.push({
            id: `${secret ? 'secret-exit' : 'exit'}-${i}`,
            label: secret ? 'Secret exit' : 'Exit',
            world: midpoint(vertex(level, line.v1), vertex(level, line.v2)),
            kind: 'exit',
            spoilerFree: !secret,
        });
    });
    level.things.forEach((t, i) => {
        const pin = keyPin(t, i) ?? pickupPin(t, i, levelId);
        if (pin) pins.push(pin);
    });
    return [...pins, ...secretPins(level, levelId)];
}

/* The schema wants three landmarks per layer; a level with fewer gets its corners. */
function padWithCalibration(p: Projection, pins: MapLandmark[]): MapLandmark[] {
    const maxX = p.minX + (p.width - 2 * PADDING) / p.scale;
    const minY = p.maxY - (p.height - 2 * PADDING) / p.scale;
    const corners: Array<[number, number, number]> = [
        [p.minX, 0, p.maxY],
        [maxX, 0, p.maxY],
        [p.minX, 0, minY],
    ];
    return [
        ...pins,
        ...corners.slice(0, Math.max(0, MIN_LANDMARKS - pins.length)).map((world, i) => ({
            id: `corner-${i}`,
            label: 'Map corner',
            world,
            kind: 'calibration' as const,
        })),
    ];
}

/** A level's floorplan and its location (one layer). */
export function levelToLocation(level: Level, opts: { id: string; name: string }): { drawing: FloorplanDrawingOutput; location: D64Location } {
    if (level.vertices.length === 0) throw new Error(`${level.name}: no vertices`);
    const p = projectionFor(level.vertices);
    /* drawn first: the drawing checks each leaf's sector, which the pins then rely on */
    const drawing = levelToDrawing(level, p);
    const location: D64Location = {
        name: opts.name,
        map: {
            viewBox: [p.width, p.height],
            hysteresisMs: HYSTERESIS_MS,
            layers: [
                {
                    id: opts.id,
                    name: opts.name,
                    priority: 1,
                    rooms: [],
                    svg: `maps/${opts.id}.svg`,
                    affine: affineOf(p),
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: HEADING_SIGN,
                    landmarks: padWithCalibration(p, levelLandmarks(level, opts.id)),
                },
            ],
        },
    };
    return { drawing, location };
}

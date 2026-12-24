import type { Condition, FloorplanDrawingOutput, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { buoyColour, isStart, type CourseNode, type DifficultyId } from './course.js';
import { DIFFICULTIES } from './data.js';
import type { CourseTerrain } from './terrain.js';
import { extent } from '@gameslate/sdk';
import { PIN_CATEGORIES } from './pin-categories.js';

/*
 * A course's map: its land and shallows (the ground triangles, terrain.ts) and walls, the water the
 * race runs over as a band through every node of every difficulty in the file's order (the
 * riders' lanes follow it; a line from buoy to buoy would cut across land), the start line, and a
 * pin per buoy. World x runs right and z down, as the jet ski's position reads.
 */

const VIEW_WIDTH = 1000;
const PADDING = 48;
const HYSTERESIS_MS = 500;
/*
 * The web turns the player arrow (up at 0°) clockwise by headingSign × heading + offset. The
 * reader's heading θ faces along (sin θ, cos θ) in world x/z, which on this drawing (z down) is
 * 180° − θ from up.
 */
const HEADING_SIGN = -1;
const HEADING_OFFSET_DEG = 180;
const MIN_LANDMARKS = 3;
/* the course band's width and the start line's half length, in drawing pixels */
const BAND_PX = 26;
const START_LINE_HALF_PX = 16;
const DEG_TO_RAD = Math.PI / 180;
const COLOURS = {
    background: '#0b2236',
    shallows: '#1f5873',
    shore: '#6f8f78',
    land: '#c8b070',
    wall: '#e0b862',
    water: '#2a6f9e',
    line: '#e2e8f0',
    start: '#facc15',
};

type Location = LocalManifest['locations'][string];
export type Layouts = Record<DifficultyId, CourseNode[]>;

interface Projection {
    scale: number;
    minX: number;
    minZ: number;
    width: number;
    height: number;
}

/* the sea is y 0: ground the water covers is shallows, ground above it land, and both a shore */
const WATER_Y = 0;

function projectionFor(points: ReadonlyArray<{ x: number; z: number }>): Projection {
    const x = extent(points.map(n => n.x), 'x values to frame the drawing on');
    const z = extent(points.map(n => n.z), 'z values to frame the drawing on');
    const [minX, minZ] = [x.min, z.min];
    const scale = (VIEW_WIDTH - 2 * PADDING) / Math.max(1, x.max - minX);
    const height = Math.ceil((z.max - minZ) * scale + 2 * PADDING);
    return { scale, minX, minZ, width: VIEW_WIDTH, height };
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const at = (p: Projection, x: number, z: number) =>
    `${fmt(PADDING + (x - p.minX) * p.scale)} ${fmt(PADDING + (z - p.minZ) * p.scale)}`;

/* a node list, closed: the last node leads back to the first (func_800735EC) */
const linePath = (p: Projection, line: readonly CourseNode[]) => `M${line.map(n => at(p, n.x, n.z)).join('L')}Z`;

/* a line across the course at the start node, square to the way the riders face */
function startLine(p: Projection, start: CourseNode): string {
    const half = START_LINE_HALF_PX / p.scale;
    const nx = Math.cos(start.angleDeg * DEG_TO_RAD) * half;
    const nz = -Math.sin(start.angleDeg * DEG_TO_RAD) * half;
    return `M${at(p, start.x - nx, start.z - nz)}L${at(p, start.x + nx, start.z + nz)}`;
}

const difficultyName = (id: DifficultyId) => DIFFICULTIES.find(d => d.id === id)?.name ?? id;
const ALL_DIFFICULTIES: readonly DifficultyId[] = DIFFICULTIES.map(d => d.id);

interface Buoy {
    node: CourseNode;
    colour: 'red' | 'yellow';
    /* its number on each difficulty's course that has it, out of that course's buoys */
    seats: Array<{ difficulty: DifficultyId; number: number; of: number }>;
}

/* every buoy of every difficulty, once per spot and colour */
function buoysOf(layouts: Layouts, course: number): Buoy[] {
    const buoys = new Map<string, Buoy>();
    for (const difficulty of ALL_DIFFICULTIES) {
        const placed = layouts[difficulty].flatMap(node => {
            const colour = buoyColour(node, course);
            return colour ? [{ node, colour }] : [];
        });
        placed.forEach(({ node, colour }, i) => {
            const key = `${node.x},${node.z},${colour}`;
            const buoy = buoys.get(key) ?? { node, colour, seats: [] };
            buoy.seats.push({ difficulty, number: i + 1, of: placed.length });
            buoys.set(key, buoy);
        });
    }
    return [...buoys.values()];
}

/* Stunt Mode loads other lists (D_800D653C, func_80071E70), so no race buoy is there */
const STUNT: Condition = { variant: 'stunt' };

/* a buoy only some difficulties place is hidden on the others (and shown when the difficulty is
 * unknown: Time Trials and 2P VS don't report one; 2P VS's tables, D_800D649C/64C4/64EC, point at
 * the same lists as these on every race course) */
function hiddenOn(buoy: Buoy): Condition {
    const absent = ALL_DIFFICULTIES.filter(d => !buoy.seats.some(s => s.difficulty === d));
    return absent.length === 0 ? STUNT : { any: [STUNT, ...absent.map(difficulty => ({ difficulty }))] };
}

/** Pins: the start line, then each buoy. */
export function courseLandmarks(layouts: Layouts, course: number): MapLandmark[] {
    const start = ALL_DIFFICULTIES.map(d => layouts[d].find(isStart)).find(n => n !== undefined);
    const pins: MapLandmark[] = start
        ? [{ id: 'start', label: 'Start and finish', world: [start.x, 0, start.z], kind: 'entry', spoilerFree: true }]
        : [];
    buoysOf(layouts, course).forEach((buoy, i) => {
        pins.push({
            id: `buoy-${i + 1}`,
            label: buoy.colour === 'red' ? 'Red buoy' : 'Yellow buoy',
            world: [buoy.node.x, 0, buoy.node.z],
            kind: 'poi',
            spoilerFree: true,
            tint: buoy.colour,
            category: PIN_CATEGORIES.buoys,
            context: buoy.seats.map(s => `No. ${s.number} of ${s.of} on ${difficultyName(s.difficulty)}`).join('; ') + '.',
            hiddenWhen: hiddenOn(buoy),
        });
    });
    return pins;
}

/* Corners other than p0 come out of a plane solve, so a triangle lying on the water line can be a
 * hair either side of it: within this many world units counts as on it */
const WATER_EPSILON = 1e-3;

export type WaterLevel = 'shallows' | 'shore' | 'land';

/** Where a ground triangle sits against the water line: under it, across it, or above it. */
export function waterLevel(t: CourseTerrain['ground'][number]): WaterLevel {
    const ys = t.map(c => c[1]);
    /* spread-ok: a ground triangle's three corners */
    if (Math.max(...ys) <= WATER_Y + WATER_EPSILON) return 'shallows';
    /* spread-ok: a ground triangle's three corners */
    if (Math.min(...ys) >= WATER_Y - WATER_EPSILON) return 'land';
    return 'shore';
}

/* each ground triangle by where it sits against the water line */
function terrainLayers(terrain: CourseTerrain, p: Projection): FloorplanDrawingOutput['layers'] {
    const tri = (t: CourseTerrain['ground'][number]) => `M${t.map(c => at(p, c[0], c[2])).join('L')}Z`;
    const byLevel = (level: WaterLevel) => {
        const paths = terrain.ground.filter(t => waterLevel(t) === level).map(tri);
        return paths.length > 0 ? [paths.join('')] : [];
    };
    const walls = terrain.walls.map(w => `M${at(p, w.x1, w.z1)}L${at(p, w.x2, w.z2)}`);
    const layers: FloorplanDrawingOutput['layers'] = [
        { fill: COLOURS.shallows, paths: byLevel('shallows') },
        { fill: COLOURS.shore, paths: byLevel('shore') },
        { fill: COLOURS.land, paths: byLevel('land') },
        { stroke: COLOURS.wall, strokeWidth: 2.5, strokeOpacity: 0.9, lineCap: 'round', paths: walls },
    ];
    return layers.filter(layer => layer.paths.length > 0);
}

/** The course drawn from above. */
export function courseToDrawing(layouts: Layouts, terrain: CourseTerrain, p: Projection): FloorplanDrawingOutput {
    const lanes = [...new Set(ALL_DIFFICULTIES.map(d => layouts[d]).filter(l => l.length > 1).map(l => linePath(p, l)))];
    const start = ALL_DIFFICULTIES.map(d => layouts[d].find(isStart)).find(n => n !== undefined);
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            ...terrainLayers(terrain, p),
            { stroke: COLOURS.water, strokeWidth: BAND_PX, strokeOpacity: 0.55, lineCap: 'round', paths: lanes },
            { stroke: COLOURS.line, strokeWidth: 1.5, strokeOpacity: 0.4, lineCap: 'round', paths: lanes },
            ...(start ? [{ stroke: COLOURS.start, strokeWidth: 4, lineCap: 'butt' as const, paths: [startLine(p, start)] }] : []),
        ],
    };
}

/* The schema wants three landmarks per layer; a course with fewer gets its corners. */
function padWithCalibration(p: Projection, pins: MapLandmark[]): MapLandmark[] {
    const maxX = p.minX + (p.width - 2 * PADDING) / p.scale;
    const maxZ = p.minZ + (p.height - 2 * PADDING) / p.scale;
    const corners: Array<[number, number, number]> = [[p.minX, 0, p.minZ], [maxX, 0, p.minZ], [p.minX, 0, maxZ]];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map((world, i) => ({ id: `corner-${i}`, label: 'Map corner', world, kind: 'calibration' as const })),
    ];
}

/** A course's floorplan and its location (one layer, world x/z to the drawing). */
export function courseToLocation(
    layouts: Layouts,
    terrain: CourseTerrain,
    opts: { course: number; id: string; name: string },
): { drawing: FloorplanDrawingOutput; location: Location } {
    const nodes = ALL_DIFFICULTIES.flatMap(d => layouts[d]);
    if (nodes.length === 0) throw new Error(`${opts.id}: no course nodes`);
    const p = projectionFor([
        ...nodes,
        ...terrain.walls.flatMap(w => [{ x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 }]),
        ...terrain.ground.flatMap(t => t.map(c => ({ x: c[0], z: c[2] }))),
    ]);
    return {
        drawing: courseToDrawing(layouts, terrain, p),
        location: {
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
                        affine: [p.scale, 0, PADDING - p.scale * p.minX, 0, p.scale, PADDING - p.scale * p.minZ],
                        headingOffsetDeg: HEADING_OFFSET_DEG,
                        headingSign: HEADING_SIGN,
                        landmarks: padWithCalibration(p, courseLandmarks(layouts, opts.course)),
                    },
                ],
            },
        },
    };
}

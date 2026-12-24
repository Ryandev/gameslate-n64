import type { Condition, FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark, ObjectiveMeta } from '@gameslate/sdk';
import type { GeSetupPin } from './setup.js';
import type { StanTile, Vec3 } from './stan.js';
import { affineOf, lighten, padWithCalibration, projectionFor, svgAt as at, type Projection } from '../topdown.js';
import { extent } from '@gameslate/sdk';
import { fanOf, heightsOf, looseSides, outlineLayers } from '../shaded-ground.js';
import { shownOnFloors, type Shown } from './surface.js';

/*
 * A stage's map: its stand tiles from above, world x right and z down, as Bond's position reads.
 * Rooms stacked over each other (a bunker's upper floor, a ship's decks) go on separate floors,
 * one layer each: the reader reports the room under Bond (prop->stan->room) as `roomId`, and
 * each layer lists its rooms, so the layer follows him. The app shades the ground by its height
 * relative to him (surface.ts); one that can't shows a floor's own tiles over the other floors',
 * drawn faintly.
 */

const HYSTERESIS_MS = 500;
/*
 * The web turns the arrow (up at 0°) clockwise by the heading plus this. Bond faces
 * (-sin θ, cos θ) in world x/z at vv_theta θ (bondview2.c: theta_transform = (-vv_sintheta, 0,
 * vv_costheta); bondviewGetPlayerYawRadians), which on this drawing is θ + 180° from up.
 */
const HEADING_OFFSET_DEG = 180;
/*
 * Two rooms are on different floors when, somewhere one is over the other, their floors are more
 * than this apart (world units, about centimetres: setLevelScale's debug print reads
 * inv_level_scale² × 0.01² as square metres). A doorway or a staircase's steps are closer.
 */
const FLOOR_CLEARANCE = 200;
/* the grid rooms are compared on, in world units */
const CELL = 150;
/*
 * Bond's height is read at his eyes: his prop's pos.y is the stand tile's height and the player's
 * eyeheight (bondview2.c), about this much. The two Dam samples of map.test.ts, read live, stood
 * 167 and 164 over their tile.
 */
const EYES_OVER_GROUND = 165;
/* where the shading stops changing (world units, about centimetres): a flight of stairs, about
 * 3 m, is then half the way from the mid grey to the lightest */
const HEIGHTS_REACH = 2000;
const HEIGHT_BANDS = 4;
const BAND_LIGHTEN = 0.16;

const COLOURS = {
    background: '#0b1018',
    floor: '#5b6b82',
    otherFloors: '#1f2937',
};

export type GeLocation = LocalManifest['locations'][string];

/** The rooms on one floor, lowest floor first. */
export interface Floor {
    rooms: number[];
    tiles: StanTile[];
}

interface RoomExtent {
    room: number;
    tiles: StanTile[];
    /** the median height of its tiles' triangles */
    height: number;
    /** per grid cell it covers: its lowest and highest floor there */
    cells: Map<string, [number, number]>;
}

function insideTriangle(x: number, z: number, [a, b, c]: [Vec3, Vec3, Vec3]): boolean {
    const side = (p: Vec3, q: Vec3) => (x - q[0]) * (p[2] - q[2]) - (p[0] - q[0]) * (z - q[2]);
    const d1 = side(a, b);
    const d2 = side(b, c);
    const d3 = side(c, a);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

function roomExtent(room: number, tiles: StanTile[]): RoomExtent {
    const cells = new Map<string, [number, number]>();
    const heights: number[] = [];
    const mark = (i: number, j: number, low: number, high: number) => {
        const key = `${i},${j}`;
        const had = cells.get(key);
        cells.set(key, had ? [Math.min(had[0], low), Math.max(had[1], high)] : [low, high]);
    };
    for (const tri of tiles.flatMap(t => fanOf(t.points))) {
        const ys = tri.map(p => p[1]);
        /* spread-ok: a triangle's three corners */
        const [low, high] = [Math.min(...ys), Math.max(...ys)];
        heights.push((tri[0][1] + tri[1][1] + tri[2][1]) / 3);
        for (const p of tri) mark(Math.floor(p[0] / CELL), Math.floor(p[2] / CELL), low, high);
        const xs = tri.map(p => p[0]);
        const zs = tri.map(p => p[2]);
        /* spread-ok: a triangle's three corners */
        for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++)
            /* spread-ok: a triangle's three corners */
            for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++)
                if (insideTriangle((i + 0.5) * CELL, (j + 0.5) * CELL, tri)) mark(i, j, low, high);
    }
    heights.sort((p, q) => p - q);
    return { room, tiles, height: heights[heights.length >> 1] ?? 0, cells };
}

/** Whether one room lies over the other somewhere, a floor's height apart. */
function stacked(a: RoomExtent, b: RoomExtent): boolean {
    for (const [key, [aLow, aHigh]] of a.cells) {
        const other = b.cells.get(key);
        if (other && (aLow - other[1] > FLOOR_CLEARANCE || other[0] - aHigh > FLOOR_CLEARANCE)) return true;
    }
    return false;
}

/** Rooms onto floors: each room, lowest first, joins the first floor it doesn't overlap. */
export function floorsOf(tiles: readonly StanTile[]): Floor[] {
    const byRoom = new Map<number, StanTile[]>();
    for (const t of tiles) byRoom.set(t.room, [...(byRoom.get(t.room) ?? []), t]);
    const rooms = [...byRoom].map(([room, ts]) => roomExtent(room, ts)).sort((p, q) => p.height - q.height || p.room - q.room);
    const floors: RoomExtent[][] = [];
    for (const room of rooms) {
        const floor = floors.find(f => f.every(other => !stacked(room, other)));
        if (floor) floor.push(room);
        else floors.push([room]);
    }
    return floors.map(f => ({ rooms: f.map(r => r.room).sort((p, q) => p - q), tiles: f.flatMap(r => r.tiles) }));
}

const tilePath = (p: Projection, t: StanTile) => `M${t.points.map(v => at(p, v)).join('L')}Z`;
const tileHeight = (t: StanTile) => t.points.reduce((s, v) => s + v[1], 0) / Math.max(1, t.points.length);

/* Bands by rank, not by range: a stage's few far-off floors (Dam's drop below the wall) would
 * otherwise put every other tile in one band. */
function floorBands(p: Projection, tiles: readonly StanTile[]): FloorplanLayer[] {
    const sorted = [...tiles].sort((a, b) => tileHeight(a) - tileHeight(b));
    const layers: FloorplanLayer[] = [];
    for (let b = 0; b < HEIGHT_BANDS; b++) {
        const own = sorted.slice(Math.floor((b * sorted.length) / HEIGHT_BANDS), Math.floor(((b + 1) * sorted.length) / HEIGHT_BANDS));
        if (own.length > 0)
            layers.push({ fill: lighten(COLOURS.floor, b * BAND_LIGHTEN), fillRule: 'nonzero', paths: [own.map(t => tilePath(p, t)).join('')] });
    }
    return layers;
}

const pointsOf = (tiles: readonly StanTile[]) => tiles.map(t => t.points);
const asGround = (layer: FloorplanLayer): FloorplanLayer => ({ ...layer, ground: true });

/** One floor of the map: `shown` is what it shows of the stage, shaded by height. */
export function floorDrawing(p: Projection, floors: readonly Floor[], index: number, shown: Shown): FloorplanDrawingOutput {
    const others = floors.filter((_, i) => i !== index).flatMap(f => f.tiles);
    const floor = floors[index];
    if (!floor) throw new Error(`no floor ${index}`);
    const edges = looseSides(pointsOf(shown.ground));
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            ...outlineLayers(p, { ground: edges, above: looseSides(pointsOf(shown.above)) }),
            ...(others.length > 0 ? [asGround({ fill: COLOURS.otherFloors, fillRule: 'nonzero', paths: [others.map(t => tilePath(p, t)).join('')] })] : []),
            ...floorBands(p, floor.tiles).map(asGround),
        ],
        /* a side no other tile shares is where Bond can't walk on: a wall, or a drop */
        heights: heightsOf(p, {
            ground: pointsOf(shown.ground),
            walls: edges.map(([a, b]) => ({ line: [a, b], low: Math.min(a[1], b[1]), high: Math.max(a[1], b[1]) })),
            lift: EYES_OVER_GROUND,
            reach: HEIGHTS_REACH,
        }),
    };
}

const yRangeOf = (tiles: readonly StanTile[]): [number, number] => {
    const y = extent(tiles.flatMap(t => t.points.map(v => v[1])), 'stand tile heights');
    return [Math.floor(y.min), Math.ceil(y.max)];
};

const round1 = (n: number) => Math.round(n * 10) / 10;

function toLandmark(pin: GeSetupPin): MapLandmark {
    const hidden = pin.hiddenDifficulties;
    const [only] = hidden ?? [];
    const hiddenWhen: Condition | undefined =
        hidden && hidden.length > 0
            ? hidden.length === 1 && only
                ? { difficulty: only }
                : { any: hidden.map(difficulty => ({ difficulty })) }
            : undefined;
    return {
        id: pin.id,
        label: pin.label,
        world: [round1(pin.pos[0]), round1(pin.pos[1]), round1(pin.pos[2])],
        kind: pin.kind,
        ...(pin.tint ? { tint: pin.tint } : {}),
        ...(pin.spoilerFree !== undefined ? { spoilerFree: pin.spoilerFree } : {}),
        ...(hiddenWhen ? { hiddenWhen } : {}),
        ...(pin.collectedBy ? { collectedBy: pin.collectedBy } : {}),
        ...(pin.requiresObjective ? { requiresObjective: pin.requiresObjective } : {}),
        ...(pin.context ? { context: pin.context } : {}),
    };
}

function pinFloorIndex(pin: GeSetupPin, floors: readonly Floor[], yRanges: ReadonlyArray<[number, number]>): number {
    if (pin.room !== undefined) {
        const byRoom = floors.findIndex(f => f.rooms.includes(pin.room ?? -1));
        if (byRoom >= 0) return byRoom;
    }
    let bestIdx = 0;
    let bestDist = Infinity;
    yRanges.forEach(([low, high], idx) => {
        const dist = pin.pos[1] < low ? low - pin.pos[1] : pin.pos[1] > high ? pin.pos[1] - high : 0;
        if (dist < bestDist) {
            bestDist = dist;
            bestIdx = idx;
        }
    });
    return bestIdx;
}

/** A stage's floorplans (one per floor) and its location, with its objectives (objectives.ts). */
export function stageToLocation(
    opts: { id: string; name: string; act?: string; objectives?: ObjectiveMeta[] },
    tiles: readonly StanTile[],
    setupPins: readonly GeSetupPin[] = [],
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: GeLocation } {
    if (tiles.length === 0) throw new Error(`${opts.id}: no stand tiles`);
    const floors = floorsOf(tiles);
    const yRanges = floors.map(floor => yRangeOf(floor.tiles));
    const pinsByFloor = floors.map((): MapLandmark[] => []);
    for (const pin of setupPins) {
        pinsByFloor[pinFloorIndex(pin, floors, yRanges)]?.push(toLandmark(pin));
    }
    const p = projectionFor(tiles.flatMap(t => t.points));
    const shown = shownOnFloors(floors);
    const layerId = (i: number) => (floors.length === 1 ? opts.id : `${opts.id}-floor-${i + 1}`);
    return {
        drawings: shown.map((s, i) => ({ id: layerId(i), drawing: floorDrawing(p, floors, i, s) })),
        location: {
            name: opts.name,
            ...(opts.act ? { act: opts.act } : {}),
            ...(opts.objectives?.length ? { objectives: opts.objectives } : {}),
            map: {
                viewBox: [p.width, p.height],
                hysteresisMs: HYSTERESIS_MS,
                layers: floors.map((floor, i) => ({
                    id: layerId(i),
                    name: floors.length === 1 ? opts.name : `Floor ${i + 1}`,
                    priority: i + 1,
                    rooms: floor.rooms,
                    yRange: yRanges[i] ?? yRangeOf(floor.tiles),
                    svg: `maps/${layerId(i)}.svg`,
                    affine: affineOf(p),
                    headingOffsetDeg: HEADING_OFFSET_DEG,
                    headingSign: 1,
                    landmarks: padWithCalibration(p, pinsByFloor[i] ?? []),
                })),
            },
        },
    };
}

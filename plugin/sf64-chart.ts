import type { Condition, FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { planetFlag } from './star-fox-64.js';
import { LEVELS, PATHS, SAVE_SLOTS, type SaveSlotId } from './sf64-data.js';
import { LEVEL_MAPS } from './sf64-level.js';

/*
 * The Lylat system as a route chart: planets by stage, bottom (Corneria) to top (Venom), easy
 * routes to the left and hard ones to the right, joined by the map's paths in their colours. A
 * schematic drawn from the route facts (sf64-data PATHS), not the game's own map: the map screen
 * shows it (levels have their own maps, sf64-map), and each planet's pin counts as collected once its medal is in the save.
 */

export const CHART_ID = 'lylat';
const STAGE_GAP = 100;
const COLUMN_GAP = 100;
const PADDING = 60;
const PLANET_RADIUS = 18;
const PLANET_SIDES = 20;

/* each planet's stage (1 Corneria … 7 Venom) and column (-2 left … 2 right), and its save slots */
const PLANETS: ReadonlyArray<{ name: string; stage: number; column: number; slots: SaveSlotId[] }> = [
    { name: 'Corneria', stage: 1, column: 0, slots: ['corneria'] },
    { name: 'Meteo', stage: 2, column: -1, slots: ['meteo'] },
    { name: 'Sector Y', stage: 2, column: 1, slots: ['sector-y'] },
    { name: 'Fortuna', stage: 3, column: -2, slots: ['fortuna'] },
    { name: 'Katina', stage: 3, column: 0, slots: ['katina'] },
    { name: 'Aquas', stage: 3, column: 2, slots: ['aquas'] },
    { name: 'Sector X', stage: 4, column: -2, slots: ['sector-x'] },
    { name: 'Solar', stage: 4, column: 0, slots: ['solar'] },
    { name: 'Zoness', stage: 4, column: 2, slots: ['zoness'] },
    { name: 'Titania', stage: 5, column: -2, slots: ['titania'] },
    { name: 'Macbeth', stage: 5, column: 0, slots: ['macbeth'] },
    { name: 'Sector Z', stage: 5, column: 2, slots: ['sector-z'] },
    { name: 'Bolse', stage: 6, column: -1, slots: ['bolse'] },
    { name: 'Area 6', stage: 6, column: 1, slots: ['area-6'] },
    { name: 'Venom', stage: 7, column: 0, slots: ['venom-bolse', 'venom-area-6'] },
];

const COLOURS = {
    background: '#060914',
    planet: '#1e293b',
    planetEdge: '#cbd5e1',
    blue: '#60a5fa',
    yellow: '#facc15',
    red: '#f87171',
};

/* the chart is drawn in its own coordinates */
const IDENTITY: [number, number, number, number, number, number] = [1, 0, 0, 0, 1, 0];
const MAX_STAGE = 7;
const MAX_COLUMN = 2;
const width = 2 * PADDING + 2 * MAX_COLUMN * COLUMN_GAP;
const height = 2 * PADDING + (MAX_STAGE - 1) * STAGE_GAP;

/* chart coordinates (x right, z down, as the layer's identity-like affine reads them) */
const worldOf = (p: { stage: number; column: number }): [number, number, number] => [
    PADDING + (p.column + MAX_COLUMN) * COLUMN_GAP,
    0,
    PADDING + (MAX_STAGE - p.stage) * STAGE_GAP,
];

function planetNamed(name: string) {
    const planet = PLANETS.find(p => p.name === name);
    if (!planet) throw new Error(`no planet ${name} on the chart`);
    return planet;
}

const circle = ([x, , z]: [number, number, number]) =>
    `M${Array.from({ length: PLANET_SIDES }, (_, i) => {
        const a = (i / PLANET_SIDES) * 2 * Math.PI;
        return `${(x + PLANET_RADIUS * Math.cos(a)).toFixed(1)} ${(z + PLANET_RADIUS * Math.sin(a)).toFixed(1)}`;
    }).join('L')}Z`;

function pathLayer(kind: 'blue' | 'yellow' | 'red', warp: boolean): FloorplanLayer {
    const paths = PATHS.filter(([k]) => k === (warp ? `${kind} warp` : kind)).map(([, from, to]) => {
        const [x1, , z1] = worldOf(planetNamed(from));
        const [x2, , z2] = worldOf(planetNamed(to));
        return `M${x1} ${z1}L${x2} ${z2}`;
    });
    return {
        stroke: COLOURS[kind],
        strokeWidth: warp ? 2 : 5,
        strokeOpacity: warp ? 0.6 : 0.9,
        lineCap: 'round',
        paths,
    };
}

export function chartDrawing(): FloorplanDrawing {
    return {
        width,
        height,
        background: COLOURS.background,
        layers: [
            ...(['blue', 'yellow', 'red'] as const).flatMap(kind => [pathLayer(kind, false), pathLayer(kind, true)]),
            { fill: COLOURS.planet, paths: PLANETS.map(p => circle(worldOf(p))) },
            { stroke: COLOURS.planetEdge, strokeWidth: 2, paths: PLANETS.map(p => circle(worldOf(p))) },
        ],
    };
}

const medalOf = (slots: readonly SaveSlotId[]): Condition =>
    slots.length === 1
        ? { flag: planetFlag(slots[0] ?? '', 'normalMedal') }
        : { any: slots.map(s => ({ flag: planetFlag(s, 'normalMedal') })) };

function chartLandmarks(): MapLandmark[] {
    return PLANETS.map(p => {
        const hits = p.slots.map(s => SAVE_SLOTS.find(slot => slot.id === s)?.medalHits);
        return {
            id: p.name.toLowerCase().replace(' ', '-'),
            label: p.name,
            world: worldOf(p),
            kind: 'objective' as const,
            spoilerFree: true,
            collectedBy: medalOf(p.slots),
            context: `Stage ${p.stage} of 7. Medal: ${hits[0] ?? '?'} hits with Falco, Slippy and Peppy still flying.`,
        };
    });
}

/* Location names for the chart: each level the game reports, and the map screen. */
const LEVEL_NAMES: Readonly<Record<string, string>> = {
    map: 'Lylat system',
    training: 'Training',
    'venom-1': 'Venom',
    'venom-andross': 'Venom: Andross',
    'venom-2': 'Venom (from Area 6)',
    versus: 'Versus',
};

const nameOf = (id: string) =>
    LEVEL_NAMES[id] ?? SAVE_SLOTS.find(s => s.id === id)?.name ?? id;

/** The chart, and a location for the map screen and every level without its own map (unused
 * level slots are left out). */
export function chartLocations(): { drawing: FloorplanDrawing; locations: Array<[string, LocalManifest['locations'][string]]> } {
    const ids = ['map', ...LEVELS.filter(l => !l.id.startsWith('level-') && !LEVEL_MAPS[l.id]).map(l => l.id)];
    const layer = {
        id: CHART_ID,
        name: 'Lylat routes',
        priority: 1,
        rooms: [],
        svg: `maps/${CHART_ID}.svg`,
        affine: IDENTITY,
        headingOffsetDeg: 0,
        headingSign: 1 as const,
        landmarks: chartLandmarks(),
    };
    return {
        drawing: chartDrawing(),
        locations: ids.map(id => [
            id,
            { name: nameOf(id), map: { viewBox: [width, height], hysteresisMs: 500, layers: [layer] } },
        ]),
    };
}

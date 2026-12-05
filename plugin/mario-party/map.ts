import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import type { Mp1Board } from './data.js';
import { SPACE_TYPE, type Mp1BoardSpaces, type Mp1Space } from './spaces.js';
import { affineOf, PADDING, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 } from '../topdown.js';

/*
 * A Mario Party board drawn from above in the players' own coordinates (`player_obj->coords`):
 * world x runs right and z down. Each chain the game walks is a path, with a chevron for the way
 * players go; the joins between chains (forks, merges and the end of the loop) are set by each
 * board's code, which isn't read, so a chain's last space is joined, faintly, to the nearest space
 * of another chain within a short reach. Every space a player can see is a token coloured by kind.
 */

/* Longest step a walked chain takes: 610 (DK's Jungle Adventure). The lists some boards keep as
 * chains (DK's boulder spots, Bowser's two lists of spaces) step 1010 and more. */
const WALK_STEP_MAX_WORLD = 750;
/* A chain's end sits one step or two from where the board code sends the player next. */
const JOIN_REACH_WORLD = 500;
/* How far off its space a player waits (func_8004CB70 adds D_800C51C0[player], ±60 in x and z,
 * to every player but the one whose turn it is). */
export const PLAYER_STANDOFF_WORLD = 60;
const HYSTERESIS_MS = 300;
const SPACE_RADIUS_PX = 7;
const STAR_RING_RADIUS_PX = 11;
const CHEVRON_PX = 3;
const MIN_TICK_SPAN_PX = SPACE_RADIUS_PX * 3;

export const COLOURS = {
    background: '#111821',
    pathCurb: '#374a5f',
    path: '#5d748f',
    join: '#94a3b8',
    chevron: '#cbd5e1',
    outline: '#0f172a',
    starRing: '#fde047',
};

/** Each visible kind's fill (`enum SpaceTypes`); invisible spaces are path corners, not drawn. */
export const SPACE_FILLS: Readonly<Record<number, string>> = {
    [SPACE_TYPE.blue]: '#3b82f6',
    [SPACE_TYPE.red]: '#ef4444',
    [SPACE_TYPE.minigame]: '#a855f7',
    [SPACE_TYPE.happening]: '#22c55e',
    [SPACE_TYPE.star]: '#facc15',
    [SPACE_TYPE.chance]: '#14b8a6',
    [SPACE_TYPE.start]: '#f8fafc',
    [SPACE_TYPE.mushroom]: '#fb923c',
    [SPACE_TYPE.bowser]: '#7f1d1d',
};

export type Mp1Location = LocalManifest['locations'][string];

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const flatDistance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

function spaceAt(spaces: readonly Mp1Space[], index: number): Mp1Space {
    const space = spaces[index];
    if (!space) throw new Error(`no space ${index}`);
    return space;
}

/** The chains players walk: those whose every step is a step, not a jump across the board. */
export function walkedChains(board: Mp1BoardSpaces): number[][] {
    const longestStep = (chain: readonly number[]) =>
        Math.max(0, ...chain.slice(1).map((index, k) => flatDistance(spaceAt(board.spaces, chain[k] ?? index).pos, spaceAt(board.spaces, index).pos)));
    return board.chains.filter(chain => longestStep(chain) <= WALK_STEP_MAX_WORLD);
}

const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Each walked step, once, in the direction it is walked. */
export function chainSteps(chains: readonly number[][]): Array<[number, number]> {
    const seen = new Set<string>();
    const steps: Array<[number, number]> = [];
    for (const chain of chains) {
        for (let k = 1; k < chain.length; k++) {
            const a = chain[k - 1];
            const b = chain[k];
            if (a === undefined || b === undefined || a === b || seen.has(edgeKey(a, b))) continue;
            seen.add(edgeKey(a, b));
            steps.push([a, b]);
        }
    }
    return steps;
}

/** Each chain's last space joined to the nearest space of another chain within reach, unless it already lies on one. */
export function chainJoins(board: Mp1BoardSpaces, chains: readonly number[][]): Array<[number, number]> {
    const joins: Array<[number, number]> = [];
    chains.forEach((chain, c) => {
        const end = chain[chain.length - 1];
        if (end === undefined) return;
        const others = new Set(chains.flatMap((other, o) => (o === c ? [] : other)));
        if (others.has(end)) return;
        const endPos = spaceAt(board.spaces, end).pos;
        let best: number | undefined;
        let bestDistance = JOIN_REACH_WORLD;
        for (const index of others) {
            const d = flatDistance(endPos, spaceAt(board.spaces, index).pos);
            if (d <= bestDistance) {
                bestDistance = d;
                best = index;
            }
        }
        if (best !== undefined) joins.push([end, best]);
    });
    return joins;
}

/* where svgAt puts a world point */
const toPx = (p: Projection, v: Vec3): [number, number] => [PADDING + (v[0] - p.minX) * p.scale, PADDING + (v[2] - p.minZ) * p.scale];

function discPath(cx: number, cy: number, r: number): string {
    const sides = 12;
    const pts = Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * 2 * Math.PI;
        return `${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`;
    });
    return `M${pts.join('L')}Z`;
}

function chevrons(p: Projection, spaces: readonly Mp1Space[], steps: ReadonlyArray<[number, number]>): string[] {
    return steps.flatMap(([a, b]) => {
        const [x1, y1] = toPx(p, spaceAt(spaces, a).pos);
        const [x2, y2] = toPx(p, spaceAt(spaces, b).pos);
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < MIN_TICK_SPAN_PX) return [];
        const [ux, uy] = [(x2 - x1) / len, (y2 - y1) / len];
        const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
        const c = CHEVRON_PX;
        return [`M${fmt(mx - ux * c - uy * c)} ${fmt(my - uy * c + ux * c)}L${fmt(mx + ux * c)} ${fmt(my + uy * c)}L${fmt(mx - ux * c + uy * c)} ${fmt(my - uy * c - ux * c)}`];
    });
}

const segment = (p: Projection, spaces: readonly Mp1Space[], [a, b]: [number, number]) =>
    `M${svgAt(p, spaceAt(spaces, a).pos)}L${svgAt(p, spaceAt(spaces, b).pos)}`;

/** The board's drawing in the projection's frame. */
export function boardToDrawing(board: Mp1BoardSpaces, p: Projection): FloorplanDrawing {
    const chains = walkedChains(board);
    const steps = chainSteps(chains);
    const stepPaths = steps.map(s => segment(p, board.spaces, s));
    const joinPaths = chainJoins(board, chains).map(j => segment(p, board.spaces, j));
    const tokens = new Map<string, string[]>();
    const outlines: string[] = [];
    const starRings: string[] = [];
    for (const space of board.spaces) {
        const fill = SPACE_FILLS[space.type];
        if (fill === undefined) continue;
        const [cx, cy] = toPx(p, space.pos);
        const disc = discPath(cx, cy, SPACE_RADIUS_PX);
        tokens.set(fill, [...(tokens.get(fill) ?? []), disc]);
        outlines.push(disc);
        if (space.type === SPACE_TYPE.star) starRings.push(discPath(cx, cy, STAR_RING_RADIUS_PX));
    }
    const ticks = chevrons(p, board.spaces, steps);
    const layers: FloorplanLayer[] = [
        ...(joinPaths.length ? [{ stroke: COLOURS.join, strokeWidth: 3, strokeOpacity: 0.45, lineCap: 'round' as const, paths: joinPaths }] : []),
        { stroke: COLOURS.pathCurb, strokeWidth: 10, lineCap: 'round', paths: stepPaths },
        { stroke: COLOURS.path, strokeWidth: 6, lineCap: 'round', paths: stepPaths },
        ...(ticks.length ? [{ stroke: COLOURS.chevron, strokeWidth: 1.5, lineCap: 'round' as const, paths: ticks }] : []),
        ...(starRings.length ? [{ stroke: COLOURS.starRing, strokeWidth: 2.5, paths: starRings }] : []),
        { stroke: COLOURS.outline, strokeWidth: 2.5, paths: outlines },
        ...[...tokens].map(([fill, paths]): FloorplanLayer => ({ fill, paths })),
    ];
    return { width: p.width, height: p.height, background: COLOURS.background, layers };
}

const rounded = (v: Vec3): Vec3 => [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];

/** Pins for the Start space and each Star space (where Toad can stand with the star). */
export function boardLandmarks(board: Mp1BoardSpaces): MapLandmark[] {
    let stars = 0;
    return board.spaces.flatMap((space, i): MapLandmark[] => {
        if (space.type === SPACE_TYPE.start) return [{ id: `start-${i}`, label: 'Start', world: rounded(space.pos), kind: 'entry', spoilerFree: true }];
        if (space.type !== SPACE_TYPE.star) return [];
        stars += 1;
        return [{ id: `star-${i}`, label: `Star space ${stars}`, world: rounded(space.pos), kind: 'poi', spoilerFree: true }];
    });
}

/** A board's drawing and its map location, under its location id. */
export function boardToLocation(spec: Mp1Board, board: Mp1BoardSpaces): { drawing: FloorplanDrawing; location: Mp1Location } {
    /* every space, invisible ones too: the board's code walks players to its event spots, and a
     * player waiting on an edge space stands off it */
    const standoffs = board.spaces.flatMap(({ pos: [x, y, z] }): Vec3[] => [
        [x - PLAYER_STANDOFF_WORLD, y, z - PLAYER_STANDOFF_WORLD],
        [x + PLAYER_STANDOFF_WORLD, y, z + PLAYER_STANDOFF_WORLD],
    ]);
    const p = projectionFor(standoffs);
    return {
        drawing: boardToDrawing(board, p),
        location: {
            name: spec.name,
            act: 'Party board',
            map: {
                viewBox: [p.width, p.height],
                hysteresisMs: HYSTERESIS_MS,
                layers: [
                    {
                        id: spec.slug,
                        name: spec.name,
                        priority: 1,
                        rooms: [],
                        svg: `maps/${spec.slug}.svg`,
                        affine: affineOf(p),
                        headingOffsetDeg: 0,
                        headingSign: 1,
                        landmarks: padWithCalibration(p, boardLandmarks(board)),
                    },
                ],
            },
        },
    };
}

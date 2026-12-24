import type { Condition, FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import type { Mp1Board } from './data.js';
import { LIVE_SPACE_TYPES, SPACE_TYPE, type Mp1BoardSpaces, type Mp1Space } from './spaces.js';
import { affineOf, padWithCalibration, projectionFor, pxAt, svgAt, type Projection, type Vec3 } from '../topdown.js';

/*
 * A Mario Party board drawn from above in the players' own coordinates (`player_obj->coords`):
 * world x runs right and z down. Each chain the game walks is a path, with a chevron for the way
 * players go. Where one chain leads into another is set by each board's code, which isn't read:
 * a chain whose last space lies on no other walked chain (nor earlier on its own) ends in a ring
 * that means "the path continues; where isn't read". Every space a player can see is a token
 * coloured by kind.
 */

/* Longest step a walked chain takes: 610 (DK's Jungle Adventure). The lists some boards keep as
 * chains (each board's `listChains`) step 1010 and more. */
const WALK_STEP_MAX_WORLD = 750;
/* How far off its space a player waits (func_8004CB70 adds D_800C51C0[player], ±60 in x and z,
 * to every player but the one whose turn it is). */
export const PLAYER_STANDOFF_WORLD = 60;
const HYSTERESIS_MS = 300;
const SPACE_RADIUS_PX = 7;
const STAR_RING_RADIUS_PX = 11;
const LOOSE_END_RADIUS_PX = 10;
const CHEVRON_PX = 3;
const MIN_TICK_SPAN_PX = SPACE_RADIUS_PX * 3;

export const COLOURS = {
    background: '#111821',
    pathCurb: '#374a5f',
    path: '#5d748f',
    looseEnd: '#f472b6',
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

function longestStep(spaces: readonly Mp1Space[], chain: readonly number[]): number {
    let longest = 0;
    for (let k = 1; k < chain.length; k++) {
        const a = chain[k - 1];
        const b = chain[k];
        if (a === undefined || b === undefined) throw new Error(`chain step ${k} has no space`);
        longest = Math.max(longest, flatDistance(spaceAt(spaces, a).pos, spaceAt(spaces, b).pos));
    }
    return longest;
}

/**
 * The chains players walk: all but the board's list chains. Throws when the step rule disagrees
 * with the list (a listed chain that steps like a path, or an unlisted one that jumps).
 */
export function walkedChains(board: Mp1BoardSpaces, listChains: readonly number[]): number[][] {
    return board.chains.filter((chain, c) => {
        const listed = listChains.includes(c);
        const jumps = longestStep(board.spaces, chain) > WALK_STEP_MAX_WORLD;
        if (listed !== jumps) throw new Error(`chain ${c} ${jumps ? 'jumps across the board but is not a list chain' : 'is a list chain but steps like a path'}`);
        return !listed;
    });
}

/** Each walked step, once per direction, the way it is walked. */
export function chainSteps(chains: readonly number[][]): Array<[number, number]> {
    const seen = new Set<string>();
    const steps: Array<[number, number]> = [];
    for (const chain of chains) {
        for (let k = 1; k < chain.length; k++) {
            const a = chain[k - 1];
            const b = chain[k];
            if (a === undefined || b === undefined) throw new Error(`chain step ${k} has no space`);
            if (a === b || seen.has(`${a}>${b}`)) continue;
            seen.add(`${a}>${b}`);
            steps.push([a, b]);
        }
    }
    return steps;
}

/** The last space of each chain that lies on no other walked chain, nor earlier on its own: where board code takes over. */
export function looseEnds(chains: readonly number[][]): number[] {
    return chains.flatMap((chain, c) => {
        const end = chain[chain.length - 1];
        if (end === undefined) throw new Error(`chain ${c} is empty`);
        const onOthers = chains.some((other, o) => o !== c && other.includes(end));
        return onOthers || chain.indexOf(end) < chain.length - 1 ? [] : [end];
    });
}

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
        const [x1, y1] = pxAt(p, spaceAt(spaces, a).pos);
        const [x2, y2] = pxAt(p, spaceAt(spaces, b).pos);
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

/** The board's drawing in the projection's frame; each of `starSpaces` gets a ring. */
export function boardToDrawing(board: Mp1BoardSpaces, chains: readonly number[][], starSpaces: readonly number[], p: Projection): FloorplanDrawingOutput {
    const steps = chainSteps(chains);
    const stepPaths = steps.map(s => segment(p, board.spaces, s));
    const endRings = looseEnds(chains).map(i => {
        const [cx, cy] = pxAt(p, spaceAt(board.spaces, i).pos);
        return discPath(cx, cy, LOOSE_END_RADIUS_PX);
    });
    const tokens = new Map<string, string[]>();
    const outlines: string[] = [];
    const starRings = starSpaces.map(i => {
        const [cx, cy] = pxAt(p, spaceAt(board.spaces, i).pos);
        return discPath(cx, cy, STAR_RING_RADIUS_PX);
    });
    for (const space of board.spaces) {
        const fill = SPACE_FILLS[space.type];
        if (fill === undefined) continue;
        const [cx, cy] = pxAt(p, space.pos);
        const disc = discPath(cx, cy, SPACE_RADIUS_PX);
        tokens.set(fill, [...(tokens.get(fill) ?? []), disc]);
        outlines.push(disc);
    }
    const ticks = chevrons(p, board.spaces, steps);
    const layers: FloorplanLayer[] = [
        { stroke: COLOURS.pathCurb, strokeWidth: 10, lineCap: 'round', paths: stepPaths },
        { stroke: COLOURS.path, strokeWidth: 6, lineCap: 'round', paths: stepPaths },
        ...(ticks.length ? [{ stroke: COLOURS.chevron, strokeWidth: 1.5, lineCap: 'round' as const, paths: ticks }] : []),
        ...(starRings.length ? [{ stroke: COLOURS.starRing, strokeWidth: 2.5, paths: starRings }] : []),
        ...(endRings.length ? [{ stroke: COLOURS.looseEnd, strokeWidth: 2, paths: endRings }] : []),
        { stroke: COLOURS.outline, strokeWidth: 2.5, paths: outlines },
        ...[...tokens].map(([fill, paths]): FloorplanLayer => ({ fill, paths })),
    ];
    return { width: p.width, height: p.height, background: COLOURS.background, layers };
}

const rounded = (v: Vec3): Vec3 => [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];

/* A star space's pin shows only while the space is a Star space now: the board's code sets the
 * others to Blue, or to type 6 where the star has already been, and back. Off a board the types
 * aren't streamed, the condition is unknown and every pin shows. */
const notStarNow = (i: number): Condition => ({ not: { byte: { set: LIVE_SPACE_TYPES, index: i, eq: SPACE_TYPE.star } } });

/** Pins for the Start space and each space the star can stand on, shown while it is there. */
export function boardLandmarks(board: Mp1BoardSpaces, starSpaces: readonly number[]): MapLandmark[] {
    const starts = board.spaces.flatMap((space, i): MapLandmark[] =>
        space.type === SPACE_TYPE.start ? [{ id: `start-${i}`, label: 'Start', world: rounded(space.pos), kind: 'entry', spoilerFree: true }] : [],
    );
    const stars = starSpaces.map(
        (i, n): MapLandmark => ({
            id: `star-${i}`,
            label: `Star space ${n + 1}`,
            world: rounded(spaceAt(board.spaces, i).pos),
            kind: 'poi',
            spoilerFree: true,
            hiddenWhen: notStarNow(i),
        }),
    );
    return [...starts, ...stars];
}

/** A board's drawing and its map location, under its location id. */
export function boardToLocation(spec: Mp1Board, board: Mp1BoardSpaces): { drawing: FloorplanDrawingOutput; location: Mp1Location } {
    /* every space, invisible ones too: the board's code walks players to its event spots, and a
     * player waiting on an edge space stands off it */
    const standoffs = board.spaces.flatMap(({ pos: [x, y, z] }): Vec3[] => [
        [x - PLAYER_STANDOFF_WORLD, y, z - PLAYER_STANDOFF_WORLD],
        [x + PLAYER_STANDOFF_WORLD, y, z + PLAYER_STANDOFF_WORLD],
    ]);
    const p = projectionFor(standoffs);
    return {
        drawing: boardToDrawing(board, walkedChains(board, spec.listChains), spec.starSpaces, p),
        location: {
            name: spec.name,
            act: spec.act,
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
                        landmarks: padWithCalibration(p, boardLandmarks(board, spec.starSpaces)),
                    },
                ],
            },
        },
    };
}

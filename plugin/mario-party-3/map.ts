import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import type { MasuBoard, MasuSpace } from './masu.js';
import { affineOf, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 } from '../topdown.js';

/*
 * A Mario Party 3 board or Duel map drawn from above: world x runs right and z runs down, matching
 * RawMasuSpace (and 2 × SpaceData.coords in RAM). A warm slate board mat sits behind stone paths
 * connecting every chain and fork/merge junction, with colour-coded polygonal space tokens and
 * gold halos on the 8 candidate Millennium Star spaces.
 */

const HYSTERESIS_MS = 300;
const BRIDGE_MAX_WORLD = 148;
const TUTORIAL_STEP_WORLD = 115;
const SPACE_SIDES = 12;
const SPACE_RADIUS_PX = 8.5;
const JUNCTION_RADIUS_PX = 5.5;
const STAR_RING_RADIUS_PX = 12.5;
const BOARD_MARGIN_PX = 16;
const GRID_STEP_PX = 100;

export const COLOURS = {
    background: '#111821',
    boardMat: '#1e2b3a',
    boardBorder: '#354a61',
    grid: '#263648',
    pathCurb: '#374a5f',
    pathFill: '#5d748f',
    arrow: '#cbd5e1',
    spaceOutline: '#0f172a',
    starHalo: '#fde047',
    start: '#f8fafc',
    blue: '#3b82f6',
    red: '#ef4444',
    happening: '#22c55e',
    chance: '#eab308',
    item: '#14b8a6',
    bank: '#a855f7',
    battle: '#f97316',
    bowser: '#dc2626',
    gameGuy: '#ec4899',
    junction: '#94a3b8',
    duelBasic: '#60a5fa',
    duelPowerUp: '#fb923c',
    duelMinigame: '#a855f7',
    duelReverse: '#f43f5e',
    p1Base: '#4ade80',
    p2Base: '#facc15',
};

export type Mp3Location = LocalManifest['locations'][string];

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const toPx = (p: Projection, [x, , z]: Vec3): [number, number] => [
    24 + (x - p.minX) * p.scale,
    24 + (z - p.minZ) * p.scale,
];

function discPath(cx: number, cy: number, r: number, sides = SPACE_SIDES): string {
    const pts: string[] = [];
    for (let i = 0; i < sides; i++) {
        const a = (i / sides) * 2 * Math.PI;
        pts.push(`${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`);
    }
    return `M${pts.join('L')}Z`;
}

function diamondPath(cx: number, cy: number, r: number): string {
    return `M${fmt(cx)} ${fmt(cy - r)}L${fmt(cx + r)} ${fmt(cy)}L${fmt(cx)} ${fmt(cy + r)}L${fmt(cx - r)} ${fmt(cy)}Z`;
}

/* Indices of spaces that belong to the playable board path (excluding off-path NPC stands). */
function playableIndices(board: MasuBoard): Set<number> {
    if (board.spec.id === 'tutorial-board') {
        /* Toad's tutorial scripts 3 short demo chains, while all non-type-3 spaces form the board */
        return new Set(board.spaces.flatMap((s, i) => (s.spaceType !== 3 ? [i] : [])));
    }
    return new Set(board.chains.flat());
}

/* Directed board edges: intra-chain steps plus physical fork/merge bridges between chains. */
function boardEdges(board: MasuBoard, playable: ReadonlySet<number>): Array<[number, number]> {
    const edges: Array<[number, number]> = [];
    const seen = new Set<string>();
    const push = (a: number, b: number) => {
        const k = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (a !== b && !seen.has(k)) {
            seen.add(k);
            edges.push([a, b]);
        }
    };
    if (board.spec.id === 'tutorial-board') {
        const ids = [...playable];
        for (const a of ids) {
            const pa = board.spaces[a]?.pos;
            if (!pa) continue;
            for (const b of ids) {
                const pb = board.spaces[b]?.pos;
                if (!pb || b <= a) continue;
                const dx = Math.abs(pa[0] - pb[0]);
                const dz = Math.abs(pa[2] - pb[2]);
                if ((dx < 20 || dz < 20) && Math.hypot(dx, dz) <= TUTORIAL_STEP_WORLD) push(a, b);
            }
        }
        return edges;
    }
    for (const chain of board.chains) {
        for (let i = 0; i + 1 < chain.length; i++) {
            const a = chain[i];
            const b = chain[i + 1];
            if (a !== undefined && b !== undefined) push(a, b);
        }
        if (board.chains.length === 1 && chain.length > 2) {
            const first = chain[0];
            const last = chain[chain.length - 1];
            if (first !== undefined && last !== undefined) push(last, first);
        }
    }
    /* Connect each chain's start and end to the nearest space on another chain within walkway reach */
    for (const chain of board.chains) {
        const own = new Set(chain);
        const first = chain[0];
        const last = chain[chain.length - 1];
        for (const endIdx of [first, last]) {
            if (endIdx === undefined) continue;
            const pe = board.spaces[endIdx]?.pos;
            if (!pe) continue;
            let best = -1;
            let bestDist = BRIDGE_MAX_WORLD;
            for (const j of playable) {
                if (own.has(j)) continue;
                const pj = board.spaces[j]?.pos;
                if (!pj) continue;
                const d = Math.hypot(pe[0] - pj[0], pe[2] - pj[2]);
                if (d <= bestDist) {
                    bestDist = d;
                    best = j;
                }
            }
            if (best >= 0) push(endIdx === first ? best : endIdx, endIdx === first ? endIdx : best);
        }
    }
    return edges;
}

function partySpaceStyle(s: MasuSpace): { fill: string; junction?: boolean } {
    switch (s.spaceType) {
        case 0:
            return { fill: COLOURS.start };
        case 1:
            return { fill: COLOURS.blue };
        case 2:
            return { fill: COLOURS.red };
        case 4:
            return { fill: COLOURS.happening };
        case 5:
            return { fill: COLOURS.chance };
        case 6:
            return { fill: COLOURS.item };
        case 7:
            return { fill: COLOURS.bank };
        case 9:
            return { fill: COLOURS.battle };
        case 12:
            return { fill: COLOURS.bowser };
        case 14:
            return { fill: COLOURS.starHalo };
        case 15:
            return { fill: COLOURS.gameGuy };
        default:
            return { fill: COLOURS.junction, junction: true };
    }
}

function duelSpaceStyle(s: MasuSpace): { fill: string; junction?: boolean } {
    switch (s.spaceType) {
        case 2:
            return { fill: COLOURS.happening };
        case 3:
            return { fill: COLOURS.gameGuy };
        case 5:
            return { fill: COLOURS.duelReverse };
        case 6:
            return { fill: COLOURS.duelBasic };
        case 7:
            return { fill: COLOURS.p2Base };
        case 8:
            return { fill: COLOURS.duelMinigame };
        case 9:
            return { fill: COLOURS.p1Base };
        case 10:
            return { fill: COLOURS.duelPowerUp };
        default:
            return { fill: COLOURS.junction, junction: true };
    }
}

function matLayers(p: Projection): FloorplanLayer[] {
    const left = BOARD_MARGIN_PX;
    const right = p.width - BOARD_MARGIN_PX;
    const top = BOARD_MARGIN_PX;
    const bottom = p.height - BOARD_MARGIN_PX;
    const rect = `M${left} ${top}H${right}V${bottom}H${left}Z`;
    const grid: string[] = [];
    for (let x = left + GRID_STEP_PX; x < right; x += GRID_STEP_PX) grid.push(`M${x} ${top}V${bottom}`);
    for (let y = top + GRID_STEP_PX; y < bottom; y += GRID_STEP_PX) grid.push(`M${left} ${y}H${right}`);
    return [
        { fill: COLOURS.boardMat, paths: [rect] },
        ...(grid.length ? [{ stroke: COLOURS.grid, strokeWidth: 1, paths: grid }] : []),
        { stroke: COLOURS.boardBorder, strokeWidth: 2, paths: [rect] },
    ];
}

function directionTicks(p: Projection, board: MasuBoard, edges: ReadonlyArray<[number, number]>): string[] {
    const ticks: string[] = [];
    for (const [a, b] of edges) {
        const pa = board.spaces[a]?.pos;
        const pb = board.spaces[b]?.pos;
        if (!pa || !pb) continue;
        const [x1, y1] = toPx(p, pa);
        const [x2, y2] = toPx(p, pb);
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < SPACE_RADIUS_PX * 2.8) continue;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const ux = (x2 - x1) / len;
        const uy = (y2 - y1) / len;
        const nx = -uy;
        const ny = ux;
        ticks.push(
            `M${fmt(mx - ux * 3 + nx * 3)} ${fmt(my - uy * 3 + ny * 3)}L${fmt(mx + ux * 3)} ${fmt(my + uy * 3)}L${fmt(mx - ux * 3 - nx * 3)} ${fmt(my - uy * 3 - ny * 3)}`,
        );
    }
    return ticks;
}

/** Builds a board's vector floorplan drawing. */
export function boardToDrawing(board: MasuBoard, p: Projection): FloorplanDrawingOutput {
    const playable = playableIndices(board);
    const edges = boardEdges(board, playable);
    const edgePaths = edges.flatMap(([a, b]) => {
        const pa = board.spaces[a]?.pos;
        const pb = board.spaces[b]?.pos;
        return pa && pb ? [`M${svgAt(p, pa)}L${svgAt(p, pb)}`] : [];
    });
    const ticks = directionTicks(p, board, edges);
    const starSet = new Set(board.starSpaces);
    const byFill = new Map<string, string[]>();
    const outlines: string[] = [];
    const starRings: string[] = [];

    for (const idx of playable) {
        const space = board.spaces[idx];
        if (!space) continue;
        const [cx, cy] = toPx(p, space.pos);
        const style = board.spec.mode === 'party' ? partySpaceStyle(space) : duelSpaceStyle(space);
        const shape = style.junction ? diamondPath(cx, cy, JUNCTION_RADIUS_PX) : discPath(cx, cy, SPACE_RADIUS_PX);
        const list = byFill.get(style.fill) ?? [];
        list.push(shape);
        byFill.set(style.fill, list);
        outlines.push(shape);
        if (starSet.has(idx)) starRings.push(discPath(cx, cy, STAR_RING_RADIUS_PX));
    }

    const layers: FloorplanLayer[] = [...matLayers(p)];
    if (edgePaths.length) {
        layers.push(
            { stroke: COLOURS.pathCurb, strokeWidth: 11, lineCap: 'round', paths: edgePaths },
            { stroke: COLOURS.pathFill, strokeWidth: 7, lineCap: 'round', paths: edgePaths },
        );
    }
    if (ticks.length) layers.push({ stroke: COLOURS.arrow, strokeWidth: 1.5, lineCap: 'round', paths: ticks });
    if (starRings.length) layers.push({ stroke: COLOURS.starHalo, strokeWidth: 2.5, paths: starRings });
    if (outlines.length) layers.push({ stroke: COLOURS.spaceOutline, strokeWidth: 2.5, paths: outlines });
    for (const [fill, paths] of byFill.entries()) layers.push({ fill, fillRule: 'nonzero', paths });

    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers,
    };
}

const round3 = (v: Vec3): Vec3 => [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];

/** Key board landmarks: Start, Star candidate spots, Bank, Bowser, Game Guy, Chance Time & Duel bases/Belltop. */
export function boardLandmarks(board: MasuBoard): MapLandmark[] {
    const pins: MapLandmark[] = [];
    const playable = playableIndices(board);
    if (board.spec.mode === 'party') {
        board.spaces.forEach((s, i) => {
            if (!playable.has(i)) return;
            if (s.spaceType === 0)
                pins.push({ id: `start-${i}`, label: 'Start', world: round3(s.pos), kind: 'entry', spoilerFree: true });
            else if (s.spaceType === 7)
                pins.push({ id: `bank-${i}`, label: 'Koopa Bank', world: round3(s.pos), kind: 'poi', spoilerFree: true });
            else if (s.spaceType === 12)
                pins.push({ id: `bowser-${i}`, label: 'Bowser space', world: round3(s.pos), kind: 'poi', spoilerFree: true });
            else if (s.spaceType === 15)
                pins.push({ id: `gameguy-${i}`, label: 'Game Guy', world: round3(s.pos), kind: 'poi', spoilerFree: true });
        });
        board.starSpaces.forEach((spaceIdx, slot) => {
            const s = board.spaces[spaceIdx];
            if (s) {
                pins.push({
                    id: `star-spot-${slot + 1}`,
                    label: board.starSpaces.length === 1 ? 'Millennium Star' : `Star spot ${slot + 1}`,
                    world: round3(s.pos),
                    kind: 'poi',
                    spoilerFree: true,
                });
            }
        });
    } else {
        board.spaces.forEach((s, i) => {
            if (s.spaceType === 9)
                pins.push({ id: `p1-base-${i}`, label: 'P1 Base', world: round3(s.pos), kind: 'entry', spoilerFree: true });
            else if (s.spaceType === 7)
                pins.push({ id: `p2-base-${i}`, label: 'P2 Base', world: round3(s.pos), kind: 'entry', spoilerFree: true });
        });
        if (board.spec.belltopSpace !== undefined) {
            const bell = board.spaces[board.spec.belltopSpace];
            if (bell) pins.push({ id: 'belltop', label: 'Belltop', world: round3(bell.pos), kind: 'poi', spoilerFree: true });
        }
    }
    return pins;
}

/** Converts a parsed `MasuBoard` into its `FloorplanDrawingOutput` and `LocalManifest` location. */
export function boardToLocation(board: MasuBoard): { drawing: FloorplanDrawingOutput; location: Mp3Location } {
    const playable = playableIndices(board);
    const pts = [...playable].map(i => board.spaces[i]?.pos).filter((v): v is Vec3 => v !== undefined);
    if (pts.length < 2) throw new Error(`${board.spec.id}: too few playable spaces`);
    const p = projectionFor(pts);
    return {
        drawing: boardToDrawing(board, p),
        location: {
            name: board.spec.name,
            act: board.spec.mode === 'party' ? 'Party Mode' : 'Duel Mode',
            map: {
                viewBox: [p.width, p.height],
                hysteresisMs: HYSTERESIS_MS,
                layers: [
                    {
                        id: board.spec.id,
                        name: board.spec.name,
                        priority: 1,
                        rooms: [],
                        svg: `maps/${board.spec.id}.svg`,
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

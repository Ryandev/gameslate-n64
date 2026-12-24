import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { PLATFORMS_FIRST, type SsbLocationSpec } from './data.js';
import { GRKIND_RACE_TO_FINISH, type SsbStageRoom, type SsbSegment } from './stage.js';

/*
 * 2D stage floorplan generator for Super Smash Bros. (`NALE.0`):
 * - Projects Smash 2D `(x, y)` (`+Y` up) to GameSlate world `[x, y, -y]` so higher platforms sit
 *   higher on screen (`v = world.z * scale + dz = -y * scale + dz`).
 * - Renders camera arena mat + reference grid, clipped true-scale KO blast-zone border, stitched
 *   solid terrain bodies + structural floor slabs, walkable cyan floor caps, amber pass-through
 *   semi-solids, emerald warp pipes, gold target/goal decks, red fire/spike hazards, white grab
 *   ledges, Break-the-Targets bullseyes, and stage bumpers.
 */

const VIEW_W = 1400;
const VIEW_H = 800;
const PAD_PX = 48;
const GRID_STEP_PX = 120;
const HYSTERESIS_MS = 200;
const MIN_LANDMARKS = 3;

export const SSB_COLOURS = {
    background: '#0f1722',
    arenaMat: '#182534',
    arenaGrid: '#213246',
    cameraBorder: '#35506e',
    blastBorder: '#dc2626',
    terrainFill: '#293c52',
    floorSlab: '#364f6b',
    wallStroke: '#526d8a',
    floorCap: '#7dd3fc',
    semiSolid: '#eab308',
    semiSupport: '#854d0e',
    pipeCap: '#22c55e',
    goalPad: '#facc15',
    hazard: '#ef4444',
    bumperFill: '#f97316',
    bumperRing: '#fde047',
    targetOuter: '#ef4444',
    targetInner: '#f8fafc',
    ledgeHook: '#f8fafc',
} as const;

type SsbLocation = NonNullable<LocalManifest['locations']>[string];
type Vec3 = [number, number, number];

interface Fit2D {
    readonly scale: number;
    readonly dx: number;
    readonly dz: number;
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

export function toSsbWorld(x: number, y: number): Vec3 {
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(-y * 10) / 10];
}

function fitStageRoom(room: SsbStageRoom): Fit2D {
    let minX = Math.min(room.cameraBounds.left, room.cameraBounds.right);
    let maxX = Math.max(room.cameraBounds.left, room.cameraBounds.right);
    let minY = Math.min(room.cameraBounds.bottom, room.cameraBounds.top);
    let maxY = Math.max(room.cameraBounds.bottom, room.cameraBounds.top);

    const include = (x: number, y: number) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    };

    for (const seg of room.segments) {
        include(seg.x1, seg.y1);
        include(seg.x2, seg.y2);
    }
    for (const obj of room.mapObjs) include(obj.x, obj.y);
    for (const t of room.targets) include(t.x, t.y);
    for (const b of room.bumpers) include(b.x, b.y);

    /* If blast bounds are close to camera bounds (within 35% span, e.g. Bonus stages), fit them too */
    const spanX0 = Math.max(400, maxX - minX);
    const spanY0 = Math.max(300, maxY - minY);
    if (room.blastBounds.right - room.blastBounds.left <= spanX0 * 1.45) {
        include(room.blastBounds.left, minY);
        include(room.blastBounds.right, maxY);
    }
    if (room.blastBounds.top - room.blastBounds.bottom <= spanY0 * 1.45) {
        include(minX, room.blastBounds.bottom);
        include(maxX, room.blastBounds.top);
    }

    const minZ = -maxY;
    const maxZ = -minY;
    const spanX = Math.max(400, maxX - minX);
    const spanZ = Math.max(300, maxZ - minZ);
    const availW = VIEW_W - PAD_PX * 2;
    const availH = VIEW_H - PAD_PX * 2;
    const scale = Math.min(availW / spanX, availH / spanZ);
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;

    return {
        scale,
        dx: VIEW_W * 0.5 - cx * scale,
        dz: VIEW_H * 0.5 - cz * scale,
        minX,
        maxX,
        minZ,
        maxZ,
    };
}

const pxU = (fit: Fit2D, x: number): number => r1(x * fit.scale + fit.dx);
const pxV = (fit: Fit2D, y: number): number => r1(-y * fit.scale + fit.dz);

function rectPath(u0: number, v0: number, u1: number, v1: number): string {
    const left = r1(Math.min(u0, u1));
    const right = r1(Math.max(u0, u1));
    const top = r1(Math.min(v0, v1));
    const bottom = r1(Math.max(v0, v1));
    return `M${left} ${top}H${right}V${bottom}H${left}Z`;
}

function stitchSolidBodies(segments: readonly SsbSegment[], fit: Fit2D): string[] {
    const byYakumono = new Map<number, SsbSegment[]>();
    for (const seg of segments) {
        if (seg.kind === 'semi_solid') continue;
        let list = byYakumono.get(seg.yakumonoId);
        if (!list) {
            list = [];
            byYakumono.set(seg.yakumonoId, list);
        }
        list.push(seg);
    }

    const paths: string[] = [];
    const keyOf = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;

    for (const list of byYakumono.values()) {
        /* Build undirected adjacency across solid outer segments to trace closed loops */
        const adj = new Map<string, Array<{ edgeIdx: number; toKey: string; x: number; y: number }>>();
        const coords = new Map<string, { x: number; y: number }>();

        list.forEach((seg, idx) => {
            const k1 = keyOf(seg.x1, seg.y1);
            const k2 = keyOf(seg.x2, seg.y2);
            if (k1 === k2) return;
            coords.set(k1, { x: seg.x1, y: seg.y1 });
            coords.set(k2, { x: seg.x2, y: seg.y2 });
            const a1 = adj.get(k1) ?? [];
            a1.push({ edgeIdx: idx, toKey: k2, x: seg.x2, y: seg.y2 });
            adj.set(k1, a1);
            const a2 = adj.get(k2) ?? [];
            a2.push({ edgeIdx: idx, toKey: k1, x: seg.x1, y: seg.y1 });
            adj.set(k2, a2);
        });

        const used = new Set<number>();
        for (const [i, startSeg] of list.entries()) {
            if (used.has(i)) continue;
            const startKey = keyOf(startSeg.x1, startSeg.y1);
            let currKey = keyOf(startSeg.x2, startSeg.y2);
            if (startKey === currKey) continue;

            used.add(i);
            const ring: Array<{ x: number; y: number }> = [
                { x: startSeg.x1, y: startSeg.y1 },
                { x: startSeg.x2, y: startSeg.y2 },
            ];
            let closed = false;
            for (let step = 0; step < list.length + 2; step++) {
                if (currKey === startKey && ring.length >= 4) {
                    closed = true;
                    break;
                }
                const nexts = (adj.get(currKey) ?? []).filter(e => !used.has(e.edgeIdx));
                const chosen = nexts.find(e => e.toKey === startKey && ring.length >= 3) ?? nexts[0];
                if (!chosen) break;
                used.add(chosen.edgeIdx);
                currKey = chosen.toKey;
                ring.push({ x: chosen.x, y: chosen.y });
                if (currKey === startKey && ring.length >= 4) {
                    closed = true;
                    break;
                }
            }

            if (closed && ring.length >= 4) {
                const pts = ring.slice(0, -1);
                const d =
                    pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${pxU(fit, p.x)} ${pxV(fit, p.y)}`).join('') + 'Z';
                paths.push(d);
            }
        }
    }

    return paths;
}

function floorSlabPaths(segments: readonly SsbSegment[], fit: Fit2D): string[] {
    const slabPx = 10;
    const out: string[] = [];
    for (const seg of segments) {
        if (seg.kind !== 'floor' && seg.kind !== 'pipe' && seg.kind !== 'goal_pad' && seg.kind !== 'hazard') continue;
        const u1 = pxU(fit, seg.x1);
        const v1 = pxV(fit, seg.y1);
        const u2 = pxU(fit, seg.x2);
        const v2 = pxV(fit, seg.y2);
        if (Math.hypot(u2 - u1, v2 - v1) < 1) continue;
        out.push(`M${u1} ${v1}L${u2} ${v2}L${u2} ${r1(v2 + slabPx)}L${u1} ${r1(v1 + slabPx)}Z`);
    }
    return out;
}

function segmentStrokePaths(segments: readonly SsbSegment[], kinds: ReadonlySet<SsbSegment['kind']>, fit: Fit2D): string[] {
    const out: string[] = [];
    for (const seg of segments) {
        if (!kinds.has(seg.kind)) continue;
        const u1 = pxU(fit, seg.x1);
        const v1 = pxV(fit, seg.y1);
        const u2 = pxU(fit, seg.x2);
        const v2 = pxV(fit, seg.y2);
        out.push(`M${u1} ${v1}L${u2} ${v2}`);
    }
    return out;
}

function semiSupportTicks(segments: readonly SsbSegment[], fit: Fit2D): string[] {
    const out: string[] = [];
    for (const seg of segments) {
        if (seg.kind !== 'semi_solid') continue;
        const u1 = pxU(fit, seg.x1);
        const v1 = pxV(fit, seg.y1);
        const u2 = pxU(fit, seg.x2);
        const v2 = pxV(fit, seg.y2);
        const len = Math.hypot(u2 - u1, v2 - v1);
        const count = Math.max(2, Math.min(8, Math.floor(len / 28)));
        for (let i = 0; i <= count; i++) {
            const t = count === 0 ? 0.5 : i / count;
            const u = r1(u1 + (u2 - u1) * t);
            const v = r1(v1 + (v2 - v1) * t);
            out.push(`M${u} ${v}V${r1(v + 5)}`);
        }
    }
    return out;
}

function blastZonePaths(room: SsbStageRoom, fit: Fit2D): string[] {
    const uL = pxU(fit, room.blastBounds.left);
    const uR = pxU(fit, room.blastBounds.right);
    const vT = pxV(fit, room.blastBounds.top);
    const vB = pxV(fit, room.blastBounds.bottom);

    const clampU = (u: number) => r1(Math.max(8, Math.min(VIEW_W - 8, u)));
    const clampV = (v: number) => r1(Math.max(8, Math.min(VIEW_H - 8, v)));

    const cL = clampU(uL);
    const cR = clampU(uR);
    const cT = clampV(vT);
    const cB = clampV(vB);

    const paths: string[] = [];
    /* Draw full true-position blast edges when inside the viewport; corner brackets otherwise */
    if (vT >= 8 && vT <= VIEW_H - 8) paths.push(`M${cL} ${r1(vT)}H${cR}`);
    if (vB >= 8 && vB <= VIEW_H - 8) paths.push(`M${cL} ${r1(vB)}H${cR}`);
    if (uL >= 8 && uL <= VIEW_W - 8) paths.push(`M${r1(uL)} ${cT}V${cB}`);
    if (uR >= 8 && uR <= VIEW_W - 8) paths.push(`M${r1(uR)} ${cT}V${cB}`);

    /* Always draw subtle corner brackets at the clamped KO frame so blast orientation is clear */
    const tick = 18;
    paths.push(
        `M${cL} ${r1(cT + tick)}V${cT}H${r1(cL + tick)}`,
        `M${r1(cR - tick)} ${cT}H${cR}V${r1(cT + tick)}`,
        `M${cL} ${r1(cB - tick)}V${cB}H${r1(cL + tick)}`,
        `M${r1(cR - tick)} ${cB}H${cR}V${r1(cB - tick)}`,
    );
    return paths;
}

function diamondPath(u: number, v: number, r: number): string {
    return `M${u} ${r1(v - r)}L${r1(u + r)} ${v}L${u} ${r1(v + r)}L${r1(u - r)} ${v}Z`;
}

function octagonPath(u: number, v: number, r: number): string {
    const k = r * 0.7071;
    const pts: Array<[number, number]> = [
        [u, v - r],
        [u + k, v - k],
        [u + r, v],
        [u + k, v + k],
        [u, v + r],
        [u - k, v + k],
        [u - r, v],
        [u - k, v - k],
    ];
    return pts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${r1(px)} ${r1(py)}`).join('') + 'Z';
}

function roomToDrawing(room: SsbStageRoom, fit: Fit2D): FloorplanDrawingOutput {
    const layers: FloorplanLayer[] = [];

    const camL = r1(Math.max(12, Math.min(VIEW_W - 12, pxU(fit, room.cameraBounds.left))));
    const camR = r1(Math.max(12, Math.min(VIEW_W - 12, pxU(fit, room.cameraBounds.right))));
    const camT = r1(Math.max(12, Math.min(VIEW_H - 12, pxV(fit, room.cameraBounds.top))));
    const camB = r1(Math.max(12, Math.min(VIEW_H - 12, pxV(fit, room.cameraBounds.bottom))));

    /* 1. Camera arena mat + subtle grid */
    layers.push({
        /* arena-mat */
        fill: SSB_COLOURS.arenaMat,
        paths: [rectPath(camL, camT, camR, camB)],
    });

    const gridPaths: string[] = [];
    for (let u = Math.ceil(camL / GRID_STEP_PX) * GRID_STEP_PX; u < camR; u += GRID_STEP_PX) {
        gridPaths.push(`M${r1(u)} ${camT}V${camB}`);
    }
    for (let v = Math.ceil(camT / GRID_STEP_PX) * GRID_STEP_PX; v < camB; v += GRID_STEP_PX) {
        gridPaths.push(`M${camL} ${r1(v)}H${camR}`);
    }
    if (gridPaths.length > 0) {
        layers.push({
            /* arena-grid */
            stroke: SSB_COLOURS.arenaGrid,
            strokeWidth: 1,
            paths: gridPaths,
        });
    }

    layers.push({
        /* camera-border */
        stroke: SSB_COLOURS.cameraBorder,
        strokeWidth: 2,
        paths: [rectPath(camL, camT, camR, camB)],
    });

    /* 2. KO Blast-zone border / corner brackets */
    const blastPaths = blastZonePaths(room, fit);
    if (blastPaths.length > 0) {
        layers.push({
            /* blast-zone */
            stroke: SSB_COLOURS.blastBorder,
            strokeWidth: 2,
            paths: blastPaths,
        });
    }

    /* 3. Closed terrain interiors + structural floor under-slabs */
    const bodyPolys = stitchSolidBodies(room.segments, fit);
    if (bodyPolys.length > 0) {
        layers.push({
            /* terrain-fill */
            fill: SSB_COLOURS.terrainFill,
            fillRule: 'evenodd',
            paths: bodyPolys,
        });
    }

    const slabs = floorSlabPaths(room.segments, fit);
    if (slabs.length > 0) {
        layers.push({
            /* floor-slabs */
            fill: SSB_COLOURS.floorSlab,
            paths: slabs,
        });
    }

    /* 4. Walls & ceilings */
    const wallPaths = segmentStrokePaths(room.segments, new Set(['rwall', 'lwall', 'ceiling']), fit);
    if (wallPaths.length > 0) {
        layers.push({
            /* walls-ceilings */
            stroke: SSB_COLOURS.wallStroke,
            strokeWidth: 3,
            paths: wallPaths,
        });
    }

    /* 5. Pass-through semi-solid platforms */
    const semiSupports = semiSupportTicks(room.segments, fit);
    if (semiSupports.length > 0) {
        layers.push({
            /* semi-supports */
            stroke: SSB_COLOURS.semiSupport,
            strokeWidth: 2,
            paths: semiSupports,
        });
    }
    const semiPaths = segmentStrokePaths(room.segments, new Set(['semi_solid']), fit);
    if (semiPaths.length > 0) {
        layers.push({
            /* semi-solid */
            stroke: SSB_COLOURS.semiSolid,
            strokeWidth: 4,
            paths: semiPaths,
        });
    }

    /* 6. Solid walkable floor caps, warp pipes, goal/platform decks & hazards */
    const floorPaths = segmentStrokePaths(room.segments, new Set(['floor']), fit);
    if (floorPaths.length > 0) {
        layers.push({
            /* floor-caps */
            stroke: SSB_COLOURS.floorCap,
            strokeWidth: 4.5,
            paths: floorPaths,
        });
    }

    const pipePaths = segmentStrokePaths(room.segments, new Set(['pipe']), fit);
    if (pipePaths.length > 0) {
        layers.push({
            /* warp-pipes */
            stroke: SSB_COLOURS.pipeCap,
            strokeWidth: 6,
            paths: pipePaths,
        });
    }

    const goalPaths = segmentStrokePaths(room.segments, new Set(['goal_pad']), fit);
    if (goalPaths.length > 0) {
        layers.push({
            /* goal-pads */
            stroke: SSB_COLOURS.goalPad,
            strokeWidth: 6,
            paths: goalPaths,
        });
    }

    const hazardPaths = segmentStrokePaths(room.segments, new Set(['hazard']), fit);
    if (hazardPaths.length > 0) {
        layers.push({
            /* hazards */
            stroke: SSB_COLOURS.hazard,
            strokeWidth: 5.5,
            paths: hazardPaths,
        });
    }

    /* 7. Stage bumpers & Break-the-Targets bullseyes */
    const bumperCenters = [
        ...room.bumpers,
        ...room.mapObjs.filter(m => m.kind === 19).map(m => ({ x: m.x, y: m.y })),
    ];
    if (bumperCenters.length > 0) {
        layers.push({
            /* bumpers-fill */
            fill: SSB_COLOURS.bumperFill,
            paths: bumperCenters.map(b => octagonPath(pxU(fit, b.x), pxV(fit, b.y), 10)),
        });
        layers.push({
            /* bumpers-ring */
            stroke: SSB_COLOURS.bumperRing,
            strokeWidth: 2,
            paths: bumperCenters.map(b => octagonPath(pxU(fit, b.x), pxV(fit, b.y), 10)),
        });
    }

    if (room.targets.length > 0) {
        layers.push({
            /* targets-outer */
            fill: SSB_COLOURS.targetOuter,
            paths: room.targets.map(t => diamondPath(pxU(fit, t.x), pxV(fit, t.y), 9)),
        });
        layers.push({
            /* targets-inner */
            fill: SSB_COLOURS.targetInner,
            paths: room.targets.map(t => diamondPath(pxU(fit, t.x), pxV(fit, t.y), 4)),
        });
    }

    /* 8. Grab ledges (bright white L-hooks on grabbable outer edges) */
    if (room.ledges.length > 0) {
        const ledgeHooks = room.ledges.map(l => {
            const u = pxU(fit, l.x);
            const v = pxV(fit, l.y);
            const inward = l.side === 'left' ? 7 : -7;
            return `M${r1(u + inward)} ${v}H${u}V${r1(v + 8)}`;
        });
        layers.push({
            /* grab-ledges */
            stroke: SSB_COLOURS.ledgeHook,
            strokeWidth: 3.5,
            paths: ledgeHooks,
        });
    }

    return {
        width: VIEW_W,
        height: VIEW_H,
        background: SSB_COLOURS.background,
        layers,
    };
}

function roomLandmarks(room: SsbStageRoom, fit: Fit2D): MapLandmark[] {
    const pins: MapLandmark[] = [];

    /* Player spawns: VS ports 1..4 (`kind 0..3`) or 1P start (`kind 33`) */
    for (const m of room.mapObjs) {
        if (m.kind >= 0 && m.kind <= 3) {
            pins.push({
                id: `spawn-p${m.kind + 1}`,
                label: `P${m.kind + 1} Spawn`,
                world: toSsbWorld(m.x, m.y),
                kind: 'entry',
                spoilerFree: true,
            });
        } else if (m.kind === 33 && !pins.some(p => p.id === 'spawn-1p')) {
            pins.push({
                id: 'spawn-1p',
                label: 'Start',
                world: toSsbWorld(m.x, m.y),
                kind: 'entry',
                spoilerFree: true,
            });
        } else if (m.kind === 32 && !pins.some(p => p.id === 'respawn-halo')) {
            pins.push({
                id: 'respawn-halo',
                label: 'Respawn Halo',
                world: toSsbWorld(m.x, m.y),
                kind: 'poi',
                spoilerFree: true,
            });
        } else if (m.kind === 9 && !pins.some(p => p.id === 'pow-block')) {
            pins.push({
                id: 'pow-block',
                label: 'POW Block',
                world: toSsbWorld(m.x, m.y),
                kind: 'poi',
                spoilerFree: true,
            });
        } else if ((m.kind === 10 || m.kind === 11) && !pins.some(p => p.id === `pipe-${m.kind}`)) {
            pins.push({
                id: `pipe-${m.kind}`,
                label: m.kind === 10 ? 'Left Warp Pipe' : 'Right Warp Pipe',
                world: toSsbWorld(m.x, m.y),
                kind: 'poi',
                spoilerFree: true,
            });
        } else if (m.kind === 14 && !pins.some(p => p.id === 'pokemon-gate')) {
            pins.push({
                id: 'pokemon-gate',
                label: 'Pokémon Gate',
                world: toSsbWorld(m.x, m.y),
                kind: 'poi',
                spoilerFree: true,
            });
        }
    }

    /* Break-the-Targets target positions */
    room.targets.forEach((t, idx) => {
        pins.push({
            id: `target-${idx + 1}`,
            label: `Target ${idx + 1}`,
            world: toSsbWorld(t.x, t.y),
            kind: 'poi',
            spoilerFree: true,
        });
    });

    /* Goal pads (Race to the Finish goal / Board the Platforms decks) */
    const goalSegs = room.segments.filter(s => s.kind === 'goal_pad');
    const [g] = goalSegs;
    if (room.gkind === GRKIND_RACE_TO_FINISH && g) {
        pins.push({
            id: 'finish-goal',
            label: 'Finish Goal',
            world: toSsbWorld((g.x1 + g.x2) * 0.5, (g.y1 + g.y2) * 0.5),
            kind: 'exit',
            spoilerFree: true,
        });
    } else if (room.gkind >= PLATFORMS_FIRST && goalSegs.length > 0) {
        goalSegs.forEach((g, idx) => {
            pins.push({
                id: `platform-${idx + 1}`,
                label: `Platform ${idx + 1}`,
                world: toSsbWorld((g.x1 + g.x2) * 0.5, (g.y1 + g.y2) * 0.5),
                kind: 'poi',
                spoilerFree: true,
            });
        });
    }

    const toWorld = (u: number, v: number): Vec3 => {
        const x = Math.round((u - fit.dx) / fit.scale);
        const z = Math.round((v - fit.dz) / fit.scale);
        return [x, -z, z];
    };
    const corners: Vec3[] = [
        toWorld(PAD_PX, PAD_PX),
        toWorld(VIEW_W - PAD_PX, PAD_PX),
        toWorld(PAD_PX, VIEW_H - PAD_PX),
    ];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);

    return [
        ...pins,
        ...corners.slice(0, missing).map((world, i) => ({
            id: `cal-${i}`,
            label: 'Arena corner',
            world,
            kind: 'calibration' as const,
            spoilerFree: true,
        })),
    ];
}

export function ssbLocationToAssets(
    spec: SsbLocationSpec,
    rooms: readonly SsbStageRoom[],
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: SsbLocation } {
    if (rooms.length === 0) throw new Error(`${spec.id}: no stage rooms`);
    const fitted = rooms.map(room => ({ room, fit: fitStageRoom(room) }));

    return {
        drawings: fitted.map(({ room, fit }) => ({
            id: room.slug,
            drawing: roomToDrawing(room, fit),
        })),
        location: {
            name: spec.name,
            ...(spec.act ? { act: spec.act } : {}),
            map: {
                viewBox: [VIEW_W, VIEW_H],
                hysteresisMs: HYSTERESIS_MS,
                layers: fitted.map(({ room, fit }) => ({
                    id: room.slug,
                    name: room.label,
                    priority: room.roomIndex + 1,
                    rooms: [room.roomIndex],
                    svg: `maps/${room.slug}.svg`,
                    affine: [fit.scale, 0, fit.dx, 0, fit.scale, fit.dz],
                    headingOffsetDeg: 0,
                    headingSign: 1,
                    landmarks: roomLandmarks(room, fit),
                })),
            },
        },
    };
}

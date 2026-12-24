import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import type { K64ShardSource } from './given-shards.js';
import type { K64Room, K64ShardPin, K64Triangle } from './level.js';
import { projectToRoomMap } from './path.js';
import { shardBit, shardCollectedBy } from './shards.js';
import { levelId, STAGES, type K64StageSpec } from './stages.js';
import type { Vec3 } from '../topdown.js';
import { append } from '@gameslate/sdk';

/*
 * Vector room floorplans for Kirby 64 (`NK4E.0`):
 * - Every room sits on a slate-blue chamber mat (`#1a2736`) with subtle reference grid lines so
 *   stages never render over a black void.
 * - Unwrapped 2.5D rooms (`!room.path.topDown`) render filled wall/slope cross-sections, thick
 *   walkable floor ledges, jump-through amber platforms, ability-tinted breakable blocks, water
 *   volumes, red spike/lava death floors, and doorway / Crystal Shard landmarks.
 */

const VIEW_W = 1400;
const VIEW_H = 760;
const PAD_PX = 44;
const MAT_PAD_PX = 20;
const GRID_STEP_PX = 120;
const HYSTERESIS_MS = 250;
const MIN_LANDMARKS = 3;

export const COLOURS = {
    background: '#0f1722',
    chamberMat: '#1a2736',
    chamberGrid: '#223346',
    chamberBorder: '#334b66',
    waterFill: '#1e3a5f',
    waterStroke: '#38bdf8',
    wallFill: '#2c3f54',
    wallStroke: '#4c6580',
    floorSlab: '#3b536d',
    floorCap: '#7dd3fc',
    semiSolid: '#eab308',
    hazard: '#ef4444',
    warpDoor: '#c084fc',
    pathGuide: '#3b526b',
    breakableAny: '#fde047',
    breakableFire: '#f97316',
    breakableIce: '#38bdf8',
    breakableSpark: '#facc15',
    breakableBomb: '#a855f7',
    breakableStone: '#a8a29e',
    breakableNeedle: '#f472b6',
    breakableCutter: '#2dd4bf',
};

const ABILITY_COLOURS: Readonly<Record<number, string>> = {
    0: COLOURS.breakableAny,
    1: COLOURS.breakableFire,
    2: COLOURS.breakableIce,
    3: COLOURS.breakableSpark,
    4: COLOURS.breakableBomb,
    5: COLOURS.breakableStone,
    6: COLOURS.breakableNeedle,
    7: COLOURS.breakableCutter,
};

const ABILITY_NAMES: Readonly<Record<number, string>> = {
    1: 'Burning',
    2: 'Ice',
    3: 'Spark',
    4: 'Bomb',
    5: 'Stone',
    6: 'Needle',
    7: 'Cutter',
};

export type K64Location = LocalManifest['locations'][string];

/* how a pin says the player gets a shard the room doesn't place */
const SHARD_SOURCE_NOTES: Readonly<Record<K64ShardSource, string>> = {
    placed: '',
    enemies: ' (beat the enemy waves)',
    miniboss: ' (miniboss)',
    adeleine: ' (from Adeleine)',
};

interface RoomFit {
    scale: number;
    dx: number;
    dz: number;
    minU: number;
    maxU: number;
    minV: number;
    maxV: number;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const toUv = (f: RoomFit, [x, , z]: Vec3): [number, number] => [x * f.scale + f.dx, z * f.scale + f.dz];
const rectPath = (x0: number, y0: number, x1: number, y1: number): string =>
    `M${fmt(x0)} ${fmt(y0)}H${fmt(x1)}V${fmt(y1)}H${fmt(x0)}Z`;

function shardMapPoint(room: K64Room, s: K64ShardPin): Vec3 {
    if (room.path.topDown && s.pathOffset !== 0) throw new Error(`${room.areaName}: a shard along a path in a room without one`);
    const [along, y, z] = projectToRoomMap(room.path, s.pos[0], s.pos[1], s.pos[2], s.nodeIndex);
    return [along + s.pathOffset, y, z];
}

function roomMapPoints(room: K64Room): Vec3[] {
    const pts: Vec3[] = [];
    for (const t of room.triangles) {
        pts.push(
            projectToRoomMap(room.path, t.v1[0], t.v1[1], t.v1[2]),
            projectToRoomMap(room.path, t.v2[0], t.v2[1], t.v2[2]),
            projectToRoomMap(room.path, t.v3[0], t.v3[1], t.v3[2]),
        );
    }
    for (const node of room.rawNodes) {
        for (const k of node.knots) {
            pts.push(projectToRoomMap(room.path, k[0], k[1], k[2], node.index));
        }
    }
    for (const s of room.shards) pts.push(shardMapPoint(room, s));
    if (room.goalPos) pts.push(projectToRoomMap(room.path, room.goalPos[0], room.goalPos[1], room.goalPos[2]));
    return pts;
}

function fitRoom(pts: readonly Vec3[]): RoomFit {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, , z] of pts) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minZ)) {
        minX = -200;
        maxX = 200;
        minZ = -200;
        maxZ = 200;
    }
    const spanX = Math.max(maxX - minX, 160);
    const spanZ = Math.max(maxZ - minZ, 120);
    const availW = VIEW_W - PAD_PX * 2;
    const availH = VIEW_H - PAD_PX * 2;
    const scale = Math.min(availW / spanX, availH / spanZ);
    const drawW = spanX * scale;
    const drawH = spanZ * scale;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const dx = VIEW_W / 2 - cx * scale;
    const dz = VIEW_H / 2 - cz * scale;
    return {
        scale,
        dx,
        dz,
        minU: Math.max(12, (VIEW_W - drawW) / 2 - MAT_PAD_PX),
        maxU: Math.min(VIEW_W - 12, (VIEW_W + drawW) / 2 + MAT_PAD_PX),
        minV: Math.max(12, (VIEW_H - drawH) / 2 - MAT_PAD_PX),
        maxV: Math.min(VIEW_H - 12, (VIEW_H + drawH) / 2 + MAT_PAD_PX),
    };
}

function isBreakableType(colType: number): boolean {
    return colType === C.COL_TYPE_BREAKABLE || colType === C.COL_TYPE_BREAKABLE_CEILING || colType === C.COL_TYPE_HAMMER_BREAKABLE;
}

function straddlesLoopSeam(room: K64Room, p1: Vec3, p2: Vec3, p3: Vec3): boolean {
    if (room.path.topDown || room.path.totalLength <= 0) return false;
    const hasLoop = room.path.nodes.some(n => n.isLoop);
    if (!hasLoop) return false;
    return Math.max(p1[0], p2[0], p3[0]) - Math.min(p1[0], p2[0], p3[0]) > room.path.totalLength * 0.45;
}

function triangleSurfaceLine(u1: number, v1: number, u2: number, v2: number, u3: number, v3: number): string | null {
    /* Pick the longest edge in screen space as the ribbon's profile segment */
    const d12 = Math.hypot(u2 - u1, v2 - v1);
    const d23 = Math.hypot(u3 - u2, v3 - v2);
    const d31 = Math.hypot(u1 - u3, v1 - v3);
    const maxD = Math.max(d12, d23, d31);
    if (maxD < 1.5) return null;
    if (d12 === maxD) return `M${fmt(u1)} ${fmt(v1)}L${fmt(u2)} ${fmt(v2)}`;
    if (d23 === maxD) return `M${fmt(u2)} ${fmt(v2)}L${fmt(u3)} ${fmt(v3)}`;
    return `M${fmt(u3)} ${fmt(v3)}L${fmt(u1)} ${fmt(v1)}`;
}

interface TriangleBuckets {
    wallPolys: string[];
    wallEdges: string[];
    floorSlabs: string[];
    floorCaps: string[];
    semiSolids: string[];
    hazards: string[];
    warps: string[];
    breakables: Map<string, string[]>;
}

function classifyTriangle(
    room: K64Room,
    fit: RoomFit,
    tri: K64Triangle,
    buckets: TriangleBuckets,
): void {
    const p1 = projectToRoomMap(room.path, tri.v1[0], tri.v1[1], tri.v1[2]);
    const p2 = projectToRoomMap(room.path, tri.v2[0], tri.v2[1], tri.v2[2]);
    const p3 = projectToRoomMap(room.path, tri.v3[0], tri.v3[1], tri.v3[2]);
    if (straddlesLoopSeam(room, p1, p2, p3)) return;

    const [u1, v1] = toUv(fit, p1);
    const [u2, v2] = toUv(fit, p2);
    const [u3, v3] = toUv(fit, p3);
    const area2 = Math.abs((u2 - u1) * (v3 - v1) - (u3 - u1) * (v2 - v1));
    const poly = area2 >= 4 ? `M${fmt(u1)} ${fmt(v1)}L${fmt(u2)} ${fmt(v2)}L${fmt(u3)} ${fmt(v3)}Z` : null;
    const seg = triangleSurfaceLine(u1, v1, u2, v2, u3, v3);

    if (tri.collisionType === C.COL_TYPE_DEATH_FLOOR) {
        if (seg) buckets.hazards.push(seg);
        if (poly) buckets.wallPolys.push(poly);
        return;
    }
    if (tri.collisionType === C.COL_TYPE_SEMI_SOLID) {
        if (seg) buckets.semiSolids.push(seg);
        return;
    }
    if (tri.collisionType === C.COL_TYPE_WARP) {
        if (seg) buckets.warps.push(seg);
        return;
    }
    if (isBreakableType(tri.collisionType)) {
        const col =
            tri.collisionType === C.COL_TYPE_HAMMER_BREAKABLE
                ? COLOURS.breakableFire
                : (ABILITY_COLOURS[tri.collisionParam] ?? COLOURS.breakableAny);
        const list = buckets.breakables.get(col) ?? [];
        if (poly) list.push(poly);
        else if (seg) {
            /* Inflate thin horizontal breakable slabs into a 6px-tall filled block */
            const minU = Math.min(u1, u2, u3);
            const maxU = Math.max(u1, u2, u3);
            const midV = (v1 + v2 + v3) / 3;
            list.push(rectPath(minU, midV - 3, Math.max(minU + 4, maxU), midV + 3));
        }
        buckets.breakables.set(col, list);
        return;
    }

    if (room.path.topDown) {
        if (poly) buckets.wallPolys.push(poly);
        if (seg) buckets.wallEdges.push(seg);
        return;
    }

    if (poly) buckets.wallPolys.push(poly);
    if (tri.normalY >= 0.35 && seg) {
        buckets.floorSlabs.push(seg);
        buckets.floorCaps.push(seg);
    } else if (seg) {
        buckets.wallEdges.push(seg);
    }
}

/** Builds a single room's `FloorplanDrawingOutput`. */
export function roomToDrawing(room: K64Room, fit: RoomFit): FloorplanDrawingOutput {
    const matRect = rectPath(fit.minU, fit.minV, fit.maxU, fit.maxV);
    const gridPaths: string[] = [];
    for (let u = Math.ceil(fit.minU / GRID_STEP_PX) * GRID_STEP_PX; u < fit.maxU; u += GRID_STEP_PX) {
        gridPaths.push(`M${fmt(u)} ${fmt(fit.minV)}V${fmt(fit.maxV)}`);
    }
    for (let v = Math.ceil(fit.minV / GRID_STEP_PX) * GRID_STEP_PX; v < fit.maxV; v += GRID_STEP_PX) {
        gridPaths.push(`M${fmt(fit.minU)} ${fmt(v)}H${fmt(fit.maxU)}`);
    }

    const waterPolys: string[] = [];
    if (!room.path.topDown) {
        for (const wb of room.waterBoxes) {
            const pA = projectToRoomMap(room.path, wb.minX, wb.maxY, 0);
            const pB = projectToRoomMap(room.path, wb.maxX, wb.minY, 0);
            const [uA, vA] = toUv(fit, pA);
            const [uB, vB] = toUv(fit, pB);
            const x0 = Math.max(fit.minU, Math.min(uA, uB));
            const x1 = Math.min(fit.maxU, Math.max(uA, uB));
            const y0 = Math.max(fit.minV, Math.min(vA, vB));
            const y1 = Math.min(fit.maxV, Math.max(vA, vB));
            if (x1 - x0 >= 3 && y1 - y0 >= 3) waterPolys.push(rectPath(x0, y0, x1, y1));
        }
    }

    const guideLines: string[] = [];
    if (room.path.topDown) {
        for (const node of room.rawNodes) {
            if (node.knots.length < 2) continue;
            const pts = node.knots.map(k => {
                const [u, v] = toUv(fit, [k[0], k[1], k[2]]);
                return `${fmt(u)} ${fmt(v)}`;
            });
            guideLines.push(`M${pts.join('L')}`);
        }
    } else {
        for (const seg of room.path.segments) {
            const [u0, v0] = toUv(fit, [seg.s0, seg.p0[1], -seg.p0[1]]);
            const [u1, v1] = toUv(fit, [seg.s0 + seg.len, seg.p1[1], -seg.p1[1]]);
            guideLines.push(`M${fmt(u0)} ${fmt(v0)}L${fmt(u1)} ${fmt(v1)}`);
        }
    }

    const buckets: TriangleBuckets = {
        wallPolys: [],
        wallEdges: [],
        floorSlabs: [],
        floorCaps: [],
        semiSolids: [],
        hazards: [],
        warps: [],
        breakables: new Map<string, string[]>(),
    };
    for (const tri of room.triangles) classifyTriangle(room, fit, tri, buckets);

    /* Ensure sparse-collision boss arenas (e.g. HR-H M5HR) still render a solid walkway along the spline */
    if (buckets.floorSlabs.length === 0 && !room.path.topDown && guideLines.length > 0) {
        append(buckets.floorSlabs, guideLines);
        append(buckets.floorCaps, guideLines);
    }

    const layers: FloorplanLayer[] = [{ fill: COLOURS.chamberMat, paths: [matRect] }];
    if (gridPaths.length > 0) layers.push({ stroke: COLOURS.chamberGrid, strokeWidth: 1, paths: gridPaths });
    layers.push({ stroke: COLOURS.chamberBorder, strokeWidth: 2, paths: [matRect] });
    if (waterPolys.length > 0) {
        layers.push({ fill: COLOURS.waterFill, paths: waterPolys });
        layers.push({ stroke: COLOURS.waterStroke, strokeWidth: 1.5, paths: waterPolys });
    }
    if (guideLines.length > 0) {
        layers.push({ stroke: COLOURS.pathGuide, strokeWidth: 2, lineCap: 'round', paths: guideLines });
    }
    if (buckets.wallPolys.length > 0) layers.push({ fill: COLOURS.wallFill, fillRule: 'nonzero', paths: buckets.wallPolys });
    if (buckets.wallEdges.length > 0) {
        layers.push({ stroke: COLOURS.wallStroke, strokeWidth: 2.5, lineCap: 'round', paths: buckets.wallEdges });
    }
    if (buckets.floorSlabs.length > 0) {
        layers.push({ stroke: COLOURS.floorSlab, strokeWidth: 8, lineCap: 'round', paths: buckets.floorSlabs });
    }
    if (buckets.floorCaps.length > 0) {
        layers.push({ stroke: COLOURS.floorCap, strokeWidth: 2.8, lineCap: 'round', paths: buckets.floorCaps });
    }
    if (buckets.semiSolids.length > 0) {
        layers.push({ stroke: COLOURS.semiSolid, strokeWidth: 3.5, lineCap: 'round', paths: buckets.semiSolids });
    }
    for (const [fill, paths] of buckets.breakables.entries()) {
        if (paths.length > 0) layers.push({ fill, fillRule: 'nonzero', paths });
    }
    if (buckets.hazards.length > 0) {
        layers.push({ stroke: COLOURS.hazard, strokeWidth: 4.5, lineCap: 'round', paths: buckets.hazards });
    }
    if (buckets.warps.length > 0) {
        layers.push({ stroke: COLOURS.warpDoor, strokeWidth: 5, lineCap: 'round', paths: buckets.warps });
    }

    return {
        width: VIEW_W,
        height: VIEW_H,
        background: COLOURS.background,
        layers,
    };
}

const round3 = (v: Vec3): Vec3 => [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];

function roomLandmarks(spec: K64StageSpec, room: K64Room, totalRooms: number, fit: RoomFit): MapLandmark[] {
    const pins: MapLandmark[] = [];
    const entryKnot = room.rawNodes[0]?.knots[0];
    if (entryKnot) {
        pins.push({
            id: 'entry',
            label: room.roomIndex === 0 ? 'Stage Start' : `Room ${room.roomIndex + 1} Entry`,
            world: round3(projectToRoomMap(room.path, entryKnot[0], entryKnot[1], entryKnot[2], 0)),
            kind: 'entry',
            spoilerFree: true,
        });
    }

    room.doors.forEach((d, idx) => {
        const sameStage = d.destWorld === spec.world && d.destLevel === spec.level;
        const destId = levelId(d.destWorld, d.destLevel);
        const label = sameStage && d.destRoom < totalRooms
            ? `To Room ${d.destRoom + 1}`
            : destId
              ? `Exit (${destId})`
              : 'Stage Exit';
        pins.push({
            id: `door-${idx}`,
            label,
            world: round3(projectToRoomMap(room.path, d.pos[0], d.pos[1], d.pos[2], d.nodeIndex)),
            kind: 'exit',
            spoilerFree: true,
        });
    });

    const ordinal = STAGES.findIndex(s => s.id === spec.id);
    room.shards.forEach((s, idx) => {
        const bit = shardBit(s.saveIndex, ordinal);
        pins.push({
            id: `shard-${bit + 1}-${idx}`,
            label: `Crystal Shard ${bit + 1}${SHARD_SOURCE_NOTES[s.source]}`,
            world: round3(shardMapPoint(room, s)),
            kind: 'poi',
            spoilerFree: false,
            collectedBy: shardCollectedBy(spec.world, spec.level, bit),
        });
    });

    /* Mark ability-locked walls once per ability colour so players can spot combo gates */
    const seenAbilities = new Set<number>();
    for (const t of room.triangles) {
        if (t.collisionType === C.COL_TYPE_BREAKABLE && t.collisionParam >= 1 && t.collisionParam <= 7) {
            if (seenAbilities.has(t.collisionParam)) continue;
            seenAbilities.add(t.collisionParam);
            const ability = ABILITY_NAMES[t.collisionParam] ?? 'Ability';
            const mx = (t.v1[0] + t.v2[0] + t.v3[0]) / 3;
            const my = (t.v1[1] + t.v2[1] + t.v3[1]) / 3;
            const mz = (t.v1[2] + t.v2[2] + t.v3[2]) / 3;
            pins.push({
                id: `gate-${t.collisionParam}`,
                label: `${ability} Wall`,
                world: round3(projectToRoomMap(room.path, mx, my, mz)),
                kind: 'poi',
                spoilerFree: false,
            });
        }
    }

    if (room.goalPos) {
        pins.push({
            id: 'goal',
            label: 'Stage Goal',
            world: round3(projectToRoomMap(room.path, room.goalPos[0], room.goalPos[1], room.goalPos[2])),
            kind: 'exit',
            spoilerFree: true,
        });
    }

    const toWorld = (u: number, v: number): Vec3 => [
        Math.round((u - fit.dx) / fit.scale),
        0,
        Math.round((v - fit.dz) / fit.scale),
    ];
    const corners: Vec3[] = [toWorld(PAD_PX, PAD_PX), toWorld(VIEW_W - PAD_PX, PAD_PX), toWorld(PAD_PX, VIEW_H - PAD_PX)];
    const missing = Math.max(0, MIN_LANDMARKS - pins.length);
    return [
        ...pins,
        ...corners.slice(0, missing).map((world, i) => ({
            id: `cal-${i}`,
            label: 'Map corner',
            world,
            kind: 'calibration' as const,
            spoilerFree: true,
        })),
    ];
}

/** Converts a stage's rooms into per-room `FloorplanDrawingOutput`s and its multi-room `LocalManifest` location. */
export function stageToLocation(
    spec: K64StageSpec,
    rooms: readonly K64Room[],
): { drawings: Array<{ id: string; drawing: FloorplanDrawingOutput }>; location: K64Location } {
    if (rooms.length === 0) throw new Error(`${spec.id}: no rooms`);
    const layerId = (r: number) => (rooms.length === 1 ? spec.id : `${spec.id}-room-${r + 1}`);
    const fitted = rooms.map(room => ({ room, fit: fitRoom(roomMapPoints(room)) }));

    return {
        drawings: fitted.map(({ room, fit }) => ({
            id: layerId(room.roomIndex),
            drawing: roomToDrawing(room, fit),
        })),
        location: {
            name: spec.name,
            act: spec.worldName,
            map: {
                viewBox: [VIEW_W, VIEW_H],
                hysteresisMs: HYSTERESIS_MS,
                layers: fitted.map(({ room, fit }) => ({
                    id: layerId(room.roomIndex),
                    name:
                        rooms.length === 1
                            ? spec.name
                            : room.stageContents === C.STAGE_END
                              ? `Room ${room.roomIndex + 1} (Goal)`
                              : `Room ${room.roomIndex + 1}`,
                    priority: room.roomIndex + 1,
                    rooms: [room.roomIndex],
                    svg: `maps/${layerId(room.roomIndex)}.svg`,
                    affine: [fit.scale, 0, fit.dx, 0, fit.scale, fit.dz],
                    headingOffsetDeg: 0,
                    headingSign: 1,
                    landmarks: roomLandmarks(spec, room, rooms.length, fit),
                })),
            },
        },
    };
}

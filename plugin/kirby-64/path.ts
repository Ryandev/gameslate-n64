import type { Vec3 } from '../topdown.js';
import { append, extent } from '@gameslate/sdk';

/*
 * Shared 2.5D room-path unwrapping for Kirby 64 (`NK4E.0`), used identically by ROM floorplan
 * extraction (`level.ts` / `map.ts`) and live RAM actor projection (`source.ts`).
 *
 * Most of Kirby 64's 174 rooms run along a 2.5D path spline (`NodeHeader`) in `(X, Z)` while
 * gameplay height is `Y` (`Z` is often 0, or curves around towers and castles). Because GameSlate
 * maps project `(world.x, world.z)` to `(u, v)`, side-scrolling and curved 2.5D rooms unwrap
 * horizontal distance `s` along the room's connected `PathNodeHeader` spline onto `world.x` and
 * map vertical height `-Y` onto `world.z` (so higher platforms appear higher on screen). Flat 3D
 * arenas (`0²` in Dark Star room 2, or zero-height Goal Bonus carpets) keep top-down `(X, Z)`.
 */

export interface RawPathNode {
    index: number;
    knots: Vec3[];
    prevNode: number | null;
    nextNode: number | null;
    isLoop: boolean;
}

export interface PathSegment {
    nodeIndex: number;
    p0: Vec3;
    p1: Vec3;
    ux: number;
    uz: number;
    len: number;
    s0: number;
    openStart: boolean;
    openEnd: boolean;
}

export interface UnwrappedNode {
    index: number;
    sStart: number;
    sEnd: number;
    isLoop: boolean;
    segments: PathSegment[];
}

export interface RoomPath {
    topDown: boolean;
    nodes: UnwrappedNode[];
    segments: PathSegment[];
    totalLength: number;
}

const CHAIN_GAP = 80;

function orderPathChains(rawNodes: readonly RawPathNode[]): RawPathNode[][] {
    const byIdx = new Map(rawNodes.map(n => [n.index, n]));
    const visited = new Set<number>();
    const chains: RawPathNode[][] = [];

    const walkFrom = (start: RawPathNode) => {
        const chain: RawPathNode[] = [];
        let cur: RawPathNode | undefined = start;
        while (cur && !visited.has(cur.index)) {
            visited.add(cur.index);
            chain.push(cur);
            cur = cur.nextNode !== null ? byIdx.get(cur.nextNode) : undefined;
        }
        if (chain.length > 0) chains.push(chain);
    };

    /* Start first from true chain heads (nodes without an incoming prevNode) */
    for (const node of rawNodes) {
        if (!visited.has(node.index) && (node.prevNode === null || !byIdx.has(node.prevNode))) {
            walkFrom(node);
        }
    }
    /* Remaining unvisited nodes belong to closed loops (e.g. Whispy, Pix, spiral towers) */
    for (const node of rawNodes) {
        if (!visited.has(node.index)) walkFrom(node);
    }
    return chains;
}

/** Builds a deterministic `RoomPath` from a room's `NodeHeader` splines. */
export function buildRoomPath(rawNodes: readonly RawPathNode[], topDown: boolean): RoomPath {
    if (topDown || rawNodes.length === 0) {
        return { topDown: true, nodes: [], segments: [], totalLength: 0 };
    }
    const chains = orderPathChains(rawNodes);
    const nodesByIdx = new Map<number, UnwrappedNode>();
    const allSegments: PathSegment[] = [];
    let cursorS = 0;

    for (let ci = 0; ci < chains.length; ci++) {
        const chain = chains[ci];
        if (!chain || chain.length === 0) continue;
        if (ci > 0) cursorS += CHAIN_GAP;
        const firstNode = chain[0];
        const lastNode = chain[chain.length - 1];
        const chainClosed =
            Boolean(firstNode?.isLoop) ||
            (chain.length > 1 && lastNode?.nextNode !== null && lastNode?.nextNode === firstNode?.index);

        for (let ni = 0; ni < chain.length; ni++) {
            const raw = chain[ni];
            if (!raw) continue;
            const sStart = cursorS;
            const segs: PathSegment[] = [];
            for (let k = 0; k + 1 < raw.knots.length; k++) {
                const p0 = raw.knots[k];
                const p1 = raw.knots[k + 1];
                if (!p0 || !p1) continue;
                const dx = p1[0] - p0[0];
                const dz = p1[2] - p0[2];
                const len = Math.hypot(dx, dz);
                if (len < 1e-3) continue;
                segs.push({
                    nodeIndex: raw.index,
                    p0,
                    p1,
                    ux: dx / len,
                    uz: dz / len,
                    len,
                    s0: cursorS,
                    openStart: !chainClosed && ni === 0 && segs.length === 0,
                    openEnd: false,
                });
                cursorS += len;
            }
            if (!chainClosed && ni === chain.length - 1 && segs.length > 0) {
                const tail = segs[segs.length - 1];
                if (tail) tail.openEnd = true;
            }
            append(allSegments, segs);
            nodesByIdx.set(raw.index, {
                index: raw.index,
                sStart,
                sEnd: cursorS,
                isLoop: chainClosed,
                segments: segs,
            });
        }
    }

    if (allSegments.length === 0) {
        return { topDown: true, nodes: [], segments: [], totalLength: 0 };
    }
    const maxIdx = extent(rawNodes.map(n => n.index), 'path node indices').max;
    const orderedNodes = Array.from(
        { length: maxIdx + 1 },
        (_, i) => nodesByIdx.get(i) ?? { index: i, sStart: 0, sEnd: 0, isLoop: false, segments: [] },
    );
    return { topDown: false, nodes: orderedNodes, segments: allSegments, totalLength: cursorS };
}

function closestOnSegments(
    segs: readonly PathSegment[],
    x: number,
    y: number,
    z: number,
): { s: number; distXZ: number; score: number } | null {
    let best: { s: number; distXZ: number; score: number } | null = null;
    for (const seg of segs) {
        const rx = x - seg.p0[0];
        const rz = z - seg.p0[2];
        const rawProj = rx * seg.ux + rz * seg.uz;
        const clampedProj = seg.openStart && rawProj < 0
            ? rawProj
            : seg.openEnd && rawProj > seg.len
              ? rawProj
              : Math.max(0, Math.min(seg.len, rawProj));
        const px = seg.p0[0] + seg.ux * clampedProj;
        const pz = seg.p0[2] + seg.uz * clampedProj;
        const t = seg.len > 0 ? Math.max(0, Math.min(1, rawProj / seg.len)) : 0;
        const py = seg.p0[1] + (seg.p1[1] - seg.p0[1]) * t;
        const distXZ = Math.hypot(x - px, z - pz);
        /* Gentle vertical tie-breaker resolves multi-storey overlapping spirals (e.g. M13CASTLE07) */
        const score = distXZ + Math.abs(y - py) * 0.12;
        if (!best || score < best.score) {
            best = { s: seg.s0 + clampedProj, distXZ, score };
        }
    }
    return best;
}

/** Projects a 3D Kirby world point `(x, y, z)` into GameSlate's `(world.x, world.y, world.z)` map frame. */
export function projectToRoomMap(path: RoomPath, x: number, y: number, z: number, nodeHint?: number): Vec3 {
    if (path.topDown || path.segments.length === 0) return [x, y, z];
    const mapZ = y === 0 ? 0 : -y;
    if (nodeHint !== undefined && nodeHint >= 0) {
        const hinted = path.nodes[nodeHint];
        if (hinted && hinted.segments.length > 0) {
            const hit = closestOnSegments(hinted.segments, x, y, z);
            if (hit && hit.distXZ <= 240) return [hit.s, y, mapZ];
        }
    }
    const hit = closestOnSegments(path.segments, x, y, z);
    return [hit ? hit.s : x, y, mapZ];
}

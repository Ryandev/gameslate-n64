/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import type { ConkerTriangle, Vec3 } from './collision.js';
import { zoneHolds, type WaterSurface } from './water.js';

/*
 * The water height the floor probe gives a point (collision_findFloorCore, game/Collision/Floor/floor.c,
 * the US body), as movement.c then raises it to the zone's (`zoneWaterHeight`):
 * - the highest water prop surface over the point's x/z that is under the nearest ceiling over it.
 *   A ceiling is any collision triangle facing down (not collision_isHitFacingUp) above the point;
 * - a nearest ceiling of surface type 8 puts the point under water whatever the props say
 *   (10000);
 * - with no water prop there, a floor of surface type 8 holds the water at the floor itself;
 * - then raised to the surface of the last water zone holding the point (zone_isOutside).
 * The game probes from Conker; a floor is probed here from its middle, standing on it.
 * Only the mesh's ceilings are read: the game also takes the nearest ceiling from non-water props
 * and objects (PROBE_PROP, PROBE_OBJECT), which can lift or cancel a type 8 ceiling's 10000.
 */

const SURFACE_TYPE_MASK = 0x1f;
const WATER_SURFACE = 0x8;
/* the probe's water height under a type 8 ceiling */
const SUBMERGED = 10000;

const isWaterType = (material: number | null) => material !== null && (material & SURFACE_TYPE_MASK) === WATER_SURFACE;

/** The height of a triangle at x/z, or null when the point is off it (or it has no plan area). */
export function heightAt([a, b, c]: readonly [Vec3, Vec3, Vec3], x: number, z: number): number | null {
    const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (d === 0) return null;
    const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d;
    const v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
    if (u < 0 || v < 0 || u + v > 1) return null;
    return a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
}

/** Whether a triangle faces down: the negation of collision_isHitFacingUp (a y of the normal of at least 0). */
export const facesDown = ({ corners: [a, b, c] }: ConkerTriangle) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0;

/**
 * The water height the game gives a point standing on a floor of `floorMaterial`, or null for none.
 * `ceilings` are the level's triangles that face down.
 */
export function waterHeightAt(at: Vec3, floorMaterial: number | null, ceilings: readonly ConkerTriangle[], water: readonly WaterSurface[]): number | null {
    const [x, y, z] = at;
    let ceiling: { y: number; material: number | null } | null = null;
    for (const t of ceilings) {
        const h = heightAt(t.corners, x, z);
        if (h !== null && h > y && (ceiling === null || h < ceiling.y)) ceiling = { y: h, material: t.material };
    }
    let height: number | null = null;
    for (const w of water) {
        if (w.source !== 'prop') continue;
        const h = heightAt(w.outline, x, z);
        if (h !== null && (ceiling === null || h < ceiling.y) && (height === null || h > height)) height = h;
    }
    if (ceiling && isWaterType(ceiling.material)) height = SUBMERGED;
    if (height === null && isWaterType(floorMaterial)) height = y;
    /* zone_updateActor sets zoneWaterHeight for each zone holding the actor, in file order, so the last wins; movement.c only raises the probe's height to it */
    let zoneHeight: number | null = null;
    for (const w of water) if (w.source === 'zone' && zoneHolds(w.zone, at)) zoneHeight = w.surface;
    if (zoneHeight !== null && (height === null || zoneHeight > height)) height = zoneHeight;
    return height;
}

/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import type { FloorplanDrawing, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { affineOf, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 as PlanePoint } from '../topdown.js';
import type { ConkerTriangle, Vec3 } from './collision.js';
import type { ConkerLevelData, SpawnPoint } from './level-reader.js';

/*
 * A Conker level, drawn from above (world x right, z down) from the triangles Conker collides
 * with (collision.ts). The floor probe stands on a triangle facing up, cross(v1 − v0, v2 − v0)
 * with a y of at least 0 (collision_isHitFacingUp), and takes one facing down as a ceiling. An
 * upright face (a y of exactly 0) is drawn as a wall on purpose, not filled as a floor:
 * floors are drawn in four height bands by rank, low to high so a ledge sits over the ground
 * under it, and ceilings are left out. Walls are pushed out by hand-written assembly (wallcollide.s)
 * this doesn't read, so which downward or upright faces are drawn as wall lines is a drawing
 * choice: those within 60° of upright (a unit normal y of −0.5 or more).
 *
 * A floor whose material is surface type 0xE (the low 5 bits, collision_getSurfaceType) is drawn
 * as a hazard: movement.c hits Conker while he stands on one (actor_hitScripted) and he dies
 * there with death kind 0xD.
 *
 * A level is one place with no rooms the game tells apart, so it is one layer.
 *
 * Heading: actor_moveHorizontal moves Conker along actor_splitVelocity of his angle, which for a
 * binary angle θ (65536 to the turn) is (cos θ, −sin θ) in x/z (actormotion.c); Actor.langle, the
 * facing the source reports, turns towards it (actor_turnFacing) and is set with it when he is
 * placed (player_moveToSpawn). On this drawing (z down) that faces 90° − θ from up.
 */

const HYSTERESIS_MS = 300;
const HEADING_OFFSET_DEG = 90;
const HEADING_SIGN = -1;
const WALL_WIDTH = 1;
/* a downward face steeper than this (unit normal y) is drawn as a wall, the rest are ceilings */
const WALL_LOWEST_NORMAL_Y = -0.5;
const SURFACE_TYPE_MASK = 0x1f;
const HAZARD_SURFACE = 0xe;

const COLOURS = {
    background: '#14161a',
    ground: ['#3b3a2e', '#545240', '#6e6b52', '#8a8667'],
    hazard: '#b4432f',
    walls: '#e2e8f0',
};

export type ConkerSurfaceKind = 'floor' | 'hazard' | 'wall' | 'ceiling';

export interface ConkerSurface {
    kind: ConkerSurfaceKind;
    corners: ConkerTriangle['corners'];
}

export type ConkerLocation = LocalManifest['locations'][string];

/** What a collision triangle is on the map, or null when it has no area. */
export function surfaceKind(t: ConkerTriangle): ConkerSurfaceKind | null {
    const [a, b, c] = t.corners;
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (length === 0) return null;
    if (ny > 0) return t.material !== null && (t.material & SURFACE_TYPE_MASK) === HAZARD_SURFACE ? 'hazard' : 'floor';
    return ny / length >= WALL_LOWEST_NORMAL_Y ? 'wall' : 'ceiling';
}

/** The surfaces of a level's triangles, those with no area left out. */
export function levelSurfaces(triangles: readonly ConkerTriangle[]): ConkerSurface[] {
    return triangles.flatMap(t => {
        const kind = surfaceKind(t);
        return kind ? [{ kind, corners: t.corners }] : [];
    });
}

const meanY = (s: ConkerSurface) => (s.corners[0][1] + s.corners[1][1] + s.corners[2][1]) / 3;
const plain = (v: Vec3): PlanePoint => [v[0], v[1], v[2]];
const triPath = (p: Projection, t: ConkerSurface['corners']) => `M${t.map(v => svgAt(p, plain(v))).join('L')}Z`;

/*
 * Floors and hazards in height bands by rank, low to high, each band's hazards over its floors: at
 * most two layers a band. (Lava and ground interleave by height in the volcano levels, so a layer
 * per run of one colour would pass the drawing's cap.)
 */
function floorLayers(p: Projection, floors: readonly ConkerSurface[]): FloorplanLayer[] {
    const ranked = [...floors].sort((a, b) => meanY(a) - meanY(b));
    return COLOURS.ground.flatMap((fill, band) => {
        const inBand = ranked.filter((_, i) => Math.floor((i * COLOURS.ground.length) / ranked.length) === band);
        return [
            { fill, paths: inBand.filter(s => s.kind === 'floor').map(s => triPath(p, s.corners)) },
            { fill: COLOURS.hazard, paths: inBand.filter(s => s.kind === 'hazard').map(s => triPath(p, s.corners)) },
        ].filter(layer => layer.paths.length > 0);
    });
}

/** A level drawn from above. */
export function levelToDrawing(p: Projection, surfaces: readonly ConkerSurface[]): FloorplanDrawing {
    const walls = surfaces.filter(s => s.kind === 'wall').map(s => triPath(p, s.corners));
    return {
        width: p.width,
        height: p.height,
        background: COLOURS.background,
        layers: [
            ...floorLayers(p, surfaces.filter(s => s.kind === 'floor' || s.kind === 'hazard')),
            ...(walls.length > 0 ? [{ stroke: COLOURS.walls, strokeWidth: WALL_WIDTH, strokeOpacity: 0.5, lineCap: 'round' as const, paths: walls }] : []),
        ],
    };
}

/* A pin per spawn point, where player_getSpawnPoint puts Conker as he arrives in the level. */
const entranceLandmarks = (spawns: readonly SpawnPoint[]): MapLandmark[] =>
    spawns.map(s => ({
        id: `entrance-${s.index}`,
        label: `Entrance ${s.index}`,
        world: [s.x, s.y, s.z],
        kind: 'entry',
        spoilerFree: true,
    }));

/** A level's floorplan and its location, one layer for the whole level. */
export function levelToLocation(place: { id: string; name: string }, level: ConkerLevelData): { drawing: FloorplanDrawing; location: ConkerLocation } {
    const shown = levelSurfaces(level.triangles).filter(s => s.kind !== 'ceiling');
    if (!shown.some(s => s.kind === 'floor' || s.kind === 'hazard')) throw new Error(`${place.id}: no floor to draw`);
    const p = projectionFor([...shown.flatMap(s => s.corners.map(plain)), ...level.spawns.map((s): PlanePoint => [s.x, s.y, s.z])]);
    return {
        drawing: levelToDrawing(p, shown),
        location: {
            name: place.name,
            map: {
                viewBox: [p.width, p.height],
                hysteresisMs: HYSTERESIS_MS,
                layers: [
                    {
                        id: place.id,
                        name: place.name,
                        priority: 1,
                        rooms: [],
                        svg: `maps/${place.id}.svg`,
                        affine: affineOf(p),
                        headingOffsetDeg: HEADING_OFFSET_DEG,
                        headingSign: HEADING_SIGN,
                        landmarks: padWithCalibration(p, entranceLandmarks(level.spawns)),
                    },
                ],
            },
        },
    };
}

/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import type { FloorplanDrawingOutput, FloorplanLayer, LocalManifest, MapLandmark } from '@gameslate/sdk';
import { shadedDrawing } from '../shaded-surfaces.js';
import { affineOf, padWithCalibration, projectionFor, svgAt, type Projection, type Vec3 as PlanePoint } from '../topdown.js';
import type { ConkerTriangle, Vec3 } from './collision.js';
import type { CashRecord, ConkerLevelData, ContextPad, SpawnPoint } from './level-reader.js';
import { CASH_TASKS, cashTakenBy } from './cash.js';
import { CHAPTERS, sceneListed, taskDone, type ConkerChapter } from './chapters.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { facesDown, heightAt, waterHeightAt } from './under-water.js';
import type { LaterWater } from './later-water.js';
import type { WaterSurface } from './water.js';

/*
 * A Conker level, drawn from above (world x right, z down) from the triangles Conker collides
 * with (collision.ts) and the solid objects' (objects.ts), drawn alike: Conker stands on a bridge or
 * a lift as on the ground. The floor probe stands on a triangle facing up, cross(v1 − v0, v2 − v0)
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
 * Water (water.ts, under-water.ts): a floor is drawn as water where the game gives Conker standing
 * on it a water height at or over it, from the water props, the water zones or the mesh's surface
 * type 8, and the water props' own surfaces are drawn at their heights. A zone is only a volume
 * that sets the height for whoever is inside, not a surface, so it shows through the floors it
 * covers. Water sits under the ground and hazards of its height band. A hazard floor stays a
 * hazard under water: it still hurts Conker standing on it, which is what the map warns of.
 *
 * Water a task turns on later (later-water.ts) is drawn paler, in its lasting on state, where the
 * floor isn't water already, with a pin per task that reads done once the task is.
 *
 * A level is one place with no rooms the game tells apart, so it is one layer.
 * The app shades the floors by height round the player (shaded-surfaces.ts); these bands are for a
 * device that can't.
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
/* where the shading stops changing (world units), chosen by eye in the app over seven of its places */
const HEIGHTS_REACH = 2000;
/* a downward face steeper than this (unit normal y) is drawn as a wall, the rest are ceilings */
const WALL_LOWEST_NORMAL_Y = -0.5;
const SURFACE_TYPE_MASK = 0x1f;
const HAZARD_SURFACE = 0xe;

const COLOURS = {
    background: '#14161a',
    ground: ['#3b3a2e', '#545240', '#6e6b52', '#8a8667'],
    hazard: '#b4432f',
    water: '#2f6f9f',
    laterWater: '#7fa9c9',
    walls: '#e2e8f0',
};

export type ConkerSurfaceKind = 'floor' | 'hazard' | 'water' | 'later-water' | 'wall' | 'ceiling';

export interface ConkerSurface {
    kind: ConkerSurfaceKind;
    corners: ConkerTriangle['corners'];
}

export type ConkerLocation = LocalManifest['locations'][string];

/** What a collision triangle is on the map, or null when it has no area. */
export function surfaceKind(t: ConkerTriangle): Exclude<ConkerSurfaceKind, 'water' | 'later-water'> | null {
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

const middle = ([a, b, c]: ConkerTriangle['corners']): Vec3 => [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];

/**
 * The surfaces of a level's mesh triangles and its objects', those with no area left out: a floor
 * under water is water, and one only the `later` water puts under it is later water. Only the
 * mesh's ceilings shut water props out (under-water.ts).
 */
export function levelSurfaces(triangles: readonly ConkerTriangle[], water: readonly WaterSurface[], objects: readonly ConkerTriangle[], later: readonly WaterSurface[] = []): ConkerSurface[] {
    const ceilings = triangles.filter(facesDown);
    const withLater = [...water, ...later];
    return [...triangles, ...objects].flatMap((t): ConkerSurface[] => {
        const kind = surfaceKind(t);
        if (kind === 'floor') {
            const at = middle(t.corners);
            const under = (w: readonly WaterSurface[]) => {
                const height = waterHeightAt(at, t.material, ceilings, w);
                return height !== null && height >= at[1];
            };
            return [{ kind: under(water) ? 'water' : later.length > 0 && under(withLater) ? 'later-water' : 'floor', corners: t.corners }];
        }
        return kind ? [{ kind, corners: t.corners }] : [];
    });
}

/* what is filled on the map, from the mesh or from the water props and zones */
interface Fill {
    kind: 'floor' | 'hazard' | 'water' | 'later-water';
    outline: ConkerTriangle['corners'];
}

function fillOf(s: ConkerSurface): Fill[] {
    switch (s.kind) {
        case 'floor':
        case 'hazard':
        case 'water':
        case 'later-water':
            return [{ kind: s.kind, outline: s.corners }];
        case 'wall':
        case 'ceiling':
            return [];
    }
}
const meanY = (f: Fill) => f.outline.reduce((sum, v) => sum + v[1], 0) / f.outline.length;
const plain = (v: Vec3): PlanePoint => [v[0], v[1], v[2]];
const outlinePath = (p: Projection, outline: readonly Vec3[]) => `M${outline.map(v => svgAt(p, plain(v))).join('L')}Z`;

/*
 * Floors, water and hazards in height bands by rank, low to high; in each band water, later water,
 * then ground, then hazards: at most four layers a band. (Lava and ground interleave by height in the volcano
 * levels, so a layer per run of one colour would pass the drawing's cap.)
 */
function floorLayers(p: Projection, fills: readonly Fill[]): FloorplanLayer[] {
    const ranked = [...fills].sort((a, b) => meanY(a) - meanY(b));
    return COLOURS.ground.flatMap((ground, band) => {
        const inBand = ranked.filter((_, i) => Math.floor((i * COLOURS.ground.length) / ranked.length) === band);
        const of = (kind: Fill['kind']) => inBand.filter(f => f.kind === kind).map(f => outlinePath(p, f.outline));
        return [
            { fill: COLOURS.water, paths: of('water') },
            { fill: COLOURS.laterWater, paths: of('later-water') },
            { fill: ground, paths: of('floor') },
            { fill: COLOURS.hazard, paths: of('hazard') },
        ].filter(layer => layer.paths.length > 0);
    });
}

const propFills = (water: readonly WaterSurface[], kind: 'water' | 'later-water'): Fill[] => water.flatMap((w): Fill[] => (w.source === 'prop' ? [{ kind, outline: w.outline }] : []));

/* Whether a water prop's surface lies over a floor's middle: the shading then cuts the floor along it. */
const underProp = (corners: ConkerTriangle['corners'], props: readonly Fill[]) => {
    const [x, y, z] = middle(corners);
    return props.some(w => (heightAt(w.outline, x, z) ?? -Infinity) >= y);
};

/** A level drawn from above: its surfaces, and the water props' surfaces, those turned on later apart. */
export function levelToDrawing(p: Projection, surfaces: readonly ConkerSurface[], water: readonly WaterSurface[], later: readonly WaterSurface[] = []): FloorplanDrawingOutput {
    const walls = surfaces.filter(s => s.kind === 'wall').map(s => outlinePath(p, s.corners));
    const props = [...propFills(water, 'water'), ...propFills(later, 'later-water')];
    const floors = surfaces.flatMap(fillOf);
    const fills = [...floors, ...props];
    /* a floor is one kind whole on the flat map; for the shading, a prop's surface says where on it the water ends */
    const isWater = (f: Fill) => f.kind === 'water' || f.kind === 'later-water';
    const shaded = [...floors.map((f): Fill => (isWater(f) && underProp(f.outline, props) ? { ...f, kind: 'floor' } : f)), ...props];
    const of = (kind: Fill['kind']) => shaded.filter(f => f.kind === kind).map(f => f.outline.map(plain));
    return shadedDrawing(
        p,
        {
            background: COLOURS.background,
            ground: floorLayers(p, fills),
            walls: walls.length > 0 ? [{ stroke: COLOURS.walls, strokeWidth: WALL_WIDTH, strokeOpacity: 0.5, lineCap: 'round', paths: walls }] : [],
        },
        {
            ground: of('floor'),
            walls: surfaces.filter(s => s.kind === 'wall').map(s => s.corners.map(plain)),
            covers: [
                { fill: COLOURS.water, surfaces: of('water') },
                { fill: COLOURS.laterWater, surfaces: of('later-water') },
                { fill: COLOURS.hazard, surfaces: of('hazard'), hidesLevel: true },
            ],
            reach: HEIGHTS_REACH,
        },
    );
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

/*
 * A pin per place cash stands, with how many records stand there (a script brings several out at
 * one spot); records out from the start and records a task brings out are pinned apart. A spot is
 * taken once every task that brings its records out is done (cash.ts); a spot with a record no
 * task script brings out has no taken state.
 */
export function cashLandmarks(level: number, cash: readonly CashRecord[], table: ReadonlyMap<number, ReadonlyMap<number, readonly number[]>> = CASH_TASKS): MapLandmark[] {
    const spots = new Map<string, CashRecord[]>();
    for (const c of cash) {
        const key = `${c.x},${c.y},${c.z},${c.removed}`;
        spots.set(key, [...(spots.get(key) ?? []), c]);
    }
    return [...spots.values()].map(records => {
        const [first] = records;
        if (!first) throw new Error('a cash spot with no records');
        const takenBy = cashTakenBy(
            level,
            records.map(r => r.index),
            table,
        );
        const out = first.removed ? 'Not out when the level loads: a task brings it out.' : 'Out from the start.';
        return {
            id: `cash-${first.index}`,
            label: records.length === 1 ? 'Cash' : `Cash ×${records.length}`,
            world: [first.x, first.y, first.z],
            kind: 'poi',
            category: PIN_CATEGORIES.cash,
            ...(takenBy
                ? { collectedBy: takenBy, context: `${out} Taken once ${'all' in takenBy ? 'every task that brings it out is' : 'the task that brings it out is'} done: the game never brings it out again.` }
                : { context: `${out} No taken state: no task's script brings it out, so nothing in the save marks it.` }),
        };
    });
}

/*
 * A pin per spawn point a scene of the Chapters menu starts at (chapters.ts): save_startListSelection
 * puts Conker at the scene task's spawn point with no link followed. Reached once the menu lists the
 * scene (its task's bit); a point several scenes start at is reached once all are. These are where
 * scenes start, not where their goals are done: the goals are tested in the task scripts. The
 * ROM-gated test checks every scene's point is in its level, so one that isn't is refused.
 */
export function sceneStartLandmarks(level: number, spawns: readonly SpawnPoint[], chapters: readonly ConkerChapter[] = CHAPTERS): MapLandmark[] {
    const here = new Map<SpawnPoint, { chapter: ConkerChapter; number: number; task: number }[]>();
    for (const chapter of chapters)
        chapter.scenes.forEach((s, i) => {
            if (s.level !== level) return;
            const point = spawns[s.spawn];
            if (!point) throw new Error(`level ${level}: a scene starts at spawn point ${s.spawn} of ${spawns.length}`);
            here.set(point, [...(here.get(point) ?? []), { chapter, number: i + 1, task: s.task }]);
        });
    return [...here].map(([point, scenes]) => {
        const named = [...new Set(scenes.map(s => s.chapter))].map(ch => {
            const numbers = scenes.filter(s => s.chapter === ch).map(s => s.number);
            return `${ch.title}, scene${numbers.length > 1 ? 's' : ''} ${numbers.join(', ')}`;
        });
        const done = scenes.map(s => sceneListed(s.task));
        const [only] = done;
        if (!only) throw new Error(`level ${level}: a scene start with no scenes`);
        return {
            id: `scene-start-${point.index}`,
            label: `Scene start: ${named.join('; ')}`,
            world: [point.x, point.y, point.z],
            kind: 'objective',
            category: PIN_CATEGORIES.sceneStarts,
            collectedBy: done.length === 1 ? only : { all: done },
            context: 'The Chapters menu starts the scene here. Reached once the menu lists it.',
        };
    });
}

/*
 * A pin per task that turns water on for good once done (later-water.ts), at the middle of that
 * water: done once the task is, when the water is on as the level loads.
 */
const laterWaterLandmarks = (later: readonly LaterWater[]): MapLandmark[] =>
    later.map(w => ({
        id: `later-water-${w.task}`,
        label: 'Water, later',
        world: [w.pin[0], w.pin[1], w.pin[2]],
        kind: 'poi',
        category: PIN_CATEGORIES.laterWater,
        collectedBy: taskDone(w.task),
        context: 'Off when the level loads; a task turns it on. Drawn pale blue where it then lies. Done once that task is: from then on it is on as the level loads. While the task runs it may come and go, or stand elsewhere.',
    }));

/* A pin per context zone, at its base: where B does something. */
const contextLandmarks = (pads: readonly ContextPad[]): MapLandmark[] =>
    pads.map(p => ({
        id: `context-${p.index}`,
        label: 'Context pad',
        world: [p.x, p.y, p.z],
        kind: 'poi',
        category: PIN_CATEGORIES.contextPads,
        context: p.inactive ? 'Off when the level loads: a task turns it on.' : 'On from the start.',
    }));

/** A level's floorplan and its location, one layer for the whole level. */
export function levelToLocation(place: { id: string; name: string; level: number }, level: ConkerLevelData): { drawing: FloorplanDrawingOutput; location: ConkerLocation } {
    const later = level.laterWater.flatMap(w => w.surfaces);
    const shown = levelSurfaces(level.triangles, level.water, level.objects, later).filter(s => s.kind !== 'ceiling');
    if (!shown.some(s => s.kind !== 'wall')) throw new Error(`${place.id}: no floor to draw`);
    const p = projectionFor([
        ...shown.flatMap(s => s.corners.map(plain)),
        ...[...level.water, ...later].flatMap(w => (w.source === 'prop' ? w.outline.map(plain) : [])),
        ...level.spawns.map((s): PlanePoint => [s.x, s.y, s.z]),
        ...level.cash.map((c): PlanePoint => [c.x, c.y, c.z]),
        ...level.contextPads.map((c): PlanePoint => [c.x, c.y, c.z]),
        ...level.laterWater.map((w): PlanePoint => [w.pin[0], w.pin[1], w.pin[2]]),
    ]);
    return {
        drawing: levelToDrawing(p, shown, level.water, later),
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
                        landmarks: padWithCalibration(p, [...entranceLandmarks(level.spawns), ...cashLandmarks(place.level, level.cash), ...contextLandmarks(level.contextPads), ...sceneStartLandmarks(place.level, level.spawns), ...laterWaterLandmarks(level.laterWater)]),
                    },
                ],
            },
        },
    };
}

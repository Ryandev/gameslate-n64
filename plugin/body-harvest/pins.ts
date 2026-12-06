import type { MapLandmark } from '@gameslate/sdk';
import type { LevelTables } from './level-tables.js';
import { missionFinished } from './mission-sets.js';
import type { MissionMap, MissionObject } from './missions.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import type { Vec3 } from '../topdown.js';
import { cellAt, CELL_WORLD_UNITS, GRID_CELLS, heightAt, HEIGHT_WORLD_UNITS, type LevelGround } from './terrain.js';

/*
 * A level's pins, from its tables (level-tables.ts) and mission stream (missions.ts):
 * - the vehicles standing at their start when the level loads that Adam can get into (lock
 *   category not 2, not driving a path), by the name the game gives their type; those that open
 *   later in the story say so in their context;
 * - the signposts, by slot number (their text is the publisher's and stays in the game);
 * - each mission's map entries that have a fixed place (a building or a cell), as "Mission N
 *   target", hidden once its mission is completed or failed. Vehicles move (slot 0 is Adam's
 *   own, which the game rewrites as he plays), so they get none, like the player and characters.
 * Buildings get no pins of their own: their types have no names, only models.
 */

const NEVER_ENTERABLE = 2;
const ALWAYS_ENTERABLE = 0;
/* the fuel percentage the mission post-pass treats as "leave it in place" */
const SPECIAL_FUEL = 1;
/* a stored cell's spot: its centre, as the game places vehicles and signs */
const CELL_CENTRE = 0x80;
/* a lock category other than 0 waits on a story flag the map doesn't read */
export const OPENS_LATER = "Opens to Adam later in the story; this map doesn't track when.";

/** A world point inside the height map, on the ground there (or the water table). */
function groundPoint(ground: LevelGround, x: number, z: number, what: string): Vec3 {
    const [column, row] = cellAt(x, z);
    if (column < 0 || column >= GRID_CELLS || row < 0 || row >= GRID_CELLS) throw new Error(`Body Harvest: ${what} at ${x}, ${z} is off the height map`);
    return [x, Math.max(heightAt(ground, column, row), ground.waterHeight) * HEIGHT_WORLD_UNITS, z];
}

const cellCentre = (cell: number) => cell * CELL_WORLD_UNITS + CELL_CENTRE;

function vehiclePins(tables: LevelTables, missions: MissionMap, ground: LevelGround, id: string): MapLandmark[] {
    return tables.vehicleStarts.flatMap((v): MapLandmark[] => {
        if (v.type === 0 || v.lockCategory === NEVER_ENTERABLE || v.followsPath) return [];
        if (missions.placedVehicles.has(v.slot) && v.fuelPercent !== SPECIAL_FUEL) return [];
        const name = tables.vehicleNames[v.type];
        if (name === undefined) throw new Error(`Body Harvest: vehicle ${v.slot}'s type ${v.type} has no name`);
        const opensLater = v.lockCategory !== ALWAYS_ENTERABLE;
        return [
            {
                id: `${id}.vehicle-${v.slot}`,
                label: name,
                world: groundPoint(ground, cellCentre(v.column), cellCentre(v.row), `vehicle ${v.slot}`),
                kind: 'poi',
                category: PIN_CATEGORIES.vehicles,
                spoilerFree: true,
                ...(opensLater ? { context: OPENS_LATER } : {}),
            },
        ];
    });
}

function signpostPins(tables: LevelTables, ground: LevelGround, id: string): MapLandmark[] {
    return tables.signposts.map(s => ({
        id: `${id}.signpost-${s.slot + 1}`,
        label: `Signpost ${s.slot + 1}`,
        world: groundPoint(ground, cellCentre(s.column), cellCentre(s.row), `signpost ${s.slot + 1}`),
        kind: 'poi',
        category: PIN_CATEGORIES.signposts,
        spoilerFree: true,
    }));
}

/** Where a mission object stays put, or null for one that moves (the player, a character, a vehicle). */
export function objectPoint(object: MissionObject, tables: LevelTables, ground: LevelGround): Vec3 | null {
    switch (object.kind) {
        case 'player':
        case 'character':
        case 'vehicle':
            return null;
        case 'random':
            throw new Error('Body Harvest: a random mission object, which no US level has');
        case 'building': {
            const b = tables.buildings[object.index];
            if (!b) throw new Error(`Body Harvest: mission building ${object.index} is past the table`);
            if (b.x === 0 && b.y === 0 && b.z === 0) throw new Error(`Body Harvest: mission building ${object.index} is an empty slot`);
            /* an s16 position is always within the height map's ±32768 */
            return [b.x, b.y, b.z];
        }
        case 'cell':
            return groundPoint(ground, object.x * CELL_WORLD_UNITS, object.z * CELL_WORLD_UNITS, 'a mission cell');
    }
}

function missionPins(tables: LevelTables, missions: MissionMap, ground: LevelGround, id: string): MapLandmark[] {
    const seen = new Set<string>();
    return missions.entries.flatMap((entry): MapLandmark[] => {
        const world = objectPoint(entry.object, tables, ground);
        const key = `${entry.mission}:${world?.join(',') ?? ''}`;
        if (!world || seen.has(key)) return [];
        seen.add(key);
        return [
            {
                id: `${id}.mission-${entry.mission + 1}-${seen.size}`,
                label: `Mission ${entry.mission + 1} target`,
                world,
                /* a place the mission names, not a goal to reach: objectives feed chat chips and nudges */
                kind: 'poi',
                category: PIN_CATEGORIES.missionTargets,
                /* the stream's ordinal is the game's mission id, the bit its words test */
                hiddenWhen: missionFinished(entry.mission),
            },
        ];
    });
}

/** A level's pins: vehicles to get into, signposts, and mission targets. */
export function levelPins(tables: LevelTables, missions: MissionMap, ground: LevelGround, id: string): MapLandmark[] {
    return [...vehiclePins(tables, missions, ground, id), ...signpostPins(tables, ground, id), ...missionPins(tables, missions, ground, id)];
}

import fs from 'node:fs';
import type { MapLandmark } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { readLevelTables, type LevelTables, type VehicleStart } from './level-tables.js';
import { DRAWING_SIZE, affine, project } from './map.js';
import { missionFinished } from './mission-sets.js';
import { MISSION_COUNTS } from './level-missions.js';
import { readMissionMap, type MissionMap } from './missions.js';
import { levelPins, objectPoint, OPENS_LATER } from './pins.js';
import { LEVELS } from './source.js';
import { flatLevel, syntheticRom } from './synthetic-rom.js';
import { HEIGHT_WORLD_UNITS, readLevel, readLevelGround, type LevelGround } from './terrain.js';
import { readRom } from '../rom.js';

const file = (bytes: Uint8Array) => ({ name: 'bh.z64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });
/* height 30 everywhere but cell (130, 120): 5, under the water table (14) */
const ground: LevelGround = readLevelGround(readRom(file(syntheticRom([flatLevel(30, 14, [[130, 120, 5]])]))), 1);
const start = (slot: number, type: number, lockCategory = 0, fuelPercent = 50, column = 2, row = -8, followsPath = false): VehicleStart => ({
    slot,
    column,
    row,
    type,
    fuelPercent,
    lockCategory,
    followsPath,
});
/* made-up names */
const tables = (over: Partial<LevelTables> = {}): LevelTables => ({
    buildings: Array.from({ length: 255 }, (_, i) => ({ x: i * 100, y: 64, z: -i * 100 })),
    vehicleStarts: [],
    vehicleNames: ['Adam', 'Buggy', 'Glider'],
    signposts: [],
    missions: new Uint8Array(),
    ...over,
});
const noMissions: MissionMap = { missionCount: 0, described: [], entries: [], placedVehicles: new Set() };
const labels = (pins: MapLandmark[]) => pins.map(p => p.label);

describe("Body Harvest's pins", () => {
    it.each([
        ['Adam himself (type 0)', start(0, 0), noMissions, []],
        ['an unlocked vehicle, by its type name', start(4, 1), noMissions, ['Buggy']],
        ['a vehicle the story opens later, by its name alone', start(4, 2, 5), noMissions, ['Glider']],
        ['a vehicle that drives a path from load', start(4, 1, 0, 50, 2, -8, true), noMissions, []],
        ['a vehicle never enterable (lock 2)', start(4, 1, 2), noMissions, []],
        ['a vehicle a mission places later', start(4, 1), { ...noMissions, placedVehicles: new Set([4]) }, []],
        ['a vehicle a mission places, with the special fuel 1 (left in place)', start(4, 1, 0, 1), { ...noMissions, placedVehicles: new Set([4]) }, ['Buggy']],
        ['a vehicle another vehicle is placed beside', start(4, 1), { ...noMissions, placedVehicles: new Set([5]) }, ['Buggy']],
    ])('pins %s', (_, vehicle, missions, expected) => {
        expect(labels(levelPins(tables({ vehicleStarts: [vehicle] }), missions, ground, 'greece'))).toEqual(expected);
    });

    it('says in context, not the label, that a vehicle opens later in the story', () => {
        const [open, later] = levelPins(tables({ vehicleStarts: [start(1, 1), start(2, 2, 3)] }), noMissions, ground, 'greece');
        expect(open).toMatchObject({ label: 'Buggy', spoilerFree: true });
        expect(open?.context).toBeUndefined();
        expect(later).toMatchObject({ label: 'Glider', spoilerFree: true, context: OPENS_LATER });
        expect(OPENS_LATER).toMatch(/later in the story/);
    });

    it("puts a vehicle at its cell's centre, on the ground, or on the water table in a lake", () => {
        const [onLand, inLake] = levelPins(tables({ vehicleStarts: [start(1, 1, 0, 50, 0, -1), start(2, 1, 0, 50, 2, -8)] }), noMissions, ground, 'greece');
        expect(onLand).toMatchObject({ id: 'greece.vehicle-1', world: [128, 30 * HEIGHT_WORLD_UNITS, -256 + 128], kind: 'poi', category: 'vehicles' });
        /* cell (2, -8) is cell (130, 120): height 5, under the water table */
        expect(inLake).toMatchObject({ id: 'greece.vehicle-2', world: [2 * 256 + 128, 14 * HEIGHT_WORLD_UNITS, -8 * 256 + 128] });
    });

    it('numbers signposts by their slot, never by their text', () => {
        const pins = levelPins(tables({ signposts: [{ slot: 0, column: -36, row: -41 }, { slot: 3, column: 5, row: 0 }] }), noMissions, ground, 'java');
        expect(pins.map(p => [p.id, p.label, p.world[0], p.world[2]])).toEqual([
            ['java.signpost-1', 'Signpost 1', -36 * 256 + 128, -41 * 256 + 128],
            ['java.signpost-4', 'Signpost 4', 5 * 256 + 128, 128],
        ]);
    });

    it("places a mission's building and cell entries; the player, characters and vehicles move, so get none", () => {
        const t = tables({ vehicleStarts: [start(9, 1, 2, 50, -3, 4)] });
        const missions: MissionMap = {
            missionCount: 3,
            described: [false, false, false],
            entries: [
                { mission: 0, scanner: false, object: { kind: 'building', index: 7 } },
                /* the same building again for the scanner: one pin */
                { mission: 0, scanner: true, object: { kind: 'building', index: 7 } },
                { mission: 1, scanner: false, object: { kind: 'vehicle', index: 9 } },
                { mission: 1, scanner: false, object: { kind: 'player' } },
                /* the spec gives an AD cell's world position as (x × 256, z × 256): its corner, not its centre */
                { mission: 2, scanner: false, object: { kind: 'cell', x: 64, z: -64 } },
                { mission: 2, scanner: false, object: { kind: 'character', index: 0 } },
            ],
            placedVehicles: new Set(),
        };
        const pins = levelPins(t, missions, ground, 'america').filter(p => p.category === 'mission-targets');
        expect(pins.map(p => [p.label, ...p.world])).toEqual([
            ['Mission 1 target', 700, 64, -700],
            ['Mission 3 target', 64 * 256, 30 * HEIGHT_WORLD_UNITS, -64 * 256],
        ]);
        expect(new Set(pins.map(p => p.id)).size).toBe(2);
        /* places a mission names, not goals: points of interest, not objectives, and a spoiler */
        expect(pins.every(p => p.kind === 'poi' && p.spoilerFree === undefined)).toBe(true);
    });

    it('pins a building once for each mission that marks it', () => {
        const missions: MissionMap = {
            missionCount: 2,
            described: [false, false],
            entries: [
                { mission: 0, scanner: false, object: { kind: 'building', index: 7 } },
                { mission: 1, scanner: true, object: { kind: 'building', index: 7 } },
            ],
            placedVehicles: new Set(),
        };
        const pins = levelPins(tables(), missions, ground, 'java');
        expect(pins.map(p => [p.id, p.label, ...p.world])).toEqual([
            ['java.mission-1-1', 'Mission 1 target', 700, 64, -700],
            ['java.mission-2-2', 'Mission 2 target', 700, 64, -700],
        ]);
        /* each hides when its own mission (the stream ordinal, the game's bit) is over */
        expect(pins.map(p => p.hiddenWhen)).toEqual([missionFinished(0), missionFinished(1)]);
    });

    it('refuses a mission object it has no place for, or a point off the height map', () => {
        expect(() => objectPoint({ kind: 'random', index: 0 }, tables(), ground)).toThrow(/random mission object/);
        expect(() => objectPoint({ kind: 'building', index: 255 }, tables(), ground)).toThrow(/mission building 255 is past/);
        expect(() => objectPoint({ kind: 'building', index: 0 }, tables({ buildings: [{ x: 0, y: 0, z: 0 }] }), ground)).toThrow(/mission building 0 is an empty slot/);
        /* an s16 building position is always on the height map, at its edge too */
        expect(objectPoint({ kind: 'building', index: 1 }, tables({ buildings: [{ x: 1, y: 0, z: 0 }, { x: -32768, y: 5, z: 32767 }] }), ground)).toEqual([-32768, 5, 32767]);
        expect(objectPoint({ kind: 'building', index: 0 }, tables({ buildings: [{ x: 0, y: 0, z: 9 }] }), ground)).toEqual([0, 0, 9]);
        expect(objectPoint({ kind: 'building', index: 0 }, tables({ buildings: [{ x: 0, y: 7, z: 0 }] }), ground)).toEqual([0, 7, 0]);
        expect(objectPoint({ kind: 'building', index: 0 }, tables({ buildings: [{ x: 3, y: 0, z: 0 }] }), ground)).toEqual([3, 0, 0]);
        expect(() => levelPins(tables({ vehicleStarts: [start(1, 1, 0, 50, 128, 0)] }), noMissions, ground, 'g')).toThrow(/vehicle 1 at 32896, 128 is off the height map/);
        /* west of column 0 would wrap onto the row above; south of the last row, off the grid */
        expect(() => levelPins(tables({ vehicleStarts: [start(1, 1, 0, 50, -129, 0)] }), noMissions, ground, 'g')).toThrow(/vehicle 1 at -32896, 128 is off the height map/);
        expect(() => levelPins(tables({ vehicleStarts: [start(1, 1, 0, 50, 0, 128)] }), noMissions, ground, 'g')).toThrow(/vehicle 1 at 128, 32896 is off the height map/);
        expect(() => levelPins(tables({ vehicleStarts: [start(1, 1, 0, 50, 0, -129)] }), noMissions, ground, 'g')).toThrow(/vehicle 1 at 128, -32896 is off the height map/);
        /* the grid's far corners are on it */
        expect(levelPins(tables({ vehicleStarts: [start(1, 1, 0, 50, -128, 127), start(2, 1, 0, 50, 127, -128)] }), noMissions, ground, 'g')).toHaveLength(2);
        expect(() => levelPins(tables({ vehicleStarts: [start(1, 3)] }), noMissions, ground, 'g')).toThrow(/type 3 has no name/);
    });
});

/*
 * Against the player's own ROM, when given (BH_ROM=<US .z64>; nothing from it is committed): the
 * tables walk to where the loader's own checks pass, the mission streams parse to the decomp's
 * counts (docs/mission-data-runtime.md: 23, 24, 23, 22 and 24 missions; 3, 2, 9, 12 and 4 map
 * entries; no mission with text of its own, so no titles to extract), and every pin lands on the
 * drawing.
 */
const ROM_PATH = process.env.BH_ROM;

describe.runIf(ROM_PATH)("a Body Harvest US ROM's pins", () => {
    it('counts each level exactly, every pin on the drawing', () => {
        const rom = readRom(file(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        const census = [...LEVELS].map(([level, id]) => {
            const { ground: g, tablesAt } = readLevel(rom, level);
            const t = readLevelTables(rom, tablesAt);
            const m = readMissionMap(t.missions);
            const pins = levelPins(t, m, g, id);
            for (const pin of pins) {
                const [u, v] = project(affine(), pin.world[0], pin.world[2]);
                expect(u >= 0 && u < DRAWING_SIZE && v >= 0 && v < DRAWING_SIZE, `${pin.id} on the drawing`).toBe(true);
            }
            const count = (category: string) => pins.filter(p => p.category === category).length;
            return {
                id,
                missions: m.missionCount,
                /* no mission has text of its own: nothing to extract as a title */
                described: m.described.filter(Boolean).length,
                mapEntries: m.entries.length,
                starts: t.vehicleStarts.length,
                placed: m.placedVehicles.size,
                vehicles: count('vehicles'),
                onPath: t.vehicleStarts.filter(v => v.followsPath).length,
                opensLater: pins.filter(p => p.context === OPENS_LATER).length,
                signposts: count('signposts'),
                targets: count('mission-targets'),
            };
        });
        /* starts include Adam's slot 0; vehicles leave out him, lock category 2, those on a path and the mission-placed */
        expect(census).toEqual([
            { id: 'greece', missions: MISSION_COUNTS.greece, described: 0, mapEntries: 3, starts: 90, placed: 1, vehicles: 82, onPath: 3, opensLater: 7, signposts: 32, targets: 3 },
            { id: 'java', missions: MISSION_COUNTS.java, described: 0, mapEntries: 2, starts: 84, placed: 1, vehicles: 82, onPath: 1, opensLater: 5, signposts: 27, targets: 1 },
            { id: 'america', missions: MISSION_COUNTS.america, described: 0, mapEntries: 9, starts: 83, placed: 0, vehicles: 82, onPath: 0, opensLater: 4, signposts: 32, targets: 4 },
            { id: 'siberia', missions: MISSION_COUNTS.siberia, described: 0, mapEntries: 12, starts: 55, placed: 1, vehicles: 49, onPath: 0, opensLater: 8, signposts: 10, targets: 9 },
            { id: 'comet', missions: MISSION_COUNTS.comet, described: 0, mapEntries: 4, starts: 1, placed: 0, vehicles: 0, onPath: 0, opensLater: 0, signposts: 0, targets: 4 },
        ]);
    });
});

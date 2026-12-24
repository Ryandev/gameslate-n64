import fs from 'node:fs';
import path from 'node:path';
import { AssetOutputSchema, Bytes, evaluate, LocationMetaSchema, type FloorplanDrawingOutput } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { beforeAll, describe, expect, it } from 'vitest';
import { ssvExtractor } from './assets.js';
import { OFFSETS as O, SYMBOLS as S } from './decomp.js';
import { cellsSet, tasksSet } from './flag-sets.js';
import { CELL_UNITS, GRID_X0, GRID_Z0, groundHeight, parseTerrain, readLevel, readTerrain, type Terrain } from './level.js';
import { LEVELS, levelId } from './levels.js';
import { affineOf, cellTop, cellWet, HEADING_OFFSET_DEG, HEADING_SIGN, levelProjection, terrainToDrawing, terrainToLocation } from './map.js';
import { TASKS_PER_LEVEL } from './missions.js';
import { ssvPack } from './pack.js';
import { placementsToPins } from './pins.js';
import { rncUnpack } from './rnc.js';
import { ssvSource } from './source.js';
import { romFile, syntheticRom, terrainBytes, terrainLevel } from './synthetic-rom.js';

function project(a: readonly number[], x: number, z: number): [number, number] {
    const [sa = 0, sb = 0, tx = 0, sc = 0, sd = 0, ty = 0] = a;
    return [sa * x + sb * z + tx, sc * x + sd * z + ty];
}

/* the topmost filled layer drawing the point, from rectangles M u0 vTop H u1 V vBottom H u0 Z */
function colourAt(drawing: FloorplanDrawingOutput, [u, v]: [number, number]): string | undefined {
    /* undefined where no layer draws: a 0.4.3 core paints no backdrop (MAP-08) */
    let colour: string | undefined;
    for (const layer of drawing.layers) {
        if (!layer.fill) continue;
        for (const path of layer.paths) {
            const [u0 = 0, v0 = 0, u1 = 0, v1 = 0] = path.replace(/[MHVZ]/g, ' ').trim().split(/\s+/).map(Number);
            if (u >= u0 && u < u1 && v >= v0 && v < v1) colour = layer.fill;
        }
    }
    return colour;
}

/* a world point in the middle of file cell (i, j) */
const middle = (i: number, j: number): [number, number] => [(GRID_X0 + i + 0.5) * CELL_UNITS, (GRID_Z0 + j + 0.5) * CELL_UNITS];

describe('a Space Station Silicon Valley level map', () => {
    /* ground at 10 steps; cell (5, 5) a raised surface at 40; cells (5..6, 7) under water at 12 (96
     * units > 80), cell (5, 7) with a bridge over it at 30; cell (8, 5)'s points sunk to 2, so the
     * cells round it slope; a wall on the west edge of cell (10, 10) */
    const edit = (i: number, j: number) => {
        if (i === 5 && j === 5) return { structure: 1, upper: 40 };
        if ((i === 5 || i === 6) && (j === 5 || j === 6)) return { upper: 40 };
        if (i === 5 && j === 7) return { water: 12, structure: 1, upper: 30 };
        if ((i === 5 || i === 6) && (j === 7 || j === 8)) return { water: 12, upper: 30 };
        if ((i === 5 || i === 6 || i === 7) && (j === 7 || j === 8)) return { water: 12 };
        if ((i === 8 || i === 9) && (j === 5 || j === 6)) return { floor: 2 };
        if (i === 10 && j === 10) return { edges: 0x10 };
        return undefined;
    };
    const t: Terrain = parseTerrain(terrainBytes({ floor: 10 }, edit));
    const p = levelProjection();
    const drawing = terrainToDrawing(t, p);
    const colour = (i: number, j: number) => colourAt(drawing, project(affineOf(p), ...middle(i, j)));

    it("reads each cell's top and water as the drawing shades them", () => {
        expect([cellTop(t, 5, 5), cellTop(t, 0, 0), cellTop(t, 8, 5)]).toEqual([320, 80, 16]);
        expect([cellWet(t, 5, 7), cellWet(t, 4, 7), cellWet(t, 0, 0)]).toEqual([true, false, false]);
    });

    it('draws water, the low cell and the ground in their own cells, each where the affine puts it', () => {
        const ground = colour(0, 0);
        const water = colour(6, 7);
        const pit = colour(8, 5);
        /* the ground is the top height band's shade, the pit the lowest's */
        expect([ground, pit]).toEqual(['#828985', '#2e3b33']);
        expect(new Set([ground, water, pit]).size).toBe(3);
        expect(water).toBe('#2f6fa8');
        /* the cells next to them are ground again, or the slope round the pit: the rectangles don't spill */
        expect([colour(10, 5), colour(8, 3), colour(4, 7), colour(7, 7), colour(5, 8), colour(5, 6)]).toEqual([ground, ground, ground, ground, ground, ground]);
        expect([ground, pit]).not.toContain(colour(7, 5));
        expect(colour(60, 90)).toBe(ground);
    });

    it("draws a wall on the cell edge its flag names, and the raised surface's outline", () => {
        const walls = drawing.layers.find(l => l.stroke === '#f2e6c9');
        const [u, v0] = project(affineOf(p), (GRID_X0 + 10) * CELL_UNITS, (GRID_Z0 + 10) * CELL_UNITS);
        const [, v1] = project(affineOf(p), (GRID_X0 + 10) * CELL_UNITS, (GRID_Z0 + 11) * CELL_UNITS);
        const f = (n: number) => (Math.round(n * 10) / 10).toString();
        expect(walls?.paths).toEqual([`M${f(u)} ${f(v0)}L${f(u)} ${f(v1)}`]);
        expect(drawing.layers.find(l => l.stroke === '#101010')?.paths).toHaveLength(2);
    });

    it('draws a raised surface over water (a bridge) in its height band, not as water', () => {
        expect([cellWet(t, 5, 7), cellTop(t, 5, 7)]).toEqual([true, 240]);
        const water = drawing.layers.find(l => l.fill === '#2f6fa8')?.fill;
        const bands = drawing.layers.filter(l => l.fill !== undefined && l.fill !== water).map(l => l.fill);
        expect(bands).toContain(colour(5, 7));
        expect(colour(6, 7)).toBe(water);
    });

    it('puts the grid inside the drawing, x right and z up', () => {
        const [u0, v0] = project(affineOf(p), GRID_X0 * CELL_UNITS, GRID_Z0 * CELL_UNITS);
        const [u1, v1] = project(affineOf(p), (GRID_X0 + 64) * CELL_UNITS, (GRID_Z0 + 96) * CELL_UNITS);
        expect([u0, v1]).toEqual([24, 24]);
        expect(u1).toBeCloseTo(p.width - 24, 6);
        expect(v0).toBeCloseTo(p.height - 24, 0);
        expect(v1).toBeLessThan(v0);
    });

    it.each([0, 45, 90, 200, 300])('points the arrow along the way an animal moves at %s°', degrees => {
        /* the game moves an animal along (sin θ, cos θ) in x/z */
        const theta = (degrees * Math.PI) / 180;
        const [u0, v0] = project(affineOf(p), 1000, 1000);
        const [u1, v1] = project(affineOf(p), 1000 + 100 * Math.sin(theta), 1000 + 100 * Math.cos(theta));
        const length = Math.hypot(u1 - u0, v1 - v0);
        /* the web turns an up arrow clockwise by sign × heading + offset */
        const turn = ((HEADING_SIGN * degrees + HEADING_OFFSET_DEG) * Math.PI) / 180;
        expect(Math.sin(turn)).toBeCloseTo((u1 - u0) / length, 6);
        expect(-Math.cos(turn)).toBeCloseTo((v1 - v0) / length, 6);
    });

    it('makes one schema-valid layer for the level, with calibration corners', () => {
        const { location } = terrainToLocation(t, { id: 'level-01', name: 'Smashing Start' });
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        const layer = location.map?.layers[0];
        expect([layer?.id, layer?.svg, location.map?.layers.length, layer?.landmarks.length]).toEqual(['level-01', 'maps/level-01.svg', 1, 3]);
    });
});

describe("Space Station Silicon Valley's asset extractor", () => {
    const rom = syntheticRom(new Map([[3, terrainLevel(terrainBytes({ floor: 4 }))]]));

    it('lists the 31 levels from the US ROM and builds one, schema-valid', () => {
        const extractor = ssvExtractor();
        const listed = extractor.listAssets([romFile(rom)], 'files');
        expect(listed.assets.map(a => a.id)).toEqual([...LEVELS.keys()].map(levelId));
        expect(listed.assets[2]).toEqual({ id: 'level-03', label: 'Honeymoon Lagoon map' });
        const outputs = extractor.buildAsset('level-03', [romFile(rom)]);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'level-03'],
            ['location', 'level-03'],
        ]);
        for (const output of outputs) expect(AssetOutputSchema.safeParse(output).success).toBe(true);
        expect(() => extractor.buildAsset('level-32', [romFile(rom)])).toThrow(/no level level-32/);
        expect(() => extractor.buildAsset('level-01', [romFile(rom)])).toThrow(/level 1 has no terrain section/);
    });

    it("lists nothing from another region's ROM, and says which", () => {
        const europe = syntheticRom(new Map(), 'NSVP');
        expect(ssvExtractor().listAssets([romFile(europe, 'sssv-eu.z64')], 'files')).toEqual({
            assets: [],
            notes: ['sssv-eu.z64 is Space Station Silicon Valley NSVP.0; maps are built from the US ROM (NSVE.0) only.'],
        });
        expect(ssvExtractor().listAssets([], 'files').notes).toEqual(['No Space Station Silicon Valley ROM found: choose your US dump (.z64, .v64 or .n64).']);
    });
});

function rdramMemory(bytes: Uint8Array): GameMemory {
    const at = (guest: number) => guest & 0x1fffffff;
    return {
        buildId: 'NSVE.0',
        commandLine: [],
        moduleBase: 0n,
        read: (address, n) => {
            const i = at(Number(address));
            return i + n <= bytes.length ? new Bytes(bytes.slice(i, i + n)) : null;
        },
        isValidRange: (address, n) => at(Number(address)) + n <= bytes.length,
        resolveSymbol: () => null,
        refreshMappings: () => {},
    };
}

/*
 * Against the player's own ROM and a TAS replay's snapshots, when given: SSSV_ROM=<US .z64>,
 * SSSV_SNAPSHOTS=<a `gameslate drive tas` snapshot folder>. Nothing from either is committed. Every
 * level builds; in every snapshot the plugin places Evo, the point and every other animal land on
 * the drawing, and nothing stands under the ground the map reads there. Most places sit exactly on
 * it (an animal walking): that only holds if the drawing's x and z are the game's.
 */
const ROM_PATH = process.env.SSSV_ROM;
const SNAPSHOTS = process.env.SSSV_SNAPSHOTS;
/* world units an animal's origin may sit under the interpolated ground (the replay's lowest was 8) */
const BURIED_SLACK = 8;
/* the pause screen's slots per level */
const CELLS_PER_LEVEL = 15;
/* the snapshot folder has a placed cell taken in at least these: 070000, 082500, 125000 */
const TAKEN_AT_LEAST = 3;
/* (frame, level 20's three objectives, the level completed) */
const TASK_FRAMES = [
    ['067500', ['unmet', 'unmet', 'unmet'], 'unmet'],
    ['068791', ['unmet', 'unmet', 'met'], 'unmet'],
    ['070654', ['met', 'unmet', 'met'], 'unmet'],
    ['070992', ['met', 'met', 'met'], 'unmet'],
    ['071823', ['unknown', 'unknown', 'unknown'], 'met'],
] as const;
/* D_80154500: each level's text file, as (start, end) ROM offsets */
const TEXT_TABLE_ROM = 0x2fc00;
/* LANG_ENGLISH: the third of a text file's nine language offsets */
const ENGLISH = 2;
/* the glyph a task line of the mission brief opens with, twice */
const TASK_GLYPH = 307;
/* (the snapshot before, the pickup): Swamp Of Eternal Stench, Jungle Jumps twice, Whirlwind Tour */
const PICKUPS = [
    ['069000', '069604'],
    ['081229', '081671'],
    ['081671', '081859'],
    ['122620', '122660'],
] as const;
/* the replay put 21 of its 74 placed snapshots within a unit of the ground */
const ON_GROUND_AT_LEAST = 20;

describe.runIf(ROM_PATH)('a Space Station Silicon Valley US ROM', () => {
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
    });

    it('builds every level, schema-valid', () => {
        const extractor = ssvExtractor();
        for (const level of LEVELS.keys())
            for (const output of extractor.buildAsset(levelId(level), [romFile(bytes)])) expect(AssetOutputSchema.safeParse(output).success, levelId(level)).toBe(true);
    });

    it.runIf(SNAPSHOTS)('puts Evo and the animals on the drawn ground in every snapshot taken in a level', () => {
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        const terrains = new Map<number, Terrain>();
        const onGround: string[] = [];
        let placed = 0;
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = ssvSource.createSession(rdramMemory(ram))?.poll();
            if (!state?.position) continue;
            placed++;
            const level = Number(state.locationId.slice('level-'.length));
            const t = terrains.get(level) ?? readTerrain(bytes, level);
            terrains.set(level, t);
            const { drawing, location } = terrainToLocation(t, { id: state.locationId, name: '' });
            for (const actor of [state.position, ...(state.npcs ?? [])]) {
                const [u, v] = project(location.map?.layers[0]?.affine ?? [], actor.x, actor.z);
                expect(u >= 0 && u < drawing.width && v >= 0 && v < drawing.height, `${frame}: (${actor.x}, ${actor.z}) on the drawing`).toBe(true);
            }
            const dy = state.position.y - groundHeight(t, state.position.x, state.position.z);
            expect(dy, `${frame}: ${dy} above the ground`).toBeGreaterThanOrEqual(-BURIED_SLACK);
            if (Math.abs(dy) <= 1) onGround.push(`${frame} (${state.locationId}, ${state.npcs?.length ?? 0} animals)`);
        }
        console.log(`on the ground, ${onGround.length} of ${placed}: ${onGround.join(', ')}`);
        expect(onGround.length).toBeGreaterThanOrEqual(ON_GROUND_AT_LEAST);
    });

    /*
     * gGameState.powercells counts the cells taken this visit (func_802FCA08, reset at level
     * init), placed or spawned by the script; the pins see only the placed ones. On a level that
     * places all 15 the two agree; elsewhere the pins may count fewer, never more.
     */
    it.runIf(SNAPSHOTS)('marks as many placed cells taken as the game counts in every running-level snapshot', () => {
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        const taken: string[] = [];
        let checked = 0;
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = ssvSource.createSession(rdramMemory(ram))?.poll();
            const level = Number(state?.locationId.slice('level-'.length));
            if (!state?.flagSets?.[cellsSet(level)]) continue;
            checked++;
            const pins = placementsToPins(level, readLevel(bytes, level).placements, state.locationId).filter(p => p.collectedBy);
            const met = pins.filter(p => evaluate(p.collectedBy ?? { flag: 'none' }, state) === 'met').length;
            const counted = new DataView(ram.buffer).getInt16((S.gGameState + O['GameState.powercells']) & 0x1fffffff);
            if (pins.length === CELLS_PER_LEVEL) expect(met, `${frame} (${state.locationId})`).toBe(counted);
            else expect(met, `${frame} (${state.locationId})`).toBeLessThanOrEqual(counted);
            if (met) taken.push(`${frame} (${state.locationId}: ${met})`);
        }
        console.log(`cells taken in ${taken.length} of ${checked}: ${taken.join(', ')}`);
        expect(taken.length).toBeGreaterThanOrEqual(TAKEN_AT_LEAST);
    });

    /*
     * The brief's tasks: in each level's text (the table at ROM 0x2FC00, D_80154500: a start and
     * end per level, each an RNC file of nine s32 language offsets, English the third), the messages
     * that open with two 307 glyphs. Counted here from the player's ROM, never committed as text.
     */
    it('counts each level brief\'s tasks as TASKS_PER_LEVEL has them', () => {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const counted = [...LEVELS.keys()].map(level => {
            const start = view.getUint32(TEXT_TABLE_ROM + (level - 1) * 8);
            const end = view.getUint32(TEXT_TABLE_ROM + (level - 1) * 8 + 4);
            const text = rncUnpack(bytes.subarray(start, end));
            const t = new DataView(text.buffer, text.byteOffset, text.byteLength);
            let at = t.getInt32(ENGLISH * 4);
            const messages = t.getInt16(at);
            at += 2;
            let tasks = 0;
            for (let m = 0; m < messages; m++) {
                const length = t.getInt16(at);
                if (t.getInt16(at + 2) === TASK_GLYPH && t.getInt16(at + 4) === TASK_GLYPH) tasks++;
                at += 2 + length;
            }
            return [level, tasks];
        });
        expect(counted).toEqual([...TASKS_PER_LEVEL]);
    });

    it.runIf(SNAPSHOTS)("keeps every snapshot's gTasksCompleted inside its level's tasks", () => {
        let checked = 0;
        for (const frame of fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')))) {
            const state = ssvSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')))))?.poll();
            const level = Number(state?.locationId.slice('level-'.length));
            const word = state?.flagSets?.[tasksSet(level)];
            if (!word) continue;
            checked++;
            const value = (word[0] ?? 0) + (word[1] ?? 0) * 0x100 + (word[2] ?? 0) * 0x10000 + (word[3] ?? 0) * 0x1000000;
            expect(value, `${frame} (${state?.locationId})`).toBeLessThan(2 ** (TASKS_PER_LEVEL.get(level) ?? 0));
        }
        expect(checked).toBeGreaterThan(0);
    });

    /*
     * Swamp Of Eternal Stench in the watched run: gTasksCompleted went 0 -> 4 at 68791 (the
     * objective-complete banner on screen at 69000), 4 -> 5 at 70654 and 5 -> 7 at 70992 (the
     * banner again, naming the hyena as the reward); the save marked the level completed once Evo
     * left (71823).
     */
    it.runIf(TASK_FRAMES.every(([f]) => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin'))) && SNAPSHOTS)("ticks Swamp Of Eternal Stench's objectives as the screen announced them", () => {
        const mission = ssvPack.catalogue.missions.find(m => m.id === 'level-20');
        if (!mission?.steps) throw new Error('level 20 has a mission');
        for (const [frame, objectives, done] of TASK_FRAMES) {
            const state = ssvSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')))))?.poll();
            if (!state) throw new Error(`${frame} polls`);
            const ticked = mission.steps.filter(st => st.label.startsWith('Objective')).map(st => evaluate(st.done, state));
            expect([frame, ticked, evaluate(mission.done, state)]).toEqual([frame, objectives, done]);
        }
    });

    /* the ram at frame 40000, its bar about three quarters full on screen; every snapshot's energy reads inside 0..127 (ssvState throws otherwise) */
    it.runIf(SNAPSHOTS && fs.existsSync(path.join(SNAPSHOTS, '040000', 'rdram.bin')))("reads the ram's energy as its bar showed it", () => {
        const state = ssvSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', '040000', 'rdram.bin')))))?.poll();
        expect(state?.counters?.energy).toBe(97);
    });

    /*
     * The replay's pickups, each snapshot taken as gGameState.powercells rose (--watch), with the
     * one before it: the screen shows the purple cell at Evo and the score counting up by 1000.
     * The pin taken between the two must be the one under him. Only in a folder from a run that
     * watched the count (README, Verification).
     */
    it.runIf(PICKUPS.every(pair => pair.every(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')))) && SNAPSHOTS)('takes the pin under Evo at each pickup the replay watched', () => {
        const poll = (frame: string) => ssvSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')))))?.poll();
        for (const [before, at] of PICKUPS) {
            const [a, b] = [poll(before), poll(at)];
            if (!a || !b?.position) throw new Error(`${at}: Evo is placed`);
            const level = Number(b.locationId.slice('level-'.length));
            const cells = placementsToPins(level, readLevel(bytes, level).placements, b.locationId).flatMap(p => (p.collectedBy ? [{ ...p, collectedBy: p.collectedBy }] : []));
            const newly = cells.filter(p => evaluate(p.collectedBy, a) === 'unmet' && evaluate(p.collectedBy, b) === 'met');
            expect(newly.map(p => p.id), at).toHaveLength(1);
            const [x = 0, , z = 0] = newly[0]?.world ?? [];
            expect(Math.hypot(x - b.position.x, z - b.position.z), at).toBeLessThan(CELL_UNITS);
        }
    });
});

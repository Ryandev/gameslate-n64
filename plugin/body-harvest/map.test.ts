import fs from 'node:fs';
import path from 'node:path';
import { AssetOutputSchema, Bytes, evaluate, declaredPinCategories, LocationMetaSchema, undeclaredPinCategories, type FloorplanDrawingOutput } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS, SYMBOLS } from './addresses.js';
import { bhExtractor } from './assets.js';
import { bodyHarvestPack } from './pack.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { affine, CELL_DRAW_UNITS, cellKind, cellsPath, DRAWING_SIZE, groundDrawing, HEADING_OFFSET_DEG, HEADING_SIGN, levelToLocation, project } from './map.js';
import { bodyHarvestSource, directionToDegrees, GAME_ID, LEVELS } from './source.js';
import { flatLevel, syntheticRom, syntheticTables } from './synthetic-rom.js';
import { cellAt, GRID_CELLS, heightAt, HEIGHT_WORLD_UNITS, readLevel, readLevelGround, type LevelGround } from './terrain.js';
import { readLevelTables } from './level-tables.js';
import { MISSION_SETS } from './mission-sets.js';
import { readMissionMap } from './missions.js';
import { levelPins } from './pins.js';
import { readRom } from '../rom.js';
import { placed } from '../placed.testing.js';

/* the topmost filled layer drawing the point, as row runs M u0 v0 H u1 V v1 H u0 Z; undefined if none */
function colourAt(drawing: FloorplanDrawingOutput, [u, v]: [number, number]): string | undefined {
    /* undefined where no layer draws: a 0.4.3 core paints no backdrop (MAP-08) */
    let colour: string | undefined;
    for (const layer of drawing.layers) {
        const runs = (layer.paths[0] ?? '').split('M').filter(Boolean);
        for (const run of runs) {
            const [u0 = 0, v0 = 0, u1 = 0, v1 = 0] = run.replace(/[HVZ]/g, ' ').trim().split(/\s+/).map(Number);
            if (u >= u0 && u < u1 && v >= v0 && v < v1 && layer.fill) colour = layer.fill;
        }
    }
    return colour;
}

const ground = (level: ReturnType<typeof flatLevel>): LevelGround => readLevelGround(readRom(file(syntheticRom([level]))), 1);
const file = (bytes: Uint8Array) => ({ name: 'bh.z64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

describe('a Body Harvest level map', () => {
    /* height 30 everywhere; column 10 row 20 under the water table (14); column 11 row 20 a terrain
     * object; column 12 row 20 a terrain object below the water table; column 13 row 20 height 60 */
    const g = ground(flatLevel(30, 14, [[10, 20, 5], [11, 20, 0x8000 | 30], [12, 20, 0x8000 | 3], [13, 20, 60]]));
    const drawing = groundDrawing(g);
    const centre = (column: number, row: number): [number, number] => [(column + 0.5) * CELL_DRAW_UNITS, (row + 0.5) * CELL_DRAW_UNITS];

    it('reads each cell as the game map does: water first, then terrain objects, then land', () => {
        expect([cellKind(g, 10, 20), cellKind(g, 11, 20), cellKind(g, 12, 20), cellKind(g, 0, 0)]).toEqual(['water', 'terrain-object', 'water', 'land']);
    });

    it('refuses a cell outside the height map', () => {
        expect(() => cellKind(g, 0, GRID_CELLS)).toThrow(/no cell 0, 256/);
    });

    it('draws each cell in its square: water, terrain objects and land by height band', () => {
        const water = colourAt(drawing, centre(10, 20));
        const road = colourAt(drawing, centre(11, 20));
        const land = colourAt(drawing, centre(9, 20));
        const peak = colourAt(drawing, centre(13, 20));
        expect(new Set([water, road, land, peak]).size).toBe(4);
        expect(colourAt(drawing, centre(12, 20))).toBe(water);
        /* the next cell along is land again: the squares don't spill */
        expect(colourAt(drawing, centre(14, 20))).toBe(land);
        expect(colourAt(drawing, centre(10, 21))).toBe(land);
        /* MAP-08: land of the lowest band is a layer of its own, since the core paints no backdrop */
        const low = groundDrawing(ground(flatLevel(5, 2)));
        expect(colourAt(low, centre(0, 0))).toBe('#3d6b35');
        expect([drawing.width, drawing.height]).toEqual([DRAWING_SIZE, DRAWING_SIZE]);
    });

    it('puts a world point on the cell the game reads under it', () => {
        for (const [x, z] of [
            [0, 0],
            [-1, -1],
            [-32768, -32768],
            [32767, 32767],
            [-5273, -7936],
            [1000, -20000],
        ] as const) {
            const [u, v] = project(affine(), x, z);
            expect([Math.floor(u / CELL_DRAW_UNITS), Math.floor(v / CELL_DRAW_UNITS)], `${x}, ${z}`).toEqual(cellAt(x, z));
        }
        expect(project(affine(), -32768, -32768)).toEqual([0, 0]);
        /* the cross terms count: x moves v, z moves u */
        expect(project([1, 2, 3, 4, 5, 6], 10, 100)).toEqual([10 + 200 + 3, 40 + 500 + 6]);
        expect(() => project([1, 0, 0, 0, 1], 0, 0)).toThrow(/an affine has 6 terms, not 5/);
    });

    it.each([0, 45, 90, 200, 300])('points the arrow along the way the game moves at direction %s°', degrees => {
        /* the game moves along (cos θ, sin θ) in x/z */
        const theta = (degrees * Math.PI) / 180;
        const [u0, v0] = project(affine(), 0, 0);
        const [u1, v1] = project(affine(), 1000 * Math.cos(theta), 1000 * Math.sin(theta));
        const length = Math.hypot(u1 - u0, v1 - v0);
        /* the web turns an up arrow clockwise by sign × heading + offset */
        const turn = ((HEADING_SIGN * directionToDegrees(Math.round((degrees / 360) * 0x10000)) + HEADING_OFFSET_DEG) * Math.PI) / 180;
        expect(Math.sin(turn)).toBeCloseTo((u1 - u0) / length, 3);
        expect(-Math.cos(turn)).toBeCloseTo((v1 - v0) / length, 3);
    });

    it('makes one schema-valid layer for the level, with calibration corners', () => {
        const { location } = levelToLocation(g, { id: 'greece', name: 'Greece, 1916', pins: [] });
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        const layer = location.map?.layers[0];
        expect([layer?.id, layer?.svg, location.map?.layers.length, layer?.landmarks.length]).toEqual(['greece', 'maps/greece.svg', 1, 3]);
    });
});

describe("Body Harvest's asset extractor", () => {
    /* each level: a vehicle of type 1 in slot 3, signpost slot 0, and one mission marking building 2 (made-up names) */
    const tables = syntheticTables({
        vehicles: [[3, 10, -10, 1, 50, 0]],
        vehicleNames: Array.from({ length: 21 }, (_, t) => (t === 1 ? 1 : 0)),
        signposts: [[0, -5, 6]],
        buildings: [[2, 512, 96, 768]],
        missions: [0xa8, 0x01, 0x87, 0xac, 0x99, 0x02, 0xb7, 0xb3, 0x84, 0x87],
    });
    const rom = syntheticRom(
        [1, 2, 3, 4, 5].map(h => ({ ...flatLevel(20 + h, 10), tables })),
        ['Nothing', 'Buggy'],
    );

    it('lists the five levels from the US ROM and builds each, schema-valid', () => {
        const extractor = bhExtractor();
        const listed = extractor.listAssets([file(rom)], 'files');
        expect(listed.assets.map(a => a.id)).toEqual(['greece', 'java', 'america', 'siberia', 'comet']);
        expect(listed.assets[0]?.label).toBe('Greece, 1916 map');
        const outputs = extractor.buildAsset('java', [file(rom)]);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'java'],
            ['location', 'java'],
        ]);
        const location = outputs.find(o => o.kind === 'location');
        const pins = location?.kind === 'location' ? (location.location.map?.layers[0]?.landmarks ?? []) : [];
        expect(pins.map(p => [p.id, p.label, p.category])).toEqual([
            ['java.vehicle-3', 'Buggy', 'vehicles'],
            ['java.signpost-1', 'Signpost 1', 'signposts'],
            ['java.mission-1-1', 'Mission 1 target', 'mission-targets'],
        ]);
        for (const output of outputs) expect(AssetOutputSchema.safeParse(output).success).toBe(true);
        /* every pin's category has a toggle in the pack, so a spoiler can be hidden */
        const locations = Object.fromEntries(outputs.flatMap(o => (o.kind === 'location' ? [[o.id, o.location]] : [])));
        expect(Object.keys(locations)).toEqual(['java']);
        expect(undeclaredPinCategories(GAME_ID, locations, declaredPinCategories([bodyHarvestPack], GAME_ID))).toEqual([]);
        expect(undeclaredPinCategories(GAME_ID, locations, [])).toHaveLength(3);
        const categories = bodyHarvestPack.catalogue.pinCategories ?? [];
        expect(categories.map(c => c.id)).toEqual(Object.values(PIN_CATEGORIES));
        /* mission targets are a spoiler: the only category hidden until asked for */
        expect(categories.filter(c => !c.shownByDefault).map(c => c.id)).toEqual([PIN_CATEGORIES.missionTargets]);
        expect(() => extractor.buildAsset('frontend', [file(rom)])).toThrow(/no level frontend/);
    });

    it("lists nothing from another region's ROM, and says which", () => {
        const europe = rom.slice(0, 0x40);
        europe[0x3e] = 'P'.charCodeAt(0);
        expect(bhExtractor().listAssets([{ ...file(europe), name: 'bh-eu.z64' }], 'files')).toEqual({
            assets: [],
            notes: ['bh-eu.z64 is Body Harvest NBHP.0; maps are built from the US ROM (NBHE.0) only.'],
        });
        expect(bhExtractor().listAssets([], 'files').notes).toEqual(['No Body Harvest ROM found: choose your US dump (.z64, .v64 or .n64).']);
    });
});

function rdramMemory(bytes: Uint8Array): GameMemory {
    const at = (guest: number) => guest & 0x1fffffff;
    return {
        buildId: 'NBHE.0',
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
 * Against the player's own ROM and a TAS replay's snapshots, when given: BH_ROM=<US .z64>,
 * BH_SNAPSHOTS=<a `gameslate drive tas` snapshot folder>. Nothing from either is committed. Every
 * level builds, and in every snapshot the plugin places Adam or his vehicle, the point lands on the
 * drawing, and while he's on the ground his height lies between the heights of the cell's corners
 * the drawing puts him on (or the water table): the drawing's x and z are the game's.
 */
const ROM_PATH = process.env.BH_ROM;
const SNAPSHOTS = process.env.BH_SNAPSHOTS;
/* world units a grounded vehicle may stand off its cell's corners (a wheel's or a foot's height) */
const GROUND_SLACK = 8;

describe.runIf(ROM_PATH)('a Body Harvest US ROM', () => {
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
    });

    it('builds every level, schema-valid', () => {
        const extractor = bhExtractor();
        for (const id of LEVELS.values())
            for (const output of extractor.buildAsset(id, [file(bytes)])) expect(AssetOutputSchema.safeParse(output).success, id).toBe(true);
    });

    it.runIf(SNAPSHOTS)('puts Adam or his vehicle on the drawn ground in every snapshot taken in a level', () => {
        const rom = readRom(file(bytes));
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        const grounded: string[] = [];
        const flying: string[] = [];
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = bodyHarvestSource.createSession(rdramMemory(ram))?.poll();
            if (!state?.position) continue;
            const level = [...LEVELS].find(([, id]) => id === state.locationId)?.[0] ?? 0;
            const g = readLevelGround(rom, level);
            const { drawing, location } = levelToLocation(g, { id: state.locationId, name: '', pins: [] });
            const [u, v] = project(location.map?.layers[0]?.affine ?? [], state.position.x, state.position.z);
            expect(u >= 0 && u < drawing.width && v >= 0 && v < drawing.height, `${frame}: on the drawing`).toBe(true);
            for (const actor of [...(state.enemies ?? []), ...(state.npcs ?? [])].map(placed)) {
                const [au, av] = project(location.map?.layers[0]?.affine ?? [], actor.x, actor.z);
                expect(au >= 0 && au < drawing.width && av >= 0 && av < drawing.height, `${frame}: ${actor.label} on the drawing`).toBe(true);
            }
            const view = new DataView(ram.buffer);
            const vehicle = view.getUint32(SYMBOLS.D_80052B34 & 0x7fffff) & 0x7fffff;
            if (view.getUint16(vehicle + OFFSETS['VehicleInstance.flags']) & C.VEHICLE_FLAG_AIRBORNE) {
                flying.push(frame);
                continue;
            }
            const column = Math.floor(u / CELL_DRAW_UNITS);
            const row = Math.floor(v / CELL_DRAW_UNITS);
            const corners = [heightAt(g, column, row), heightAt(g, column + 1, row), heightAt(g, column, row + 1), heightAt(g, column + 1, row + 1)].map(h => Math.max(h, g.waterHeight) * HEIGHT_WORLD_UNITS);
            const y = state.position.y;
            expect(y >= Math.min(...corners) - GROUND_SLACK && y <= Math.max(...corners) + GROUND_SLACK, `${frame}: y ${y} on corners ${corners.join(', ')}`).toBe(true);
            expect(column < GRID_CELLS - 1 && row < GRID_CELLS - 1).toBe(true);
            grounded.push(`${frame} (${state.locationId}, ${state.enemies?.length ?? 0} aliens, ${state.npcs?.length ?? 0} humans)`);
        }
        console.log(`on the ground: ${grounded.join(', ')}; airborne: ${flying.join(', ')}`);
        expect(grounded.length).toBeGreaterThan(0);
    });

    /* a bit's mission is the stream ordinal: a word that set one past the level's missions would say otherwise */
    it.runIf(SNAPSHOTS)("sets mission bits only for the level's own missions, and hides the targets of finished ones", () => {
        const rom = readRom(file(bytes));
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        const ever = { active: 0, completed: 0, failed: 0 };
        const targets = new Map<string, string>();
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = bodyHarvestSource.createSession(rdramMemory(ram))?.poll();
            if (!state?.flagSets) continue;
            const level = [...LEVELS].find(([, id]) => id === state.locationId)?.[0];
            if (level === undefined) throw new Error(`${frame}: mission words streamed at ${state.locationId}, not a level`);
            const { ground: g, tablesAt } = readLevel(rom, level);
            const tables = readLevelTables(rom, tablesAt);
            const missions = readMissionMap(tables.missions);
            for (const [key, set] of Object.entries(MISSION_SETS) as [keyof typeof MISSION_SETS, string][]) {
                const word = (state.flagSets[set] ?? []).reduce((w, b, i) => w | (b << (i * 8)), 0) >>> 0;
                expect(word >>> missions.missionCount, `${frame}: ${set} past mission ${missions.missionCount - 1}`).toBe(0);
                ever[key] |= word;
            }
            for (const pin of levelPins(tables, missions, g, state.locationId)) {
                if (pin.category === PIN_CATEGORIES.missionTargets) targets.set(`${frame} ${pin.label}`, pin.hiddenWhen ? evaluate(pin.hiddenWhen, state) : 'no condition');
            }
        }
        /* WMJ's level-1 replay: eight of Greece's missions completed, none failed; the three with
         * targets (ordinals 2, 15 and 16) not finished, 16 started at frame 47382 */
        const word = (bits: number[]) => bits.reduce((w, b) => (w | (1 << b)) >>> 0, 0);
        expect([ever.completed, ever.failed, ever.active & (1 << 16)]).toEqual([word([0, 3, 9, 10, 18, 20, 21, 22]), 0, 1 << 16]);
        const results = new Set(targets.values());
        expect([...results]).toEqual(['unmet']);
        expect(targets.size).toBe(3 * new Set([...targets.keys()].map(k => k.split(' ')[0])).size);
    });
});

describe('cellsPath', () => {
    it('draws one run per row segment: a checkerboard is the most a level can have', () => {
        const d = cellsPath((c, r) => (c + r) % 2 === 0);
        expect(d.split('M').length - 1).toBe(32768);
        expect(d.startsWith('M0 0H4V4H0ZM8 0H12V4H8Z')).toBe(true);
        expect(cellsPath(() => true)).toBe(
            Array.from({ length: 256 }, (_, r) => `M0 ${r * 4}H1024V${r * 4 + 4}H0Z`).join(''),
        );
    });
});

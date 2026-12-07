import fs from 'node:fs';
import path from 'node:path';
import { AssetOutputSchema, LocationMetaSchema } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { ADDRESSES as A, DATA_RAM_TO_ROM, MAP_FILES, MAP_KIND, NO_LAYER, STRAY_LAYERS } from './addresses.js';
import { bmhExtractor } from './assets.js';
import { bandOf, floorsOf, HEADING_OFFSET_DEG, HEADING_SIGN, mapToLocation, normalY } from './map.js';
import { isPlayMap, readMapRecords, readMapTriangles } from './maps.js';
import type { Triangle } from './model.js';
import { mapLocationId } from './places.js';
import { bhSource } from './source.js';
import { floorAndWall, modelFile, rdramMemory, romFile, syntheticRom, type SyntheticMap } from './synthetic-rom.js';
import { modelTriangles } from './model.js';
import { readRom } from '../rom.js';
import { unpackLzss } from './lzss.js';

function project(a: readonly number[], x: number, z: number): [number, number] {
    const [sa = 0, sb = 0, tx = 0, sc = 0, sd = 0, ty = 0] = a;
    return [sa * x + sb * z + tx, sc * x + sd * z + ty];
}

const FLOOR: Triangle = [
    [0, 0, 0],
    [0, 0, 100],
    [100, 0, 100],
];
const reversed = (t: Triangle): Triangle => [t[0], t[2], t[1]];
const raised = (t: Triangle, dy: number): Triangle => [
    [t[0][0], t[0][1] + dy, t[0][2]],
    [t[1][0], t[1][1] + dy, t[1][2]],
    [t[2][0], t[2][1] + dy, t[2][2]],
];

describe('a Bomberman Hero map drawing', () => {
    it('keeps the triangles that face up, as the game winds its floors, and drops walls and ceilings', () => {
        const wall: Triangle = [
            [0, 0, 0],
            [100, 0, 0],
            [100, 100, 0],
        ];
        expect(normalY(FLOOR)).toBeCloseTo(1);
        expect(normalY(reversed(FLOOR))).toBeCloseTo(-1);
        expect(floorsOf([FLOOR, reversed(FLOOR), wall])).toEqual([FLOOR]);
    });

    it('bands floors by height, lowest first, so a higher floor is drawn over a lower one', () => {
        expect([bandOf(0, 0, 800), bandOf(99, 0, 800), bandOf(100, 0, 800), bandOf(800, 0, 800), bandOf(5, 5, 5)]).toEqual([0, 0, 1, 7, 0]);
        /* FLOOR raised 500 and moved 200 along x, so the two draw apart */
        const upper: Triangle = [
            [200, 500, 0],
            [200, 500, 100],
            [300, 500, 100],
        ];
        const { drawing, location } = mapToLocation([upper, FLOOR], { id: 'map-02', name: 'Planet 1, area 1, stage 1', pins: [] });
        const affine = location.map?.layers[0]?.affine ?? [];
        const pathOf = (t: Triangle) => `M${t.map(v => project(affine, v[0], v[2]).map(n => Math.round(n * 10) / 10).join(' ')).join('L')}Z`;
        expect(drawing.layers).toHaveLength(2);
        const [low, high] = drawing.layers;
        expect(low?.paths).toEqual([pathOf(FLOOR)]);
        expect(high?.paths).toEqual([pathOf(upper)]);
        expect(low?.fill).not.toBe(high?.fill);
    });

    it('draws each floor where the affine puts its corners', () => {
        const { drawing, location } = mapToLocation([FLOOR], { id: 'map-02', name: 'Planet 1, area 1, stage 1', pins: [] });
        const affine = location.map?.layers[0]?.affine ?? [];
        const corners = FLOOR.map(v => project(affine, v[0], v[2]).map(n => Math.round(n * 10) / 10).join(' '));
        expect(drawing.layers[0]?.paths[0]).toBe(`M${corners.join('L')}Z`);
    });

    it.each([0, 45, 90, 180, 271.1, 340])('points the arrow the way a facing of %s° looks', degrees => {
        /* a facing θ looks along (sin θ, cos θ) in x/z (addresses.ts, playerYaw) */
        const { location } = mapToLocation([FLOOR], { id: 'map-02', name: 'x', pins: [] });
        const affine = location.map?.layers[0]?.affine ?? [];
        const theta = (degrees * Math.PI) / 180;
        const [u0, v0] = project(affine, 0, 0);
        const [u1, v1] = project(affine, 1000 * Math.sin(theta), 1000 * Math.cos(theta));
        const length = Math.hypot(u1 - u0, v1 - v0);
        /* the web turns an up arrow clockwise by sign × heading + offset */
        const turn = ((HEADING_SIGN * degrees + HEADING_OFFSET_DEG) * Math.PI) / 180;
        expect(Math.sin(turn)).toBeCloseTo((u1 - u0) / length, 3);
        expect(-Math.cos(turn)).toBeCloseTo((v1 - v0) / length, 3);
    });

    it('makes one schema-valid layer with calibration corners, and refuses a map with no floor', () => {
        const { location } = mapToLocation([FLOOR], { id: 'map-02', name: 'Planet 1, area 1, stage 1', pins: [] });
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        const layer = location.map?.layers[0];
        expect([layer?.id, layer?.svg, location.map?.layers.length, layer?.landmarks.map(l => l.id)]).toEqual([
            'map-02',
            'maps/map-02.svg',
            1,
            ['map-02.corner-0', 'map-02.corner-1', 'map-02.corner-2'],
        ]);
        expect(() => mapToLocation([reversed(FLOOR)], { id: 'map-02', name: 'Up high', pins: [] })).toThrow(/Up high: the model has no floors/);
    });
});

const MAPS: SyntheticMap[] = [
    { planet: 1, area: 1, stage: 1, kind: MAP_KIND.stage, model: floorAndWall(0, 500).bytes },
    { planet: 1, area: 1, stage: 1, kind: MAP_KIND.event, model: floorAndWall(0, 500).bytes },
    { planet: 2, area: 2, stage: 6, kind: MAP_KIND.bonus, model: floorAndWall(120, 900).bytes },
    { planet: 2, area: 1, stage: 3, kind: MAP_KIND.stage, model: floorAndWall(0, 300).bytes },
    { planet: 2, area: 1, stage: 3, kind: MAP_KIND.stage, model: floorAndWall(-50, 300).bytes },
];

describe("Bomberman Hero's map tables and asset extractor", () => {
    const bytes = syntheticRom(MAPS);

    it("reads each map index's record and model through the ROM's tables", () => {
        const rom = readRom(romFile(bytes));
        const records = readMapRecords(rom);
        expect(records).toHaveLength(0xc0);
        expect(records[2]).toEqual({ index: 2, planet: 2, area: 2, stage: 6, kind: MAP_KIND.bonus });
        expect(records[5]?.planet).toBe(0);
        expect(readMapTriangles(rom, 2)).toEqual(modelTriangles(floorAndWall(120, 900).bytes));
        expect(() => readMapTriangles(rom, 0xc0)).toThrow(/no map 192/);
    });

    describe('the models a file entry names', () => {
        const low = floorAndWall(0, 500).bytes;
        const high = floorAndWall(700, 300).bytes;
        const file = modelFile([low, high]);
        const [atLow = 0, atHigh = 0] = file.offsets;
        const trianglesOf = (layers: readonly [number, number, number], at = 0) => {
            const maps: SyntheticMap[] = Array.from({ length: at + 1 }, () => ({ planet: 1, area: 1, stage: 1, kind: MAP_KIND.stage, model: file.bytes, layers }));
            return readMapTriangles(readRom(romFile(syntheticRom(maps))), at);
        };
        const both = [...modelTriangles(low), ...modelTriangles(high)];

        it.each<[string, readonly [number, number, number], Triangle[]]>([
            ['the first and second words', [atLow, atHigh, NO_LAYER], both],
            ['the second and third words', [NO_LAYER, atLow, atHigh], both],
            ['one word, the second', [NO_LAYER, atHigh, NO_LAYER], modelTriangles(high)],
            ['one word, the third', [NO_LAYER, NO_LAYER, atLow], modelTriangles(low)],
        ])('draws each model named by %s, from its own offset', (_, layers, expected) => {
            expect(trianglesOf(layers)).toEqual(expected);
        });

        it('refuses an entry naming no model, a layer past the file, and a layer word that names no model', () => {
            expect(() => trianglesOf([NO_LAYER, NO_LAYER, NO_LAYER])).toThrow(/map 0's file entry names no model/);
            expect(() => trianglesOf([atLow, file.bytes.length, NO_LAYER])).toThrow(/map 0's layer 1 is at 0x[0-9a-f]+, past its/);
            expect(() => trianglesOf([atLow, atLow + 4, NO_LAYER])).toThrow(/not a Bomberman Hero map model/);
        });

        it("skips the stray layer word of map 0B alone, as the game's data needs", () => {
            const [stray] = STRAY_LAYERS;
            if (!stray) throw new Error('a stray layer is listed');
            const layers: [number, number, number] = [atLow, NO_LAYER, NO_LAYER];
            layers[stray.layer] = stray.word;
            expect(trianglesOf(layers, stray.map)).toEqual(modelTriangles(low));
            expect(() => trianglesOf(layers, stray.map - 1)).toThrow(/map 10's layer 1 is at 0xaf8, past its/);
        });

        it("refuses map 0B's stray slot holding any word but the one it was checked with", () => {
            const [stray] = STRAY_LAYERS;
            if (!stray) throw new Error('a stray layer is listed');
            const layers: [number, number, number] = [atLow, NO_LAYER, NO_LAYER];
            layers[stray.layer] = atHigh;
            expect(() => trianglesOf(layers, stray.map)).toThrow(/map 11's stray layer 1 holds 0x[0-9a-f]+, not the 0xaf8 it was checked with/);
        });
    });

    it('refuses a map record that runs past the ROM', () => {
        /* cut the ROM 3 bytes into map 0's record (the synthetic ROM keeps it at RAM 0x80120000) */
        const cut = bytes.slice(0, 0x80120000 - DATA_RAM_TO_ROM + 3);
        expect(() => readMapRecords(readRom(romFile(cut)))).toThrow(/map record 0 at ROM 0x112520 runs past the ROM/);
    });

    it('lists the maps play happens on, named by planet, area and stage, and builds each schema-valid', () => {
        const extractor = bmhExtractor();
        const listed = extractor.listAssets([romFile(bytes)], 'files');
        expect(listed.assets).toEqual([
            { id: 'map-00', label: 'Planet 1, area 1, stage 1 map' },
            { id: 'map-02', label: 'Planet 2, area 2, stage 6 map' },
            { id: 'map-03', label: 'Planet 2, area 1, stage 3 (map 03) map' },
            { id: 'map-04', label: 'Planet 2, area 1, stage 3 (map 04) map' },
        ]);
        const outputs = extractor.buildAsset('map-02', [romFile(bytes)]);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'map-02'],
            ['location', 'map-02'],
        ]);
        for (const output of outputs) expect(AssetOutputSchema.safeParse(output).success).toBe(true);
        expect(() => extractor.buildAsset('map-01', [romFile(bytes)])).toThrow(/no stage map map-01/);
        expect(() => extractor.buildAsset('map-05', [romFile(bytes)])).toThrow(/no stage map map-05/);
    });

    it("lists nothing from another region's ROM, and says which", () => {
        const europe = bytes.slice(0, 0x40);
        europe[0x3e] = 'P'.charCodeAt(0);
        expect(bmhExtractor().listAssets([romFile(europe, 'bmh-eu.z64')], 'files')).toEqual({
            assets: [],
            notes: ['bmh-eu.z64 is Bomberman Hero NBDP.0; maps are built from the US ROM (NBDE.0) only.'],
        });
        expect(bmhExtractor().listAssets([], 'files').notes).toEqual(['No Bomberman Hero ROM found: choose your US dump (.z64, .v64 or .n64).']);
    });
});

/* the height of a triangle's plane over (x, z), or null when (x, z) is outside it */
function heightOver([a, b, c]: Triangle, x: number, z: number): number | null {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (d === 0) return null;
    const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    const l3 = 1 - l1 - l2;
    const EDGE = 1e-6;
    if (l1 < -EDGE || l2 < -EDGE || l3 < -EDGE) return null;
    return l1 * a[1] + l2 * b[1] + l3 * c[1];
}

/*
 * Against the player's own ROM and a TAS replay's snapshots, when given: BMH_ROM=<US .z64>,
 * BMH_SNAPSHOTS=<a `gameslate drive tas` snapshot folder of TASVideos 8700S>. Nothing from either
 * is committed. Every play map builds; in every snapshot in play the plugin places the player on
 * that map's drawing; and in the snapshots below, where the player stood on the ground, a drawn
 * floor lies exactly under the position: the drawing's x and z are the game's, and so is y.
 */
const ROM_PATH = process.env.BMH_ROM;
const SNAPSHOTS = process.env.BMH_SNAPSHOTS;
/* frames of 8700S where the player stands on a floor the map draws, and its map */
const ON_A_FLOOR: ReadonlyArray<[string, string]> = [
    ['002500', 'map-02'],
    ['010000', 'map-03'],
    ['012500', 'map-03'],
    ['015000', 'map-06'],
    ['020000', 'map-04'],
    ['025000', 'map-05'],
    ['042500', 'map-0c'],
    ['045000', 'map-0e'],
    ['050000', 'map-0f'],
    ['057500', 'map-12'],
    ['062500', 'map-13'],
    ['095000', 'map-1b'],
    ['107500', 'map-1d'],
    ['142500', 'map-08'],
    ['155000', 'map-2f'],
    ['175000', 'map-58'],
    ['187500', 'map-35'],
    ['195000', 'map-36'],
    ['207500', 'map-38'],
    ['210000', 'map-39'],
    ['242500', 'map-41'],
];
/* world units a standing player may be off the floor's plane (float position against s16 vertices) */
const FLOOR_SLACK = 1;

/* the power-on replay's boot and licence screens, before any game is set up */
const START_UP_FRAMES = ['000200', '000400', '000600'];

describe.runIf(ROM_PATH)('a Bomberman Hero US ROM', () => {
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
    });

    it('builds every play map, schema-valid', () => {
        const extractor = bmhExtractor();
        const listed = extractor.listAssets([romFile(bytes)], 'files').assets;
        expect(listed.length).toBe(95);
        for (const { id } of listed) for (const output of extractor.buildAsset(id, [romFile(bytes)])) expect(AssetOutputSchema.safeParse(output).success, id).toBe(true);
    });

    it("puts every gold bomb, treasure and pickup pin on its map's drawing, 24 bomb placements and 24 treasures in all", () => {
        const extractor = bmhExtractor();
        const counts = { bombs: 0, treasures: 0, pickups: 0 };
        const off: string[] = [];
        for (const { id } of extractor.listAssets([romFile(bytes)], 'files').assets) {
            const outputs = extractor.buildAsset(id, [romFile(bytes)]);
            const location = outputs.find(o => o.kind === 'location');
            const drawing = outputs.find(o => o.kind === 'floorplan');
            if (location?.kind !== 'location' || drawing?.kind !== 'floorplan') throw new Error(`${id}: no map built`);
            const layer = location.location.map?.layers[0];
            for (const pin of layer?.landmarks.filter(l => l.kind === 'poi') ?? []) {
                if (pin.id.includes('.gold-bomb-')) counts.bombs++;
                if (pin.id.includes('.treasure-')) counts.treasures++;
                if (pin.id.includes('.pickup-')) counts.pickups++;
                const [u, v] = project(layer?.affine ?? [], pin.world[0], pin.world[2]);
                if (!(u >= 0 && u <= drawing.drawing.width && v >= 0 && v <= drawing.drawing.height)) off.push(`${pin.id} at ${u}, ${v}`);
            }
        }
        expect(off).toEqual([]);
        expect(counts).toMatchObject({ bombs: 24, treasures: 24 });
        /* left unpinned on purpose: a ROM's count of placed pickups is level data, never committed (data-licensing.md) */
        expect(counts.pickups).toBeGreaterThan(0);
    });

    it("names a model at every play map's layer words, bar the one stray word listed", () => {
        const rom = readRom(romFile(bytes));
        const stray: Array<{ map: number; layer: number; word: number }> = [];
        for (const record of readMapRecords(rom).filter(isPlayMap)) {
            const entry = rom.view.getUint32(A.mapFiles - DATA_RAM_TO_ROM + 4 * record.index) - DATA_RAM_TO_ROM;
            const file = unpackLzss(rom.bytes, rom.view.getUint32(entry + MAP_FILES.modelStart), rom.view.getUint32(entry + MAP_FILES.modelEnd));
            MAP_FILES.layers.forEach((word, layer) => {
                const offset = rom.view.getUint32(entry + word);
                if (offset === NO_LAYER) return;
                if (offset + 2 > file.length || file[offset] !== 0x36 || file[offset + 1] !== 0x34) stray.push({ map: record.index, layer, word: offset });
            });
        }
        expect(stray).toEqual(STRAY_LAYERS);
    });

    it.runIf(SNAPSHOTS)('places the player on the map it is on, and on a drawn floor where it stands', () => {
        const rom = readRom(romFile(bytes));
        const records = readMapRecords(rom);
        const extractor = bmhExtractor();
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        const placed: string[] = [];
        const notPlaced: string[] = [];
        const offDrawing: string[] = [];
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = bhSource.createSession(rdramMemory(ram))?.poll();
            if (!state?.position) {
                notPlaced.push(`${frame} (${state?.phase})`);
                continue;
            }
            const record = records.find(r => mapLocationId(r.index) === state.locationId);
            expect(record && isPlayMap(record), `${frame}: ${state.locationId} is a play map`).toBe(true);
            const location = extractor.buildAsset(state.locationId, [romFile(bytes)]).find(o => o.kind === 'location');
            const drawing = extractor.buildAsset(state.locationId, [romFile(bytes)]).find(o => o.kind === 'floorplan');
            if (location?.kind !== 'location' || drawing?.kind !== 'floorplan') throw new Error(`${frame}: no map built`);
            const [u, v] = project(location.location.map?.layers[0]?.affine ?? [], state.position.x, state.position.z);
            if (u >= 0 && u <= drawing.drawing.width && v >= 0 && v <= drawing.drawing.height) placed.push(frame);
            else offDrawing.push(`${frame} (${state.locationId} at ${u}, ${v})`);
        }
        for (const [frame, id] of ON_A_FLOOR) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = bhSource.createSession(rdramMemory(ram))?.poll();
            expect(state?.locationId, frame).toBe(id);
            const p = state?.position;
            if (!p) throw new Error(`${frame}: no position`);
            const index = Number.parseInt(id.slice('map-'.length), 16);
            const heights = floorsOf(readMapTriangles(rom, index))
                .map(t => heightOver(t, p.x, p.z))
                .filter((h): h is number => h !== null);
            expect(heights.some(h => Math.abs(h - p.y) <= FLOOR_SLACK), `${frame}: a floor at ${p.y} under ${p.x}, ${p.z} (floors at ${heights.join(', ')})`).toBe(true);
        }
        console.log(`placed on their map: ${placed.length} (${placed.join(', ')}); off the drawing: ${offDrawing.join(', ')}; not in play: ${notPlaced.join(', ')}`);
        expect(offDrawing).toEqual([]);
        /* the replay's every-2500-frames series; a run from power-on adds frames 200 to 2400 */
        expect(placed.filter(f => Number(f) % 2500 === 0)).toHaveLength(82);
        /* a power-on run (any frame before 2500) must hold the start-up frames, and the title ends by 800 */
        if (frames.some(f => Number(f) < 2500)) {
            for (const frame of START_UP_FRAMES) expect(notPlaced, `${frame}: the start-up screens read as the title`).toContain(`${frame} (title)`);
            expect(notPlaced, '000800 is past the start-up screens').not.toContain('000800 (title)');
        }
    });
});

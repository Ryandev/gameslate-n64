import fs from 'node:fs';
import { AssetOutputSchema, LocationMetaSchema, worldToMapPoint, type AssetOutput, type LocationMapConfig } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { hm64Extractor, ITEM_ICON_ASSET } from './assets.js';
import { HM64_EXITS } from './exits.js';
import {
    HM64_PLAYABLE_MAPS,
    JAL_SET_MAP_DATA_ADDRS,
    LOAD_MAP_ADDRS_ROM,
    readMapGrid,
    readMapRomRanges,
} from './grid.js';
import { gridToLocation } from './map.js';
import { readRom, type Rom } from '../rom.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

const SLICE_START = 0x40000;

/* Builds a minimal NYWE.0 ROM with one loadMapAddresses jal entry and one valid map slice. */
function syntheticRom(baseMap = 82, includeJal = true): Rom {
    const bytes = new Uint8Array(0x42000);
    const v = new DataView(bytes.buffer);
    v.setUint32(0, 0x80371240);
    bytes.set([...'NYWE'].map(c => c.charCodeAt(0)), 0x3b);
    const sliceLen = 0x400;
    if (includeJal) {
        let pc = LOAD_MAP_ADDRS_ROM;
        const put = (ins: number) => {
            v.setUint32(pc, ins >>> 0);
            pc += 4;
        };
        /* ori $a0, $zero, baseMap; lui $a1, 4; lui $a2, 4; jal setMapDataAddresses; ori $a2, $a2, sliceLen */
        put(0x34040000 | baseMap);
        put(0x3c050000 | (SLICE_START >>> 16));
        put(0x3c060000 | (SLICE_START >>> 16));
        put(JAL_SET_MAP_DATA_ADDRS);
        put(0x34c60000 | sliceLen);
    }
    const s = SLICE_START;
    const gridOff = 0x28;
    const meshOff = 0x80;
    const quadOff = 0xc0;
    const interOff = 0x120;
    v.setUint32(s + 0, gridOff);
    v.setUint32(s + 4, meshOff);
    v.setUint32(s + 8, quadOff);
    v.setUint32(s + 12, interOff);
    /* 4x3 grid of 32x32 tiles, 2 tile defs: tile 0 flat ground (h=0), tile 1 wall/building (h=96) */
    bytes[s + gridOff + 4] = 32;
    bytes[s + gridOff + 5] = 32;
    bytes[s + gridOff + 6] = 4;
    bytes[s + gridOff + 7] = 3;
    v.setUint16(s + gridOff + 10, 2, true);
    const layout = [
        [2, 2, 2, 0],
        [2, 1, 1, 0],
        [2, 1, 1, 0],
    ].flat();
    layout.forEach((raw, i) => v.setUint16(s + gridOff + 12 + i * 2, raw, true));
    /* mesh tile 0 at +8 (yOffset 96, fallback 0), tile 1 at +16 (yOffset 96, quad y=64 -> 160) */
    v.setUint32(s + meshOff + 0, 8);
    v.setUint32(s + meshOff + 4, 16);
    bytes[s + meshOff + 8 + 4] = 96;
    bytes[s + meshOff + 8 + 5] = 0;
    bytes[s + meshOff + 16 + 4] = 96;
    bytes[s + meshOff + 16 + 5] = 0;
    /* terrainQuads: 4-byte header + 2 * 19-byte quads (tile 0 local y=0, tile 1 local y=64) */
    for (const off of [2, 5, 8, 11, 14, 17]) bytes[s + quadOff + 4 + 19 + off] = 64;
    /* interactions: cell (2, 1) -> exit 3 (Road on Farm 82); cell (1, 2) -> 0x10 (Shipping Bin) */
    bytes[s + interOff + 4 + (1 * 4 + 2)] = 3;
    bytes[s + interOff + 4 + (2 * 4 + 1)] = 0x10;
    return readRom(file('hm64.z64', bytes));
}

describe('Harvest Moon 64 grid & floorplan (map.c, levelInteractions.c)', () => {
    it('decodes loadMapAddresses, tile heights, exits and the shipping bin', () => {
        const rom = syntheticRom(82);
        const grid = readMapGrid(rom, 82, 'Farm');
        expect(grid.width).toBe(4);
        expect(grid.height).toBe(3);
        /* map.c:373: ((4 * 32) / 2) + (32 / 2) = 80; ((3 * 32) / 2) + 16 = 64 */
        expect([grid.originX, grid.originZ]).toEqual([80, 64]);
        /* map.c:976: tile->yOffset (96) + local quad height (64 vs 0) */
        expect(grid.cells[0]?.height).toBe(160);
        expect(grid.cells[1 * 4 + 1]?.height).toBe(96);
        expect(grid.cells[3]).toBeNull();
        expect(grid.pins).toEqual([
            /* cell (2, 1) center: (2.5 * 32 - 80, 1.5 * 32 - 64) = (0, -16) */
            { id: 'exit-0', label: 'To Road', x: 0, z: -16, kind: 'exit' },
            /* cell (1, 2) center: (1.5 * 32 - 80, 2.5 * 32 - 64) = (-32, 16) */
            { id: 'shipping-bin', label: 'Shipping Bin', x: -32, z: 16, kind: 'poi' },
        ]);
    });

    it('fails loud if loadMapAddresses is absent from the ROM, and decodes addu $a0, $zero, $zero plus Cave/Cellar exits', () => {
        expect(() => readMapRomRanges(syntheticRom(82, false))).toThrow(/loadMapAddresses/);
        expect(HM64_EXITS.get(76)?.get(2)).toBe(77); /* Vineyard Cellar -> Basement */
        expect(HM64_EXITS.get(67)?.get(3)).toBe(69); /* Cave -> Mine 2 */
        const r = syntheticRom(82);
        /* second jal using addu $a0, $zero, $zero (0x00002021) in delay slot must reset $a0 from 82 to 0 */
        r.view.setUint32(LOAD_MAP_ADDRS_ROM + 20, JAL_SET_MAP_DATA_ADDRS);
        r.view.setUint32(LOAD_MAP_ADDRS_ROM + 24, 0x00002021);
        expect(readMapRomRanges(r).has(0)).toBe(true);
    });

    it('shades modal ground baseline as ground even when yOffset is 96', () => {
        const grid = readMapGrid(syntheticRom(82), 82, 'Farm');
        const { drawing } = gridToLocation({ id: 'farm', name: 'Farm' }, grid);
        expect(drawing.layers.map(l => l.fill).filter(Boolean)).toContain('#222b28');
    });

    it('builds a valid floorplan whose affine matches worldToMapPoint and compass headings', () => {
        const grid = readMapGrid(syntheticRom(82), 82, 'Farm');
        const { drawing, location } = gridToLocation({ id: 'farm', name: 'Farm' }, grid);
        expect(AssetOutputSchema.safeParse({ kind: 'floorplan', id: 'farm', drawing }).success).toBe(true);
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        const layer = (location.map as LocationMapConfig).layers[0];
        if (!layer) throw new Error('missing layer');
        /* North (-Z, 0°) points up (0°); East (+X, 90°) right (90°); South (+Z, 180°) down (180°) */
        expect(worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg: 0 }).screenHeadingDeg).toBeCloseTo(0);
        expect(worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg: 90 }).screenHeadingDeg).toBeCloseTo(90);
        expect(worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg: 180 }).screenHeadingDeg).toBeCloseTo(180);
    });
});

const ROM_PATH = process.env.HM64_ROM;
/* symbol_addrs.txt: spawnPointToPlayerCoordinates (0x80113C50 -> ROM 0xEF050) & spawnPointToMap
 * (0x801147C0 -> ROM 0xEFBC0), 114 spawn points (0..113) across all playable maps. */
const SPAWN_COORDS_ROM = 0xef050;
const SPAWN_MAP_ROM = 0xefbc0;
const SPAWN_COUNT = 114;
const DUMMY_BASE_MAPS = new Set([8, 65, 68]);

/* an image leaves buildAsset as raw RGBA (the sandbox swaps in its binary reference), so its own rule holds it */
const validOutput = (o: AssetOutput) => (o.kind === 'image' ? o.pixels.length === o.width * o.height * 4 : AssetOutputSchema.safeParse(o).success);

describe.runIf(ROM_PATH)('Harvest Moon 64 US ROM', () => {
    let rom: Rom | null = null;
    let bytes = new Uint8Array();

    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        rom = readRom(file('hm64.z64', bytes));
    });

    it('builds all 47 playable locations with schema-valid floorplans and exits', () => {
        const extractor = hm64Extractor();
        const list = extractor.listAssets([file('hm64.z64', bytes)], 'files');
        expect(list.assets.map(a => a.id).filter(id => id !== ITEM_ICON_ASSET)).toHaveLength(47);
        expect(list.assets.map(a => a.id)).toContain(ITEM_ICON_ASSET);
        for (const asset of list.assets) {
            const outputs = extractor.buildAsset(asset.id, [file('hm64.z64', bytes)]);
            for (const out of outputs) expect([out.id, validOutput(out)]).toEqual([out.id, true]);
        }
    });

    it('places all 113 real spawnPointToPlayerCoordinates on non-empty, non-barrier tiles inside the drawn map', () => {
        const r = rom as Rom;
        const ranges = readMapRomRanges(r);
        const grids = new Map<number, ReturnType<typeof readMapGrid>>();
        for (const m of HM64_PLAYABLE_MAPS) {
            grids.set(m.baseMap, readMapGrid(r, m.baseMap, m.name, ranges));
        }
        let verified = 0;
        for (let sp = 0; sp < SPAWN_COUNT; sp++) {
            const baseMap = r.bytes[SPAWN_MAP_ROM + sp] ?? 0;
            if (DUMMY_BASE_MAPS.has(baseMap)) continue;
            const grid = grids.get(baseMap);
            expect(grid, `spawn ${sp} baseMap ${baseMap}`).toBeDefined();
            if (!grid) continue;
            const x = r.view.getFloat32(SPAWN_COORDS_ROM + sp * 12);
            const z = r.view.getFloat32(SPAWN_COORDS_ROM + sp * 12 + 8);
            const gx = Math.floor((x + grid.originX) / grid.tileSizeX);
            const gz = Math.floor((z + grid.originZ) / grid.tileSizeZ);
            expect(gx, `spawn ${sp} gx`).toBeGreaterThanOrEqual(0);
            expect(gx, `spawn ${sp} gx`).toBeLessThan(grid.width);
            expect(gz, `spawn ${sp} gz`).toBeGreaterThanOrEqual(0);
            expect(gz, `spawn ${sp} gz`).toBeLessThan(grid.height);
            const cell = grid.cells[gz * grid.width + gx];
            expect(cell, `spawn ${sp} (map ${baseMap} @ ${x},${z}) landed on void`).not.toBeNull();
            expect(cell?.barrier, `spawn ${sp} (map ${baseMap} @ ${x},${z}) landed on barrier`).toBe(false);
            verified++;
        }
        expect(verified).toBe(113);
    });
});

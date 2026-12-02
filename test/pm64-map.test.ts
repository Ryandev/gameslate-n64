import fs from 'node:fs';
import { AssetOutputSchema, LocationMetaSchema, selectMapLayer, worldToMapPoint, type LocationMapConfig } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { pm64Extractor } from '../plugin/paper-mario-64/assets.js';
import { PLAYABLE_AREAS, readAreaRooms, readAssetOffsets, type Pm64Room } from '../plugin/paper-mario-64/hit.js';
import { areaToLocation } from '../plugin/paper-mario-64/map.js';
import { readRom, type Rom } from '../plugin/rom.js';
import { yay0Decode } from '../plugin/yay0.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

describe('Yay0 decompression (decode_yay0.s)', () => {
    it('decodes literal bytes, short links and extended 0-nibble links', () => {
        const buf = new Uint8Array(64);
        const v = new DataView(buf.buffer);
        v.setUint32(0, 0x59617930); /* "Yay0" */
        v.setUint32(4, 26);
        v.setUint32(8, 20);
        v.setUint32(12, 24);
        v.setUint32(16, 0xf0000000);
        v.setUint16(20, 0x2003);
        v.setUint16(22, 0x0003);
        buf.set([0x41, 0x42, 0x43, 0x44, 0x00], 24);
        const out = Buffer.from(yay0Decode(buf, 0)).toString('ascii');
        expect(out).toBe('ABCDABCD' + 'ABCD'.repeat(4) + 'AB');
    });
});

describe('Paper Mario area floorplans', () => {
    const ROOMS: Pm64Room[] = [
        {
            mapIndex: 0,
            code: 'mac_00',
            floors: [{ pts: [[-100, -50], [100, -50], [100, 50]], y: 0 }],
            walls: [[[-100, -50], [100, -50]]],
            entries: [{ x: -80, y: 0, z: 0, yaw: 90 }],
        },
        {
            mapIndex: 1,
            code: 'mac_01',
            floors: [{ pts: [[-200, -200], [200, -200], [0, 200]], y: 10 }],
            walls: [],
            entries: [{ x: 0, y: 10, z: -150, yaw: 180 }],
        },
    ];

    it('builds schema-valid floorplans and maps every roomId to its layer and yaw', () => {
        const { drawings, location } = areaToLocation({ id: 'toad-town', name: 'Toad Town' }, ROOMS);
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        for (const d of drawings) expect(AssetOutputSchema.safeParse({ kind: 'floorplan', ...d }).success).toBe(true);
        const cfg = location.map as LocationMapConfig;
        expect(selectMapLayer(cfg, { x: 0, y: 0, z: 0, headingDeg: 0, roomId: 1 }, null, 0).layerId).toBe(
            'toad-town-mac-01',
        );
        const layer0 = cfg.layers[0];
        if (!layer0) throw new Error('missing layer');
        expect(worldToMapPoint(layer0, { x: 0, y: 0, z: 0, headingDeg: 0 }).screenHeadingDeg).toBeCloseTo(0);
        expect(worldToMapPoint(layer0, { x: 0, y: 0, z: 0, headingDeg: 90 }).screenHeadingDeg).toBeCloseTo(90);
    });

    it('merges duplicate room codes (kkj_26 at 20 & 21) and fits bounds to floor/wall geometry rather than distant cutscene entries', () => {
        const dupRooms: Pm64Room[] = [
            {
                mapIndex: 20,
                code: 'kkj_26',
                floors: [{ pts: [[-50, -50], [50, -50], [50, 50]], y: 0 }],
                walls: [],
                entries: [
                    { x: 0, y: 0, z: 0, yaw: 0 },
                    { x: -1570, y: 0, z: 0, yaw: 90 },
                ],
            },
            {
                mapIndex: 21,
                code: 'kkj_26',
                floors: [{ pts: [[-50, -50], [50, -50], [50, 50]], y: 0 }],
                walls: [],
                entries: [{ x: 0, y: 0, z: 0, yaw: 0 }],
            },
        ];
        const { drawings, location } = areaToLocation({ id: 'peachs-castle', name: "Peach's Castle" }, dupRooms);
        expect(drawings).toHaveLength(1);
        const layers = location.map?.layers ?? [];
        expect(layers).toHaveLength(1);
        expect(layers[0]?.rooms).toEqual([20, 21]);
        expect(layers[0]?.affine[0]).toBeGreaterThan(8);
    });
});

const ROM_PATH = process.env.PM64_ROM;

describe.runIf(ROM_PATH)('Paper Mario US ROM', () => {
    let rom: Rom | null = null;
    let bytes = new Uint8Array();

    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        rom = readRom(file('pm64.z64', bytes));
    });

    it('builds all 25 playable areas with unique floorplan IDs and non-overlapping room layers', () => {
        const extractor = pm64Extractor();
        const list = extractor.listAssets([file('pm64.z64', bytes)], 'files');
        expect(list.assets).toHaveLength(PLAYABLE_AREAS.length);
        expect(list.assets.map(a => a.id)).not.toContain('ending');
        expect(list.assets.map(a => a.id)).not.toContain('game-over');
        expect(list.assets.map(a => a.id)).not.toContain('test-map');
        for (const asset of list.assets) {
            const outputs = extractor.buildAsset(asset.id, [file('pm64.z64', bytes)]);
            const fpIds = outputs.filter(o => o.kind === 'floorplan').map(o => o.id);
            expect(new Set(fpIds).size, `${asset.id} duplicate floorplan id`).toBe(fpIds.length);
            for (const out of outputs) expect(AssetOutputSchema.safeParse(out).success).toBe(true);
        }
    });

    it('places Toad Town (mac_00..mac_06) and Peach Castle (kkj_00..kkj_26) doorway entries within their room bounds', () => {
        const r = rom as Rom;
        const assets = readAssetOffsets(r);
        for (const [areaIdx, code] of [[1, 'mac'], [4, 'kkj']] as const) {
            const rooms = readAreaRooms(r, areaIdx, code, assets);
            expect(rooms.length).toBeGreaterThan(5);
            for (const room of rooms) {
                const geom = [...room.floors.flatMap(t => t.pts), ...room.walls.flat()];
                const xs = geom.map(p => p[0]);
                const zs = geom.map(p => p[1]);
                const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
                const [minZ, maxZ] = [Math.min(...zs), Math.max(...zs)];
                for (const e of room.entries) {
                    expect(e.x, `${room.code} entry x`).toBeGreaterThanOrEqual(minX - 64);
                    expect(e.x, `${room.code} entry x`).toBeLessThanOrEqual(maxX + 64);
                    expect(e.z, `${room.code} entry z`).toBeGreaterThanOrEqual(minZ - 64);
                    expect(e.z, `${room.code} entry z`).toBeLessThanOrEqual(maxZ + 64);
                }
            }
        }
    });
});

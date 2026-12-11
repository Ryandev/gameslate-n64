import fs from 'node:fs';
import { AssetOutputSchema, LocationMetaSchema, selectMapLayer, worldToMapPoint, type LocationMapConfig } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { MENU_ICON_ASSET, pm64Extractor } from './assets.js';
import { validOutput } from '../valid-output.js';
import { PLAYABLE_AREAS, readAreaRooms, readAssetOffsets, type Pm64Room } from './hit.js';
import { areaToLocation } from './map.js';
import { PM64_ITEMS, PM64_OBTAINABLE_BADGES } from './items.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { itemPins } from './pins.js';
import { STAR_PIECE } from './placements.js';
import { PM64_FLAGGED_STAR_PIECES } from './star-pieces.js';
import { readRom, type Rom } from '../rom.js';
import { yay0Decode } from '../yay0.js';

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
            placements: [],
            unreadPlacements: 0,
        },
        {
            mapIndex: 1,
            code: 'mac_01',
            floors: [{ pts: [[-200, -200], [200, -200], [0, 200]], y: 10 }],
            walls: [],
            entries: [{ x: 0, y: 10, z: -150, yaw: 180 }],
            placements: [],
            unreadPlacements: 0,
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

    it("adds a room's item pins to its layer, after its entrances", () => {
        const room: Pm64Room = { ...ROOMS[0], placements: [{ holder: 'panel', item: STAR_PIECE, x: 10, y: 0, z: 5, flag: 40 }], unreadPlacements: 0 } as Pm64Room;
        const { location } = areaToLocation({ id: 'toad-town', name: 'Toad Town' }, [room]);
        const pins = location.map?.layers[0]?.landmarks ?? [];
        expect(pins.map(p => p.id)).toEqual(['entry-0', 'corner-0', 'corner-1', 'star-piece-gf40']);
        expect(pins.at(-1)).toMatchObject({ category: PIN_CATEGORIES.starPieces, world: [10, 0, 5] });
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
                placements: [],
                unreadPlacements: 0,
            },
            {
                mapIndex: 21,
                code: 'kkj_26',
                floors: [{ pts: [[-50, -50], [50, -50], [50, 50]], y: 0 }],
                walls: [],
                entries: [{ x: 0, y: 0, z: 0, yaw: 0 }],
                placements: [],
                unreadPlacements: 0,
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

    it('builds all 25 playable areas and the icons, with unique floorplan IDs and non-overlapping room layers', () => {
        const extractor = pm64Extractor();
        const list = extractor.listAssets([file('pm64.z64', bytes)], 'files');
        expect(list.assets).toHaveLength(PLAYABLE_AREAS.length + 1);
        expect(list.assets.map(a => a.id)).toContain(MENU_ICON_ASSET);
        expect(list.assets.map(a => a.id)).not.toContain('ending');
        expect(list.assets.map(a => a.id)).not.toContain('game-over');
        expect(list.assets.map(a => a.id)).not.toContain('test-map');
        for (const asset of list.assets) {
            const outputs = extractor.buildAsset(asset.id, [file('pm64.z64', bytes)]);
            const fpIds = outputs.filter(o => o.kind === 'floorplan').map(o => o.id);
            expect(new Set(fpIds).size, `${asset.id} duplicate floorplan id`).toBe(fpIds.length);
            for (const out of outputs) expect([out.id, validOutput(out)]).toEqual([out.id, true]);
        }
    });

    /*
     * The items the rooms place, or their trees and bushes drop, with a game flag, by the flag (a
     * room drawn twice, kpa_60 and kpa_62, places one block in both). The rest of the game's 80
     * badges and 160 Star Pieces are given: shops, Chuck Quizmo, Koopa Koot, letters, NPCs
     * (README, Limitations).
     */
    it('pins 44 badges, 63 Star Pieces, 117 items and 60 key items, each on its own game flag, inside its room', () => {
        const r = rom as Rom;
        const assets = readAssetOffsets(r);
        const byCategory = new Map<string, Set<string>>();
        const starPieces = new Map<string, Set<number>>();
        const flaggedStarPieces: Array<readonly [number, string, string]> = [];
        const drops = { all: 0, flagged: 0 };
        let unread = 0;
        for (const area of PLAYABLE_AREAS) {
            for (const room of readAreaRooms(r, area.areaIndex, area.code, assets)) {
                unread += room.unreadPlacements;
                const pins = itemPins(room.placements);
                for (const pin of pins) {
                    const ids = byCategory.get(pin.category ?? '') ?? new Set<string>();
                    byCategory.set(pin.category ?? '', ids.add(pin.id));
                }
                const geom = [...room.floors.flatMap(t => t.pts), ...room.walls.flat()];
                const [minX, maxX] = [Math.min(...geom.map(p => p[0])), Math.max(...geom.map(p => p[0]))];
                const [minZ, maxZ] = [Math.min(...geom.map(p => p[1])), Math.max(...geom.map(p => p[1]))];
                for (const p of room.placements) {
                    if (p.holder === 'tree' || p.holder === 'bush') {
                        drops.all++;
                        if (p.flag !== null) drops.flagged++;
                    }
                    if (p.flag === null) continue;
                    if (PM64_ITEMS[p.item]?.[2] === 'BADGE') expect(PM64_OBTAINABLE_BADGES.has(PM64_ITEMS[p.item]?.[0] ?? '')).toBe(true);
                    if (p.item === STAR_PIECE && ![...starPieces.values()].some(f => f.has(p.flag ?? -1))) flaggedStarPieces.push([p.flag, room.code, p.holder]);
                    if (p.item === STAR_PIECE) starPieces.set(p.holder, (starPieces.get(p.holder) ?? new Set()).add(p.flag));
                    if (!pins.some(pin => pin.id.endsWith(`-gf${p.flag}`))) continue;
                    expect(p.x, `${room.code} item x`).toBeGreaterThanOrEqual(minX - 64);
                    expect(p.x, `${room.code} item x`).toBeLessThanOrEqual(maxX + 64);
                    expect(p.z, `${room.code} item z`).toBeGreaterThanOrEqual(minZ - 64);
                    expect(p.z, `${room.code} item z`).toBeLessThanOrEqual(maxZ + 64);
                }
            }
        }
        expect(Object.fromEntries([...byCategory].map(([c, ids]) => [c, ids.size]))).toEqual({
            [PIN_CATEGORIES.badges]: 44,
            [PIN_CATEGORIES.starPieces]: 63,
            [PIN_CATEGORIES.items]: 117,
            [PIN_CATEGORIES.keyItems]: 60,
        });
        expect(Object.fromEntries([...starPieces].map(([h, flags]) => [h, flags.size]))).toEqual({ field: 22, panel: 36, crate: 1, tree: 4 });
        /* the checklist's committed copy of the flags, room by room */
        expect(flaggedStarPieces).toEqual(PM64_FLAGGED_STAR_PIECES);
        /*
         * the decomp's src/world drop lists (its dead/ copies aside): 81 drops, 61 with a pickup flag
         * (44 of them coins); berries, coconuts, an egg and a Strange Leaf have none
         */
        expect(drops).toEqual({ all: 81, flagged: 61 });
        /*
         * item calls with a variable item or position (the Oink lottery, letter deliveries, a Bandit's
         * coins, Jade Jungle's flying chests), and 4 panels, chests and crates holding an item with no
         * flag call after them (machi's two hammer chests, obk_05's two apple crates); every tree and
         * bush bind is read
         */
        expect(unread).toBe(207);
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

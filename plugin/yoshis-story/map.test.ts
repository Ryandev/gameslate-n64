import fs from 'node:fs';
import {
    AssetOutputSchema,
    evaluate,
    LocationMetaSchema,
    selectMapLayer,
    worldToMapPoint,
    type LocationMapConfig,
} from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { ACTOR, SCENES, YS } from './addresses.js';
import { ysExtractor } from './assets.js';
import { MELON_CAST_IDS, MELON_HOLDERS, UFN_SHY_GUY, UFN_WARP_VASE, YS_COURSE_SPECS, goneSet } from './courses.js';
import { decompressCmpr } from './cmpr.js';
import { buildRomContext, classifyPlacedFeature, readYsCourseRooms, type YsRoom, type YsTileKind } from './level.js';
import { COLOURS, courseToLocation } from './map.js';
import { ysSource, ysState, type YsRaw } from './source.js';
import { readRom, type Rom } from '../rom.js';
import { console64 } from '../fake-console.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

describe("Yoshi's Story CMPR decompression, course floorplans & live Actor pool", () => {
    it('decompresses CMPR literal and overlapping RLE back-reference streams (70160.s)', () => {
        /* 4 literals (bits 15..12 = 1111) 'Y','O','S','H', then backref (bit 11 = 0) dist=4 (0x003), len=4 (0x1000) -> 'YOSHYOSH' */
        const buf = new Uint8Array(0x30);
        const v = new DataView(buf.buffer);
        v.setUint32(0x00, 0x434d5052); // "CMPR"
        v.setUint32(0x04, 0x28); // file length: header, mask, backref, 4 literals
        v.setUint32(0x18, 8); // decompressedSize
        v.setUint32(0x1c, 4); // literalsOffset (after 2-byte mask + 2-byte backref)
        v.setUint16(0x20, 0xf000); // mask: 4 literals, then backref
        v.setUint16(0x22, (1 << 12) | 3); // len = 1+3 = 4, dist = 3+1 = 4
        buf.set([89, 79, 83, 72], 0x24);
        expect([...decompressCmpr(buf, 0)]).toEqual([89, 79, 83, 72, 89, 79, 83, 72]);

        expect(() => decompressCmpr(new Uint8Array(0x20), 0)).toThrow(/bad magic/);
    });

    it('builds schema-valid multi-area course maps with storybook mat, grass caps, platforms & landmarks', () => {
        const tilesX = 20;
        const tilesY = 8;
        const tiles: YsTileKind[] = Array.from({ length: tilesX * tilesY }, (_, idx) => {
            const tx = idx % tilesX;
            const ty = Math.floor(idx / tilesX);
            if (ty === 7) return tx < 10 ? 'solid' : 'slope';
            if (ty === 6 && tx >= 12 && tx <= 15) return 'water';
            if (ty === 4 && tx >= 4 && tx <= 8) return 'platform';
            return 'empty';
        });
        const roomA: YsRoom = {
            areaId: 25,
            widthPx: tilesX * 16,
            heightPx: tilesY * 16,
            tilesX,
            tilesY,
            tiles,
            spawnX: 32,
            spawnY: 96,
            features: [
                { kind: 'start', label: 'Start', x: 32, y: 96, entryIndex: 0 },
                { kind: 'melon', label: 'Melon', x: 96, y: 48, entryIndex: 1 },
                { kind: 'miss-warp', label: 'Miss Warp 1', x: 160, y: 96, entryIndex: 2 },
                { kind: 'warp-vase', label: 'Warp Vase', x: 256, y: 96, entryIndex: 3 },
                { kind: 'special-heart', label: 'Special Heart', x: 200, y: 32, entryIndex: 4 },
            ],
        };
        const roomB: YsRoom = {
            ...roomA,
            areaId: 43,
            features: [],
        };

        const spec = YS_COURSE_SPECS[0]!;
        const { drawings, location } = courseToLocation(spec, [roomA, roomB]);
        expect(drawings).toHaveLength(2);
        for (const d of drawings) {
            expect(() => AssetOutputSchema.parse({ kind: 'floorplan', id: d.id, drawing: d.drawing })).not.toThrow();
        }
        expect(() => LocationMetaSchema.parse(location)).not.toThrow();

        const d0 = drawings[0]!.drawing;
        expect(d0.layers.some(l => l.fill === COLOURS.stageMat)).toBe(true);
        expect(d0.layers.some(l => l.fill === COLOURS.solidFill)).toBe(true);
        expect(d0.layers.some(l => l.fill === COLOURS.slopeFill)).toBe(true);
        expect(d0.layers.some(l => l.stroke === COLOURS.topCap)).toBe(true);
        expect(d0.layers.some(l => l.fill === COLOURS.platform)).toBe(true);
        expect(d0.layers.some(l => l.fill === COLOURS.waterFill)).toBe(true);

        const map = location.map as LocationMapConfig;
        const sel = selectMapLayer(map, { x: 40, y: 0, z: 80, headingDeg: 90, roomId: 43 }, null, 0);
        expect(sel.layerId).toBe('p1-1-area-2');

        const topPt = worldToMapPoint(map.layers[0]!, { x: 64, y: 0, z: 16, headingDeg: 90 });
        const bottomPt = worldToMapPoint(map.layers[0]!, { x: 64, y: 0, z: 112, headingDeg: 90 });
        expect(topPt.v).toBeLessThan(bottomPt.v);
    });

    it.each([
        ['eaten in its area', { areaId: 25, bits: [0x02] }, 'met'],
        ['still there', { areaId: 25, bits: [0x00] }, 'unmet'],
        ['another entry gone', { areaId: 25, bits: [0xfd] }, 'unmet'],
        ['another area loaded', { areaId: 43, bits: [0xff] }, 'unknown'],
        ['no list read', undefined, 'unknown'],
    ] as const)('marks a melon pin by its entry: %s', (_, gone, expected) => {
        const room: YsRoom = {
            areaId: 25,
            widthPx: 320,
            heightPx: 128,
            tilesX: 20,
            tilesY: 8,
            tiles: new Array<YsTileKind>(160).fill('empty'),
            spawnX: 32,
            spawnY: 96,
            features: [
                { kind: 'heart-fruit', label: 'Heart Fruit', x: 64, y: 48, entryIndex: 0 },
                { kind: 'melon', label: 'Melon', x: 96, y: 48, entryIndex: 1 },
            ],
        };
        const { location } = courseToLocation(YS_COURSE_SPECS[0]!, [room]);
        const pin = (location.map as LocationMapConfig).layers[0]!.landmarks.find(l => l.id === 'melon-1');
        expect(pin?.collectedBy).toEqual({ bit: { set: goneSet(25), index: 0, mask: 0x02 } });
        const raw: YsRaw = {
            scene: SCENES.LEVEL,
            page: 0,
            level: 0,
            clearedLevels: 0,
            fruitCount: 1,
            melons: 1,
            score: 0,
            currentYoshi: 0,
            petals: 8,
            ...(gone ? { gone: { areaId: gone.areaId, bits: [...gone.bits] } } : {}),
        };
        const state = ysState(raw, 0);
        expect(state && pin?.collectedBy && evaluate(pin.collectedBy, state)).toBe(expected);
    });

    it('knows a Special Heart and a Heart Fruit by their cast ids', () => {
        expect(classifyPlacedFeature(0x4074, 0)?.kind).toBe('special-heart');
        expect(classifyPlacedFeature(0x4035, 0)?.kind).toBe('heart-fruit');
    });

    describe('a melon another placement holds', () => {
        const room: YsRoom = {
            areaId: 25,
            widthPx: 320,
            heightPx: 128,
            tilesX: 20,
            tilesY: 8,
            tiles: new Array<YsTileKind>(160).fill('empty'),
            spawnX: 32,
            spawnY: 96,
            features: [
                { kind: 'melon', label: 'Melon', x: 64, y: 48, entryIndex: 0 },
                { kind: 'held-melon', label: 'Melon (from object)', record: 'entry', x: 96, y: 48, entryIndex: 9 },
                { kind: 'held-melon', label: 'Hidden Melon', record: 'none', x: 128, y: 48, entryIndex: 10 },
            ],
        };
        const pins = () => (courseToLocation(YS_COURSE_SPECS[0]!, [room]).location.map as LocationMapConfig).layers[0]!.landmarks;
        const stateWith = (bits: number[]) =>
            ysState(
                {
                    scene: SCENES.LEVEL,
                    page: 0,
                    level: 0,
                    clearedLevels: 0,
                    fruitCount: 1,
                    melons: 1,
                    score: 0,
                    currentYoshi: 0,
                    petals: 8,
                    gone: { areaId: 25, bits },
                },
                0,
            )!;

        it('gets its own pin, placed melons keeping their numbers', () => {
            expect(pins().map(p => [p.id, p.label])).toEqual([
                ['start', 'Stage Start'],
                ['melon-1', 'Melon 1'],
                ['held-melon-1', 'Melon (from object)'],
                ['held-melon-2', 'Hidden Melon'],
            ]);
        });

        it.each([
            ['eaten (its entry gone)', [0x00, 0x02], 'met'],
            ['still held', [0x00, 0x00], 'unmet'],
            ['another entry gone', [0xff, 0xfd], 'unmet'],
        ] as const)('reads a melon whose holder hands it the entry: %s', (_, bits, expected) => {
            const pin = pins().find(p => p.id === 'held-melon-1');
            expect(pin?.collectedBy).toEqual({ bit: { set: goneSet(25), index: 1, mask: 0x02 } });
            expect(evaluate(pin!.collectedBy!, stateWith([...bits]))).toBe(expected);
        });

        it('claims nothing for a melon spawned with no entry, even with its holder gone', () => {
            expect(pins().find(p => p.id === 'held-melon-2')?.collectedBy).toBeUndefined();
        });

        it('draws a held melon on the map like a placed one', () => {
            const placedOnly = courseToLocation(YS_COURSE_SPECS[0]!, [{ ...room, features: room.features.slice(0, 1) }]).drawings[0]!.drawing;
            const both = courseToLocation(YS_COURSE_SPECS[0]!, [room]).drawings[0]!.drawing;
            const melonPaths = (d: typeof both) => d.layers.find(l => l.fill === COLOURS.melonMarker)?.paths.length;
            expect(melonPaths(placedOnly)).toBe(1);
            expect(melonPaths(both)).toBe(3);
        });
    });

    it('lists 24 course maps for NYSE.0 and explains missing or non-US ROMs', () => {
        const ext = ysExtractor();
        expect(ext.listAssets([], 'files').assets).toEqual([]);
        const jpBytes = new Uint8Array(0x80);
        new DataView(jpBytes.buffer).setUint32(0, 0x80371240);
        jpBytes.set([...'NYSJ'].map(c => c.charCodeAt(0)), 0x3b);
        expect(ext.listAssets([file('ys-jp.z64', jpBytes)], 'files').notes[0]).toMatch(/NYSJ\.0.*US ROM/);

        const usBytes = new Uint8Array(0x80);
        new DataView(usBytes.buffer).setUint32(0, 0x80371240);
        usBytes.set([...'NYSE'].map(c => c.charCodeAt(0)), 0x3b);
        expect(ext.listAssets([file('ys-us.z64', usBytes)], 'files').assets).toHaveLength(24);
    });

    it('reads live Yoshi, active areaId, Shy Guys, Melons, and Miss Warps while filtering non-hostile props', () => {
        const c = console64('NYSE.0');
        c.write(YS.scene, 1, SCENES.LEVEL);
        c.write(YS.page, 1, 0);
        c.write(YS.level, 1, 0);
        c.write(YS.fruitCount, 4, 5);
        c.write(YS.melons, 4, 5);
        c.write(YS.score, 4, 500);
        c.write(YS.currentYoshi, 4, 0);
        c.write(YS.petals, 4, 8);

        /* Active AreaSlot at 0x80200000 with areaId = 43 at +0x01 */
        const areaSlot = 0x80200000;
        c.write(YS.areaSlotPtr, 4, areaSlot);
        c.write(areaSlot + 1, 1, 43);

        const putActor = (
            slot: number,
            castId: number,
            x: number,
            y: number,
            opts: { facing?: number; hitInfo?: number; ufn?: number; poolState?: number } = {},
        ) => {
            const addr = YS.actorPool + slot * ACTOR.STRIDE;
            c.write(addr + ACTOR.magic, 4, ACTOR.MAGIC_VALUE);
            c.write(addr + ACTOR.disabledFlag, 1, 0);
            c.write(addr + ACTOR.poolState, 1, opts.poolState ?? 0);
            c.write(addr + ACTOR.castId, 2, castId);
            c.writeFloat(addr + ACTOR.x, x);
            c.writeFloat(addr + ACTOR.y, y);
            c.writeFloat(addr + ACTOR.z, 500);
            c.write(addr + ACTOR.facing, 4, opts.facing ?? 1);
            c.write(addr + ACTOR.hitInfo, 4, opts.hitInfo ?? 0);
            c.write(addr + ACTOR.activeListState, 1, 1);
            if (opts.ufn !== undefined) {
                const unitAddr = 0x80210000 + slot * 0x80;
                c.write(addr + ACTOR.unitPtr, 4, unitAddr);
                c.write(unitAddr + 0x08, 4, opts.ufn);
            }
            return addr;
        };

        /* Slot 0: Yoshi at (420, 384), facing left (0 -> 270°) */
        const yoshiAddr = putActor(0, 0x4001, 420, 384, { facing: 0 });
        c.write(YS.yoshiPtr, 4, yoshiAddr);
        /* Slot 1: Shy Guy enemy (hitInfo != 0, UFN_SHY_GUY) */
        putActor(1, 0x41d1, 600, 400, { hitInfo: 0x80220000, ufn: UFN_SHY_GUY });
        /* Slot 2: Uncollected Melon (0x4034) */
        putActor(2, 0x4034, 720, 220);
        /* Slot 3: Miss Warp 2 (0x4508) */
        putActor(3, 0x4508, 900, 384);
        /* Slot 4: Warp Vase prop (hitInfo != 0, UFN_WARP_VASE -> excluded from enemies!) */
        putActor(4, 0x4341, 1050, 384, { hitInfo: 0x80220100, ufn: UFN_WARP_VASE });
        /* Slot 5: Freed enemy slot (poolState = 3 -> excluded) */
        putActor(5, 0x41d1, 100, 100, { hitInfo: 0x80220200, ufn: UFN_SHY_GUY, poolState: 3 });

        const state = ysSource.createSession(c.memory)?.poll();
        expect(state?.phase).toBe('in_stage');
        expect(state?.locationId).toBe('p1-1');
        expect(state?.position).toEqual({ x: 420, y: 500, z: 384, headingDeg: 270, roomId: 43 });
        expect(state?.enemies).toEqual([
            { id: 'enemy-1', label: 'Shy Guy', x: 600, y: 500, z: 400, roomId: 43 },
        ]);
        expect(state?.npcs).toEqual([
            { id: 'npc-2', label: 'Melon', x: 720, y: 500, z: 220, roomId: 43 },
            { id: 'npc-3', label: 'Miss Warp 2', x: 900, y: 500, z: 384, roomId: 43 },
        ]);
    });
});

const romPath = process.env['YS_ROM'];

describe.skipIf(!romPath)("Yoshi's Story US ROM course & area extraction (all 24 courses, 120 rooms)", () => {
    let romBytes: Uint8Array;
    let rom: Rom;

    beforeAll(() => {
        romBytes = new Uint8Array(fs.readFileSync(romPath!));
        rom = readRom(file("Yoshi's Story (US).z64", romBytes));
    });

    it('extracts all 24 storybook courses and 120 playable rooms cleanly with schema-valid floorplans', () => {
        const ext = ysExtractor();
        const inputs = [file("Yoshi's Story (US).z64", romBytes)];
        expect(ext.listAssets(inputs, 'files').assets).toHaveLength(24);

        let totalRooms = 0;
        for (const spec of YS_COURSE_SPECS) {
            const rooms = readYsCourseRooms(rom, spec);
            totalRooms += rooms.length;
            const outputs = ext.buildAsset(spec.id, inputs);
            expect(outputs).toHaveLength(rooms.length + 1);
            for (const o of outputs) {
                expect(() => AssetOutputSchema.parse(o)).not.toThrow();
            }
        }
        expect(totalRooms).toBe(120);
    });

    it('finds no Special Heart or Heart Fruit in any placement list: something else spawns them', () => {
        const kinds = YS_COURSE_SPECS.flatMap(spec => readYsCourseRooms(rom, spec)).flatMap(room => room.features.map(f => f.kind));
        expect(kinds).toContain('melon');
        expect(kinds.filter(k => k === 'special-heart' || k === 'heart-fruit')).toEqual([]);
        /* and it looked for the right cast: the one the ROM's cast table gives the Special Heart's code */
        const hearts = [...buildRomContext(rom).castDb].flatMap(([castId, { ufn }]) => (ufn === 0x00c24270 ? [castId] : []));
        expect(hearts).toEqual([0x4074]);
    });

    it('gives each placed melon a pin read from its own area and list entry', () => {
        let melonPins = 0;
        for (const spec of YS_COURSE_SPECS) {
            const rooms = readYsCourseRooms(rom, spec);
            const { location } = courseToLocation(spec, rooms);
            (location.map as LocationMapConfig).layers.forEach((layer, i) => {
                const room = rooms[i]!;
                const melons = room.features.filter(f => f.kind === 'melon');
                const pins = layer.landmarks.filter(l => l.id.startsWith('melon-'));
                expect(pins.map(p => p.collectedBy)).toEqual(
                    melons.map(m => ({ bit: { set: goneSet(room.areaId), index: m.entryIndex >> 3, mask: 1 << (m.entryIndex & 7) } })),
                );
                for (const m of melons) expect(m.entryIndex).toBeLessThan(150);
                melonPins += pins.length;
            });
        }
        /* entries seen leaving as the melon counter rose in the BizHawk TAS snapshots */
        const melonEntries = (areaId: number) =>
            YS_COURSE_SPECS.flatMap(spec => readYsCourseRooms(rom, spec))
                .find(r => r.areaId === areaId)
                ?.features.filter(f => f.kind === 'melon')
                .map(f => f.entryIndex);
        expect(melonEntries(43)).toEqual([98]);
        expect(melonEntries(51)).toEqual([117, 118]);
        expect(melonEntries(120)).toEqual([72, 73]);
        /* the census of MELON_CAST_IDS placements across the 24 courses' areas */
        expect(MELON_CAST_IDS.size).toBe(4);
        expect(melonPins).toBe(168);
    });

    it("pins each held melon, tracked only where the melon takes its holder's entry and outlives it", () => {
        const kinds = new Map<string, number>();
        for (const spec of YS_COURSE_SPECS) {
            const rooms = readYsCourseRooms(rom, spec);
            const { location } = courseToLocation(spec, rooms);
            (location.map as LocationMapConfig).layers.forEach((layer, i) => {
                const room = rooms[i]!;
                const held = room.features.filter(f => f.kind === 'held-melon');
                const pins = layer.landmarks.filter(l => l.id.startsWith('held-melon-'));
                expect(pins.map(p => p.collectedBy)).toEqual(
                    held.map(m =>
                        m.record === 'entry'
                            ? { bit: { set: goneSet(room.areaId), index: m.entryIndex >> 3, mask: 1 << (m.entryIndex & 7) } }
                            : undefined,
                    ),
                );
                for (const m of held) {
                    const key = `${m.label} (${m.record})`;
                    kinds.set(key, (kinds.get(key) ?? 0) + 1);
                }
            });
        }
        /* the census of MELON_HOLDERS placements across the 24 courses' areas, by cast id */
        expect(Object.fromEntries(kinds)).toEqual({
            'Melon (bubble) (none)': 81, // 0x41D5
            'Melon (held) (none)': 72, // 0x452E 51, 0x46AC 21
            'Melon (carried) (none)': 33, // 0x419C 10, 0x4186 19, 0x4581 4
            'Melon (from object) (entry)': 12, // 0x4728 8, 0x40B5 4
            'Melon (from object) (none)': 12, // 0x4603
            'Hidden Melon (none)': 101, // 0x414F
        });
        expect(MELON_HOLDERS.size).toBe(10);
    });
});

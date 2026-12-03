import fs from 'node:fs';
import {
    AssetOutputSchema,
    LocationMetaSchema,
    selectMapLayer,
    worldToMapPoint,
    type LocationMapConfig,
} from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { ACTOR, SCENES, YS } from '../plugin/yoshis-story/addresses.js';
import { ysExtractor } from '../plugin/yoshis-story/assets.js';
import { UFN_SHY_GUY, UFN_WARP_VASE, YS_COURSE_SPECS } from '../plugin/yoshis-story/courses.js';
import { decompressCmpr, readYsCourseRooms, type YsRoom, type YsTileKind } from '../plugin/yoshis-story/level.js';
import { COLOURS, courseToLocation } from '../plugin/yoshis-story/map.js';
import { ysSource } from '../plugin/yoshis-story/source.js';
import { readRom, type Rom } from '../plugin/rom.js';
import { console64 } from './console.js';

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
        v.setUint32(0x18, 8); // decompressedSize
        v.setUint32(0x1c, 4); // literalsOffset (after 2-byte mask + 2-byte backref)
        v.setUint16(0x20, 0xf000); // mask: 4 literals, then backref
        v.setUint16(0x22, (1 << 12) | 3); // len = 1+3 = 4, dist = 3+1 = 4
        buf.set([89, 79, 83, 72], 0x24);
        expect([...decompressCmpr(buf, 0)]).toEqual([89, 79, 83, 72, 89, 79, 83, 72]);

        expect(() => decompressCmpr(new Uint8Array(0x20), 0)).toThrow(/bad CMPR magic/);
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
                { kind: 'start', label: 'Start', x: 32, y: 96 },
                { kind: 'melon', label: 'Melon', x: 96, y: 48 },
                { kind: 'miss-warp', label: 'Miss Warp 1', x: 160, y: 96 },
                { kind: 'warp-vase', label: 'Warp Vase', x: 256, y: 96 },
                { kind: 'special-heart', label: 'Special Heart', x: 200, y: 32 },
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
});

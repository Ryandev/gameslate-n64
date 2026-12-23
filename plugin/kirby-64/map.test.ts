import fs from 'node:fs';
import {
    AssetOutputSchema,
    evaluate,
    LocationMetaSchema,
    selectMapLayer,
    worldToMapPoint,
    type GameState,
    type LocationMapConfig,
} from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONSTANTS as C, OFFSETS as O } from './addresses.js';
import { k64Extractor } from './assets.js';
import { readK64StageRooms, type K64Room } from './level.js';
import { COLOURS, stageToLocation } from './map.js';
import { kirby64Pack } from './pack.js';
import { buildRoomPath, projectToRoomMap } from './path.js';
import { SHARD_PLACES } from './shard-places.js';
import { SHARD_SET, SHARDS_PER_STAGE } from './shards.js';
import { ADDRESSES as A, kirby64Source, kirby64State, STATE } from './source.js';
import { K64_STAGE_SPECS, STAGES, WORLDS } from './stages.js';
import { readRom, type Rom } from '../rom.js';
import { console64 } from '../fake-console.js';

const file = (name: string, bytes: Uint8Array) => ({
    name,
    size: bytes.length,
    read: (offset: number, length: number) => bytes.subarray(offset, offset + length),
});

describe('Kirby 64 2.5D path unwrapping, room floorplans & live SOA actors', () => {
    it('unwraps connected 2.5D path nodes along (X, Z) and extrapolates open boundary walls', () => {
        /* Node 0 runs East (+X) 0..200; Node 1 turns South (+Z) 0..300 -> total unwrapped s = 500 */
        const path = buildRoomPath(
            [
                { index: 0, knots: [[0, 0, 0], [200, 0, 0]], prevNode: null, nextNode: 1, isLoop: false },
                { index: 1, knots: [[200, 0, 0], [200, 100, 300]], prevNode: 0, nextNode: null, isLoop: false },
            ],
            false,
        );
        expect(path.totalLength).toBeCloseTo(500);
        expect(projectToRoomMap(path, 100, 40, 0)).toEqual([100, 40, -40]);
        expect(projectToRoomMap(path, 200, 80, 150)).toEqual([350, 80, -80]);
        /* Left boundary wall at x = -30 extrapolates cleanly to s = -30 instead of clamping to 0 */
        expect(projectToRoomMap(path, -30, 50, 0)[0]).toBeCloseTo(-30);
    });

    it('builds schema-valid multi-room drawings with chamber mat, terrain, hazards, ability walls & shards', () => {
        const path = buildRoomPath(
            [{ index: 0, knots: [[0, 0, 0], [400, 0, 0]], prevNode: null, nextNode: null, isLoop: false }],
            false,
        );
        const room0: K64Room = {
            roomIndex: 0,
            areaName: 'M11PLAIN01',
            stageContents: 0,
            path,
            rawNodes: [{ index: 0, knots: [[0, 0, 0], [400, 0, 0]], prevNode: null, nextNode: null, isLoop: false }],
            triangles: [
                { v1: [0, 0, -40], v2: [400, 0, -40], v3: [400, 0, 40], normalY: 1, collisionType: 0, collisionParam: 0 },
                { v1: [120, 80, -40], v2: [220, 80, -40], v3: [220, 80, 40], normalY: 1, collisionType: C.COL_TYPE_SEMI_SOLID, collisionParam: 0 },
                { v1: [260, 0, 0], v2: [260, 120, 0], v3: [290, 120, 0], normalY: 0, collisionType: C.COL_TYPE_BREAKABLE, collisionParam: 1 },
                { v1: [310, -20, -40], v2: [360, -20, -40], v3: [360, -20, 40], normalY: 1, collisionType: C.COL_TYPE_DEATH_FLOOR, collisionParam: 0 },
            ],
            waterBoxes: [{ minX: 40, maxX: 110, minY: -30, maxY: 20 }],
            doors: [{ nodeIndex: 0, pos: [390, 0, 0], destWorld: 0, destLevel: 0, destRoom: 1 }],
            shards: [{ saveIndex: 1, source: 'placed', nodeIndex: 0, pos: [280, 60, 0], pathOffset: 0 }],
            goalPos: null,
        };
        const room1: K64Room = {
            ...room0,
            roomIndex: 1,
            areaName: 'G11',
            stageContents: C.STAGE_END,
            doors: [],
            shards: [],
            goalPos: [200, 20, 0],
        };

        const spec = K64_STAGE_SPECS[0]!;
        const { drawings, location } = stageToLocation(spec, [room0, room1]);
        expect(drawings).toHaveLength(2);
        for (const d of drawings) {
            expect(() => AssetOutputSchema.parse({ kind: 'floorplan', id: d.id, drawing: d.drawing })).not.toThrow();
        }
        expect(() => LocationMetaSchema.parse(location)).not.toThrow();

        const d0 = drawings[0]!.drawing;
        expect(d0.layers.some(l => l.fill === COLOURS.chamberMat)).toBe(true);
        expect(d0.layers.some(l => l.fill === COLOURS.waterFill)).toBe(true);
        expect(d0.layers.some(l => l.stroke === COLOURS.floorCap)).toBe(true);
        expect(d0.layers.some(l => l.stroke === COLOURS.semiSolid)).toBe(true);
        expect(d0.layers.some(l => l.fill === COLOURS.breakableFire)).toBe(true);
        expect(d0.layers.some(l => l.stroke === COLOURS.hazard)).toBe(true);

        const map = location.map as LocationMapConfig;
        const selected = selectMapLayer(map, { x: 200, y: 0, z: 0, headingDeg: 90, roomId: 1 }, null, 0);
        expect(selected.layerId).toBe('pop-star-1-room-2');

        const ptHigh = worldToMapPoint(map.layers[0]!, { x: 200, y: 100, z: -100, headingDeg: 90 });
        const ptLow = worldToMapPoint(map.layers[0]!, { x: 200, y: 0, z: 0, headingDeg: 90 });
        /* Higher platform (y=100 -> z=-100) renders higher on screen (smaller v) than y=0 */
        expect(ptHigh.v).toBeLessThan(ptLow.v);
    });

    /* a boss arena whose collision gives no floor (HR-H M5HR) still gets a walkway along its path */
    it('draws the path as the floor when a side-on room has no floor triangles', () => {
        const node = { index: 0, knots: [[0, 0, 0], [400, 0, 0]] as Array<[number, number, number]>, prevNode: null, nextNode: null, isLoop: false };
        const arena: K64Room = {
            roomIndex: 0,
            areaName: 'M5HR',
            stageContents: 0,
            path: buildRoomPath([node], false),
            rawNodes: [node],
            triangles: [],
            waterBoxes: [],
            doors: [],
            shards: [],
            goalPos: null,
        };
        const layers = stageToLocation(K64_STAGE_SPECS[0]!, [arena]).drawings[0]!.drawing.layers;
        const pathsOf = (stroke: string) => layers.find(l => l.stroke === stroke)?.paths;
        const guide = pathsOf(COLOURS.pathGuide);
        expect(guide).toHaveLength(1);
        expect(pathsOf(COLOURS.floorSlab)).toEqual(guide);
        expect(pathsOf(COLOURS.floorCap)).toEqual(guide);
    });

    /* TASVideos 7288M: Rock Star 3's spawn with save index 15 left the room as bit 0 of byte 6 set */
    it("marks each shard pin collected by its stage's byte and its spawn's bit", () => {
        const node = { index: 0, knots: [[0, 0, 0], [400, 0, 0]] as Array<[number, number, number]>, prevNode: null, nextNode: null, isLoop: false };
        const room: K64Room = {
            roomIndex: 0,
            areaName: 'R3',
            stageContents: 0,
            path: buildRoomPath([node], false),
            rawNodes: [node],
            triangles: [],
            waterBoxes: [],
            doors: [],
            shards: [
                { saveIndex: 15, source: 'placed', nodeIndex: 0, pos: [100, 0, 0], pathOffset: 0 },
                { saveIndex: 17, source: 'placed', nodeIndex: 0, pos: [300, 0, 0], pathOffset: 0 },
            ],
            goalPos: null,
        };
        const spec = K64_STAGE_SPECS.find(s => s.id === 'rock-star-3')!;
        const map = stageToLocation(spec, [room]).location.map as LocationMapConfig;
        const shardPins = map.layers[0]!.landmarks.filter(p => p.label.startsWith('Crystal Shard'));
        expect(shardPins.map(p => [p.id, p.label, p.collectedBy])).toEqual([
            ['shard-1-0', 'Crystal Shard 1', { bit: { set: SHARD_SET, index: 6, mask: 0b001 } }],
            ['shard-3-1', 'Crystal Shard 3', { bit: { set: SHARD_SET, index: 6, mask: 0b100 } }],
        ]);
        const shards = Array.from({ length: 24 }, (_, i) => (i === 6 ? 0b001 : 0));
        const raw = { state: STATE.LEVEL, world: 1, level: 2, lives: 3, hp: 6, stars: 0, percent: 0, shards, bosses: [0, 0, 0, 0, 0, 0], ability: 0 };
        const status = (state: GameState) => shardPins.map(p => evaluate(p.collectedBy!, state));
        expect(status(kirby64State(raw, 0))).toEqual(['met', 'unmet']);
        expect(status(kirby64State({ ...raw, state: STATE.FILE_SELECT }, 0))).toEqual(['unknown', 'unknown']);
        /* every set a pin reads is one the pack declares */
        const sets = shardPins.flatMap(p => (p.collectedBy && 'bit' in p.collectedBy ? [p.collectedBy.bit.set] : []));
        expect(sets).toHaveLength(2);
        for (const set of sets) expect(kirby64Pack.catalogue.flagSets).toContain(set);
    });

    /* the 17 shards the game spawns are pinned where they appear, saying how they're got */
    it('labels a given shard by how it is got and moves an enemy-wave one along the path', () => {
        const node = { index: 0, knots: [[0, 0, 0], [400, 0, 0]] as Array<[number, number, number]>, prevNode: null, nextNode: null, isLoop: false };
        const room: K64Room = {
            roomIndex: 2,
            areaName: 'RG',
            stageContents: 0,
            path: buildRoomPath([node], false),
            rawNodes: [node],
            triangles: [],
            waterBoxes: [],
            doors: [],
            shards: [
                { saveIndex: 10, source: 'enemies', nodeIndex: 0, pos: [220, 60, 0], pathOffset: -120 },
                { saveIndex: 9, source: 'miniboss', nodeIndex: 0, pos: [50, 20, 0], pathOffset: 0 },
                { saveIndex: 11, source: 'adeleine', nodeIndex: 0, pos: [300, 0, 0], pathOffset: 0 },
            ],
            goalPos: null,
        };
        const spec = K64_STAGE_SPECS.find(s => s.id === 'rock-star-1')!;
        const map = stageToLocation(spec, [room]).location.map as LocationMapConfig;
        const pins = map.layers[0]!.landmarks.filter(p => p.label.startsWith('Crystal Shard'));
        expect(pins.map(p => [p.label, p.world, p.collectedBy])).toEqual([
            ['Crystal Shard 2 (beat the enemy waves)', [100, 60, -60], { bit: { set: SHARD_SET, index: 4, mask: 0b010 } }],
            ['Crystal Shard 1 (miniboss)', [50, 20, -20], { bit: { set: SHARD_SET, index: 4, mask: 0b001 } }],
            ['Crystal Shard 3 (from Adeleine)', [300, 0, 0], { bit: { set: SHARD_SET, index: 4, mask: 0b100 } }],
        ]);
    });

    it('refuses a shard along the path in a top-down room', () => {
        const room: K64Room = {
            roomIndex: 0,
            areaName: 'TOP',
            stageContents: C.FINAL_BOSS,
            path: buildRoomPath([], true),
            rawNodes: [],
            triangles: [],
            waterBoxes: [],
            doors: [],
            shards: [{ saveIndex: 10, source: 'enemies', nodeIndex: 0, pos: [0, 0, 0], pathOffset: 40 }],
            goalPos: null,
        };
        expect(() => stageToLocation(K64_STAGE_SPECS.find(s => s.id === 'rock-star-1')!, [room])).toThrow(/TOP: a shard along a path/);
    });

    it.each([
        ['no save index', 'pop-star-1', -1, /save index -1 is not a bit/],
        /* Rock Star 3 is shard stage 5: index 18 is Rock Star 4's first shard */
        ["another stage's save index", 'rock-star-3', 18, /save index 18 belongs to shard stage 6, not 5/],
    ])('refuses a shard spawn with %s rather than read the wrong bit', (_, stageId, saveIndex, message) => {
        const node = { index: 0, knots: [[0, 0, 0], [400, 0, 0]] as Array<[number, number, number]>, prevNode: null, nextNode: null, isLoop: false };
        const room: K64Room = {
            roomIndex: 0,
            areaName: 'R3',
            stageContents: 0,
            path: buildRoomPath([node], false),
            rawNodes: [node],
            triangles: [],
            waterBoxes: [],
            doors: [],
            shards: [{ saveIndex, source: 'placed', nodeIndex: 0, pos: [100, 0, 0], pathOffset: 0 }],
            goalPos: null,
        };
        expect(() => stageToLocation(K64_STAGE_SPECS.find(s => s.id === stageId)!, [room])).toThrow(message);
    });

    it('lists 29 stage maps for NK4E.0 and explains missing or non-US ROMs', () => {
        const ext = k64Extractor();
        expect(ext.listAssets([], 'files').assets).toEqual([]);
        const jpBytes = new Uint8Array(0x80);
        new DataView(jpBytes.buffer).setUint32(0, 0x80371240);
        jpBytes.set([...'NK4J'].map(c => c.charCodeAt(0)), 0x3b);
        expect(ext.listAssets([file('kirby-jp.z64', jpBytes)], 'files').notes[0]).toMatch(/NK4J\.0.*US ROM/);

        const usBytes = new Uint8Array(0x80);
        new DataView(usBytes.buffer).setUint32(0, 0x80371240);
        usBytes.set([...'NK4E'].map(c => c.charCodeAt(0)), 0x3b);
        expect(ext.listAssets([file('kirby-us.z64', usBytes)], 'files').assets).toHaveLength(29);
    });

    it('reads Kirby, enemies, helpers, and uncollected Crystal Shards from SOA track arrays & relocated NodeHeader', () => {
        const c = console64('NK4E.0');
        c.write(A.gGameState, 4, STATE.LEVEL);
        c.write(A.activeWorld, 4, 0);
        c.write(A.activeLevel, 4, 2); // Pop Star 3
        c.write(A.activeRoom, 4, 1);
        c.write(A.stageSubstate, 4, 1);
        c.write(A.gKirbyLives, 4, 3);
        c.writeFloat(A.gKirbyHp, 6);

        /* Relocated NodeHeader in RAM: 1 curved node along +Z from (0,0,0) to (0,0,400) */
        const nhAddr = 0x80200000;
        const phAddr = 0x80200020;
        const ftrAddr = 0x80200040;
        const mtxAddr = 0x80200080;
        c.write(A.activeNodeHeaderPtr, 4, nhAddr);
        c.write(nhAddr + O['struct NodeHeader.pathNodeCount'], 4, 1);
        c.write(nhAddr + O['struct NodeHeader.pathHeader'], 4, phAddr);
        c.write(phAddr + O['struct PathNodeHeader.footer'], 4, ftrAddr);
        c.write(ftrAddr + O['struct PathNodeFooter.FlagUnk'], 2, 0);
        c.write(ftrAddr + O['struct PathNodeFooter.unk2'], 2, 2);
        c.write(ftrAddr + O['struct PathNodeFooter.Position_Matrix'], 4, mtxAddr);
        /* knot 0 = (0,0,0), knot 1 = (0,0,400) -> point (0, 50, 250) unwraps to s = 250, z = -50 */
        c.writeFloat(mtxAddr + 12 + 8, 400);

        /* Slot 0: Kirby at (0, 50, 250) facing left (-1.0 -> 270°) */
        c.write(A.trackJobs, 4, 0x12);
        c.write(A.trackGObjs, 4, 0x80210000);
        c.writeFloat(A.trackPosX, 0);
        c.writeFloat(A.trackPosY, 50);
        c.writeFloat(A.trackPosZ, 250);
        c.writeFloat(A.trackFacing, -1);

        /* Slot 1: Normal enemy at (0, 20, 320) */
        c.write(A.trackJobs + 4, 4, 0x17);
        c.write(A.trackGObjs + 4, 4, 0x80210100);
        c.writeFloat(A.trackPosX + 4, 0);
        c.writeFloat(A.trackPosY + 4, 20);
        c.writeFloat(A.trackPosZ + 4, 320);

        /* Slot 2: Friendly helper Adeleine (job 0x20, entityId 1) at (0, 0, 100) */
        c.write(A.trackJobs + 8, 4, 0x20);
        c.write(A.trackGObjs + 8, 4, 0x80210200);
        c.write(A.trackEntityId + 4, 2, 1);
        c.writeFloat(A.trackPosZ + 8, 100);

        /* Slot 3: Uncollected Crystal Shard 3 (job 0x1C, bank 3, entity 7, action 0, saveIdx 8 -> 8%3+1 = 3) */
        c.write(A.trackJobs + 12, 4, 0x1c);
        c.write(A.trackGObjs + 12, 4, 0x80210300);
        c.write(A.trackBankId + 3, 1, 3);
        c.write(A.trackEntityId + 6, 2, 7);
        c.write(A.trackAction + 3, 1, 0);
        c.write(A.trackSaveIdx + 12, 4, 8);
        c.writeFloat(A.trackPosY + 12, 120);
        c.writeFloat(A.trackPosZ + 12, 380);

        /* Slot 4: Already-saved replacement Blue Star (action 3 -> must NOT emit as Crystal Shard) */
        c.write(A.trackJobs + 16, 4, 0x1c);
        c.write(A.trackGObjs + 16, 4, 0x80210400);
        c.write(A.trackBankId + 4, 1, 3);
        c.write(A.trackEntityId + 8, 2, 7);
        c.write(A.trackAction + 4, 1, 3);

        const session = kirby64Source.createSession(c.memory);
        const state = session?.poll();
        expect(state?.phase).toBe('in_stage');
        expect(state?.locationId).toBe('pop-star-3');
        expect(state?.position).toEqual({ x: 250, y: 50, z: -50, headingDeg: 270, roomId: 1 });
        expect(state?.enemies).toEqual([
            { id: 'enemy-1', label: 'Enemy', x: 320, y: 20, z: -20, roomId: 1 },
        ]);
        expect(state?.npcs).toEqual([
            { id: 'npc-2', label: 'Adeleine', x: 100, y: 0, z: 0, roomId: 1 },
            { id: 'npc-3', label: 'Crystal Shard 3', x: 380, y: 120, z: -120, roomId: 1 },
        ]);

        /* Pausing via Start sets pauseState > 0 -> phase: 'paused' while preserving room map state */
        c.write(A.pauseState, 4, 1);
        expect(session?.poll()?.phase).toBe('paused');
    });

    it('re-reads NodeHeader if polled mid-relocation and handles non-finite yaw in 0² top-down room', () => {
        const c = console64('NK4E.0');
        c.write(A.gGameState, 4, STATE.LEVEL);
        c.write(A.activeWorld, 4, 0);
        c.write(A.activeLevel, 4, 2);
        c.write(A.activeRoom, 4, 0);
        c.write(A.stageSubstate, 4, 1);
        c.write(A.gKirbyLives, 4, 3);
        c.writeFloat(A.gKirbyHp, 6);

        const nhAddr = 0x80200000;
        const phAddr = 0x80200020;
        const ftrAddr = 0x80200040;
        const mtxAddr = 0x80200080;
        c.write(A.activeNodeHeaderPtr, 4, nhAddr);
        c.write(nhAddr + O['struct NodeHeader.pathNodeCount'], 4, 1);
        c.write(nhAddr + O['struct NodeHeader.pathHeader'], 4, phAddr);
        /* Unrelocated relative offset 0x40 on first poll -> must NOT poison the room cache */
        c.write(phAddr + O['struct PathNodeHeader.footer'], 4, 0x40);

        c.write(A.trackJobs, 4, 0x12);
        c.write(A.trackGObjs, 4, 0x80210000);
        c.writeFloat(A.trackPosX, 0);
        c.writeFloat(A.trackPosY, 30);
        c.writeFloat(A.trackPosZ, 200);
        c.writeFloat(A.trackFacing, 1);

        const session = kirby64Source.createSession(c.memory);
        expect(session?.poll()?.position?.x).toBe(0);

        /* Finish relocation: next poll in the same room must re-read and unwrap (0, 30, 200) -> s=200 */
        c.write(phAddr + O['struct PathNodeHeader.footer'], 4, ftrAddr);
        c.write(ftrAddr + O['struct PathNodeFooter.FlagUnk'], 2, 0);
        c.write(ftrAddr + O['struct PathNodeFooter.unk2'], 2, 2);
        c.write(ftrAddr + O['struct PathNodeFooter.Position_Matrix'], 4, mtxAddr);
        c.writeFloat(mtxAddr + 12 + 8, 400);
        expect(session?.poll()?.position).toEqual({ x: 200, y: 30, z: -30, headingDeg: 90, roomId: 0 });

        /* Switch to Dark Star FINAL_BOSS room with NaN yaw -> finite headingDeg fallback 0 */
        const stageArea = 0x80220000;
        c.write(A.activeWorld, 4, 6);
        c.write(A.activeLevel, 4, 0);
        c.write(A.activeRoom, 4, 2);
        c.write(A.activeStageAreaPtr, 4, stageArea);
        c.write(stageArea + O['struct StageArea.stageContents'], 2, C.FINAL_BOSS);
        c.writeFloat(A.trackAngleY, Number.NaN);
        expect(session?.poll()?.position).toEqual({ x: 0, y: 30, z: 200, headingDeg: 0, roomId: 2 });
    });
});

const romPath = process.env['K64_ROM'];

describe.skipIf(!romPath)('Kirby 64 US ROM stage & room extraction (all 29 stages, 174 rooms)', () => {
    let romBytes: Uint8Array;
    let rom: Rom;

    beforeAll(() => {
        romBytes = new Uint8Array(fs.readFileSync(romPath!));
        rom = readRom(file('Kirby 64 (US).z64', romBytes));
    });

    it('extracts all 29 stages and 174 rooms cleanly with schema-valid floorplans', () => {
        const ext = k64Extractor();
        const inputs = [file('Kirby 64 (US).z64', romBytes)];
        expect(ext.listAssets(inputs, 'files').assets).toHaveLength(29);

        let totalRooms = 0;
        for (const spec of K64_STAGE_SPECS) {
            const rooms = readK64StageRooms(rom, spec);
            totalRooms += rooms.length;
            const outputs = ext.buildAsset(spec.id, inputs);
            expect(outputs).toHaveLength(rooms.length + 1);
            for (const o of outputs) {
                expect(() => AssetOutputSchema.parse(o)).not.toThrow();
            }
        }
        expect(totalRooms).toBe(174);
    });

    /* func_800B9CB4 sets bit saveIndex % 3 of the current stage's byte, so a shard's index must
     * fall in its own stage's three, once: 49 placed spawns and 17 the game spawns (given-shards.ts),
     * all 66; bosses have none */
    it("numbers every shard inside its own stage's three, each bit once", () => {
        const all = K64_STAGE_SPECS.flatMap(spec => {
            const ordinal = STAGES.findIndex(s => s.id === spec.id);
            return readK64StageRooms(rom, spec).flatMap(r => r.shards.map(s => ({ spec: spec.id, ordinal, roomIndex: r.roomIndex, ...s })));
        });
        expect(all.filter(s => Math.floor(s.saveIndex / SHARDS_PER_STAGE) !== s.ordinal)).toEqual([]);
        expect(all.map(s => s.saveIndex).sort((a, b) => a - b)).toEqual(Array.from({ length: 66 }, (_, i) => i));
        expect(all.filter(s => s.source === 'placed')).toHaveLength(49);
        expect(all.filter(s => s.source !== 'placed').map(s => [s.spec, s.source, s.saveIndex])).toEqual([
            ['pop-star-1', 'miniboss', 2],
            ['pop-star-2', 'enemies', 4],
            ['pop-star-2', 'miniboss', 5],
            ['pop-star-3', 'miniboss', 8],
            ['rock-star-1', 'enemies', 10],
            ['rock-star-4', 'adeleine', 19],
            ['rock-star-4', 'enemies', 20],
            ['aqua-star-3', 'enemies', 28],
            ['neo-star-3', 'adeleine', 40],
            ['shiver-star-1', 'enemies', 46],
            ['shiver-star-2', 'enemies', 50],
            ['shiver-star-3', 'enemies', 52],
            ['shiver-star-3', 'adeleine', 53],
            ['shiver-star-4', 'enemies', 55],
            ['ripple-star-1', 'enemies', 58],
            ['ripple-star-3', 'enemies', 63],
            ['ripple-star-3', 'enemies', 65],
        ]);
        /* the checklist's rooms (shard-places.ts), in the same order */
        const listed = SHARD_PLACES.flatMap((places, ordinal) => places.map(([room, source], bit) => [ordinal * SHARDS_PER_STAGE + bit, room, source ?? 'placed']));
        expect(listed).toEqual(all.sort((a, b) => a.saveIndex - b.saveIndex).map(s => [s.saveIndex, s.roomIndex, s.source]));
    });

    /*
     * File complete's list (checklists.ts) has the shards and the six bosses: with the opening's
     * points they make the 100. saveVerify's own numbers: the byte table a boss (D_800BE5A8) and
     * the `addiu $v1, $zero, n` for scene 1, read from the ROM at their place in ovl1.
     */
    it("adds up File complete from the shards, the six bosses and the opening story", () => {
        const OVL1_ROM = 0x43790;
        const OVL1_VRAM = 0x8009b540;
        const inOvl1 = (vram: number) => vram - OVL1_VRAM + OVL1_ROM;
        /* func_800B9D60 marks a boss beaten: `lui $at, hi` … `sb $t0, lo($at)`, by the world's index */
        const [hi, lo] = [rom.view.getUint32(inOvl1(0x800b9d8c)), rom.view.getUint32(inOvl1(0x800b9d9c))];
        expect([hi >>> 16, lo >>> 16]).toEqual([0x3c01, 0xa028]);
        expect((hi & 0xffff) * 0x10000 + (lo & 0xffff)).toBe(A.bossesBeaten);
        const bosses = WORLDS.slice(0, -1).map((_, i) => rom.view.getUint8(inOvl1(0x800be5a8) + i));
        expect(bosses.filter(points => points === 0)).toEqual([]);
        const opening = rom.view.getUint32(inOvl1(0x800b9370));
        expect(opening >>> 16).toBe(0x2403);
        expect(STAGES.length * SHARDS_PER_STAGE + bosses.reduce((sum, n) => sum + n, 0) + (opening & 0xffff)).toBe(100);
    });
});

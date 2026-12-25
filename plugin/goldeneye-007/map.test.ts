import fs from 'node:fs';
import zlib from 'node:zlib';
import { isValidAssetOutput, LocationMetaSchema, selectMapLayer, worldToMapPoint, type LocationMapConfig } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { shadedHeights } from '../shaded-drawing.testing.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { geExtractor } from './assets.js';
import { classifyChrs, type GeChr } from './chrs.js';
import { STAGES } from './data.js';
import { fanOf } from '../shaded-ground.js';
import { floorsOf, stageToLocation } from './map.js';
import { OBJECT, PICKUP_TYPES, walkPropDefs } from './pickups.js';
import { shownOnFloors } from './surface.js';
import { stanPackId, type GeSetupPin } from './setup.js';
import { geFiles, levelFiles, parseStan, readGeData, readStageTiles, unpackRz, type StanTile, type Vec3 } from './stan.js';
import { geSource } from './source.js';
import { inflateRaw } from '../inflate.js';
import type { Rom } from '../rom.js';
import { console64 } from '../fake-console.js';

describe('raw DEFLATE', () => {
    const text = new TextEncoder().encode('GoldenEye stand tiles. '.repeat(400) + 'and some more words to vary the codes');
    const noise = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919 + (i >> 3) * 31) & 0xff);

    it.each([
        ['stored blocks', zlib.deflateRawSync(noise, { level: 0 }), noise],
        ['fixed codes', zlib.deflateRawSync(new TextEncoder().encode('abcabcabc'), { strategy: zlib.constants.Z_FIXED }), new TextEncoder().encode('abcabcabc')],
        ['dynamic codes', zlib.deflateRawSync(text, { level: 9 }), text],
        ['mixed data', zlib.deflateRawSync(new Uint8Array([...noise, ...text]), { level: 6 }), new Uint8Array([...noise, ...text])],
    ])('unpacks %s as zlib packed them', (_, packed, original) => {
        expect(inflateRaw(packed)).toEqual(original);
    });

    /* review: puff.c refuses an over-subscribed code; garbage must not decode to garbage */
    it('refuses a dynamic block whose code lengths over-subscribe', () => {
        /* final dynamic block, HLIT 0, HDIST 0, HCLEN 15 (all 19), every code-length code length 1 */
        const bits = [1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, ...Array.from({ length: 19 }, () => [1, 0, 0]).flat()];
        const bytes = new Uint8Array(Math.ceil(bits.length / 8) + 4);
        bits.forEach((b, i) => (bytes[i >> 3] = (bytes[i >> 3] ?? 0) | (b << (i & 7))));
        expect(() => inflateRaw(bytes)).toThrow(/over-subscribed/);
    });

    it('refuses a stream that stops early', () => {
        const packed = zlib.deflateRawSync(text);
        expect(() => inflateRaw(packed.subarray(0, packed.length >> 1))).toThrow(/ends early/);
    });
});

/* a stand tile in the file's form: StandFileTile (id, room, mid, tail), then s16 x, y, z, link */
function tileBytes(room: number, points: ReadonlyArray<readonly [number, number, number]>): number[] {
    const out = [0x01, 0x02, 0x03, room, 0x0f, 0xff, (points.length << 4) | 0x0, 0x12];
    for (const [x, y, z] of points) out.push((x >> 8) & 0xff, x & 0xff, (y >> 8) & 0xff, y & 0xff, (z >> 8) & 0xff, z & 0xff, 0, 0);
    /* list_of_tilesizes: fewer than three points still take 0x20 bytes */
    while (out.length < 0x20) out.push(0);
    return out;
}

/* a stan file: ptr_firstroom at 0x10, its tiles, then the zero word that ends them */
function stanFile(tiles: number[][]): Uint8Array {
    return new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0x10, 0, 0, 0, 0, 0, 0, 0, 0, ...tiles.flat(), 0, 0, 0, 0, 0, 0, 0, 0]);
}

const rz = (bytes: Uint8Array) => new Uint8Array([0x11, 0x72, ...zlib.deflateRawSync(bytes)]);

describe('stand tiles', () => {
    it('reads tiles in world units, with their rooms', () => {
        const file = stanFile([
            tileBytes(7, [[0, 10, 0], [100, 10, 0], [100, 10, 100], [0, 10, 100]]),
            tileBytes(8, [[-50, -20, 0], [0, -20, 0], [0, -20, 50]]),
        ]);
        expect(parseStan(file, 0.5)).toEqual([
            { room: 7, stanId: 0x010203, points: [[0, 20, 0], [200, 20, 0], [200, 20, 200], [0, 20, 200]] },
            { room: 8, stanId: 0x010203, points: [[-100, -40, 0], [0, -40, 0], [0, -40, 100]] },
        ]);
    });

    it('steps over a two-point tile by the game\'s tile sizes, not its point count', () => {
        const file = stanFile([tileBytes(1, [[0, 0, 0], [1, 0, 0]]), tileBytes(2, [[5, 0, 5], [6, 0, 5], [6, 0, 6]])]);
        expect(parseStan(file, 1).map(t => t.room)).toEqual([1, 2]);
    });

    it('refuses a level scale that is no scale', () => {
        expect(() => parseStan(stanFile([tileBytes(1, [[0, 0, 0], [1, 0, 0], [1, 0, 1]])]), 0)).toThrow(/level scale/);
    });

    it('refuses a tile with more points than the game sizes', () => {
        const bad = tileBytes(1, [[0, 0, 0], [1, 0, 0], [1, 0, 1]]);
        bad[6] = 0xb0;
        expect(() => parseStan(stanFile([bad]), 1)).toThrow(/11 points/);
    });
});

/* A ROM with the data segment packed at _cdataSegmentRomStart: file_resource_table's empty
 * entry, a stan file and the entry ending it, and levelinfotable naming that file for Dam. */
function syntheticRom(stan: Uint8Array, opts: { magic?: boolean } = {}): Rom {
    const DATA_VRAM = 0x80020d90;
    const data = new Uint8Array(S.file_resource_table - DATA_VRAM + 0x100);
    const dv = new DataView(data.buffer);
    const strings = 0x80021000;
    const put = (vaddr: number, s: string) => data.set([...s].map(c => c.charCodeAt(0)), vaddr - DATA_VRAM);
    put(strings, 'Tbg_dam_all_p_stanZ');
    const fileAt = 0x100000;
    const packed = rz(stan);
    const entry = (i: number, name: number, hw: number) => {
        const at = S.file_resource_table + i * SIZES['struct fileentry'] - DATA_VRAM;
        dv.setInt32(at, i);
        dv.setUint32(at + O['struct fileentry.filename'], name);
        dv.setUint32(at + O['struct fileentry.hw_address'], hw);
    };
    entry(0, strings + 0x40, 0);
    entry(1, strings, fileAt);
    entry(2, strings + 0x40, fileAt + packed.length);
    const level = S.levelinfotable - DATA_VRAM;
    dv.setInt32(level + O['struct levelentry.levelID'], C.LEVELID_DAM);
    dv.setUint32(level + O['struct levelentry.bg_stan_filename'], strings);
    dv.setFloat32(level + O['struct levelentry.levelscale'], 0.25);
    const bytes = new Uint8Array(fileAt + packed.length + 16);
    const segment = rz(data);
    if (opts.magic === false) segment[0] = 0;
    bytes.set(segment, 0x21990);
    bytes.set(packed, fileAt);
    return { buildId: 'NGEE.0', bytes, view: new DataView(bytes.buffer) };
}

describe("a stage's tiles from the ROM", () => {
    const stan = stanFile([tileBytes(3, [[0, 0, 0], [40, 0, 0], [40, 0, 40]])]);

    it('follows levelinfotable and file_resource_table to the stan file', () => {
        const rom = syntheticRom(stan);
        const data = readGeData(rom);
        const tiles = readStageTiles(rom, data, geFiles(data), C.LEVELID_DAM);
        expect(tiles).toEqual([{ room: 3, stanId: 0x010203, points: [[0, 0, 0], [160, 0, 0], [160, 0, 160]] }]);
    });

    it('refuses a stage levelinfotable lacks, and a data segment without its header', () => {
        const rom = syntheticRom(stan);
        const data = readGeData(rom);
        expect(() => readStageTiles(rom, data, geFiles(data), C.LEVELID_FACILITY)).toThrow(/no stage/);
        expect(() => readGeData(syntheticRom(stan, { magic: false }))).toThrow(/0x1172/);
    });
});

const square = (room: number, x: number, z: number, y: number, size = 300): StanTile => ({
    room,
    points: [[x, y, z], [x + size, y, z], [x + size, y, z + size], [x, y, z + size]],
});

describe('floors', () => {
    it.each([
        ['a room over another', [square(1, 0, 0, 0), square(2, 100, 100, 400)], [[1], [2]]],
        ['rooms side by side', [square(1, 0, 0, 0), square(2, 300, 0, 0)], [[1, 2]]],
        ['a step up within reach', [square(1, 0, 0, 0), square(2, 100, 100, 150)], [[1, 2]]],
        ['rooms far apart at different heights', [square(1, 0, 0, 0), square(2, 5000, 0, 900)], [[1, 2]]],
        ['three decks', [square(3, 0, 0, 800), square(1, 0, 0, 0), square(2, 0, 0, 400)], [[1], [2], [3]]],
    ])('puts %s on their floors', (_, tiles, rooms) => {
        expect(floorsOf(tiles).map(f => f.rooms)).toEqual(rooms);
    });

    const tiles = [square(1, 0, 0, 0, 1000), square(2, 200, 200, 400), square(4, 1000, 0, 0, 1000)];
    const { drawings, location } = stageToLocation({ id: 'dam', name: 'Dam', act: 'Arkangelsk' }, tiles);
    const map = location.map as LocationMapConfig;

    it('gives each floor a layer that lists its rooms', () => {
        expect(LocationMetaSchema.safeParse(location).success).toBe(true);
        expect(map.layers.map(l => [l.id, l.rooms])).toEqual([['dam-floor-1', [1, 4]], ['dam-floor-2', [2]]]);
        expect(drawings.map(d => d.id)).toEqual(['dam-floor-1', 'dam-floor-2']);
        for (const d of drawings) expect(isValidAssetOutput({ kind: 'floorplan', id: d.id, drawing: d.drawing })).toBe(true);
    });

    it("HEIGHTS-05: keeps the flat map for a device that can't shade: a floor's rooms in four shades over the others", () => {
        const { drawings: built } = stageToLocation({ id: 'dam', name: 'Dam' }, [...tiles, square(5, 2000, 0, 10), square(6, 2300, 0, 20)]);
        const flat = built[0]?.drawing.layers.filter(l => l.ground) ?? [];
        expect(flat.map(l => l.fill)).toEqual(['#1f2937', '#5b6b82', '#758396', '#8f9aaa', '#aab2be']);
        expect(flat.map(l => l.paths.join('').split('M').length - 1)).toEqual([1, 1, 1, 1, 1]);
        /* the lines that go with the shading lie under all of it */
        const lines = built[0]?.drawing.layers.slice(0, 2) ?? [];
        expect(lines.map(l => [l.stroke, l.ground])).toEqual([
            ['#3a4354', undefined],
            ['#6e7586', undefined],
        ]);
        /* HEIGHTS-03: round the one tile above, and round the four on the floor, two pairs side by side */
        expect(lines.map(l => l.paths.join('').split('M').length - 1)).toEqual([4, 14]);
    });

    it("HEIGHTS-01: hands the ground over at the height of someone's eyes on it, a flight of stairs told apart", () => {
        const [low, high] = drawings.map(d => shadedHeights(d.drawing));
        /* HEIGHTS-04: the sides of the floor's two tiles, but for the one they share */
        expect(low).toEqual({ ground: [165], walls: Array.from({ length: 6 }, () => [165, 165]), reach: 2000 });
        /* HEIGHTS-02: the upper floor's own tile, and the ground below it that shows round it */
        expect(high?.ground).toEqual([165, 565]);
        expect(high?.walls).toEqual([...Array.from({ length: 6 }, () => [165, 165]), ...Array.from({ length: 4 }, () => [565, 565])]);
        /* stairs, 0 to 300 */
        const stairs: StanTile = { room: 1, points: [[1000, 0, 0], [1000, 0, 300], [1600, 300, 300], [1600, 300, 0]] };
        const built = stageToLocation({ id: 'dam', name: 'Dam' }, [square(1, 0, 0, 0), stairs, square(1, 1600, 0, 300)]).drawings[0];
        if (!built) throw new Error('no drawing');
        const climb = shadedHeights(built.drawing);
        expect(climb.ground).toEqual([165, 465]);
        /* the first tile's four sides and the stairs' foot, the stairs' two sides, the ledge's other three */
        expect(climb.walls.map(w => w.join()).sort()).toEqual([...Array.from({ length: 5 }, () => '165,165'), '165,465', '165,465', '465,465', '465,465', '465,465']);
    });

    it("follows Bond's room to its floor, wherever his height", () => {
        const at = (roomId: number, y: number) => selectMapLayer(map, { x: 300, y, z: 300, headingDeg: 0, roomId }, null, 0).layerId;
        expect(at(2, 0)).toBe('dam-floor-2');
        expect(at(1, 400)).toBe('dam-floor-1');
    });

    it('draws a tile corner where the affine puts it, and Bond facing +z pointing down', () => {
        const layer = map.layers[0];
        if (!layer) throw new Error('no layer');
        const corner = worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg: 0 });
        const far = worldToMapPoint(layer, { x: 2000, y: 0, z: 1000, headingDeg: 90 });
        expect(drawings[0]?.drawing.layers.some(l => l.paths.some(p => p.includes(`M${corner.u} ${corner.v}`)))).toBe(true);
        expect(far.u).toBeCloseTo(1000 - 24);
        /* θ 0 walks +z (down the drawing); θ 90 walks -x (left) */
        expect(corner.screenHeadingDeg).toBe(180);
        expect(far.screenHeadingDeg).toBe(270);
    });

    it('packs plink tile names and assigns setup pins to their floor with difficulty conditions', () => {
        expect(stanPackId('p123a')).toBe((123 << 8) | 0);
        expect(stanPackId('q5b3')).toBe((((1 << 15) | 5) << 8) | ((1 << 3) | 3));
        expect(stanPackId('bad')).toBeNull();

        const setupPins: GeSetupPin[] = [
            { id: 'start_bond', label: 'Mission Start', kind: 'entry', spoilerFree: true, pos: [100, 0, 100], room: 1 },
            {
                id: 'armour_1',
                label: 'Body Armour',
                kind: 'poi',
                tint: 'blue',
                pos: [250, 400, 250],
                room: 2,
                hiddenDifficulties: ['00_agent', '007'],
                collectedBy: { flag: 'taken_33_12' },
            },
            {
                id: 'obj_0_1',
                label: 'Destroy: Console / Monitor',
                kind: 'objective',
                pos: [1200, 0, 100],
                room: 4,
                hiddenDifficulties: ['agent'],
            },
            {
                id: 'obj_1_2',
                label: 'Collect: Key / Item',
                kind: 'objective',
                pos: [1200, 0, 100],
                room: 4,
                collectedBy: { flag: 'objective_33_1_complete' },
                requiresObjective: 'objective_33_1',
                context: 'Shows done when its whole objective is complete.',
            },
        ];
        const objectives = [{ id: 'objective_33_1', label: 'Objective two', difficulties: ['00_agent', '007'] }];
        const built = stageToLocation({ id: 'dam', name: 'Dam', objectives }, tiles, setupPins);
        expect(built.location.objectives).toEqual(objectives);
        expect(stageToLocation({ id: 'dam', name: 'Dam', objectives: [] }, tiles).location).not.toHaveProperty('objectives');
        const builtMap = built.location.map as LocationMapConfig;
        expect(LocationMetaSchema.safeParse(built.location).success).toBe(true);
        const floor1 = builtMap.layers.find(l => l.id === 'dam-floor-1')?.landmarks ?? [];
        const floor2 = builtMap.layers.find(l => l.id === 'dam-floor-2')?.landmarks ?? [];
        expect(floor1.map(l => l.id)).toContain('start_bond');
        expect(floor1.find(l => l.id === 'obj_0_1')?.hiddenWhen).toEqual({ difficulty: 'agent' });
        expect(floor2.find(l => l.id === 'armour_1')?.hiddenWhen).toEqual({
            any: [{ difficulty: '00_agent' }, { difficulty: '007' }],
        });
        expect(floor2.find(l => l.id === 'armour_1')?.collectedBy).toEqual({ flag: 'taken_33_12' });
        expect(floor1.find(l => l.id === 'obj_0_1')?.collectedBy).toBeUndefined();
        expect(floor1.find(l => l.id === 'obj_1_2')).toMatchObject({
            collectedBy: { flag: 'objective_33_1_complete' },
            requiresObjective: 'objective_33_1',
            context: 'Shows done when its whole objective is complete.',
        });
    });
});

const chr = (over: Partial<GeChr>): GeChr => ({ slot: 0, chrnum: 4, bodynum: 0, actionType: 1, flags: 0, damage: 0, maxDamage: 4, pos: [1, 2, 3], room: 9, ...over });

describe('characters', () => {
    it.each([
        ['a guard', chr({}), [{ side: 'enemy', id: 'chr-4', label: 'Guard', x: 1, y: 2, z: 3, roomId: 9 }]],
        ['a civilian', chr({ flags: C.CHRFLAG_COUNT_DEATH_AS_CIVILIAN }), [{ side: 'npc', label: 'Civilian' }]],
        ['Natalya', chr({ bodynum: C.BODY_Natalya_Jungle_Fatigues }), [{ side: 'npc', label: 'Natalya' }]],
        ['Ourumov', chr({ bodynum: C.BODY_Ourumov }), [{ side: 'enemy', label: 'Ourumov' }]],
        ['a guard off any tile', chr({ room: undefined }), [{ side: 'enemy' }]],
        ['a dying guard', chr({ actionType: C.ACT_DIE }), []],
        ['a dead guard', chr({ actionType: C.ACT_DEAD }), []],
        ['a hidden guard', chr({ flags: C.CHRFLAG_HIDDEN }), []],
        ["Bond's own body in the intro", chr({ actionType: C.ACT_BONDINTRO }), []],
    ])('reads %s', (_, c, expected) => {
        const actors = classifyChrs([c], C.LEVELID_DAM);
        expect(actors).toMatchObject(expected);
        if (c.room === undefined) expect(actors[0]).not.toHaveProperty('roomId');
    });

    /* review: a stage that hasn't set up its slot table yet has unknown characters, not none */
    it('leaves the characters out while the slot table is not set up', () => {
        const c = console64('NGEE.0');
        const player = 0x80200000;
        const prop = 0x80210000;
        c.write(S.g_StageNum, 4, C.LEVELID_DAM);
        c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
        c.write(S.selected_folder_num, 4, -1);
        c.write(S.g_CameraMode, 4, C.CAMERAMODE_FP);
        c.write(S.g_CurrentPlayer, 4, player);
        c.write(player + O['struct player.prop'], 4, prop);
        c.write(player + O['struct player.hands[0].weaponnum'], 4, -1);
        const state = geSource.createSession(c.memory)?.poll();
        expect(state?.phase).toBe('in_stage');
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
    });

    it('reads Bond\'s room and the guards through g_ChrSlots on the console', () => {
        const c = console64('NGEE.0');
        const player = 0x80200000;
        const prop = 0x80210000;
        const tile = 0x80220000;
        const slots = 0x80230000;
        const guardProp = 0x80240000;
        const guardTile = 0x80250000;
        c.write(S.g_StageNum, 4, C.LEVELID_DAM);
        c.write(S.current_menu, 4, C.MENU_RUN_STAGE);
        c.write(S.gamemode, 4, C.GAMEMODE_SOLO);
        c.write(S.selected_folder_num, 4, -1);
        c.write(S.g_CameraMode, 4, C.CAMERAMODE_FP);
        c.write(S.g_CurrentPlayer, 4, player);
        c.write(player + O['struct player.prop'], 4, prop);
        /* no weapon in hand: the ammo read isn't this test's */
        c.write(player + O['struct player.hands[0].weaponnum'], 4, -1);
        c.writeFloat(prop + O['PropRecord.pos'], 20197.5);
        c.write(prop + O['PropRecord.stan'], 4, tile);
        c.write(tile + O['StandTile.room'], 1, 135);
        c.write(S.g_ChrSlots, 4, slots);
        c.write(S.g_NumChrSlots, 4, 3);
        /* slot 0 unused (no model); slot 1 a guard; slot 2 a dead one */
        const slot = (i: number) => slots + i * SIZES.ChrRecord;
        for (const i of [1, 2]) {
            c.write(slot(i) + O['ChrRecord.model'], 4, 0x80260000);
            c.write(slot(i) + O['ChrRecord.prop'], 4, guardProp);
            c.write(slot(i) + O['ChrRecord.chrnum'], 2, 10 + i);
        }
        c.write(slot(2) + 7, 1, C.ACT_DEAD);
        c.writeFloat(guardProp + O['PropRecord.pos'] + 8, -3856.25);
        c.write(guardProp + O['PropRecord.stan'], 4, guardTile);
        c.write(guardTile + O['StandTile.room'], 1, 91);
        const state = geSource.createSession(c.memory)?.poll();
        expect(state).toMatchObject({ phase: 'in_stage', position: { x: 20197.5, roomId: 135 }, npcs: [] });
        expect(state?.enemies).toEqual([{ id: 'chr-11', label: 'Guard', x: 0, y: 0, z: -3856.25, roomId: 91 }]);
    });
});

/*
 * Against the player's own ROM, when given (GE_ROM=<US .z64>): every solo stage's map builds,
 * every room its tiles name is on exactly one floor, and positions read live land on their floor.
 * The samples were read through the daemon on 2026-12-01 (RetroArch + mupen64plus-next, the
 * verify/ge-dam-start-retroarch.json route, then walking Bond about): Bond and guards across Dam,
 * each with the room of the tile under it.
 */
const ROM_PATH = process.env.GE_ROM;

const DAM_SAMPLES: ReadonlyArray<{ who: string; at: Vec3; roomId: number }> = [
    { who: 'Bond at the start', at: [20197.64, 60.31, 16902.07], roomId: 135 },
    { who: 'Bond after walking', at: [18476.95, 56.72, 15413.03], roomId: 135 },
    { who: 'a guard at the first gate', at: [17950.7, -84.3, 10212.29], roomId: 111 },
    { who: 'a guard on the road', at: [17077.56, 98.44, 7203.39], roomId: 122 },
    { who: 'a guard below the wall', at: [13597.84, -533.71, 2114.36], roomId: 106 },
    { who: 'a guard at the far end of the walkway', at: [226.84, -533.71, -3856.36], roomId: 91 },
    { who: 'a guard on a tower', at: [5787.17, 356.85, -3101.92], roomId: 72 },
    { who: 'a guard on the last tower', at: [-5538.44, 350.97, -3582.43], roomId: 78 },
    { who: 'a guard by the start', at: [16875.88, 288.65, 19788.7], roomId: 132 },
    { who: 'a guard in the yard', at: [14779.15, 1.6, 1904.64], roomId: 116 },
];

function insideTile(t: StanTile, x: number, z: number): boolean {
    let inside = false;
    for (let i = 0, j = t.points.length - 1; i < t.points.length; j = i++) {
        const [xi, , zi] = t.points[i] ?? [0, 0, 0];
        const [xj, , zj] = t.points[j] ?? [0, 0, 0];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
}

/* how far a spot is over a tile, by the triangle of the tile under it */
function heightOver(t: StanTile, [x, y, z]: Vec3): number[] {
    return fanOf(t.points).flatMap(([a, b, c]) => {
        const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
        const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area;
        const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area;
        return u >= 0 && v >= 0 && u + v <= 1 ? [y - (u * a[1] + v * b[1] + (1 - u - v) * c[1])] : [];
    });
}

describe.runIf(ROM_PATH)('a GoldenEye 007 US ROM', () => {
    let file: { name: string; size: number; read: (o: number, l: number) => Uint8Array };
    beforeAll(() => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        file = { name: 'ge.z64', size: bytes.length, read: (o, l) => bytes.subarray(o, o + l) };
    });

    it('builds every solo stage, each room on one floor', () => {
        const ex = geExtractor();
        expect(ex.listAssets([file], 'files').assets.map(a => a.id)).toEqual(STAGES.map(s => s.id));
        for (const stage of STAGES) {
            const outs = ex.buildAsset(stage.id, [file]);
            for (const o of outs) expect(isValidAssetOutput(o)).toBe(true);
            const location = outs.find(o => o.kind === 'location');
            const layers = location?.kind === 'location' ? (location.location.map?.layers ?? []) : [];
            const rooms = layers.flatMap(l => l.rooms);
            expect(new Set(rooms).size).toBe(rooms.length);
            expect(outs.filter(o => o.kind === 'floorplan')).toHaveLength(layers.length);
            const allLandmarks = layers.flatMap(l => l.landmarks).filter(l => l.kind !== 'calibration');
            expect(allLandmarks.some(l => l.id === 'start_bond'), `${stage.id} start_bond`).toBe(true);
            expect(allLandmarks.some(l => l.kind === 'objective' || l.kind === 'exit'), `${stage.id} objective`).toBe(true);
            if (stage.id === 'facility' || stage.id === 'surface-2') {
                expect(allLandmarks.some(l => l.id === 'exit_stage' && l.kind === 'exit'), `${stage.id} exit_stage`).toBe(true);
            }
            if (stage.id === 'bunker-1') {
                expect(allLandmarks.some(l => l.label.startsWith('Collect / Copy:')), 'bunker-1 GoldenEye Key').toBe(true);
            }
        }
    });

    it("HEIGHTS-02: every floor shades all its own rooms' ground, and every floor above is outlined or shaded, never lost", () => {
        const rom = { buildId: 'NGEE.0', bytes: file.read(0, file.size), view: new DataView(file.read(0, file.size).buffer) };
        const data = readGeData(rom);
        const files = geFiles(data);
        for (const stage of STAGES) {
            const tiles = readStageTiles(rom, data, files, stage.level);
            const floors = floorsOf(tiles);
            shownOnFloors(floors).forEach(({ ground, above }, i) => {
                const shaded = new Set(ground);
                expect(floors[i]?.tiles.every(t => shaded.has(t)), `${stage.id} floor ${i + 1}`).toBe(true);
                expect(ground.length + above.length, `${stage.id} floor ${i + 1}`).toBe(tiles.length);
                expect(above.some(t => shaded.has(t)), `${stage.id} floor ${i + 1}`).toBe(false);
            });
        }
    });

    it("collects each pickup pin by its own propdef's flag, a pickup Bond can take", () => {
        const WEAPON_BLANK_PAD = 1;
        const rom = { buildId: 'NGEE.0', bytes: file.read(0, file.size), view: new DataView(file.read(0, file.size).buffer) };
        const data = readGeData(rom);
        const files = geFiles(data);
        const ex = geExtractor();
        const counts: Record<string, number> = {};
        for (const stage of STAGES) {
            const level = levelFiles(data, stage.level);
            const span = level.setup ? files.get(level.setup) : undefined;
            if (!level.setup || !span) throw new Error(`${stage.id}: no setup file`);
            const setup = unpackRz(rom.bytes.subarray(span.start, span.end), level.setup);
            const view = new DataView(setup.buffer, setup.byteOffset, setup.byteLength);
            const base = view.getUint32(O['stagesetup.propDefs']);
            const slots = walkPropDefs(off => view.getUint8(base + off + O['PropDefHeaderRecord.type'])) ?? [];
            const location = ex.buildAsset(stage.id, [file]).find(o => o.kind === 'location');
            const pins = location?.kind === 'location' ? (location.location.map?.layers ?? []).flatMap(l => l.landmarks) : [];
            /* the objective pins' flags are objectives.test.ts's */
            const flags = pins.flatMap(p => (p.kind !== 'objective' && p.collectedBy && 'flag' in p.collectedBy ? [p.collectedBy.flag] : []));
            /* every pickup pin and nothing else, one flag each */
            expect(flags.length, stage.id).toBe(pins.filter(p => p.kind === 'poi').length);
            expect(new Set(flags).size, stage.id).toBe(flags.length);
            for (const flag of flags) {
                const [, lv, index] = /^taken_(\d+)_(\d+)$/.exec(flag) ?? [];
                expect(Number(lv), flag).toBe(stage.level);
                const slot = slots[Number(index)];
                expect(slot && PICKUP_TYPES.has(slot.type), `${stage.id} ${flag}`).toBe(true);
                expect(view.getUint32(base + (slot?.at ?? 0) + OBJECT.flags) & C.PROPFLAG_UNCOLLECTABLE, `${stage.id} ${flag}`).toBe(0);
                /* weaponCreate's blank weapon has pad 1: a weapon pickup set on pad 1 would read
                 * the same after reuse for its own model (source.ts tells reuse by obj and pad) */
                if (slot?.type === C.PROPDEF_COLLECTABLE) expect(view.getUint16(base + slot.at + OBJECT.pad), `${stage.id} ${flag}`).not.toBe(WEAPON_BLANK_PAD);
            }
            for (const p of pins.filter(l => l.kind === 'poi')) counts[p.label] = (counts[p.label] ?? 0) + 1;
        }
        /* 176 across the 20 stages; no Hand Grenade (the 44 placed are the scripted explosions) */
        expect(counts).toEqual({
            'AR33 Assault Rifle': 7,
            'Body Armour': 50,
            'D5K Deutsche': 13,
            'DD44 Dostovei': 1,
            'Door Decoder': 1,
            'Grenade Launcher': 2,
            'KF7 Soviet': 62,
            Key: 1,
            PP7: 1,
            'PP7 (silenced)': 2,
            'RC-P90': 1,
            'Rocket Launcher': 1,
            'Sniper Rifle': 1,
            'Throwing Knife': 6,
            'ZMG (9mm)': 27,
        });
    });

    it("puts Bond and the guards read live in Dam on a tile of their room, on that room's floor", () => {
        const rom = { buildId: 'NGEE.0', bytes: file.read(0, file.size), view: new DataView(file.read(0, file.size).buffer) };
        const data = readGeData(rom);
        const tiles = readStageTiles(rom, data, geFiles(data), C.LEVELID_DAM);
        const map = stageToLocation({ id: 'dam', name: 'Dam' }, tiles).location.map as LocationMapConfig;
        for (const s of DAM_SAMPLES) {
            const [x, y, z] = s.at;
            const own = tiles.filter(t => t.room === s.roomId && insideTile(t, x, z));
            expect(own.length, s.who).toBeGreaterThan(0);
            const layerId = selectMapLayer(map, { x, y, z, headingDeg: 0, roomId: s.roomId }, null, 0).layerId;
            const layer = map.layers.find(l => l.id === layerId);
            if (!layer) throw new Error(`${s.who}: no layer ${layerId}`);
            expect(layer.rooms, s.who).toContain(s.roomId);
            /* HEIGHTS-01: Bond's height is read at his eyes; a guard's isn't, nor is it shaded by */
            const over = own.flatMap(t => heightOver(t, s.at));
            if (s.who.startsWith('Bond')) expect(Math.abs((over[0] ?? NaN) - 165), s.who).toBeLessThan(5);
            const p = worldToMapPoint(layer, { x, y, z, headingDeg: 0 });
            expect(p.u, s.who).toBeGreaterThan(0);
            expect(p.u).toBeLessThan(map.viewBox[0]);
            expect(p.v).toBeLessThan(map.viewBox[1]);
        }
    });
});

import fs from 'node:fs';
import path from 'node:path';
import { AssetOutputSchema, Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { beforeAll, describe, expect, it } from 'vitest';
import { cvlodExtractor, MAPS_WITHOUT_FLOORS, stagesWithMaps } from './assets.js';
import { IDENTITY, listTriangles, type Triangle } from './dlist.js';
import { bandOf, floorsOf, HEADING_OFFSET_DEG, HEADING_SIGN, layerId, normalY, project, stageToLocation, VIEW } from './map.js';
import { gridLists, MAP_COUNT, OVERLAY_VRAM, pieceMatrix, readMapOverlay, readRoomTriangles, readSpawns } from './rooms.js';
import { cvlodSource } from './source.js';
import { readRom } from '../rom.js';

/* ---- a made-up ROM laid out as the US ROM's tables are (rooms.ts); every value is invented ---- */

const ROM_BYTES = 0x130000;
const NI_TABLE = 0xb1b88;
const OVERLAYS = 0xb39e8;
const OVERLAY_VRAMS = 0xb3858;
const MAP_DATA = 0x10d150;
const OVERLAY_AT = 0x110000;
const ROOM_FILE_AT = 0x120000;

/* F3DEX2 commands */
const vtx = (count: number, first: number, offset: number) => [0x01000000 | (count << 12) | ((first + count) * 2), 0x06000000 | offset];
const tri1 = (a: number, b: number, c: number) => [0x05000000 | (a * 2) << 16 | (b * 2) << 8 | (c * 2), 0];
const call = (offset: number) => [0xde000000, 0x06000000 | offset];
const mtxLoad = (offset: number, push: boolean) => [0xda380000 | (push ? 0x02 : 0x03), 0x06000000 | offset];
const pop = () => [0xd8380002, 0x40];
const end = () => [0xdf000000, 0];

class Writer {
    readonly bytes: Uint8Array;
    readonly view: DataView;
    constructor(size: number) {
        this.bytes = new Uint8Array(size);
        this.view = new DataView(this.bytes.buffer);
    }
    words(at: number, ...ws: number[]): void {
        ws.forEach((w, i) => this.view.setUint32(at + 4 * i, w >>> 0));
    }
    halves(at: number, ...hs: number[]): void {
        hs.forEach((h, i) => this.view.setInt16(at + 2 * i, h));
    }
    floats(at: number, ...fs: number[]): void {
        fs.forEach((f, i) => this.view.setFloat32(at + 4 * i, f));
    }
    list(at: number, commands: number[][]): void {
        this.words(at, ...commands.flat());
    }
    /* an N64 Mtx: integer halves, then fractions */
    mtx(at: number, m: number[][]): void {
        m.flat().forEach((v, i) => {
            const fixed = Math.round(v * 65536);
            this.view.setInt16(at + 2 * i, Math.floor(fixed / 65536));
            this.view.setUint16(at + 32 + 2 * i, fixed & 0xffff);
        });
    }
}

/* the room file: a floor triangle for the grid cell, one under a loaded matrix, and a piece */
function roomFile(): Writer {
    const f = new Writer(0x400);
    f.halves(0x000, 0, 0, 0, 0, 0, 0, 0, 0);
    f.halves(0x010, 0, 0, 100, 0, 0, 0, 0, 0);
    f.halves(0x020, 100, 0, 100, 0, 0, 0, 0, 0);
    /* a matrix that moves 1000 along x */
    f.mtx(0x100, [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [1000, 0, 0, 1],
    ]);
    /* the grid cell's list: the triangle, then again under the matrix, then after the pop */
    f.list(0x200, [vtx(3, 0, 0x000), tri1(0, 1, 2), mtxLoad(0x100, true), vtx(3, 0, 0x000), tri1(0, 1, 2), pop(), call(0x280), end()]);
    f.list(0x280, [vtx(3, 4, 0x000), tri1(4, 5, 6), end()]);
    /* the piece: the triangle at ten times the size, as pieces are stored */
    f.halves(0x040, 0, 0, 0, 0, 0, 0, 0, 0);
    f.halves(0x050, 0, 0, 1000, 0, 0, 0, 0, 0);
    f.halves(0x060, 1000, 0, 1000, 0, 0, 0, 0, 0);
    f.list(0x300, [vtx(3, 0, 0x040), tri1(0, 1, 2), end()]);
    return f;
}

const V = OVERLAY_VRAM;
/* map 0's overlay: the culling grid (2 x 1 x 1 cells, one empty), the piece table, two spawn lists */
function overlay(): Writer {
    const o = new Writer(0x400);
    o.words(0x000, 0x06000200, 0, 0, 0, 0, 0);
    o.words(0x020, 2, V + 0x000);
    o.halves(0x028, 2, 1, 1, 0);
    o.floats(0x030, -500, 0, 500, 500, 2500, 500);
    /* piece table: entry 0 unused, entry 1 the piece */
    o.words(0x060, 0x06000300, 0, 0, 0x06000300, 0, 0);
    /* list one: a piece actor 0x1B6, yaw a quarter turn, piece 1 at (50, 10, -20), then an enemy */
    const entry = (at: number, x: number, y: number, z: number, actor: number, vars: number[]) => {
        o.halves(at, 0, 0);
        o.floats(at + 4, x, y, z);
        o.halves(at + 16, actor, ...vars);
    };
    entry(0x100, 50, 10, -20, 0x1b6, [0, 0, 0x4000, 0x0c01]);
    entry(0x120, 5, 0, 5, 0x2018, [0, 7, 5, 6]);
    o.halves(0x140, -0x8000);
    o.halves(0x150, 0xffff);
    /* list two: empty */
    o.halves(0x180, -0x8000);
    return o;
}

function syntheticRom(): Uint8Array {
    const rom = new Writer(ROM_BYTES);
    rom.words(0, 0x80371240);
    'ND4E'.split('').forEach((c, i) => rom.view.setUint8(0x3b + i, c.charCodeAt(0)));
    'Nisitenma-Ichigo'.split('').forEach((c, i) => rom.view.setUint8(NI_TABLE + i, c.charCodeAt(0)));
    const room = roomFile();
    const ovl = overlay();
    /* map 0's room file is NI file 2, uncompressed */
    rom.words(NI_TABLE + 0x10 + 2 * 8, ROOM_FILE_AT, ROOM_FILE_AT + room.bytes.length);
    rom.bytes.set(room.bytes, ROOM_FILE_AT);
    rom.bytes.set(ovl.bytes, OVERLAY_AT);
    rom.words(OVERLAYS, OVERLAY_AT, OVERLAY_AT + ovl.bytes.length);
    rom.words(OVERLAY_VRAMS, V, V + ovl.bytes.length);
    rom.words(MAP_DATA, V + 0x060, V + 0x100, V + 0x180, 0);
    return rom.bytes;
}

const romFile = (bytes: Uint8Array, name = 'cvlod.z64') => ({ name, size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

const FLOOR: Triangle = [
    [0, 0, 0],
    [0, 0, 100],
    [100, 0, 100],
];

describe('a Legacy of Darkness display list', () => {
    it('draws its triangles, a loaded matrix until the pop, and the lists it calls', () => {
        const file = roomFile().bytes;
        const moved = FLOOR.map(([x, y, z]) => [x + 1000, y, z]);
        expect(listTriangles(file, 0x06000200)).toEqual([FLOOR, moved, FLOOR]);
    });

    it('refuses a list outside segment 6, and a triangle on an empty slot', () => {
        const file = roomFile().bytes;
        expect(() => listTriangles(file, 0x05000200)).toThrow(/segment 5/);
        const bad = new Writer(0x40);
        bad.list(0, [tri1(0, 1, 2), end()]);
        expect(() => listTriangles(bad.bytes, 0x06000000)).toThrow(/before any G_VTX/);
    });
});

describe('a Legacy of Darkness room from a ROM', () => {
    const rom = readRom(romFile(syntheticRom()));

    it("reads the grid's lists, skipping empty cells, and the spawn entries up to the end marker", () => {
        expect(gridLists(readMapOverlay(rom, 0))).toEqual([0x06000200]);
        expect(readSpawns(rom, 0).map(e => [e.actor, e.position])).toEqual([
            [0x1b6, [50, 10, -20]],
            [0x2018, [5, 0, 5]],
        ]);
    });

    it('places a piece at a tenth scale, turned by its yaw, at its position', () => {
        const [piece] = readSpawns(rom, 0);
        if (!piece) throw new Error('no piece');
        expect(pieceMatrix(piece).map(row => row.map(v => Math.round(v * 1000) / 1000))).toEqual([
            [0, 0, -0.1, 0],
            [0, 0.1, 0, 0],
            [0.1, 0, 0, 0],
            [50, 10, -20, 1],
        ]);
        const triangles = readRoomTriangles(rom, 0).map(t => t.map(v => v.map(n => Math.round(n * 1000) / 1000)));
        /* the grid's three, then the piece: (0,0,0) (0,0,1000) (1000,0,1000) at a tenth, turned a quarter and moved */
        expect(triangles.slice(3)).toEqual([
            [
                [50, 10, -20],
                [150, 10, -20],
                [150, 10, -120],
            ],
        ]);
        expect(listTriangles(roomFile().bytes, 0x06000300, IDENTITY)[0]?.[2]).toEqual([1000, 0, 1000]);
    });

    it('refuses a map past the last, and an overlay whose two ranges disagree', () => {
        expect(() => readMapOverlay(rom, MAP_COUNT)).toThrow(/no map 47/);
        const bytes = syntheticRom();
        new DataView(bytes.buffer).setUint32(OVERLAY_VRAMS + 4, V + 0x10);
        expect(() => readMapOverlay(readRom(romFile(bytes)), 0)).toThrow(/not one overlay/);
    });
});

describe('a Legacy of Darkness stage drawing', () => {
    it('keeps the triangles that face up, as the game winds its floors', () => {
        const reversed: Triangle = [FLOOR[0], FLOOR[2], FLOOR[1]];
        const wall: Triangle = [
            [0, 0, 0],
            [100, 0, 0],
            [100, 100, 0],
        ];
        expect(normalY(FLOOR)).toBeCloseTo(1);
        expect(floorsOf([FLOOR, reversed, wall])).toEqual([FLOOR]);
        expect([bandOf(0, 0, 800), bandOf(100, 0, 800), bandOf(800, 0, 800), bandOf(5, 5, 5)]).toEqual([0, 1, 7, 0]);
    });

    it('gives a layer to each map, chosen by the room id, with the heading the game uses', () => {
        const { drawings, location } = stageToLocation(
            [
                { map: 1, triangles: [FLOOR] },
                { map: 2, triangles: [FLOOR.map(([x, y, z]) => [x * 3, y, z]) as unknown as Triangle] },
            ],
            { id: 'castle-wall', name: 'Castle Wall' },
        );
        expect(drawings.map(d => d.id)).toEqual(['castle-wall-map-01', 'castle-wall-map-02']);
        const layers = location.map?.layers ?? [];
        expect(layers.map(l => [l.id, l.rooms, l.svg, l.name])).toEqual([
            ['castle-wall-map-01', [1], 'maps/castle-wall-map-01.svg', 'Castle Wall (map 0x01)'],
            ['castle-wall-map-02', [2], 'maps/castle-wall-map-02.svg', 'Castle Wall (map 0x02)'],
        ]);
        /* each map fills the square: its widest side spans it less the padding, centred */
        const [a1] = layers.map(l => l.affine);
        const corners = FLOOR.map(([x, , z]) => project(a1 ?? [0, 0, 0, 0, 0, 0], x, z));
        expect(corners.map(([u, v]) => [Math.round(u), Math.round(v)])).toEqual([
            [24, 24],
            [24, 976],
            [976, 976],
        ]);
        /* he faces (cos θ, −sin θ) in x and z: at θ = 0 the arrow points right (90° clockwise from up) */
        expect([HEADING_SIGN, HEADING_OFFSET_DEG]).toEqual([-1, 90]);
        expect(location.map?.viewBox).toEqual([VIEW, VIEW]);
    });

    it('refuses a map with no floor', () => {
        const wall: Triangle = [
            [0, 0, 0],
            [100, 0, 0],
            [100, 100, 0],
        ];
        expect(() => stageToLocation([{ map: 3, triangles: [wall] }], { id: 'villa', name: 'Villa' })).toThrow(/map 0x03 draws no floor/);
    });
});

describe("Legacy of Darkness's asset extractor", () => {
    it('lists one map a named place, none for the story scenes, and builds a stage, schema-valid', () => {
        const extractor = cvlodExtractor();
        const listed = extractor.listAssets([romFile(syntheticRom())], 'files').assets;
        expect(listed.map(a => a.id)).toEqual([...stagesWithMaps().keys()]);
        expect(listed.map(a => a.id)).not.toContain('scene');
        expect(listed.map(a => a.id)).not.toContain('castle-keep-final-battle');
        expect(stagesWithMaps().get('castle-wall')).toEqual([1, 2]);
        expect(listed[0]).toEqual({ id: 'forest-of-silence', label: 'Forest of Silence map' });
        const outputs = extractor.buildAsset('forest-of-silence', [romFile(syntheticRom())]);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', layerId('forest-of-silence', 0)],
            ['location', 'forest-of-silence'],
        ]);
        for (const output of outputs) expect(AssetOutputSchema.safeParse(output).success).toBe(true);
        expect(() => extractor.buildAsset('scene', [romFile(syntheticRom())])).toThrow(/no stage map scene/);
    });

    it("lists nothing from another region's ROM, and says which", () => {
        const europe = syntheticRom().slice(0, 0x40);
        europe[0x3e] = 'P'.charCodeAt(0);
        expect(cvlodExtractor().listAssets([romFile(europe, 'cv-eu.z64')], 'files')).toEqual({
            assets: [],
            notes: ['cv-eu.z64 is Castlevania: Legacy of Darkness ND4P.0; maps are built from the US ROM (ND4E.0) only.'],
        });
        expect(cvlodExtractor().listAssets([], 'files').notes).toEqual(['No Castlevania: Legacy of Darkness ROM found: choose your US dump (.z64, .v64 or .n64).']);
    });
});

/* ---- against the player's own ROM and the TAS replay's snapshots, when given ---- */

function rdramMemory(bytes: Uint8Array): GameMemory {
    const at = (guest: number) => guest & 0x1fffffff;
    return {
        buildId: 'ND4E.0',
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

/* the height of a triangle's plane over x, z, or null when x, z is outside it */
function heightOver([a, b, c]: Triangle, x: number, z: number): number | null {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (d === 0) return null;
    const l1 = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const l2 = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    const l3 = 1 - l1 - l2;
    const EDGE = -1e-4;
    if (l1 < EDGE || l2 < EDGE || l3 < EDGE) return null;
    return l1 * a[1] + l2 * b[1] + l3 * c[1];
}

/*
 * CVLOD_ROM=<the US .z64>, CVLOD_SNAPSHOTS=<the `gameslate drive tas` snapshot folder of TASVideos
 * 10360S>. Nothing from either is committed. Every stage builds; in every snapshot in play the
 * map's overlay in RAM is the ROM's, the reader's room has a layer and the point is on it, and
 * it lies over a drawn floor of that room bar the frames below, each with what holds him there.
 */
const ROM_PATH = process.env.CVLOD_ROM;
const SNAPSHOTS = process.env.CVLOD_SNAPSHOTS;
/* the overlay's code, compared with RAM (its data changes as the game runs) */
const OVERLAY_CODE_BYTES = 0x100;
/* world units a standing player may be above the floor's plane (a float position on s16 vertices, turned pieces) */
const STANDING_SLACK = 1;
/*
 * Frames where no floor the map draws lies under him, and why (RAM, 2026-12-07: the node drawing
 * what he stands on). "Moving": on something an actor draws and moves (the boat, lifts, the
 * towers' platforms), not a fixed piece. "Nothing built": no node the game had built that frame
 * drew under him either. Sorted by frame.
 */
const NOT_OVER_A_FLOOR: ReadonlyArray<readonly [string, string]> = [
    ['006000', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['006410', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['006505', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['006565', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['006745', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['006805', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['006865', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['006925', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['006985', 'moving (Foggy Lake: the boat, actor 0x225)'],
    ['039000', 'nothing built'],
    ['084000', 'moving (Tower of Execution: actor 0x1CA)'],
    ['085061', 'moving (Tower of Execution: a node no spawn entry places)'],
    ['086154', 'moving (Tower of Execution: actor 0x1CA)'],
    ['087329', 'moving (Tower of Execution: actor 0x1CA)'],
    ['088048', 'moving (Tower of Execution: actor 0x1CA)'],
    ['092452', 'moving (Tower of Sorcery: actor 0x238)'],
    ['093000', 'moving (Tower of Sorcery: actor 0x238)'],
    ['096000', 'nothing built'],
    ['102000', "origin (a room's first frame, his model still at 0, 0, 0)"],
    ['107145', 'moving (Clock Tower: a lift)'],
    ['107205', 'moving (Clock Tower: a lift)'],
];

describe.runIf(ROM_PATH)('a Legacy of Darkness US ROM', () => {
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
    });

    it('builds every stage, schema-valid, each map with floors', () => {
        const extractor = cvlodExtractor();
        const listed = extractor.listAssets([romFile(bytes)], 'files').assets;
        expect(listed.map(a => a.id)).toEqual([...stagesWithMaps().keys()]);
        for (const { id } of listed) for (const output of extractor.buildAsset(id, [romFile(bytes)])) expect(AssetOutputSchema.safeParse(output).success, id).toBe(true);
    });

    it.runIf(SNAPSHOTS)('puts every play snapshot on its room, over a drawn floor bar the frames named', () => {
        const rom = readRom(romFile(bytes));
        const floors = new Map<number, Triangle[]>();
        const floorsOfMap = (map: number) => {
            const known = floors.get(map);
            if (known) return known;
            const made = floorsOf(readRoomTriangles(rom, map));
            floors.set(map, made);
            return made;
        };
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')));
        const standing: string[] = [];
        const over: string[] = [];
        const notOver: string[] = [];
        const undrawn: string[] = [];
        const changingRoom: string[] = [];
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = cvlodSource.createSession(rdramMemory(ram))?.poll();
            const p = state?.position;
            if (state?.phase !== 'in_stage') continue;
            if (!p) {
                changingRoom.push(frame);
                continue;
            }
            const map = p.roomId;
            if (map === undefined) throw new Error(`${frame}: a position with no room`);
            if (MAPS_WITHOUT_FLOORS.has(map)) {
                undrawn.push(frame);
                continue;
            }
            expect(ram.subarray(OVERLAY_VRAM & 0x7fffff, (OVERLAY_VRAM & 0x7fffff) + OVERLAY_CODE_BYTES), `${frame}: map ${map}'s overlay`).toEqual(readMapOverlay(rom, map).subarray(0, OVERLAY_CODE_BYTES));
            const location = cvlodExtractor()
                .buildAsset(state.locationId, [romFile(bytes)])
                .find(o => o.kind === 'location');
            const layer = location?.kind === 'location' ? location.location.map?.layers.find(l => l.rooms.includes(map)) : undefined;
            if (!layer) throw new Error(`${frame}: no layer for map ${map} at ${state.locationId}`);
            const [u, v] = project(layer.affine, p.x, p.z);
            expect(u >= 0 && u <= VIEW && v >= 0 && v <= VIEW, `${frame}: on the drawing`).toBe(true);
            const heights = floorsOfMap(map)
                .map(t => heightOver(t, p.x, p.z))
                .filter((h): h is number => h !== null);
            if (heights.length === 0) notOver.push(frame);
            else if (heights.some(h => p.y - h >= -STANDING_SLACK && p.y - h <= STANDING_SLACK)) standing.push(frame);
            else over.push(frame);
        }
        expect(notOver.sort()).toEqual(NOT_OVER_A_FLOOR.map(([frame]) => frame));
        /* the final battle's arena (MAPS_WITHOUT_FLOORS) */
        expect(undrawn).toEqual(['118025', '120000', '123000', '126000']);
                expect(standing.length + over.length + notOver.length + undrawn.length).toBe(168);
        /* in a stage with no position: a room change, the next map's id set while the old room is drawn (source.ts) */
        expect(changingRoom).toHaveLength(43);
        expect(standing).toHaveLength(82);
    });
});

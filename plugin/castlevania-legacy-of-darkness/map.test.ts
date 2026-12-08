import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { AssetOutputSchema } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { cvlodExtractor, MAPS_WITHOUT_FLOORS, stagesWithMaps } from './assets.js';
import { readDropRow } from './drops.js';
import { IDENTITY, listTriangles, transform, type Triangle } from './dlist.js';
import { bandOf, floorsOf, HEADING_OFFSET_DEG, HEADING_SIGN, layerId, normalY, project, stageToLocation, VIEW } from './map.js';
import { rdramMemory } from '../rdram-memory.js';
import { FIXED_PIECE_ACTORS, gridLists, MAP_COUNT, TABLE_ACTORS, OVERLAY_VRAM, PIECE_ACTORS, pieceIndex, pieceMatrix, readMapOverlay, readRoomTriangles, readSpawns, type SpawnEntry } from './rooms.js';
import { cvlodSource } from './source.js';
import { readRom } from '../rom.js';
import type { Vec3 } from '../topdown.js';

/* ---- a made-up ROM, laid out at the US ROM's table addresses (rooms.ts); every value in it is invented ---- */

const ROM_BYTES = 0x130000;
const NI_TABLE = 0xb1b88;
const OVERLAYS = 0xb39e8;
const OVERLAY_VRAMS = 0xb3858;
const MAP_DATA = 0x10d150;
const MAP_DATA_BYTES = 16;
const OVERLAY_AT = 0x110000;
const ROOM_FILE_AT = 0x120000;
const MAP_DROP_ROWS = 0x11222c;
const MAP_ZONE_ROWS = 0x110d38;
/* a second map's overlay, after MAP_DROP_ROWS */
const TABLE_OVERLAY_AT = 0x113000;

/* F3DEX2 commands */
const vtx = (count: number, first: number, offset: number) => [0x01000000 | (count << 12) | ((first + count) * 2), 0x06000000 | offset];
const slots = (a: number, b: number, c: number) => ((a * 2) << 16) | ((b * 2) << 8) | (c * 2);
const tri1 = (a: number, b: number, c: number) => [0x05000000 | slots(a, b, c), 0];
const tri2 = (a: number, b: number, c: number, d: number, e: number, f: number) => [0x06000000 | slots(a, b, c), slots(d, e, f)];
const call = (offset: number) => [0xde000000, 0x06000000 | offset];
const jump = (offset: number) => [0xde010000, 0x06000000 | offset];
/* G_MTX's parameter byte is its flags xor G_MTX_PUSH: a pushed load is 2, a plain load 3 */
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
        hs.forEach((h, i) => this.view.setUint16(at + 2 * i, h & 0xffff));
    }
    floats(at: number, ...fs: number[]): void {
        fs.forEach((f, i) => this.view.setFloat32(at + 4 * i, f));
    }
    list(at: number, commands: number[][]): void {
        this.words(at, ...commands.flat());
    }
    vertices(at: number, vs: readonly Vec3[]): void {
        vs.forEach((v, i) => this.halves(at + 16 * i, ...v));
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

const FLOOR: Triangle = [
    [0, 0, 0],
    [0, 0, 100],
    [100, 0, 100],
];
const RAISED: Triangle = [
    [0, 50, 0],
    [0, 50, 100],
    [100, 50, 100],
];
const TRANSLATE_X: number[][] = [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [1000, 0, 0, 1],
];
/* half size (a fractional entry), moved 2000 along z */
const HALF_AT_Z: number[][] = [
    [0.5, 0, 0, 0],
    [0, 0.5, 0, 0],
    [0, 0, 0.5, 0],
    [0, 0, 2000, 1],
];

/*
 * The room file: the grid cell's list draws the floor; under a pushed matrix; under a plain load
 * of a fractional one, with G_TRI2 (the second triangle in w1); pops back; calls a list; jumps
 * to another, and so never draws the triangle after the jump. 0x300 is a piece's list.
 */
function roomFile(): Writer {
    const f = new Writer(0x400);
    f.vertices(0x000, FLOOR);
    f.vertices(0x040, [
        [0, 0, 0],
        [0, 0, 1000],
        [1000, 0, 1000],
    ]);
    f.vertices(0x0a0, RAISED);
    f.mtx(0x100, TRANSLATE_X);
    f.mtx(0x140, HALF_AT_Z);
    f.list(0x200, [vtx(3, 0, 0x000), tri1(0, 1, 2), mtxLoad(0x100, true), vtx(3, 0, 0x000), tri1(0, 1, 2), mtxLoad(0x140, false), vtx(3, 0, 0x000), tri2(0, 1, 2, 2, 1, 0), pop(), call(0x280), jump(0x2c0), tri1(0, 1, 2), end()]);
    f.list(0x280, [vtx(3, 4, 0x000), tri1(4, 5, 6), end()]);
    f.list(0x2c0, [vtx(3, 8, 0x0a0), tri1(8, 9, 10), end()]);
    f.list(0x300, [vtx(3, 0, 0x040), tri1(0, 1, 2), end()]);
    return f;
}

const GRID_LIST: Triangle[] = [
    FLOOR,
    [
        [1000, 0, 0],
        [1000, 0, 100],
        [1100, 0, 100],
    ],
    [
        [0, 0, 2000],
        [0, 0, 2050],
        [50, 0, 2050],
    ],
    [
        [50, 0, 2050],
        [0, 0, 2050],
        [0, 0, 2000],
    ],
    FLOOR,
    RAISED,
];

const V = OVERLAY_VRAM;
const GRID_HEADER = 0x020;
const ROOM_LISTS = 0x05c;
const PIECES = 0x060;
const LIST_ONE = 0x100;
const DROP_ROWS = 0x3b4;
const DROP_ROW_BYTES = 12;
const ZONE_ROWS = 0x300;
/* the drop row the breakable names: Clocktower Key D's kind, an invented flag */
const KEY_D_KIND = 0x29;
const KEY_D_FLAG = 0x28c;

function spawn(o: Writer, at: number, flags: number, position: Vec3, actor: number, vars: number[]): void {
    o.halves(at, flags, 0);
    o.floats(at + 4, ...position);
    o.halves(at + 16, actor, ...vars);
}

/* map 0's overlay: the culling grid (2 x 1 x 1 cells, one empty), the piece table, two spawn lists and one room's */
function overlay(): Writer {
    const o = new Writer(0x400);
    o.words(0x000, 0x06000200, 0, 0, 0, 0, 0);
    o.words(GRID_HEADER, 2, V + 0x000);
    o.halves(GRID_HEADER + 8, 2, 1, 1, 0);
    o.floats(GRID_HEADER + 16, -500, 0, 500, 500, 2500, 500);
    /* the room lists' table: one list, then the piece table */
    o.words(ROOM_LISTS, V + 0x1a0);
    /* piece table: entry 0 unused, entry 1 the piece, entry 12 the one actor 0x225 draws */
    o.words(PIECES, 0x06000300, 0, 0, 0x06000300, 0, 0);
    o.words(PIECES + 12 * 12, 0x06000300, 0, 0);
    /* list one: a piece actor 0x1B6, yaw a quarter turn, piece 1 at (50, 10, -20), an enemy, then actor 0x225 (its fourth variable not a piece) */
    spawn(o, LIST_ONE, 0, [50, 10, -20], 0x1b6, [0, 0, 0x4000, 0x0c01]);
    spawn(o, LIST_ONE + 0x20, 0, [5, 0, 5], 0x2018, [0, 7, 5, 6]);
    spawn(o, LIST_ONE + 0x40, 0, [-100, 5, 30], 0x225, [0, 0, 0, 3]);
    spawn(o, LIST_ONE + 0x60, 0x8000, [0, 0, 0], 0xffff, []);
    /* list two: empty */
    o.halves(0x180, 0x8000);
    /* the room's list: an item (Art Tower Key 2's kind), gone once flag 0x287 is set, Cornell's only; a breakable naming drop row 1 */
    spawn(o, 0x1a0, 0x2080, [1, 2, 3], 0x0027, [0x287, 0x287, 0, 0x2b]);
    spawn(o, 0x1c0, 0, [7, 8, 9], 0x1d9, [0, 0, 0, 1]);
    /* and a loading zone naming zone row 0 */
    spawn(o, 0x1e0, 0, [10, 0, 40], 0x1af, [0, 0, 0, 0]);
    o.halves(0x200, 0x8000);
    /* zone row 0: to the Villa (map 3), its box from (10, 0, 40) to (30, 10, 60) */
    o.halves(ZONE_ROWS, 0, 0x0300);
    o.halves(ZONE_ROWS + 8, 30, 10, 60, 10, 0, 40);
    /* drop rows: 0 drops nothing, 1 the key; then data no row is shaped as (its last half set) */
    o.halves(DROP_ROWS, 0, 0);
    o.words(DROP_ROWS + 4, 0);
    o.halves(DROP_ROWS + 8, 0x4001, 0);
    o.halves(DROP_ROWS + DROP_ROW_BYTES, 0, KEY_D_KIND);
    o.words(DROP_ROWS + DROP_ROW_BYTES + 4, KEY_D_FLAG);
    o.halves(DROP_ROWS + DROP_ROW_BYTES + 8, 0x4001, 0);
    o.halves(DROP_ROWS + 2 * DROP_ROW_BYTES + 10, 1);
    return o;
}

/* map 0's room file is NI file 2, compressed: a 4-byte header, then a zlib stream */
function syntheticRom(): Uint8Array {
    const rom = new Writer(ROM_BYTES);
    rom.words(0, 0x80371240);
    'ND4E'.split('').forEach((c, i) => rom.view.setUint8(0x3b + i, c.charCodeAt(0)));
    'Nisitenma-Ichigo'.split('').forEach((c, i) => rom.view.setUint8(NI_TABLE + i, c.charCodeAt(0)));
    const packed = new Uint8Array(zlib.deflateSync(roomFile().bytes));
    rom.words(NI_TABLE + 0x10 + 2 * 8, 0x80000000 | ROOM_FILE_AT, ROOM_FILE_AT + 4 + packed.length);
    rom.words(ROOM_FILE_AT, 0x80000000 | packed.length);
    rom.bytes.set(packed, ROOM_FILE_AT + 4);
    const ovl = overlay();
    rom.bytes.set(ovl.bytes, OVERLAY_AT);
    rom.words(OVERLAYS, OVERLAY_AT, OVERLAY_AT + ovl.bytes.length);
    rom.words(OVERLAY_VRAMS, V, V + ovl.bytes.length);
    rom.words(MAP_DATA, V + PIECES, V + LIST_ONE, V + 0x180, V + ROOM_LISTS);
    rom.words(MAP_DROP_ROWS, V + DROP_ROWS);
    rom.words(MAP_ZONE_ROWS, V + ZONE_ROWS);
    return rom.bytes;
}

/* the room file's lists a table actor's entry can name: the one it should draw, and any other */
const DRAWN_LIST = 0x06000300;
const OTHER_LIST = 0x06000280;
const TABLE_ENTRY_AT = 0x100;

/*
 * The synthetic ROM with the table actor's map added: an empty grid, the actor's one entry, and its
 * table at the address it has in the US ROM, every list word OTHER_LIST but the one the entry's
 * fourth variable and the table's list offset name.
 */
function withTableMap(actor: number, entry: { flags: number; variables: number[] }): Uint8Array {
    const t = TABLE_ACTORS.get(actor);
    if (!t) throw new Error(`no table for actor ${actor}`);
    const bytes = syntheticRom();
    const view = new DataView(bytes.buffer);
    const o = new Writer(t.table - V + t.entries * t.entryBytes + 0x40);
    o.words(GRID_HEADER, 1, V + 0x000);
    o.halves(GRID_HEADER + 8, 1, 1, 1, 0);
    spawn(o, TABLE_ENTRY_AT, entry.flags, [50, 10, -20], actor, entry.variables);
    o.halves(TABLE_ENTRY_AT + 0x20, 0x8000);
    for (let at = t.table - V; at < t.table - V + t.entries * t.entryBytes; at += 4) o.words(at, OTHER_LIST);
    const index = entry.variables[3] ?? 0;
    if (index < t.entries) o.words(t.table - V + index * t.entryBytes + t.listAt, DRAWN_LIST);
    bytes.set(o.bytes, TABLE_OVERLAY_AT);
    const file = NI_TABLE + 0x10 + (t.map + 2) * 8;
    view.setUint32(file, view.getUint32(NI_TABLE + 0x10 + 2 * 8));
    view.setUint32(file + 4, view.getUint32(NI_TABLE + 0x10 + 2 * 8 + 4));
    view.setUint32(OVERLAYS + t.map * 8, TABLE_OVERLAY_AT);
    view.setUint32(OVERLAYS + t.map * 8 + 4, TABLE_OVERLAY_AT + o.bytes.length);
    view.setUint32(OVERLAY_VRAMS + t.map * 8, V);
    view.setUint32(OVERLAY_VRAMS + t.map * 8 + 4, V + o.bytes.length);
    [V + PIECES, V + TABLE_ENTRY_AT, V + TABLE_ENTRY_AT + 0x20, 0].forEach((w, i) => view.setUint32(MAP_DATA + t.map * MAP_DATA_BYTES + 4 * i, w));
    return bytes;
}

const romFile = (bytes: Uint8Array, name = 'cvlod.z64') => ({ name, size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });
const round = (t: readonly Vec3[]) => t.map(v => v.map(n => Math.round(n * 1000) / 1000 + 0));

describe('a Legacy of Darkness display list', () => {
    it("draws its triangles under a pushed and a loaded matrix until the pop, both of G_TRI2's, the list it calls and the one it jumps to, and nothing after the jump", () => {
        expect(listTriangles(roomFile().bytes, 0x06000200).map(round)).toEqual(GRID_LIST);
    });

    /* a file with the floor's vertices at 0 and a matrix at 0x40; each row's list sits at 0x100 */
    const REFUSALS: Array<{ what: string; commands: number[][]; error: RegExp; at?: number; pointer?: number; placed?: boolean }> = [
        { what: 'a pop of an empty stack', commands: [pop(), end()], error: /G_POPMTX pops an empty stack/ },
        { what: 'a pop of part of a matrix', commands: [[0xd8380002, 0x20], end()], error: /pops 32 bytes, not whole matrices/ },
        { what: 'a projection G_MTX', commands: [[0xda380007, 0x06000040], end()], error: /loads a projection/ },
        { what: 'a multiplying G_MTX', commands: [[0xda380001, 0x06000040], end()], error: /G_MTX multiplies/ },
        { what: "a G_MTX in a placed piece's list", commands: [mtxLoad(0x40, true), end()], error: /G_MTX in a placed piece's list/, placed: true },
        { what: 'lists nesting past the limit', commands: [call(0x100)], error: /nest past 16/ },
        { what: 'a list running off the file', commands: [[0xd7000000, 0]], error: /runs off the room file/, at: 0x1f8 },
        { what: 'a G_VTX past the 32 slots', commands: [vtx(3, 30, 0), end()], error: /slots 30 to 33, outside F3DEX2's 32/ },
        { what: 'a triangle on an empty slot', commands: [tri1(0, 1, 2), end()], error: /slot 0 before any G_VTX/ },
        { what: 'a G_QUAD', commands: [[0x07000204, 0x00000406], end()], error: /opcode 0x7 at 0x100 isn't one the maps' lists use/ },
        { what: 'a G_MOVEWORD', commands: [[0xdb060018, 0x06000000], end()], error: /opcode 0xdb at 0x100/ },
        { what: 'a G_DL neither a call nor a jump', commands: [[0xde020000, 0x06000100], end()], error: /G_DL at 0x100 has parameter 2/ },
        { what: 'a list in another segment', commands: [end()], error: /points at segment 5/, pointer: 0x05000100 },
    ];
    it.each(REFUSALS)('refuses $what', ({ commands, error, at = 0x100, pointer, placed }) => {
        const f = new Writer(0x200);
        f.vertices(0, FLOOR);
        f.mtx(0x40, IDENTITY);
        f.list(at, commands);
        expect(() => listTriangles(f.bytes, pointer ?? 0x06000000 | at, placed ? IDENTITY : undefined)).toThrow(error);
    });
});

describe('a Legacy of Darkness room from a ROM', () => {
    const rom = readRom(romFile(syntheticRom()));

    it("reads the grid's lists, skipping empty cells, and each spawn list up to its end marker, the room's lists included", () => {
        expect(gridLists(readMapOverlay(rom, 0))).toEqual([0x06000200]);
        expect(readSpawns(rom, 0).map(e => [e.flags, e.actor, e.position, e.address])).toEqual([
            [0, 0x1b6, [50, 10, -20], V + LIST_ONE],
            [0, 0x2018, [5, 0, 5], V + LIST_ONE + 0x20],
            [0, 0x225, [-100, 5, 30], V + LIST_ONE + 0x40],
            [0x2080, 0x0027, [1, 2, 3], V + 0x1a0],
            [0, 0x1d9, [7, 8, 9], V + 0x1c0],
            [0, 0x1af, [10, 0, 40], V + 0x1e0],
        ]);
    });

    it("unpacks the compressed room file and draws the grid's lists, then each piece at a tenth, turned by its yaw, at its position, and actor 0x225's entry 12", () => {
        /* the piece: (0,0,0) (0,0,1000) (1000,0,1000) at a tenth, turned a quarter and moved; 0x225's the same, unturned */
        expect(readRoomTriangles(rom, 0).map(round)).toEqual([
            ...GRID_LIST,
            [
                [50, 10, -20],
                [150, 10, -20],
                [150, 10, -120],
            ],
            [
                [-100, 5, 30],
                [-100, 5, 130],
                [0, 5, 130],
            ],
        ]);
    });

    const ROM_REFUSALS: Array<{ what: string; corrupt: (rom: DataView) => void; error: RegExp }> = [
        { what: 'a ROM without the NI table', corrupt: r => r.setUint8(NI_TABLE, 0), error: /no Nisitenma-Ichigo table/ },
        { what: 'an overlay with no culling grid', corrupt: r => r.setUint32(OVERLAY_AT + GRID_HEADER, 0), error: /the overlay has 0 culling grids/ },
        {
            what: 'an overlay with two culling grids',
            corrupt: r => new Uint8Array(r.buffer).copyWithin(OVERLAY_AT + 0x300, OVERLAY_AT + GRID_HEADER, OVERLAY_AT + GRID_HEADER + 40),
            error: /the overlay has 2 culling grids/,
        },
        { what: "room lists that don't end at the piece table", corrupt: r => r.setUint32(MAP_DATA + 12, V + ROOM_LISTS + 2), error: /room lists \(0x802e3bce\) don't end at its piece table/ },
        { what: 'overlay ranges that disagree', corrupt: r => r.setUint32(OVERLAY_VRAMS + 4, V + 0x10), error: /not one overlay/ },
        { what: 'a piece entry with flags', corrupt: r => r.setUint16(OVERLAY_AT + LIST_ONE, 1), error: /piece actor 0x1b6 at 50, 10, -20 has flags 0x1/ },
        { what: "an actor's own table on another map", corrupt: r => r.setUint16(OVERLAY_AT + LIST_ONE + 0x20 + 16, 0x238), error: /actor 0x238 on map 0x0 names entry 6 of a table map 0x1d holds 11 of/ },
    ];
    it.each(ROM_REFUSALS)('refuses $what', ({ corrupt, error }) => {
        const bytes = syntheticRom();
        corrupt(new DataView(bytes.buffer));
        expect(() => readRoomTriangles(readRom(romFile(bytes)), 0)).toThrow(error);
    });

    it('refuses a map past the last', () => {
        expect(() => readMapOverlay(rom, MAP_COUNT)).toThrow(/no map 47/);
    });
});

describe("a piece actor's matrix", () => {
    /* pitch and yaw a quarter turn each, at (100, 200, 300); a vertex is in tenths of a unit */
    const entry = (actor: number): SpawnEntry => ({ flags: 0, actor, position: [100, 200, 300], variables: [0, 0x4000, 0x4000, 1, 0, 0, 0], address: 0 });
    /*
     * 0x1B6 and 0x1B7: scaled, pitched (x), then turned (y): +y pitches to +z, then turns to +x.
     * 0x1B3 turns by yaw alone (its second variable is an instance count): +y stays up.
     */
    it.each([
        { actor: 0x1b6, vertex: [10, 0, 0], world: [100, 200, 299] },
        { actor: 0x1b6, vertex: [0, 10, 0], world: [101, 200, 300] },
        { actor: 0x1b6, vertex: [0, 0, 10], world: [100, 199, 300] },
        { actor: 0x1b7, vertex: [0, 10, 0], world: [101, 200, 300] },
        { actor: 0x1b3, vertex: [0, 10, 0], world: [100, 201, 300] },
        { actor: 0x1b3, vertex: [0, 0, 10], world: [101, 200, 300] },
    ])('puts actor $actor vertex $vertex at $world', ({ actor, vertex, world }) => {
        const [x = 0, y = 0, z = 0] = vertex;
        expect(round([transform(pieceMatrix(entry(actor)), [x, y, z])])).toEqual([world]);
    });
});

describe("an actor drawing from its own table, in a ROM", () => {
    /* pitch and yaw a quarter turn each, so a list drawn untransformed, or turned another way, is told apart */
    const variables = (index: number) => [0, 0x4000, 0x4000, index];
    const placed = (actor: number, index: number): SpawnEntry => ({ flags: 0, actor, position: [50, 10, -20], variables: [0, 0x4000, 0x4000, index, 0, 0, 0], address: 0 });
    /* DRAWN_LIST's triangle (roomFile's 0x300) */
    const DRAWN: Triangle = [
        [0, 0, 0],
        [0, 0, 1000],
        [1000, 0, 1000],
    ];

    const tables = [...TABLE_ACTORS].map(([actor, t]) => ({ actor, name: `0x${actor.toString(16)}`, t }));
    it.each(tables)("draws actor $name's list from the entry its fourth variable names, at the table's list offset, through the piece's matrix", ({ actor, t }) => {
        const last = t.entries - 1;
        const rom = readRom(romFile(withTableMap(actor, { flags: 0, variables: variables(last) })));
        expect(readRoomTriangles(rom, t.map).map(round)).toEqual([round(DRAWN.map(v => transform(pieceMatrix(placed(actor, last)), v)))]);
    });

    it.each(tables)('refuses actor $name naming an entry past its table, or with flags', ({ actor, t }) => {
        const past = readRom(romFile(withTableMap(actor, { flags: 0, variables: variables(t.entries) })));
        expect(() => readRoomTriangles(past, t.map)).toThrow(new RegExp(`names entry ${t.entries} of a table map 0x${t.map.toString(16)} holds ${t.entries} of`));
        const flagged = readRom(romFile(withTableMap(actor, { flags: 0x80, variables: variables(0) })));
        expect(() => readRoomTriangles(flagged, t.map)).toThrow(new RegExp(`piece actor 0x${actor.toString(16)} at 50, 10, -20 has flags 0x80`));
    });
});

describe("a breakable's drop row, in a ROM", () => {
    const rowWord = (row: number, offset: number) => OVERLAY_AT + DROP_ROWS + row * DROP_ROW_BYTES + offset;

    it('reads the kind and flag of the row its fourth variable names', () => {
        expect(readDropRow(readRom(romFile(syntheticRom())), 0, 1)).toEqual({ kind: KEY_D_KIND, flag: KEY_D_FLAG });
    });

    const REFUSALS: Array<{ what: string; corrupt: (rom: DataView) => void; row: number; error: RegExp }> = [
        { what: 'a map with no drop rows', corrupt: r => r.setUint32(MAP_DROP_ROWS, 0), row: 1, error: /map 0x0 has a breakable \(row 1\) but no drop rows/ },
        { what: "a row past the map's rows", corrupt: () => undefined, row: 2, error: /map 0x0's drop row 2 \(look 0x0, setting 0x0, then 0x1\) isn't shaped as every US row is/ },
        { what: 'a row with a look the init makes nothing of', corrupt: r => r.setUint16(rowWord(1, 0), 16), row: 1, error: /\(look 0x10, setting 0x4001, then 0x0\) isn't shaped/ },
        { what: 'a row with a setting no US row has', corrupt: r => r.setUint16(rowWord(1, 8), 0x4002), row: 1, error: /\(look 0x0, setting 0x4002, then 0x0\) isn't shaped/ },
        { what: 'a row with its last half set', corrupt: r => r.setUint16(rowWord(1, 10), 1), row: 1, error: /\(look 0x0, setting 0x4001, then 0x1\) isn't shaped/ },
        { what: 'a kind no row drops', corrupt: r => r.setUint16(rowWord(1, 2), 0x7e), row: 1, error: /map 0x0's drop row 1 drops kind 0x7e, which no US row drops/ },
        { what: 'a row outside the overlay', corrupt: r => r.setUint32(MAP_DROP_ROWS, V + 0x3fc), row: 1, error: /drop row 1 is 0x802e3f78, outside the map's overlay/ },
    ];
    it.each(REFUSALS)('refuses $what, and the extractor with it', ({ corrupt, row, error }) => {
        const bytes = syntheticRom();
        corrupt(new DataView(bytes.buffer));
        expect(() => readDropRow(readRom(romFile(bytes)), 0, row)).toThrow(error);
        if (row === 1) expect(() => cvlodExtractor().buildAsset('forest-of-silence', [romFile(bytes)])).toThrow(error);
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

    it('gives a layer to each map, chosen by the room id, fitted centred, with the heading convention', () => {
        const wide: Triangle = [
            [0, 0, 0],
            [0, 0, 100],
            [300, 0, 100],
        ];
        const { drawings, location } = stageToLocation(
            [
                { map: 1, triangles: [FLOOR], pins: [] },
                { map: 2, triangles: [wide], pins: [] },
            ],
            { id: 'castle-wall', name: 'Castle Wall' },
        );
        expect(drawings.map(d => d.id)).toEqual(['castle-wall-map-01', 'castle-wall-map-02']);
        const layers = location.map?.layers ?? [];
        expect(layers.map(l => [l.id, l.rooms, l.svg, l.name, l.headingSign, l.headingOffsetDeg])).toEqual([
            ['castle-wall-map-01', [1], 'maps/castle-wall-map-01.svg', 'Castle Wall (map 0x01)', HEADING_SIGN, HEADING_OFFSET_DEG],
            ['castle-wall-map-02', [2], 'maps/castle-wall-map-02.svg', 'Castle Wall (map 0x02)', HEADING_SIGN, HEADING_OFFSET_DEG],
        ]);
        expect(location.map?.viewBox).toEqual([VIEW, VIEW]);
        /* the wide map: its 300 units of x span the square less the padding, its 100 of z centred */
        const [, second] = layers;
        const scale = (VIEW - 48) / 300;
        const top = (VIEW - 100 * scale) / 2;
        expect(second?.affine.map(n => Math.round(n * 1000) / 1000)).toEqual([scale, 0, 24, 0, scale, top].map(n => Math.round(n * 1000) / 1000));
        /* its first corner landmark is the padding's top-left corner, in world units */
        expect(round([second?.landmarks[0]?.world ?? [NaN, NaN, NaN]])).toEqual([[0, 0, -100]]);
    });

    it('refuses no maps, and a map with no floor', () => {
        const wall: Triangle = [
            [0, 0, 0],
            [100, 0, 0],
            [100, 100, 0],
        ];
        expect(() => stageToLocation([], { id: 'villa', name: 'Villa' })).toThrow(/Villa: no maps/);
        expect(() => stageToLocation([{ map: 3, triangles: [wall], pins: [] }], { id: 'villa', name: 'Villa' })).toThrow(/map 0x03 draws no floor/);
    });
});

describe("Legacy of Darkness's asset extractor", () => {
    it('lists one map a named place, none for the story scenes or the final arena, and builds a stage, schema-valid', () => {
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
        /* the room list's item, the breakable's drop and the zone's way out are pinned on its map's layer: three, so no corner pads them */
        const location = outputs.find(o => o.kind === 'location');
        const landmarks = location?.kind === 'location' ? location.location.map?.layers[0]?.landmarks : undefined;
        expect(landmarks?.map(l => [l.id, l.label, l.kind, l.world])).toEqual([
            ['item-00-3', 'Art Tower Key 2', 'poi', [1, 2, 3]],
            ['drop-00-4', 'Clocktower Key D', 'poi', [7, 8, 9]],
            ['exit-00-5', 'To Villa', 'exit', [20, 0, 50]],
        ]);
        expect(() => extractor.buildAsset('scene', [romFile(syntheticRom())])).toThrow(/no stage map scene/);
    });

    it("lists nothing from another region's ROM, says which, and builds nothing without the US ROM", () => {
        const europe = syntheticRom().slice(0, 0x40);
        europe[0x3e] = 'P'.charCodeAt(0);
        expect(cvlodExtractor().listAssets([romFile(europe, 'cv-eu.z64')], 'files')).toEqual({
            assets: [],
            notes: ['cv-eu.z64 is Castlevania: Legacy of Darkness ND4P.0; maps are built from the US ROM (ND4E.0) only.'],
        });
        expect(cvlodExtractor().listAssets([], 'files').notes).toEqual(['No Castlevania: Legacy of Darkness ROM found: choose your US dump (.z64, .v64 or .n64).']);
        expect(() => cvlodExtractor().buildAsset('forest-of-silence', [romFile(europe, 'cv-eu.z64')])).toThrow(/no Castlevania: Legacy of Darkness \(US\) ROM in the chosen files/);
    });
});

/* ---- against the player's own ROM and the TAS replay's snapshots, when given ---- */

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
 * it stands on or above a drawn floor of that room bar the frames below, each with what holds
 * him there.
 */
const ROM_PATH = process.env.CVLOD_ROM;
const SNAPSHOTS = process.env.CVLOD_SNAPSHOTS;
/* the overlay's code, compared with RAM (its data changes as the game runs) */
const OVERLAY_CODE_BYTES = 0x100;
/* world units a standing player may be off the floor's plane (a float position on s16 vertices, turned pieces) */
const STANDING_SLACK = 1;
/* the pieces' facts across the US ROM's maps (2026-12-07): a new value means a reading to check */
const PIECE_FLAGS_SEEN = [0];
const PIECE_INDEX_MAX = 63;
/* the fourth variable's high byte, not known: its values */
const PIECE_HIGH_BYTES_SEEN = [0x04, 0x08, 0x09, 0x0b, 0x0c, 0x0d, 0x18, 0x19, 0x1c];
/* where each map's overlay code loads an actor's table: 0x238's on map 0x1D, 0x279's on 0x29 */
const TABLE_LOADS = new Map([
    [0x238, 0x802e3dc0],
    [0x279, 0x802e4ff8],
]);
/*
 * Each table actor's second and third variables (pitch and yaw, pieceMatrix) across its entries:
 * the Tower of Sorcery's platforms turn by yaw alone, the Clock Tower's planks by pitch alone
 * (the snapshots' nodes, rooms.ts).
 */
const TABLE_TURNS = new Map([
    [0x238, { pitches: [0], yaws: [0, 0x1555, 0x4000, 0x5555, 0x8000, 0xc000, 0xd555, 0xf1c7] }],
    [0x279, { pitches: [0xce39, 0xfdde], yaws: [0] }],
]);

type Exception = readonly [frame: string, locationId: string, map: number, why: string];
const BOAT = 'moving: Foggy Lake’s boat, a node beside him that no spawn entry places (RAM)';
const EXECUTION = 'moving: a platform (actor 0x1CA)';
const NOTHING_BUILT = 'no node the game built that frame drew under him either (RAM)';
/*
 * Frames where no floor the map draws lies under him, and why (RAM, 2026-12-07: the node drawing
 * what he stands on). Sorted by frame.
 */
const NOT_OVER_A_FLOOR: readonly Exception[] = [
    ['006000', 'foggy-lake', 0x12, BOAT],
    ['039000', 'villa', 0x06, NOTHING_BUILT],
    ['084000', 'tower-of-execution', 0x1e, EXECUTION],
    ['085061', 'tower-of-execution', 0x20, 'moving: a node no spawn entry places'],
    ['086154', 'tower-of-execution', 0x1f, EXECUTION],
    ['087329', 'tower-of-execution', 0x1e, EXECUTION],
    ['088048', 'tower-of-execution', 0x1f, EXECUTION],
    ['096000', 'tower-of-sorcery', 0x1d, NOTHING_BUILT],
    ['102000', 'clock-tower', 0x28, "origin: a room's first frame, his model still at (0, 0, 0)"],
];
/* frames below every drawn floor under him */
const BELOW_THE_FLOORS: readonly Exception[] = [
    ['001064', 'foggy-lake', 0x10, "origin: a room's first frame, his model still at (0, 0, 0)"],
    ['149329', 'castle-keep', 0x15, `the ending: 23 below the floor; ${NOTHING_BUILT}`],
    ['150000', 'castle-keep', 0x15, `the ending: 23 below the floor; ${NOTHING_BUILT}`],
    ['153000', 'castle-keep', 0x15, `the ending: 23 below the floor; ${NOTHING_BUILT}`],
    ['155000', 'castle-keep', 0x15, `the ending: 23 below the floor; ${NOTHING_BUILT}`],
    ['155092', 'castle-keep', 0x15, `the ending: 23 below the floor; ${NOTHING_BUILT}`],
];
const ORIGIN_FRAMES = ['001064', '102000'];
/* walking frames and the next snapshot: the arrow points the way he went (degrees off) */
const WALKS = [
    ['074695', '074755'],
    ['105613', '105673'],
    ['114000', '114096'],
];
const WALK_TOLERANCE_DEG = 10;

interface Placed {
    locationId: string;
    map: number;
    position: Vec3;
    headingDeg: number;
    affine: [number, number, number, number, number, number];
    headingSign: number;
    headingOffsetDeg: number;
}

describe.runIf(ROM_PATH)('a Legacy of Darkness US ROM', () => {
    let bytes = new Uint8Array();
    beforeAll(() => {
        bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
    });

    it('builds every stage, schema-valid; the maps left out draw at most one floor triangle', () => {
        const extractor = cvlodExtractor();
        const listed = extractor.listAssets([romFile(bytes)], 'files').assets;
        expect(listed.map(a => a.id)).toEqual([...stagesWithMaps().keys()]);
        for (const { id } of listed) for (const output of extractor.buildAsset(id, [romFile(bytes)])) expect(AssetOutputSchema.safeParse(output).success, id).toBe(true);
        const rom = readRom(romFile(bytes));
        for (const map of MAPS_WITHOUT_FLOORS) expect(floorsOf(readRoomTriangles(rom, map)).length, `map ${map}`).toBeLessThanOrEqual(1);
    });

    it("pins the piece entries' flags, indices and the unknown high byte across every map", () => {
        const rom = readRom(romFile(bytes));
        const pieces = Array.from({ length: MAP_COUNT }, (_, map) => readSpawns(rom, map)).flat().filter(e => PIECE_ACTORS.has(e.actor));
        expect([...new Set(pieces.map(e => e.flags))].sort((a, b) => a - b)).toEqual(PIECE_FLAGS_SEEN);
        expect(Math.max(...pieces.map(pieceIndex))).toBe(PIECE_INDEX_MAX);
        expect([...new Set(pieces.map(e => e.variables[3] >> 8))].sort((a, b) => a - b)).toEqual(PIECE_HIGH_BYTES_SEEN);
        /* actor 0x225's entry 12 was seen only on Foggy Lake's map 0x12, unturned, flags 0 */
        const fixed = Array.from({ length: MAP_COUNT }, (_, map) => readSpawns(rom, map).filter(e => FIXED_PIECE_ACTORS.has(e.actor)).map(e => [map, e.flags, e.variables[1], e.variables[2]]));
        expect(fixed.flat()).toEqual(Array.from({ length: 5 }, () => [0x12, 0, 0, 0]));
        /* each table actor only on its map, flags 0, within its table; the overlay's code loads the table's address */
        for (const [actor, t] of TABLE_ACTORS) {
            const placed = Array.from({ length: MAP_COUNT }, (_, map) => readSpawns(rom, map).filter(e => e.actor === actor).map(e => [map, e.flags]));
            expect(new Set(placed.flat().map(p => p.join())), `actor ${actor}`).toEqual(new Set([`${t.map},0`]));
            expect(Math.max(...readSpawns(rom, t.map).filter(e => e.actor === actor).map(e => e.variables[3]))).toBe(t.entries - 1);
            const turns = readSpawns(rom, t.map).filter(e => e.actor === actor);
            const sorted = (ns: number[]) => [...new Set(ns)].sort((a, b) => a - b);
            expect({ pitches: sorted(turns.map(e => e.variables[1])), yaws: sorted(turns.map(e => e.variables[2])) }, `actor ${actor}`).toEqual(TABLE_TURNS.get(actor));
        }
        for (const [actor, load] of TABLE_LOADS) {
            const t = TABLE_ACTORS.get(actor);
            if (!t) throw new Error(`no table for actor ${actor}`);
            const overlay = readMapOverlay(rom, t.map);
            const code = new DataView(overlay.buffer, overlay.byteOffset).getUint32(load - OVERLAY_VRAM);
            /* an addiu with the table's low half (its lui before it) */
            expect([code >>> 26, code & 0xffff], `actor ${actor}`).toEqual([0x09, t.table & 0xffff]);
        }
    });

    it.runIf(SNAPSHOTS)('puts every play snapshot on its room, on or over a drawn floor bar the frames named, with the heading he walks', () => {
        const rom = readRom(romFile(bytes));
        const floors = new Map<number, Triangle[]>();
        const floorsOfMap = (map: number) => {
            const known = floors.get(map);
            if (known) return known;
            const made = floorsOf(readRoomTriangles(rom, map));
            floors.set(map, made);
            return made;
        };
        const frames = fs
            .readdirSync(SNAPSHOTS ?? '')
            .filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')))
            .sort();
        const placed = new Map<string, Placed>();
        const standing: string[] = [];
        const above: string[] = [];
        const below: string[] = [];
        const notOver: string[] = [];
        const undrawn: string[] = [];
        const changingRoom: string[] = [];
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const state = cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll();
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
            placed.set(frame, { locationId: state.locationId, map, position: [p.x, p.y, p.z], headingDeg: p.headingDeg ?? NaN, ...layer });
            const [u, v] = project(layer.affine, p.x, p.z);
            expect(u >= 0 && u <= VIEW && v >= 0 && v <= VIEW, `${frame}: on the drawing`).toBe(true);
            const heights = floorsOfMap(map)
                .map(t => heightOver(t, p.x, p.z))
                .filter((h): h is number => h !== null);
            if (heights.length === 0) notOver.push(frame);
            else if (heights.some(h => Math.abs(p.y - h) <= STANDING_SLACK)) standing.push(frame);
            else if (heights.some(h => p.y > h)) above.push(frame);
            else below.push(frame);
        }
        const named = (list: readonly Exception[]) => list.map(([frame, locationId, map]) => [frame, locationId, map]);
        const found = (list: string[]) => list.map(frame => [frame, placed.get(frame)?.locationId, placed.get(frame)?.map]);
        expect(found(notOver)).toEqual(named(NOT_OVER_A_FLOOR));
        expect(found(below)).toEqual(named(BELOW_THE_FLOORS));
        for (const frame of ORIGIN_FRAMES) expect(placed.get(frame)?.position, frame).toEqual([0, 0, 0]);
        /* the final battle's arena (MAPS_WITHOUT_FLOORS) */
        expect(undrawn).toEqual(['118025', '120000', '123000', '126000']);
        /* in a stage with no position: a room change, the next map's id set while the old room is drawn (source.ts) */
        expect(changingRoom).toHaveLength(41);
        expect([standing.length, above.length]).toEqual([90, 59]);
        expect(standing.length + above.length + below.length + notOver.length + undrawn.length).toBe(168);

        for (const [from = '', to = ''] of WALKS) {
            const a = placed.get(from);
            const b = placed.get(to);
            if (!a || !b) throw new Error(`no position at ${from} or ${to}`);
            const [u0, v0] = project(a.affine, a.position[0], a.position[2]);
            const [u1, v1] = project(b.affine, b.position[0], b.position[2]);
            /* the arrow (up at 0°) turned clockwise: on the drawing, (sin, −cos) */
            const arrow = ((a.headingSign * a.headingDeg + a.headingOffsetDeg) * Math.PI) / 180;
            const off = (Math.atan2(u1 - u0, -(v1 - v0)) - arrow) * (180 / Math.PI);
            expect(Math.abs((((off % 360) + 540) % 360) - 180), `${from} to ${to}`).toBeLessThan(WALK_TOLERANCE_DEG);
        }
    });
});

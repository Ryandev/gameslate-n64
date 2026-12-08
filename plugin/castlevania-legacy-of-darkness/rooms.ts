import { append } from '@gameslate/sdk';
import { listTriangles, multiply, type Matrix, type Triangle } from './dlist.js';
import { inflateRaw } from '../inflate.js';
import type { Rom } from '../rom.js';

/*
 * A room as the US ROM (ND4E.0) builds it, read from the player's ROM. Facts, each found in the
 * ROM and checked against the TAS replay's RAM (README, Map); the cvlod_recomp symbols and the
 * Castlevania 64 decomp were leads only:
 *
 * - Files: the Nisitenma-Ichigo table, 8-byte entries (start, bit 31 set when compressed; end).
 *   A compressed file is a 4-byte header and a zlib stream (2-byte header, then raw DEFLATE).
 * - Map m draws from file m + 2, loaded whole at segment 6.
 * - Map m's code overlay sits at the ROM range MAP_OVERLAYS gives, loaded at OVERLAY_VRAM (the
 *   overlay in RAM matched the ROM in every snapshot of the replay).
 * - Its static geometry: a culling grid in the overlay, a header (u32 cell count, u32 pointer to
 *   the cells, u16 columns, u16 layers, u16 rows, u16 0, then six f32) and 12-byte cells, each a
 *   display list (0 for an empty cell) drawn at the origin. No table points at the header, so it
 *   is found by its shape; each overlay has exactly one.
 * - Its placed pieces: MAP_DATA's 16-byte row per map holds the piece table (12-byte entries, a
 *   display list first), two spawn lists and a table of per-room spawn lists (running up to the
 *   piece table). A spawn entry is 0x20 bytes: u16 flags (0x8000 ends the list), u16, f32 x, y,
 *   z, u16 actor, then u16 variables. Actors 0x1B3, 0x1B6 and 0x1B7 draw the piece table's
 *   entry the low byte of the fourth variable names, at the entry's position, turned by the
 *   third variable (yaw) and, for 0x1B6 and 0x1B7, the second (pitch, applied before the yaw),
 *   at a tenth scale: the nodes the game built had exactly this matrix.
 * - Actor 0x225 (Foggy Lake's walkway, map 0x12's five entries 80 apart) draws the piece table's
 *   entry 12 the same way, whatever its variables: in every play snapshot that built them
 *   (TAS 10360S, 6000 to 6410), each of the five had a node at its entry's position, a tenth
 *   scale and no turn, drawing that entry's display list.
 * - Actor 0x238 (the Tower of Sorcery's platforms, map 0x1D only) draws from a table of its own
 *   in that map's overlay, at 0x802E8B18 (the overlay's code loads it at 0x802E3DC0 and
 *   0x802E3FDC): 16-byte entries of a top list, a colour, a base list and a colour, one for each
 *   fourth-variable value (0 to 10). In every play snapshot that built them, each entry had two
 *   nodes at its position, turned as a piece is, drawing entry v3's top and base. Only the base is
 *   drawn here: entry 0's top draws vertices its base loaded. The base alone carries the floor
 *   under the two frames the replay rode them (92452, 93000).
 * - Actor 0x279 (the Clock Tower's tilting planks, map 0x29's two entries at (-692, 315, -12))
 *   draws word 0 of entry v3 of an 8-byte table at 0x802E57D0 in that map's overlay (loaded by
 *   the overlay's code at 0x802E4FF8), pitched by its second variable as a piece is: in every
 *   play snapshot of the room (107145 to 107385) each had a node at its position, pitched by
 *   exactly that variable (0xFDDE, 0xCE39), drawing that list.
 */

const NI_TABLE = 0xb1b88;
const NI_MAGIC = 'Nisitenma-Ichigo';
const NI_ENTRIES = NI_TABLE + 0x10;
const NI_ENTRY_BYTES = 8;
const NI_FILES = 472;
const NI_COMPRESSED = 0x80000000;
const NI_HEADER_BYTES = 4;
const ZLIB_HEADER_BYTES = 2;
const ZLIB_DEFLATE = 0x78;

/** Maps 0 to 0x2E: places.ts MAP_MAX. */
export const MAP_COUNT = 0x2f;
const ROOM_FILE_OFFSET = 2;
/* (rom start, rom end) and (vram start, vram end) per map, in the main code's data */
const MAP_OVERLAYS = 0xb39e8;
const MAP_OVERLAY_VRAM = 0xb3858;
export const OVERLAY_VRAM = 0x802e3b70;
/* (piece table, spawn list, spawn list, per-room spawn lists) per map, in the main code's data */
const MAP_DATA = 0x10d150;
const MAP_DATA_BYTES = 16;

const GRID_HEADER_BYTES = 40;
const GRID_CELL_BYTES = 12;
const GRID_MAX_CELLS = 4096;
const PIECE_ENTRY_BYTES = 12;
const SPAWN_ENTRY_BYTES = 0x20;
const SPAWN_END = 0x8000;
const SPAWN_MAX_ENTRIES = 4096;
const POINTER_BYTES = 4;

/** The actors that draw a piece of the room where they're placed. */
export const PIECE_ACTORS: ReadonlySet<number> = new Set([0x1b3, 0x1b6, 0x1b7]);
/** Actors that draw one fixed entry of the piece table where they're placed: actor, entry. */
export const FIXED_PIECE_ACTORS: ReadonlyMap<number, number> = new Map([[0x225, 12]]);

/** An actor's own table of display lists in its map's overlay, indexed by the fourth variable. */
export interface ActorTable {
    map: number;
    /* overlay address of entry 0 */
    table: number;
    entryBytes: number;
    /* the byte offset of the drawn list in an entry */
    listAt: number;
    entries: number;
}

export const TABLE_ACTORS: ReadonlyMap<number, ActorTable> = new Map([
    [0x238, { map: 0x1d, table: 0x802e8b18, entryBytes: 16, listAt: 8, entries: 11 }],
    [0x279, { map: 0x29, table: 0x802e57d0, entryBytes: 8, listAt: 0, entries: 2 }],
]);
/* 0x1B3's second variable counts its pieces (0, 1, 2, ...): it turns by yaw alone */
const YAW_ONLY_ACTOR = 0x1b3;
/* a piece's vertices are in tenths of the world's units */
export const PIECE_SCALE = 0.1;
const TURN = 65536;

const hex = (n: number) => `0x${n.toString(16)}`;

/** A spawn entry's seven u16 variables, after its actor. */
export type SpawnVariables = readonly [number, number, number, number, number, number, number];

/** One of a map's spawn entries. */
export interface SpawnEntry {
    /* the entry's first u16, its flags (0x8000 ends a list) */
    flags: number;
    position: [number, number, number];
    actor: number;
    variables: SpawnVariables;
    /* where the entry sits once the overlay is loaded: the game keeps its spawn state at +2 */
    address: number;
}

/** NI file `id`, unpacked. */
export function readNiFile(rom: Rom, id: number): Uint8Array {
    if (ascii(rom, NI_TABLE, NI_MAGIC.length) !== NI_MAGIC) throw new Error(`no Nisitenma-Ichigo table at ROM ${hex(NI_TABLE)}`);
    if (id <= 0 || id >= NI_FILES) throw new Error(`no NI file ${id}`);
    const start = rom.view.getUint32(NI_ENTRIES + id * NI_ENTRY_BYTES);
    const end = rom.view.getUint32(NI_ENTRIES + id * NI_ENTRY_BYTES + 4);
    const at = start & ~NI_COMPRESSED;
    if (at >= end || end > rom.bytes.length) throw new Error(`NI file ${id} is ${hex(at)} to ${hex(end)}, not in the ROM`);
    if (!(start & NI_COMPRESSED)) return rom.bytes.subarray(at, end);
    const stream = at + NI_HEADER_BYTES;
    if (rom.bytes[stream] !== ZLIB_DEFLATE) throw new Error(`NI file ${id} isn't a zlib stream (0x${(rom.bytes[stream] ?? 0).toString(16)})`);
    return inflateRaw(rom.bytes.subarray(stream + ZLIB_HEADER_BYTES, end));
}

/* the sandbox has no TextDecoder: the table's magic is ASCII */
function ascii(rom: Rom, at: number, length: number): string {
    let s = '';
    for (let i = 0; i < length; i++) s += String.fromCharCode(rom.view.getUint8(at + i));
    return s;
}

function checkMap(map: number): void {
    if (!Number.isInteger(map) || map < 0 || map >= MAP_COUNT) throw new Error(`Legacy of Darkness has no map ${map}`);
}

/** Map `map`'s code overlay, as it sits in RAM from OVERLAY_VRAM. */
export function readMapOverlay(rom: Rom, map: number): Uint8Array {
    checkMap(map);
    const start = rom.view.getUint32(MAP_OVERLAYS + map * 8);
    const end = rom.view.getUint32(MAP_OVERLAYS + map * 8 + 4);
    const vram = rom.view.getUint32(MAP_OVERLAY_VRAM + map * 8);
    const vramEnd = rom.view.getUint32(MAP_OVERLAY_VRAM + map * 8 + 4);
    if (vram !== OVERLAY_VRAM || vramEnd - vram !== end - start || start >= end || end > rom.bytes.length)
        throw new Error(`map ${map}'s overlay is ROM ${hex(start)}-${hex(end)} at ${hex(vram)}-${hex(vramEnd)}, not one overlay at ${hex(OVERLAY_VRAM)}`);
    return rom.bytes.subarray(start, end);
}

/** A map's room file: its display lists, as segment 6 holds them. */
export const readRoomFile = (rom: Rom, map: number): Uint8Array => readNiFile(rom, map + ROOM_FILE_OFFSET);

export const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** An overlay address as an offset into the overlay. */
export function overlayOffset(overlay: Uint8Array, pointer: number, bytes: number, what: string): number {
    const at = pointer - OVERLAY_VRAM;
    if (at < 0 || at + bytes > overlay.length) throw new Error(`${what} is ${hex(pointer)}, outside the map's overlay`);
    return at;
}

/** The display lists of the culling grid's cells: the room's static geometry. */
export function gridLists(overlay: Uint8Array): number[] {
    const view = viewOf(overlay);
    const headers: number[] = [];
    for (let at = 0; at + GRID_HEADER_BYTES <= overlay.length; at += 4) {
        const cells = view.getUint32(at);
        const pointer = view.getUint32(at + 4);
        const [columns = 0, layers = 0, rows = 0, zero = 0] = [8, 10, 12, 14].map(k => view.getUint16(at + k));
        if (cells === 0 || cells > GRID_MAX_CELLS || zero !== 0 || columns * layers * rows !== cells) continue;
        if (pointer < OVERLAY_VRAM || pointer + cells * GRID_CELL_BYTES > OVERLAY_VRAM + overlay.length) continue;
        headers.push(at);
    }
    if (headers.length !== 1) throw new Error(`the overlay has ${headers.length} culling grids, not one`);
    const at = headers[0] ?? 0;
    const first = overlayOffset(overlay, view.getUint32(at + 4), 0, 'the grid');
    const lists: number[] = [];
    for (let i = 0; i < view.getUint32(at); i++) {
        const list = view.getUint32(first + i * GRID_CELL_BYTES);
        if (list !== 0) lists.push(list);
    }
    return lists;
}

function spawnList(overlay: Uint8Array, pointer: number): SpawnEntry[] {
    const view = viewOf(overlay);
    const out: SpawnEntry[] = [];
    for (let i = 0; i < SPAWN_MAX_ENTRIES; i++) {
        const at = overlayOffset(overlay, pointer + i * SPAWN_ENTRY_BYTES, SPAWN_ENTRY_BYTES, 'a spawn entry');
        const flags = view.getUint16(at);
        if (flags & SPAWN_END) return out;
        out.push({
            flags,
            position: [view.getFloat32(at + 4), view.getFloat32(at + 8), view.getFloat32(at + 12)],
            actor: view.getUint16(at + 16),
            variables: [view.getUint16(at + 18), view.getUint16(at + 20), view.getUint16(at + 22), view.getUint16(at + 24), view.getUint16(at + 26), view.getUint16(at + 28), view.getUint16(at + 30)],
            address: pointer + i * SPAWN_ENTRY_BYTES,
        });
    }
    throw new Error(`the spawn list at ${hex(pointer)} runs past ${SPAWN_MAX_ENTRIES} entries`);
}

interface MapData {
    pieces: number;
    lists: number[];
}

function readMapData(rom: Rom, overlay: Uint8Array, map: number): MapData {
    const row = MAP_DATA + map * MAP_DATA_BYTES;
    const [pieces = 0, first = 0, second = 0, rooms = 0] = [0, 4, 8, 12].map(k => rom.view.getUint32(row + k));
    overlayOffset(overlay, pieces, 0, `map ${map}'s piece table`);
    const lists = [first, second];
    if (rooms !== 0) {
        /* the per-room table runs up to the piece table */
        if (pieces <= rooms || (pieces - rooms) % POINTER_BYTES !== 0) throw new Error(`map ${map}'s room lists (${hex(rooms)}) don't end at its piece table (${hex(pieces)})`);
        const view = viewOf(overlay);
        for (let p = rooms; p < pieces; p += POINTER_BYTES) lists.push(view.getUint32(overlayOffset(overlay, p, POINTER_BYTES, `map ${map}'s room list`)));
    }
    return { pieces, lists };
}

/** Every spawn entry of a map: its two lists and its rooms'. */
export function readSpawns(rom: Rom, map: number): SpawnEntry[] {
    const overlay = readMapOverlay(rom, map);
    return readMapData(rom, overlay, map).lists.flatMap(p => spawnList(overlay, p));
}

function rotateX(turn: number): Matrix {
    const a = (turn / TURN) * 2 * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [
        [1, 0, 0, 0],
        [0, c, s, 0],
        [0, -s, c, 0],
        [0, 0, 0, 1],
    ];
}

function rotateY(turn: number): Matrix {
    const a = (turn / TURN) * 2 * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [
        [c, 0, -s, 0],
        [0, 1, 0, 0],
        [s, 0, c, 0],
        [0, 0, 0, 1],
    ];
}

/** Where a piece actor's entry puts its piece: scale, pitch, yaw, then the position. */
export function pieceMatrix(entry: SpawnEntry): Matrix {
    const [, pitch, yaw] = entry.variables;
    const [x, y, z] = entry.position;
    const scale: Matrix = [
        [PIECE_SCALE, 0, 0, 0],
        [0, PIECE_SCALE, 0, 0],
        [0, 0, PIECE_SCALE, 0],
        [0, 0, 0, 1],
    ];
    const turned = multiply(multiply(scale, rotateX(entry.actor === YAW_ONLY_ACTOR ? 0 : pitch)), rotateY(yaw));
    return multiply(turned, [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [x, y, z, 1],
    ]);
}

/*
 * The piece table has no length the overlay gives (it is the last of the map's structures), so an
 * index is bounded by the overlay; the ROM test pins the largest any map uses. The fourth
 * variable's high byte isn't known (the ROM test pins the values it takes).
 */
export const pieceIndex = (entry: SpawnEntry): number => entry.variables[3] & 0xff;

/* every piece entry in the US ROM has flags 0; another value may gate it (a character, an event) */
const PIECE_FLAGS = 0;

/* the list an actor with a table of its own draws */
function tableList(overlay: Uint8Array, map: number, entry: SpawnEntry, t: ActorTable): number {
    const index = entry.variables[3];
    if (map !== t.map || index >= t.entries) throw new Error(`actor ${hex(entry.actor)} on map ${hex(map)} names entry ${index} of a table map ${hex(t.map)} holds ${t.entries} of`);
    return viewOf(overlay).getUint32(overlayOffset(overlay, t.table + index * t.entryBytes + t.listAt, POINTER_BYTES, `actor ${hex(entry.actor)}'s entry ${index}`));
}

/** The display list a placed actor draws as part of the room, or undefined for an actor that draws none. */
function pieceList(overlay: Uint8Array, map: number, pieces: number, entry: SpawnEntry): number | undefined {
    const table = TABLE_ACTORS.get(entry.actor);
    const index = PIECE_ACTORS.has(entry.actor) ? pieceIndex(entry) : FIXED_PIECE_ACTORS.get(entry.actor);
    if (table) return tableList(overlay, map, checkPieceFlags(entry), table);
    if (index === undefined) return undefined;
    checkPieceFlags(entry);
    return viewOf(overlay).getUint32(overlayOffset(overlay, pieces + index * PIECE_ENTRY_BYTES, PIECE_ENTRY_BYTES, `piece ${index}`));
}

function checkPieceFlags(entry: SpawnEntry): SpawnEntry {
    if (entry.flags !== PIECE_FLAGS) throw new Error(`piece actor ${hex(entry.actor)} at ${entry.position.join(', ')} has flags ${hex(entry.flags)}, not the ${PIECE_FLAGS} every US piece has`);
    return entry;
}

/** Every triangle of map `map` that stays where it's put: the grid's lists, the placed pieces and the actors that draw a piece or their own table's list. */
export function readRoomTriangles(rom: Rom, map: number): Triangle[] {
    const overlay = readMapOverlay(rom, map);
    const file = readRoomFile(rom, map);
    const data = readMapData(rom, overlay, map);
    const out: Triangle[] = [];
    for (const list of gridLists(overlay)) append(out, listTriangles(file, list));
    for (const entry of data.lists.flatMap(p => spawnList(overlay, p))) {
        const list = pieceList(overlay, map, data.pieces, entry);
        if (list !== undefined) append(out, listTriangles(file, list, pieceMatrix(entry)));
    }
    return out;
}

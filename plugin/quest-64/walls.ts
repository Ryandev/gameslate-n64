import { OFFSETS as O, SIZES } from './addresses.js';
import type { Rom } from '../rom.js';
import { guard } from '@gameslate/sdk';

/*
 * Quest 64's collision walls, read from the player's ROM the way the game loads them.
 *
 * Map table: func_8000BD10 (asm, C910 region) sets gMapDataPtr (0x80084F18) to
 * 0x80054F10 + gCurrentMap × sizeof(MapData) (lui 0x8005 / addiu 0x4F10, then ×0x44), and
 * DMAs the map's file (MapData.rom_start..rom_end) to MapData.map_ram_ptr. The table is in the
 * main segment's .data, which the ROM holds at vram − 0x80000450 + 0x1050 (quest64.us.yaml).
 *
 * Walls: MapData.unk2C is an array of one entry per submap (func_8000EE60 indexes it by
 * gNextSubmap << 4 and hands the entry to func_8000FCBC), each { Vec2f *points; s32 *indices;
 * struct { s32 start, count } *polylines; s32 polylineCount }. func_8000FCBC walks each polyline's
 * `count` segments, from points[indices[start + k]] to points[indices[start + k + 1]], each point
 * (x, z) in the same world frame as gPlayerData1.posrot.pos, and pushes Brian off them.
 *
 * Doors: unkSubmapData.unk4 / unk8 (MapData.submap_data[submap]) are the submap's doors, 0x24 bytes
 * each; func_8000FDE0 tests Brian against (x @0, z @4) and func_80010080 copies the destination's
 * map (u16 @30) and submap (u16 @32) into D_80085368, which becomes gCurrentMap / gCurrentSubmap.
 */

const MAIN_VRAM = 0x80000450;
const MAIN_ROM = 0x1050;
/** gMapDataPtr's table (func_8000BD10) */
export const MAP_TABLE_VRAM = 0x80054f10;
/* func_8000BD10's `lui t7, 0x8005` and `addiu t7, t7, 0x4F10`: a ROM where they aren't the
 * table's address isn't the build these offsets came from */
const TABLE_LOADS: readonly TableLoad[] = [
    { vram: 0x8000bd48, word: 0x3c0f8005 },
    { vram: 0x8000bd58, word: 0x25ef4f10 },
];
const WALLS_ENTRY_BYTES = 0x10;
const POLYLINE_BYTES = 8;
const POINT_BYTES = 8;
const INDEX_BYTES = 4;
const DOOR_BYTES = 0x24;
const DOOR_DEST_MAP = 30;
const DOOR_DEST_SUBMAP = 32;
/* a sanity bound on counts read from the ROM: the largest real map has 446 polylines */
const MAX_COUNT = 4096;

/** An instruction that loads a table's address: another word there is another build. */
export interface TableLoad {
    vram: number;
    word: number;
}

export type Point = [number, number];

export interface Door {
    x: number;
    z: number;
    map: number;
    submap: number;
}

export interface Submap {
    /** wall polylines, each a list of (x, z) */
    walls: Point[][];
    doors: Door[];
}

/** The ROM offset of an address in the main segment. */
export const romOf = (vram: number) => vram - MAIN_VRAM + MAIN_ROM;

/** One map's file as the game loads it: pointers into it are RAM addresses from its load address. */
export class MapFile {
    constructor(
        private readonly view: DataView,
        private readonly start: number,
        private readonly end: number,
        private readonly load: number,
        private readonly name: string,
    ) {}

    /** The ROM offset of a pointer into the file, checked to lie inside it. */
    at(ptr: number, bytes: number): number {
        const off = ptr - this.load;
        if (off < 0 || this.start + off + bytes > this.end) {
            throw new Error(`${this.name}: pointer 0x${ptr.toString(16)} (${bytes} bytes) is outside its file`);
        }
        return this.start + off;
    }

    u8 = (ptr: number) => this.view.getUint8(this.at(ptr, 1));
    u16 = (ptr: number) => this.view.getUint16(this.at(ptr, 2));
    s32 = (ptr: number) => this.view.getInt32(this.at(ptr, 4));
    u32 = (ptr: number) => this.view.getUint32(this.at(ptr, 4));
    f32 = (ptr: number) => this.view.getFloat32(this.at(ptr, 4));
}

export function count(n: number, what: string): number {
    if (!Number.isInteger(n) || n < 0 || n > MAX_COUNT) throw new Error(`${what}: count ${n} isn't a count`);
    return n;
}

function readWalls(f: MapFile, entry: number, what: string): Point[][] {
    const points = f.u32(entry);
    const indices = f.u32(entry + 4);
    const polylines = f.u32(entry + 8);
    const n = count(f.s32(entry + 12), `${what} walls`);
    const out: Point[][] = [];
    for (let k = 0; k < n; k++) {
        const start = count(f.s32(polylines + k * POLYLINE_BYTES), `${what} polyline ${k} start`);
        const segments = count(f.s32(polylines + k * POLYLINE_BYTES + 4), `${what} polyline ${k}`);
        if (segments === 0) continue;
        const line: Point[] = [];
        for (let j = start; j <= start + segments; j++) {
            const p = points + f.s32(indices + j * INDEX_BYTES) * POINT_BYTES;
            line.push([f.f32(p), f.f32(p + 4)]);
        }
        if (!line.flat().every(Number.isFinite)) throw new Error(`${what} polyline ${k} isn't numbers`);
        out.push(line);
    }
    return out;
}

function readDoors(f: MapFile, submapData: number, what: string): Door[] {
    const list = f.u32(submapData + O['unkSubmapData.unk4']);
    const n = count(f.s32(submapData + O['unkSubmapData.unk8']), `${what} doors`);
    return Array.from({ length: n }, (_, k) => {
        const d = list + k * DOOR_BYTES;
        return { x: f.f32(d), z: f.f32(d + 4), map: f.u16(d + DOOR_DEST_MAP), submap: f.u16(d + DOOR_DEST_SUBMAP) };
    });
}

/** Refuses a ROM whose code doesn't load the table from the address read here. */
export function needTable(rom: Rom, loads: readonly TableLoad[], what: string, vram: number): void {
    const same = loads.every(l => rom.view.getUint32(romOf(l.vram)) === l.word);
    guard(same, () => `this ROM's ${what} isn't at 0x${vram.toString(16)}`);
}

/** A map's row of the map table (its ROM offset), its file and how many submaps it has. */
export function openMap(rom: Rom, map: number, name: string): { entry: number; file: MapFile; submapCount: number } {
    needTable(rom, TABLE_LOADS, 'map table', MAP_TABLE_VRAM);
    const entry = romOf(MAP_TABLE_VRAM) + map * SIZES.MapData;
    const start = rom.view.getUint32(entry + O['MapData.rom_start']);
    const end = rom.view.getUint32(entry + O['MapData.rom_end']);
    const load = rom.view.getUint32(entry + O['MapData.map_ram_ptr']);
    if (!(start < end && end <= rom.bytes.length)) throw new Error(`${name}: its file (0x${start.toString(16)}..0x${end.toString(16)}) isn't in the ROM`);
    return {
        entry,
        file: new MapFile(rom.view, start, end, load, name),
        submapCount: count(rom.view.getInt32(entry + O['MapData.num_submaps']), `${name} submaps`),
    };
}

/** Every submap of a map: its walls and its doors, in world x/z. */
export function readMapSubmaps(rom: Rom, map: number, name: string): Submap[] {
    const { entry, file: f, submapCount: n } = openMap(rom, map, name);
    const walls = rom.view.getUint32(entry + O['MapData.unk2C']);
    const submaps = rom.view.getUint32(entry + O['MapData.submap_data']);
    if (n === 0 || walls === 0) throw new Error(`${name}: no submaps or no walls`);
    return Array.from({ length: n }, (_, s) => ({
        walls: readWalls(f, walls + s * WALLS_ENTRY_BYTES, `${name} submap ${s}`),
        doors: readDoors(f, submaps + s * SIZES.unkSubmapData, `${name} submap ${s}`),
    }));
}

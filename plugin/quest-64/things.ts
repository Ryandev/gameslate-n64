import { guard } from '@gameslate/sdk';
import { OFFSETS as O } from './addresses.js';
import type { Rom } from '../rom.js';
import { count, needTable, openMap, romOf, type MapFile, type TableLoad } from './walls.js';

/*
 * What a Quest 64 map holds for Brian to find, read from the player's ROM the way the game's own
 * code reads it. The decomp has these functions as assembly only and names neither table, so the
 * addresses below are written here, from the US ROM's code:
 *
 * - Chests (func_80011B70): 19 rows of { s32 map; ptr } at 0x8004C470, the pointer into the map's
 *   file, to one { u16 count; ptr } per submap. A chest is 0x24 bytes: x @0, z @4, its number @0x20.
 *   It stands open once func_80012170 finds its number's bit set (func_800121B0 sets it).
 * - Spirits (func_80012220): 43 rows of { u16 map, submap, count; ptr } at 0x8004C510, the pointer
 *   into the map's file. A spirit is 0xC bytes: x @0, minus z @4 (the code negates it), its number @8.
 *   func_80012700 tests its bit, func_80012740 sets it.
 * - People (func_800080E8): MapData.unk38 points at { u16 count; ptr }, 0x2C bytes a person: submap
 *   @0, what talking to them does @2, x @0x1C, z @0x20. When spoken to (func_800086E4), 6 asks
 *   whether to rest, and 2 gives an item (func_800212A0) unless func_80021240 finds one in the pouch.
 */

export const CHEST_TABLE_VRAM = 0x8004c470;
export const SPIRIT_TABLE_VRAM = 0x8004c510;
export const CHEST_LOADS: readonly TableLoad[] = [
    { vram: 0x80011b94, word: 0x3c028005 },
    { vram: 0x80011b98, word: 0x2442c470 },
];
export const SPIRIT_LOADS: readonly TableLoad[] = [
    { vram: 0x80012244, word: 0x3c028005 },
    { vram: 0x80012250, word: 0x2442c510 },
];
const CHEST_ROWS = 19;
const CHEST_ROW_BYTES = 8;
const CHEST_LIST_BYTES = 8;
const CHEST_BYTES = 0x24;
const CHEST_NUMBER = 0x20;
const SPIRIT_ROWS = 43;
const SPIRIT_ROW_BYTES = 12;
const SPIRIT_BYTES = 12;
const SPIRIT_NUMBER = 8;
const PERSON_BYTES = 0x2c;
const PERSON_DOES = 2;
const PERSON_X = 0x1c;
const PERSON_Z = 0x20;
const GIVES = 2;
const RESTS = 6;

/** How many of each the US ROM numbers, from 0. */
export const CHEST_COUNT = 88;
export const SPIRIT_COUNT = 98;

export interface Spot {
    x: number;
    z: number;
}

export interface Numbered extends Spot {
    /** its bit in the save */
    number: number;
}

export interface SubmapThings {
    chests: Numbered[];
    spirits: Numbered[];
    /** people who let Brian rest and save */
    inns: Spot[];
    /** people who give him something his pouch has none of */
    givers: Spot[];
}

export const NO_THINGS: SubmapThings = { chests: [], spirits: [], inns: [], givers: [] };

function numbered(thing: Numbered, limit: number, what: string): Numbered {
    guard(thing.number < limit, () => `${what} number ${thing.number}: there are ${limit}`);
    guard(Number.isFinite(thing.x) && Number.isFinite(thing.z), () => `${what} ${thing.number} isn't at a place`);
    return thing;
}

function readChests(rom: Rom, f: MapFile, map: number, submapCount: number): Numbered[][] {
    needTable(rom, CHEST_LOADS, 'chest table', CHEST_TABLE_VRAM);
    const rows = Array.from({ length: CHEST_ROWS }, (_, i) => romOf(CHEST_TABLE_VRAM) + i * CHEST_ROW_BYTES);
    const row = rows.find(o => rom.view.getInt32(o) === map);
    if (row === undefined) return Array.from({ length: submapCount }, () => []);
    const lists = rom.view.getUint32(row + 4);
    return Array.from({ length: submapCount }, (_, s) => {
        const list = lists + s * CHEST_LIST_BYTES;
        return Array.from({ length: count(f.u16(list), `map ${map} submap ${s} chests`) }, (__, k) => {
            const c = f.u32(list + 4) + k * CHEST_BYTES;
            return numbered({ number: f.u8(c + CHEST_NUMBER), x: f.f32(c), z: f.f32(c + 4) }, CHEST_COUNT, 'chest');
        });
    });
}

function readSpirits(rom: Rom, f: MapFile, map: number, submap: number): Numbered[] {
    needTable(rom, SPIRIT_LOADS, 'spirit table', SPIRIT_TABLE_VRAM);
    const { view } = rom;
    const rows = Array.from({ length: SPIRIT_ROWS }, (_, i) => romOf(SPIRIT_TABLE_VRAM) + i * SPIRIT_ROW_BYTES);
    const row = rows.find(o => view.getUint16(o) === map && view.getUint16(o + 2) === submap);
    if (row === undefined) return [];
    const list = view.getUint32(row + 8);
    return Array.from({ length: view.getUint16(row + 4) }, (_, k) => {
        const p = list + k * SPIRIT_BYTES;
        return numbered({ number: f.u8(p + SPIRIT_NUMBER), x: f.f32(p), z: -f.f32(p + 4) }, SPIRIT_COUNT, 'spirit');
    });
}

interface Person extends Spot {
    submap: number;
    does: number;
}

function readPeople(rom: Rom, f: MapFile, entry: number, name: string): Person[] {
    const head = rom.view.getUint32(entry + O['MapData.unk38']);
    /* a map with nobody in it (func_800080E8 returns at once) */
    if (head === 0) return [];
    return Array.from({ length: count(f.u16(head), `${name} people`) }, (_, k) => {
        const p = f.u32(head + 4) + k * PERSON_BYTES;
        return { submap: f.u16(p), does: f.u16(p + PERSON_DOES), x: f.f32(p + PERSON_X), z: f.f32(p + PERSON_Z) };
    });
}

/** What each submap of a map holds, in world x/z. */
export function readMapThings(rom: Rom, map: number, name: string): SubmapThings[] {
    const { entry, file, submapCount } = openMap(rom, map, name);
    const people = readPeople(rom, file, entry, name);
    const chests = readChests(rom, file, map, submapCount);
    return chests.map((inSubmap, s) => {
        const who = (does: number) => people.filter(p => p.submap === s && p.does === does).map(({ x, z }) => ({ x, z }));
        return { chests: inSubmap, spirits: readSpirits(rom, file, map, s), inns: who(RESTS), givers: who(GIVES) };
    });
}

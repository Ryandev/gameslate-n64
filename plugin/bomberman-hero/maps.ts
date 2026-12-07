import { append } from '@gameslate/sdk';
import { ADDRESSES as A, DATA_RAM_END, DATA_RAM_START, DATA_RAM_TO_ROM, MAP_COUNT, MAP_FILES, MAP_KIND, MAP_RECORD, NO_LAYER, STRAY_LAYERS, type MapRecord } from './addresses.js';
import { unpackLzss } from './lzss.js';
import { modelTriangles, type Triangle } from './model.js';
import type { Rom } from '../rom.js';

/*
 * The maps in the player's ROM: each map index's record (planet, area, stage, kind) from
 * mapRecords, and its models' triangles through mapFiles, both static data the ROM holds at their
 * RAM address less DATA_RAM_TO_ROM.
 */

const POINTER_BYTES = 4;

/* a pointer into the static data, as a ROM offset */
function dataPointerToRom(pointer: number, what: string): number {
    if (pointer < DATA_RAM_START || pointer >= DATA_RAM_END) throw new Error(`${what} is 0x${pointer.toString(16)}, outside the game's static data`);
    return pointer - DATA_RAM_TO_ROM;
}

function pointerAt(rom: Rom, table: number, index: number, what: string): number {
    return dataPointerToRom(rom.view.getUint32(table - DATA_RAM_TO_ROM + index * POINTER_BYTES), `${what} ${index}`);
}

/** Every map index's record; an unused index reads planet 0. */
export function readMapRecords(rom: Rom): MapRecord[] {
    return Array.from({ length: MAP_COUNT }, (_, index) => {
        const at = pointerAt(rom, A.mapRecords, index, 'map record');
        if (at + MAP_RECORD.size > rom.bytes.length) throw new Error(`map record ${index} at ROM 0x${at.toString(16)} runs past the ROM`);
        const byte = (k: number) => rom.view.getUint8(at + k);
        return { index, planet: byte(MAP_RECORD.planet), area: byte(MAP_RECORD.area), stage: byte(MAP_RECORD.stage), kind: byte(MAP_RECORD.kind) };
    });
}

/** The maps play happens on: a planet's, and not an event's. */
export const isPlayMap = (r: MapRecord) => r.planet > 0 && r.kind !== MAP_KIND.event;

/* a stray slot is skipped only while it holds the word it was checked with (addresses.ts) */
function isStray(index: number, layer: number, offset: number): boolean {
    const stray = STRAY_LAYERS.find(s => s.map === index && s.layer === layer);
    if (!stray) return false;
    if (offset !== stray.word) throw new Error(`map ${index}'s stray layer ${layer} holds 0x${offset.toString(16)}, not the 0x${stray.word.toString(16)} it was checked with`);
    return true;
}

/** The triangles a map's models draw: each layer its file entry names, in order. */
export function readMapTriangles(rom: Rom, index: number): Triangle[] {
    if (index < 0 || index >= MAP_COUNT) throw new Error(`Bomberman Hero has no map ${index}`);
    const entry = pointerAt(rom, A.mapFiles, index, 'map file entry');
    const start = rom.view.getUint32(entry + MAP_FILES.modelStart);
    const end = rom.view.getUint32(entry + MAP_FILES.modelEnd);
    if (start >= end || end > rom.bytes.length) throw new Error(`map ${index}'s model is 0x${start.toString(16)} to 0x${end.toString(16)}, not in the ROM`);
    const offsets = MAP_FILES.layers.map(word => rom.view.getUint32(entry + word));
    if (offsets.every(offset => offset === NO_LAYER)) throw new Error(`map ${index}'s file entry names no model`);
    const file = unpackLzss(rom.bytes, start, end);
    const out: Triangle[] = [];
    offsets.forEach((offset, layer) => {
        if (offset === NO_LAYER || isStray(index, layer, offset)) return;
        if (offset >= file.length) throw new Error(`map ${index}'s layer ${layer} is at 0x${offset.toString(16)}, past its 0x${file.length.toString(16)}-byte file`);
        append(out, modelTriangles(file.subarray(offset)));
    });
    return out;
}

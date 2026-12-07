import { ADDRESSES as A, DATA_RAM_TO_ROM, MAP_COUNT, MAP_FILES, MAP_RECORD, NO_LAYER, PLACEMENT } from './addresses.js';
import type { Placement } from './placements.js';
import { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import type { Vec3 } from '../topdown.js';

/*
 * Test builders: an LZSS stream of literals, a map model in the game's layout, a US ROM holding
 * the map tables and placement lists, and a replay snapshot's RAM as memory. Synthetic, not the game's data.
 */

const LITERALS_PER_FLAG = 8;

/** `bytes` packed as literals only, with the u32 little-endian length first. */
export function packLiterals(bytes: Uint8Array): Uint8Array {
    const stream: number[] = [];
    for (let i = 0; i < bytes.length; i += LITERALS_PER_FLAG) stream.push(0xff, ...bytes.subarray(i, i + LITERALS_PER_FLAG));
    const out = new Uint8Array(4 + stream.length);
    new DataView(out.buffer).setUint32(0, stream.length, true);
    out.set(stream, 4);
    return out;
}

/** F3DEX commands, as [w0, w1] pairs. */
export const gbi = {
    vtx: (first: number, count: number, offset: number): [number, number] => [(0x04 << 24) | ((first * 2) << 16) | (count << 10) | (count * 16 - 1), 0x02000000 | offset],
    tri1: (a: number, b: number, c: number): [number, number] => [0xbf << 24, ((a * 2) << 16) | ((b * 2) << 8) | (c * 2)],
    tri2: (t: [number, number, number], u: [number, number, number]): [number, number] => [
        (0xb1 << 24) | ((t[0] * 2) << 16) | ((t[1] * 2) << 8) | (t[2] * 2),
        ((u[0] * 2) << 16) | ((u[1] * 2) << 8) | (u[2] * 2),
    ],
    call: (offset: number): [number, number] => [0x06 << 24, 0x02000000 | offset],
    /* G_DL with its "no push" flag: the list continues there and doesn't come back */
    jump: (offset: number): [number, number] => [(0x06 << 24) | (1 << 16), 0x02000000 | offset],
    end: (): [number, number] => [0xb8 << 24, 0],
};

const HEADER_BYTES = 0x10;
const ENTRY_BYTES = 12;
/** where a synthetic model puts its vertices, its lists after them */
export const MODEL_VERTICES_AT = 0x100;

/**
 * A model whose one drawn entry runs `list` (its vertices given as `vertices`, laid at
 * MODEL_VERTICES_AT); `sub` is a second list, laid after `list`, that `list` may call; a trailing
 * entry of word 7 stands for what the map doesn't draw.
 */
export function syntheticModel(vertices: readonly Vec3[], list: ReadonlyArray<[number, number]>, sub: ReadonlyArray<[number, number]> = []) {
    const vertexAt = MODEL_VERTICES_AT;
    const listAt = vertexAt + vertices.length * 16;
    const subAt = listAt + list.length * 8;
    const bytes = new Uint8Array(subAt + sub.length * 8);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, 0x3634);
    view.setUint16(2, 0x0038);
    view.setUint32(4, 2);
    view.setUint32(8, 0x02020202);
    view.setUint32(HEADER_BYTES, 0x3f800000);
    view.setUint32(HEADER_BYTES + 4, listAt);
    view.setUint32(HEADER_BYTES + 8, 1);
    view.setUint32(HEADER_BYTES + ENTRY_BYTES, 0);
    view.setUint32(HEADER_BYTES + ENTRY_BYTES + 4, 0xffff);
    view.setUint32(HEADER_BYTES + ENTRY_BYTES + 8, 7);
    vertices.forEach(([x, y, z], i) => {
        view.setInt16(vertexAt + i * 16, x);
        view.setInt16(vertexAt + i * 16 + 2, y);
        view.setInt16(vertexAt + i * 16 + 4, z);
    });
    [...list, ...sub].forEach(([w0, w1], i) => {
        view.setUint32(listAt + i * 8, w0);
        view.setUint32(listAt + i * 8 + 4, w1);
    });
    return { bytes, subAt };
}

/** A square floor at height y, 0 to `size` in x and z, wound to face up; and a wall beside it. */
export function floorAndWall(y: number, size: number) {
    const vertices: Vec3[] = [
        [0, y, 0],
        [0, y, size],
        [size, y, size],
        [size, y, 0],
        [size, y + size, 0],
    ];
    return syntheticModel(vertices, [gbi.vtx(0, vertices.length, MODEL_VERTICES_AT), gbi.tri2([0, 1, 2], [0, 2, 3]), gbi.tri1(0, 3, 4), gbi.end()]);
}

export interface SyntheticMap {
    planet: number;
    area: number;
    stage: number;
    kind: number;
    /** the unpacked model file */
    model: Uint8Array;
    /** the file entry's three layer words: each model's offset in the file, or NO_LAYER; one model at 0 when absent */
    layers?: readonly [number, number, number];
    /** its placement list (made-up positions); none when absent */
    placements?: readonly Placement[];
}

/** Models laid end to end in one file, and the offset of each. */
export function modelFile(models: readonly Uint8Array[]): { bytes: Uint8Array; offsets: number[] } {
    const offsets: number[] = [];
    let at = 0;
    for (const m of models) {
        offsets.push(at);
        /* each model starts on a word, as the game's do */
        at += Math.ceil(m.length / 4) * 4;
    }
    const bytes = new Uint8Array(at);
    models.forEach((m, i) => bytes.set(m, offsets[i] ?? 0));
    return { bytes, offsets };
}

/* where the synthetic ROM keeps records, file entries and models (inside the static data) */
const RECORDS_RAM = 0x80120000;
const ENTRIES_RAM = 0x80121000;
const MODELS_ROM = 0x130000;
/* the placement lists: each map's list, PLACEMENT.max records apart, from the ROM's own base */
const PLACEMENTS_ROM = PLACEMENT.romBase;
const ROM_BYTES = PLACEMENTS_ROM + (MAP_COUNT + 1) * PLACEMENT.max * PLACEMENT.size;

/** A US ROM whose map tables give these maps at indices 0, 1, …; every other index is unused. */
export function syntheticRom(maps: readonly SyntheticMap[]): Uint8Array {
    const rom = new Uint8Array(ROM_BYTES);
    const view = new DataView(rom.buffer);
    view.setUint32(0, 0x80371240);
    rom.set(new TextEncoder().encode('NBDE'), 0x3b);
    const romOf = (ram: number) => ram - DATA_RAM_TO_ROM;
    let modelAt = MODELS_ROM;
    for (let index = 0; index < MAP_COUNT; index++) {
        const map = maps[index];
        const record = RECORDS_RAM + index * 8;
        const entry = ENTRIES_RAM + index * 0x20;
        view.setUint32(romOf(A.mapRecords) + index * 4, record);
        view.setUint32(romOf(A.mapFiles) + index * 4, entry);
        const list = PLACEMENTS_ROM + index * PLACEMENT.max * PLACEMENT.size;
        view.setUint32(romOf(A.placements) + index * 4, list - PLACEMENT.romBase + PLACEMENT.ramBase);
        const placements = map?.placements ?? [];
        placements.forEach((p, i) => {
            const at = list + i * PLACEMENT.size;
            view.setUint16(at + PLACEMENT.type, p.type);
            view.setInt16(at + PLACEMENT.x, p.x);
            view.setInt16(at + PLACEMENT.y, p.y);
            view.setInt16(at + PLACEMENT.z, p.z);
            view.setInt16(at + PLACEMENT.param, p.param);
        });
        view.setUint16(list + placements.length * PLACEMENT.size + PLACEMENT.type, PLACEMENT.end);
        if (!map) continue;
        rom[romOf(record) + MAP_RECORD.planet] = map.planet;
        rom[romOf(record) + MAP_RECORD.area] = map.area;
        rom[romOf(record) + MAP_RECORD.stage] = map.stage;
        rom[romOf(record) + MAP_RECORD.kind] = map.kind;
        const packed = packLiterals(map.model);
        rom.set(packed, modelAt);
        view.setUint32(romOf(entry) + MAP_FILES.modelStart, modelAt);
        view.setUint32(romOf(entry) + MAP_FILES.modelEnd, modelAt + packed.length);
        const layers = map.layers ?? [0, NO_LAYER, NO_LAYER];
        MAP_FILES.layers.forEach((word, i) => view.setUint32(romOf(entry) + word, layers[i] ?? NO_LAYER));
        modelAt += packed.length;
    }
    return rom;
}

export const romFile = (bytes: Uint8Array, name = 'bomberman-hero.z64') => ({ name, size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });

/** A snapshot's RDRAM dump (big-endian, offset = guest address less 0x80000000) as US memory. */
export function rdramMemory(bytes: Uint8Array): GameMemory {
    const at = (guest: number) => guest & 0x1fffffff;
    return {
        buildId: 'NBDE.0',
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

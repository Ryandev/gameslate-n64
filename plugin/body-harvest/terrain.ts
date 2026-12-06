import { mio0Decode } from '../mio0.js';
import type { Rom } from '../rom.js';

/*
 * A Body Harvest level's ground, read from the player's US ROM the way the game loads it
 * (loadLevelData in bodyharvest-decomp's src/core/loader.c, read for its facts only: the decomp has
 * no licence, so no code is taken from it).
 *
 * - GetLevelDataRomAddress takes a level's data from a table of ROM addresses in the core's .data,
 *   D_80031BC4_327C4 (the suffix is its ROM offset), indexed by level: 0 is the interior models,
 *   1-5 the five levels, each its level overlay's ROM end.
 * - The data starts with six packed blocks (the height map, texBlockMap, landscapeColours,
 *   landscapePalette, treeStructs, trees), then 0x40 raw bytes (treeGfx), then the water table
 *   height, a word the loader shifts left by 5 into waterLevel.
 * - A packed block is MIO0 with one extra word: "MIO0", its packed size, its unpacked size, the
 *   back-reference and literal streams' offsets, then the control words from 0x14 (the decomp's
 *   LzssHeader). The next block starts at the packed size rounded up to a word (LoadMio0Block).
 * - The height map is 256 rows (z) of 256 cells (x), big-endian u16 each: bit 15 marks a terrain
 *   object, bit 10 and bits 6-9 (its type) qualify it, the low 6 bits are the corner's height
 *   (TerrainObjectCell). terrainHeightmap points at cell [0x80][0x80], and the game reads the
 *   cell under world (x, z) as terrainHeightmap[z >> 8][x >> 8]: a cell is 256 world units a side,
 *   and the height at a corner is its 6 bits times 32 world units (func_800B84D0_C7480's << 5).
 */

/** D_80031BC4_327C4: each level's data in the ROM. */
export const LEVEL_DATA_TABLE_ROM = 0x327c4;
export const LEVEL_COUNT = 5;

export const GRID_CELLS = 256;
export const CELL_WORLD_UNITS = 256;
export const HEIGHT_WORLD_UNITS = 32;
export const HEIGHT_MASK = 0x3f;
export const TERRAIN_OBJECT_BIT = 0x8000;

const MIO0_MAGIC = 0x4d494f30;
const BH_HEADER_BYTES = 0x14;
const STD_HEADER_BYTES = 0x10;
const TREE_GFX_BYTES = 0x40;
/* the loader copies 8 bytes for the water table and uses the first word */
const WATER_TABLE_BYTES = 8;
/* treeStructs fills up to its buffer; the loader prints what's left free */
const TREE_STRUCTS_MAX_BYTES = 0x2000;
/* the unpacked sizes the loader prints as "should be" */
const BLOCKS: ReadonlyArray<{ name: string; bytes: number; exact: boolean }> = [
    { name: 'postData (height map)', bytes: GRID_CELLS * GRID_CELLS * 2, exact: true },
    { name: 'texBlockMap', bytes: 0x1000, exact: true },
    { name: 'landscapeColours', bytes: 0x4000, exact: true },
    { name: 'landscapePalette', bytes: 0x400, exact: true },
    { name: 'treeStructs', bytes: TREE_STRUCTS_MAX_BYTES, exact: false },
    { name: 'trees', bytes: 0x1000, exact: true },
];

export interface LevelGround {
    /** 256 × 256 cell words, row-major: row = z cell, column = x cell, [128][128] at the world's origin */
    cells: Uint16Array;
    /** the water table, in height steps: corners below it are under water */
    waterHeight: number;
}

/** A packed block's header at `at`: its packed and unpacked sizes, and where the next block starts. */
export function packedBlockHeader(bytes: Uint8Array, at: number): { packed: number; size: number; next: number } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (at + BH_HEADER_BYTES > bytes.length || view.getUint32(at) !== MIO0_MAGIC)
        throw new Error(`Body Harvest: no packed block at ROM 0x${at.toString(16)}`);
    const packed = view.getUint32(at + 4);
    if (packed < BH_HEADER_BYTES || at + packed > bytes.length) throw new Error(`Body Harvest: the packed block at ROM 0x${at.toString(16)} doesn't fit its own header`);
    return { packed, size: view.getUint32(at + 8), next: at + Math.ceil(packed / 4) * 4 };
}

/** One packed block at `at`: its bytes, and where the next block starts. */
export function readPackedBlock(bytes: Uint8Array, at: number): { data: Uint8Array; next: number } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const { packed, size, next } = packedBlockHeader(bytes, at);
    const refs = view.getUint32(at + 12);
    const literals = view.getUint32(at + 16);
    if (refs < BH_HEADER_BYTES || literals < BH_HEADER_BYTES || refs > packed || literals > packed)
        throw new Error(`Body Harvest: the packed block at ROM 0x${at.toString(16)} doesn't fit its own header`);
    /* the same streams under a plain MIO0 header: the packed-size word dropped, offsets 4 nearer */
    const plain = new Uint8Array(packed - BH_HEADER_BYTES + STD_HEADER_BYTES);
    const head = new DataView(plain.buffer);
    head.setUint32(0, MIO0_MAGIC);
    head.setUint32(4, size);
    head.setUint32(8, refs - (BH_HEADER_BYTES - STD_HEADER_BYTES));
    head.setUint32(12, literals - (BH_HEADER_BYTES - STD_HEADER_BYTES));
    plain.set(bytes.subarray(at + BH_HEADER_BYTES, at + packed), STD_HEADER_BYTES);
    return { data: mio0Decode(plain), next };
}

/** Where a level's data starts in the ROM (1 to 5). */
export function levelDataAddress(rom: Rom, level: number): number {
    if (!Number.isInteger(level) || level < 1 || level > LEVEL_COUNT) throw new Error(`Body Harvest has no level ${level}`);
    const at = rom.view.getUint32(LEVEL_DATA_TABLE_ROM + level * 4);
    if (at >= rom.bytes.length || rom.view.getUint32(at) !== MIO0_MAGIC)
        throw new Error(`Body Harvest: level ${level}'s data address 0x${at.toString(16)} isn't a packed block: not the US ROM's table`);
    return at;
}

/** A level's height map and water table, read from the ROM. */
export function readLevelGround(rom: Rom, level: number): LevelGround {
    return readLevel(rom, level).ground;
}

/** A level's ground, and where its raw tables start (BuildingTypes, after the water table's 8 bytes). */
export function readLevel(rom: Rom, level: number): { ground: LevelGround; tablesAt: number } {
    let at = levelDataAddress(rom, level);
    let heightMap: Uint8Array | null = null;
    for (const block of BLOCKS) {
        const { data, next } = readPackedBlock(rom.bytes, at);
        if (block.exact ? data.length !== block.bytes : data.length > block.bytes)
            throw new Error(`Body Harvest level ${level}: ${block.name} unpacks to ${data.length} bytes, not ${block.bytes}`);
        heightMap ??= data;
        at = next;
    }
    if (!heightMap) throw new Error('unreachable: the first block is the height map');
    const waterAt = at + TREE_GFX_BYTES;
    if (waterAt + 4 > rom.bytes.length) throw new Error(`Body Harvest level ${level}: the water table runs past the ROM`);
    const waterHeight = rom.view.getUint32(waterAt);
    if (waterHeight > HEIGHT_MASK) throw new Error(`Body Harvest level ${level}: water table height ${waterHeight} is past the 6-bit heights`);
    const view = new DataView(heightMap.buffer, heightMap.byteOffset, heightMap.byteLength);
    const cells = new Uint16Array(GRID_CELLS * GRID_CELLS);
    for (let i = 0; i < cells.length; i++) cells[i] = view.getUint16(i * 2);
    return { ground: { cells, waterHeight }, tablesAt: waterAt + WATER_TABLE_BYTES };
}

/** The cell (column, row) under a world point, as the game reads it. */
export function cellAt(x: number, z: number): [number, number] {
    return [Math.floor(x / CELL_WORLD_UNITS) + GRID_CELLS / 2, Math.floor(z / CELL_WORLD_UNITS) + GRID_CELLS / 2];
}

/** A corner's height-map word: its height and terrain-object bit. */
export function cellWordAt(ground: LevelGround, column: number, row: number): number {
    const word = ground.cells[row * GRID_CELLS + column];
    if (word === undefined) throw new Error(`Body Harvest: no cell ${column}, ${row}`);
    return word;
}

/** A corner's height in height steps. */
export function heightAt(ground: LevelGround, column: number, row: number): number {
    return cellWordAt(ground, column, row) & HEIGHT_MASK;
}

import { mio0Decode } from '../mio0.js';
import type { Rom } from '../rom.js';

/*
 * Star Fox 64's level layouts, read from the player's US 1.0 or 1.1 ROM the way the game reads them
 * (sonicdcer/sf64). The ROM's DMA table (gDmaTable, src/dmatable.c; tools/comptool.py names its
 * US 1.0 offset) lists every file, MIO0-compressed or raw; each level's ObjectInit list
 * (gLevelObjectInits, src/engine/fox_enmy.c) sits in its asset file at the offset the decomp's
 * asset yamls give (assets/yaml/us/rev1). Those offsets are rev1's (US 1.1's): every list read from a US 1.0
 * ROM at them parsed as a sorted, terminated ObjectInit list (2026-12-01), and `readObjectInits`
 * refuses anything else, so a ROM that differs fails loud. Nothing from the ROM is in this file.
 */

/* gDmaTable by build (tools/comptool.py's file_table_dict): { vrom start, rom start, rom end,
 * compressed } per file. US 1.0 and 1.1 list the same files in the same order (file_names_us). */
export const SF64_US_1_0 = 'NFXE.0';
export const SF64_US_1_1 = 'NFXE.1';
const DMA_TABLES: ReadonlyMap<string, number> = new Map([
    [SF64_US_1_0, 0xd9a90],
    [SF64_US_1_1, 0xde480],
]);
/** Whether level.ts can read this build's files */
export const hasDmaTable = (buildId: string | null) => buildId !== null && DMA_TABLES.has(buildId);
const DMA_ENTRY_BYTES = 0x10;
/* the table's own entry (index 2) names its offset: how a different ROM is caught */
const DMA_TABLE_INDEX = 2;
const MAX_FILES = 128;

/** gDmaTable's order (US): each file's index */
const FILE_INDEX = {
    ast_common: 6,
    ast_arwing: 9,
    ast_corneria: 18,
    ast_meteo: 19,
    ast_titania: 20,
    ast_sector_x: 26,
    ast_sector_z: 27,
    ast_aquas: 28,
    ast_area_6: 29,
    ast_venom_1: 30,
    ast_venom_2: 31,
    ast_bolse: 33,
    ast_fortuna: 34,
    ast_sector_y: 35,
    ast_solar: 36,
    ast_zoness: 37,
    ast_katina: 38,
    ast_macbeth: 39,
    ast_andross: 47,
    ast_training: 53,
} as const;
export type AssetFile = keyof typeof FILE_INDEX;

/* ObjectInit (tools/probe-sf64.c): f32 zPos1, s16 zPos2, xPos, yPos, Vec3s rot, s16 id */
const INIT_BYTES = 0x14;
const INIT_Z2 = 0x4;
const INIT_X = 0x6;
const INIT_Y = 0x8;
const INIT_ROT_Y = 0xc;
const INIT_ID = 0x10;
/* the game stops a list at an id <= OBJ_INVALID; ids run to ACTOR_EVENT_ID (1000) + scripts */
const MAX_OBJECT_ID = 2000;
const MAX_INITS = 10000;
/* a segment address's offset within its file */
const SEGMENT_OFFSET = 0xffffff;

export interface ObjectInit {
    zPos1: number;
    zPos2: number;
    xPos: number;
    yPos: number;
    rotY: number;
    id: number;
}

/** A list's place: its asset file and its segment address in the decomp's yaml. */
export interface ListFacts {
    file: AssetFile;
    address: number;
}

/**
 * How a level's objects reach the world (`Object_Load` on rails; each all-range loader sets
 * x = xPos and z = ±zPos1), and how far the all-range arena reaches (Player_CheckBounds360).
 */
export interface LevelMapFacts {
    /** gLevelObjectInits[level], loaded as the path advances */
    onRails?: ListFacts;
    /** the warp zone's list (gLevelPhase 1), flown on rails from a fresh start (Object_LoadLevelObjects) */
    warpZone?: ListFacts;
    /** the all-range layout: its list (if it has one), z's sign, and the arena's half-width */
    allRange?: AllRangeFacts;
}

export interface AllRangeFacts {
    list?: ListFacts;
    zSign: 1 | -1;
    bound: number;
    /** z = ±zPos1 + zPos2: only Andross_Ve2LoadLevelObjects adds zPos2 */
    addsZPos2?: true;
}

const ARENA = 12500;

/** By LevelId (sf64-data LEVELS): what each level's map is drawn from. */
export const LEVEL_MAPS: Readonly<Record<string, LevelMapFacts>> = {
    /* gChangeTo360 turns Corneria and Sector Y all-range for their bosses (Play_Setup360_CO/_SY) */
    corneria: {
        onRails: { file: 'ast_corneria', address: 0x60371a4 },
        allRange: { list: { file: 'ast_corneria', address: 0x603b074 }, zSign: 1, bound: 8000 },
    },
    meteo: {
        onRails: { file: 'ast_meteo', address: 0x6026cc4 },
        warpZone: { file: 'ast_meteo', address: 0x602b148 },
    },
    'sector-x': {
        onRails: { file: 'ast_sector_x', address: 0x602a164 },
        warpZone: { file: 'ast_sector_x', address: 0x602f18c },
    },
    'area-6': { onRails: { file: 'ast_area_6', address: 0x6023f64 } },
    'sector-y': {
        onRails: { file: 'ast_sector_y', address: 0x602e4f4 },
        allRange: { list: { file: 'ast_sector_y', address: 0x6030b14 }, zSign: 1, bound: ARENA },
    },
    'venom-1': { onRails: { file: 'ast_venom_1', address: 0x6007e74 } },
    solar: { onRails: { file: 'ast_solar', address: 0x601f234 } },
    zoness: { onRails: { file: 'ast_zoness', address: 0x6026714 } },
    /*
     * Andross goes all-range twice (gLevelMode 1): the hard route's phase 1 (Play_Init, objects
     * from aVe2AndLevelObjects by Andross_Ve2LoadLevelObjects), and the brain fight on either
     * route (gChangeTo360 → Play_Setup360_AND, the brain at the centre). One layer serves both.
     */
    'venom-andross': {
        onRails: { file: 'ast_andross', address: 0xc035154 },
        allRange: { list: { file: 'ast_andross', address: 0xc0356cc }, zSign: -1, bound: ARENA, addsZPos2: true },
    },
    training: {
        onRails: { file: 'ast_training', address: 0x6006aa4 },
        allRange: { list: { file: 'ast_training', address: 0x6008ef8 }, zSign: -1, bound: ARENA },
    },
    macbeth: { onRails: { file: 'ast_macbeth', address: 0x6031000 } },
    titania: { onRails: { file: 'ast_titania', address: 0x6006c60 } },
    aquas: { onRails: { file: 'ast_aquas', address: 0x602e5c8 } },
    /* LEVEL_FORTUNA and later start all-range (Play_Init) */
    fortuna: { allRange: { list: { file: 'ast_fortuna', address: 0x600ead4 }, zSign: 1, bound: ARENA } },
    /* Katina's list is empty: the base and the saucerer are placed by its code */
    katina: { allRange: { zSign: 1, bound: ARENA } },
    bolse: { allRange: { list: { file: 'ast_bolse', address: 0x600ff74 }, zSign: -1, bound: 10000 } },
    'sector-z': { allRange: { list: { file: 'ast_sector_z', address: 0x6006eb4 }, zSign: -1, bound: 20000 } },
    'venom-2': { allRange: { list: { file: 'ast_venom_2', address: 0x6014d94 }, zSign: -1, bound: ARENA } },
};

interface DmaEntry {
    vrom: number;
    start: number;
    end: number;
    compressed: boolean;
}

function dmaEntry(rom: Rom, tableAt: number, index: number): DmaEntry {
    const at = tableAt + index * DMA_ENTRY_BYTES;
    if (at + DMA_ENTRY_BYTES > rom.bytes.length) throw new Error(`no DMA entry ${index} in this ROM`);
    return {
        vrom: rom.view.getUint32(at),
        start: rom.view.getUint32(at + 4),
        end: rom.view.getUint32(at + 8),
        compressed: rom.view.getUint32(at + 12) === 1,
    };
}

/** One file of the ROM as the game loads it: decompressed when the DMA table says so. */
export function readAssetFile(rom: Rom, file: AssetFile): Uint8Array {
    const tableAt = DMA_TABLES.get(rom.buildId);
    if (tableAt === undefined) throw new Error(`no Star Fox 64 DMA table known for ${rom.buildId}`);
    const table = dmaEntry(rom, tableAt, DMA_TABLE_INDEX);
    if (table.vrom !== tableAt) throw new Error(`no Star Fox 64 (${rom.buildId}) DMA table at 0x${tableAt.toString(16).toUpperCase()}`);
    const index = FILE_INDEX[file];
    if (index >= MAX_FILES) throw new Error(`no file ${file}`);
    const entry = dmaEntry(rom, tableAt, index);
    if (entry.end <= entry.start || entry.end > rom.bytes.length) throw new Error(`${file}: bad DMA entry`);
    const bytes = rom.bytes.subarray(entry.start, entry.end);
    return entry.compressed ? mio0Decode(bytes) : bytes;
}

/**
 * An ObjectInit list, read as Object_LoadLevelObjects walks it: to the first id <= OBJ_INVALID.
 * The game loads it in order of zPos1, so a list that isn't sorted isn't one.
 */
export function readObjectInits(data: Uint8Array, offset: number): ObjectInit[] {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const out: ObjectInit[] = [];
    for (let at = offset; out.length < MAX_INITS; at += INIT_BYTES) {
        if (at + INIT_BYTES > data.length) throw new Error(`object list at 0x${offset.toString(16)} runs off its file`);
        const id = view.getInt16(at + INIT_ID);
        if (id < 0) return out;
        const init = {
            zPos1: view.getFloat32(at),
            zPos2: view.getInt16(at + INIT_Z2),
            xPos: view.getInt16(at + INIT_X),
            yPos: view.getInt16(at + INIT_Y),
            rotY: view.getInt16(at + INIT_ROT_Y),
            id,
        };
        const previous = out[out.length - 1];
        if (id > MAX_OBJECT_ID || !Number.isFinite(init.zPos1) || (previous && init.zPos1 < previous.zPos1))
            throw new Error(`no object list at 0x${offset.toString(16)}: entry ${out.length} is not one`);
        out.push(init);
    }
    throw new Error(`object list at 0x${offset.toString(16)} has no end`);
}

/** A list's objects, read from the player's ROM. */
export const readList = (rom: Rom, list: ListFacts): ObjectInit[] =>
    readObjectInits(readAssetFile(rom, list.file), list.address & SEGMENT_OFFSET);

/* Object_Load and its kind-specific loaders (fox_enmy.c) place an on-rails object here */
const SPAWN_AHEAD = 3000;

export type Vec3 = [number, number, number];

/** Where an on-rails object stands in the world Fox flies through (Scenery_Load and friends). */
export const onRailsWorld = (o: ObjectInit): Vec3 => [o.xPos, o.yPos, -o.zPos1 - SPAWN_AHEAD + o.zPos2];

/** Where an all-range loader puts an object: x = xPos, z = ±zPos1 (+ zPos2 on Andross) by level. */
export const allRangeWorld = (o: ObjectInit, facts: Pick<AllRangeFacts, 'zSign' | 'addsZPos2'>): Vec3 => [
    o.xPos,
    o.yPos,
    facts.zSign * o.zPos1 + (facts.addsZPos2 ? o.zPos2 : 0),
];

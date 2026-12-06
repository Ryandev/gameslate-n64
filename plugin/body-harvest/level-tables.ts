import { packedBlockHeader } from './terrain.js';
import type { Rom } from '../rom.js';

/*
 * The raw tables a Body Harvest level loads after its ground, read from the player's US ROM where
 * the game reads them (loadLevelData in bodyharvest-decomp's src/core/loader.c, commit 6e67d4a, read
 * for its facts only: the decomp has no licence, so no code is taken from it). From the water
 * table on, each table is copied raw, its size fixed by the loader, one after the other:
 *
 *   BuildingTypes 0x400, Buildings 0x17E8 (then 4 bytes skipped), triggerArray 0xC00,
 *   nextTrigger 8, levelWaveData 0xF00, VehicleStartInfos 0x900, Missions 0x800;
 *   to a 16-byte boundary, terrainTextures and terrainCMAP (packed, 0x30000 and 0x1800 unpacked);
 *   to a 16-byte boundary, skyBackDrop and its CMAP (packed, 0xA000 and 0x200);
 *   to a 16-byte boundary, typeArray 0x1380, LandVehicles 0x930; to a 16-byte boundary,
 *   SignPostData 0x60.
 *
 * The loader checks two of them itself, and so does this reader: the Missions stream starts with
 * A8, 90 or B0, and the first vehicle type's word at 0x14 is 0x3039.
 *
 * Layouts (structs.h and the code that reads each):
 * - BuildingInstance, 0x18 bytes, 255 of them: s16 x, y, z at 0, 2, 4 (world units).
 * - VehicleStartInfo (Unk80259490), 0x12 bytes, 128 of them, read by the vehicle setup in 108BF0.c:
 *   s16 x and z cells at 0 and 2 (the vehicle stands at cell << 8 + 0x80); the s16 type at 6 (set
 *   means the vehicle is there; its low byte indexes LandVehicles, a high byte is refused here; 0 is
 *   Adam on foot, which only slot 0 is); the fuel percentage at 0xA (1 is special: the mission
 *   post-pass leaves such a vehicle in place); flags at 0xC (0x400: it follows a path on its own
 *   from load); the lock category at 0xE (vehicleLockCategory: 0
 *   always enterable, 2 never, 1 and 3-17 wait on a game flag, the switch in missions.c's
 *   func_80076088_85038).
 * - VehicleType, 0x70 bytes, 21 of them: at 0x18 the index of its name in the English message
 *   table D_800344B0_350B0 (core .data, ROM 0x350B0), whose entries are 8 bytes, the name's
 *   pointer at 4 (a debug print names each vehicle type through its entry there).
 * - SignpostData, 3 bytes, 32 of them, read by DisplaySignposts (1416E0.c): s8 x and z cells
 *   (the sign stands at cell << 8 + 0x80), a slot with both 0 is empty.
 */

const SIZES = {
    buildingTypes: 0x400,
    buildings: 0x17e8,
    afterBuildings: 4,
    triggers: 0xc00,
    nextTrigger: 8,
    waves: 0xf00,
    vehicleStarts: 0x900,
    missions: 0x800,
    alienTypes: 0x1380,
    vehicleTypes: 0x930,
    signposts: 0x60,
} as const;
/* the packed blocks between Missions and typeArray, with the unpacked sizes the loader prints */
const PACKED_GROUPS: ReadonlyArray<ReadonlyArray<{ name: string; bytes: number }>> = [
    [
        { name: 'terrainTextures', bytes: 0x30000 },
        { name: 'terrainCMAP', bytes: 0x1800 },
    ],
    [
        { name: 'skyBackDrop', bytes: 0xa000 },
        { name: 'skyBackDropCMAP', bytes: 0x200 },
    ],
];
const MISSION_FIRST_BYTES = new Set([0xa8, 0x90, 0xb0]);
const VEHICLE_TYPE_CHECK = 0x3039;

export const BUILDING_BYTES = 0x18;
export const BUILDING_COUNT = 255;
export const VEHICLE_START_BYTES = 0x12;
export const VEHICLE_START_COUNT = 128;
export const VEHICLE_TYPE_BYTES = 0x70;
export const VEHICLE_TYPE_COUNT = 21;
export const SIGNPOST_BYTES = 3;
export const SIGNPOST_COUNT = 32;
/** where the English message table sits, and how many entries it has */
export const MESSAGE_TABLE_ROM = 0x350b0;
export const MESSAGE_COUNT = 242;
const MESSAGE_BYTES = 8;
/* the core segment: ROM 0x1000 to 0x40720 at RAM 0x80000400 (bh.us.yaml) */
export const CORE_ROM = 0x1000;
export const CORE_RAM = 0x80000400;
export const CORE_END_ROM = 0x40720;
const MAX_NAME_BYTES = 64;
/* a vehicle name is plain ASCII: anything else means the pointer missed its string */
const PRINTABLE_FIRST = 0x20;
const PRINTABLE_LAST = 0x7e;
/* VehicleStartInfo's flags word (s16 at 0xC): the vehicle follows a path by itself from load */
const FOLLOWS_PATH = 0x400;
/** the highest lock category the game's switch handles */
export const MAX_LOCK_CATEGORY = 17;

export interface VehicleStart {
    slot: number;
    /** cells, as stored: the vehicle stands at cell << 8 + 0x80 */
    column: number;
    row: number;
    type: number;
    fuelPercent: number;
    lockCategory: number;
    /** flag 0x400: the vehicle drives a path on its own from the level's load */
    followsPath: boolean;
}

export interface Signpost {
    slot: number;
    column: number;
    row: number;
}

export interface Building {
    x: number;
    y: number;
    z: number;
}

export interface LevelTables {
    buildings: Building[];
    vehicleStarts: VehicleStart[];
    /** each vehicle type's name, by type index */
    vehicleNames: string[];
    signposts: Signpost[];
    /** the Missions table, 0x800 bytes */
    missions: Uint8Array;
}

const align16 = (at: number) => Math.ceil(at / 16) * 16;

/** Where each table starts, walked from BuildingTypes as the loader walks it. */
export function tableAddresses(rom: Rom, tablesAt: number): Record<'buildings' | 'vehicleStarts' | 'missions' | 'vehicleTypes' | 'signposts', number> {
    let at = tablesAt + SIZES.buildingTypes;
    const buildings = at;
    at += SIZES.buildings + SIZES.afterBuildings + SIZES.triggers + SIZES.nextTrigger + SIZES.waves;
    const vehicleStarts = at;
    at += SIZES.vehicleStarts;
    const missions = at;
    at += SIZES.missions;
    for (const group of PACKED_GROUPS) {
        at = align16(at);
        for (const block of group) {
            const { size, next } = packedBlockHeader(rom.bytes, at);
            if (size !== block.bytes) throw new Error(`Body Harvest: ${block.name} at ROM 0x${at.toString(16)} unpacks to ${size} bytes, not ${block.bytes}`);
            at = next;
        }
    }
    at = align16(at) + SIZES.alienTypes;
    const vehicleTypes = at;
    at = align16(at + SIZES.vehicleTypes);
    const signposts = at;
    if (signposts + SIZES.signposts > rom.bytes.length) throw new Error('Body Harvest: the level tables run past the ROM');
    return { buildings, vehicleStarts, missions, vehicleTypes, signposts };
}

/** A message table entry's text, from its pointer into the core segment. */
export function messageAt(rom: Rom, index: number): string {
    if (!Number.isInteger(index) || index < 0 || index >= MESSAGE_COUNT) throw new Error(`Body Harvest: message ${index} is past the table's ${MESSAGE_COUNT}`);
    const pointer = rom.view.getUint32(MESSAGE_TABLE_ROM + index * MESSAGE_BYTES + 4);
    const at = pointer - CORE_RAM + CORE_ROM;
    if (pointer < CORE_RAM || at >= CORE_END_ROM) throw new Error(`Body Harvest: message ${index} points at 0x${pointer.toString(16)}, outside the core`);
    /* the terminator must lie in the core too: past it the bytes are another segment's */
    const length = rom.bytes.subarray(at, Math.min(CORE_END_ROM, at + MAX_NAME_BYTES + 1)).indexOf(0);
    if (length < 0) throw new Error(`Body Harvest: message ${index} isn't a string of at most ${MAX_NAME_BYTES} bytes ending in the core`);
    const end = at + length;
    if (length === 0) throw new Error(`Body Harvest: message ${index} is empty`);
    if (rom.bytes.subarray(at, end).some(b => b < PRINTABLE_FIRST || b > PRINTABLE_LAST)) throw new Error(`Body Harvest: message ${index} isn't printable text`);
    /* spread-ok: at most MAX_NAME_BYTES */
    return String.fromCharCode(...rom.bytes.subarray(at, end));
}

function readVehicleStarts(rom: Rom, at: number): VehicleStart[] {
    const starts: VehicleStart[] = [];
    for (let slot = 0; slot < VEHICLE_START_COUNT; slot++) {
        const base = at + slot * VEHICLE_START_BYTES;
        /* the game sets a vehicle up when this word is set (or for slot 0), and takes its low byte as the type */
        const type = rom.view.getInt16(base + 6);
        if (type === 0 && slot !== 0) continue;
        const start = {
            slot,
            column: rom.view.getInt16(base),
            row: rom.view.getInt16(base + 2),
            type,
            fuelPercent: rom.view.getInt16(base + 0xa),
            lockCategory: rom.view.getInt16(base + 0xe),
            followsPath: (rom.view.getInt16(base + 0xc) & FOLLOWS_PATH) !== 0,
        };
        if (type < 0 || type >= VEHICLE_TYPE_COUNT) throw new Error(`Body Harvest: vehicle ${slot} has type ${type}, past the ${VEHICLE_TYPE_COUNT} LandVehicles`);
        if (start.lockCategory < 0 || start.lockCategory > MAX_LOCK_CATEGORY)
            throw new Error(`Body Harvest: vehicle ${slot} has lock category ${start.lockCategory}, which the game doesn't handle`);
        starts.push(start);
    }
    return starts;
}

function readSignposts(rom: Rom, at: number): Signpost[] {
    const signs: Signpost[] = [];
    for (let slot = 0; slot < SIGNPOST_COUNT; slot++) {
        const column = rom.view.getInt8(at + slot * SIGNPOST_BYTES);
        const row = rom.view.getInt8(at + slot * SIGNPOST_BYTES + 1);
        if (column !== 0 || row !== 0) signs.push({ slot, column, row });
    }
    return signs;
}

/** A level's buildings, vehicles, vehicle names, signposts and mission stream, from its tables. */
export function readLevelTables(rom: Rom, tablesAt: number): LevelTables {
    const at = tableAddresses(rom, tablesAt);
    const missions = rom.bytes.slice(at.missions, at.missions + SIZES.missions);
    if (!MISSION_FIRST_BYTES.has(missions[0] ?? -1)) throw new Error(`Body Harvest: the Missions table at ROM 0x${at.missions.toString(16)} doesn't start a mission file`);
    if (rom.view.getUint16(at.vehicleTypes + 0x14) !== VEHICLE_TYPE_CHECK)
        throw new Error(`Body Harvest: the LandVehicles table at ROM 0x${at.vehicleTypes.toString(16)} fails the loader's check`);
    const vehicleNames = Array.from({ length: VEHICLE_TYPE_COUNT }, (_, t) => messageAt(rom, rom.view.getInt32(at.vehicleTypes + t * VEHICLE_TYPE_BYTES + 0x18)));
    const buildings = Array.from({ length: BUILDING_COUNT }, (_, i) => {
        const base = at.buildings + i * BUILDING_BYTES;
        return { x: rom.view.getInt16(base), y: rom.view.getInt16(base + 2), z: rom.view.getInt16(base + 4) };
    });
    return { buildings, vehicleStarts: readVehicleStarts(rom, at.vehicleStarts), vehicleNames, signposts: readSignposts(rom, at.signposts), missions };
}

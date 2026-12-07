/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { modelTriangles, type ConkerTriangle } from './collision.js';
import { objectTriangles, type GroupedDefaults } from './objects.js';
import { laterWater, type LaterWater } from './later-water.js';
import { fileEntries, type AssetTree } from './rom-table.js';
import { targetCommands } from './task-scripts.js';
import { propWater, readObjectSpawns, readTriggerZones, zoneWater, type TriggerZone, type WaterSurface } from './water.js';

/*
 * A level from the ROM, along the game's load path:
 * - level_loadModels reads bank 0x04's file for the level (rom_loadPathTable(…, 2, 4, level)), a
 *   table of model assets; models 0-3 are the level's display lists, and level_buildCollisionTris
 *   collides with lists 0 and 3 (collision.ts);
 * - player_loadSpawnPoints reads bank 0x0C's placement entry 6 (rom_loadPathTo(…, 3, 12, level,
 *   6)): SpawnPoint records; player_getSpawnPoint puts Conker at one when he arrives in the level.
 *   A level without the file gets one point from the first spawn record, which comes from a block
 *   every level shares (level_loadSpawnTable, spawntable.c), not from the level: there is no
 *   entrance to read for it, so a level without the file is refused. Every level the US ROM has
 *   models for has one (the ROM-gated test).
 * - the water props and zones (water.ts): level_spawnObjects reads bank 0x0B's file for the level and
 *   bank 0x0C's entry 2, zone_loadObjects bank 0x0C's entry 5. A missing file gives the game none.
 * - the water the level's tasks turn on later (later-water.ts): the tasks it loads, its settings'
 *   gLevelTaskIds (bank 0x15's file for the level: entry 0 the LevelHeader with taskCount, entry 1
 *   the u16 ids; collision_loadMapSettings), and their scripts (bank 0x14, one file per task id).
 *   A level without the settings file loads no tasks.
 * - the same two object lists' solid collision, level_buildCollisionTris' map 2 (objects.ts).
 * - the cash: level_loadSpawnTable's records (bank 0x0E's file for the level) of the two cash
 *   models, MODEL_MONEY and MODEL_MONEY_ALTERNATE, with `removed`: a record whose `removed` is 1 the
 *   game doesn't spawn as the level loads (collision_trySpawnRecord) until a task's script brings
 *   it out. Every one in the US ROM is (the ROM-gated census).
 * - the context pads: ZONE_TYPE_CONTEXT zones of the zone file, where standing gives Conker's B
 *   button its context (zone_updateActor, text_queueObjectText). An `inactive` one is off until a
 *   script turns it on.
 */

export interface SpawnPoint {
    index: number;
    x: number;
    y: number;
    z: number;
}

export interface ConkerLevelData {
    /** map 0's triangles with their materials, then map 1's */
    triangles: ConkerTriangle[];
    /** map 2's solid triangles: the objects', placed in the level, with their materials */
    objects: ConkerTriangle[];
    spawns: SpawnPoint[];
    /** the water props' and water zones' surfaces that are on when the level loads */
    water: WaterSurface[];
    /** the water its tasks turn on later */
    laterWater: LaterWater[];
    cash: CashRecord[];
    contextPads: ContextPad[];
}

/** a cash spawn record: its index in the level's spawn table, and where it stands */
export interface CashRecord {
    index: number;
    x: number;
    y: number;
    z: number;
    /** `removed` 1: not spawned as the level loads */
    removed: boolean;
    /** `unique_id`: the id a task's script brings it out by (script_spawnActor, collision_findSpawnById) */
    scriptId: number;
}

/** a context zone: its index in the zone file, its base, and whether it starts off */
export interface ContextPad {
    index: number;
    x: number;
    y: number;
    z: number;
    inactive: boolean;
}

const CASH_MODELS: ReadonlySet<number> = new Set([C.MODEL_MONEY, C.MODEL_MONEY_ALTERNATE]);
/* TriggerZone.kind: the zone type in bits 7-2 (ZONE_TYPE) */
const ZONE_TYPE_SHIFT = 2;
/* collision_trySpawnRecord skips a record whose `removed` is exactly 1 */
const SPAWN_REMOVED = 1;
/* zone_isOutside skips a zone whose `inactive` is exactly 1 */
const ZONE_INACTIVE = 1;

/** The cash records of a level's spawn table (bank 0x0E), whole 0x30-byte SpawnRecords. */
export function readCashRecords(file: Uint8Array): CashRecord[] {
    if (file.length % SIZES.SpawnRecord !== 0) throw new Error(`spawn table: ${file.length} bytes is not whole ${SIZES.SpawnRecord}-byte records`);
    const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
    return Array.from({ length: file.length / SIZES.SpawnRecord }, (_, index) => index).flatMap(index => {
        const at = index * SIZES.SpawnRecord;
        if (!CASH_MODELS.has(v.getUint8(at + O['SpawnRecord.type']))) return [];
        const removed = v.getUint8(at + O['SpawnRecord.removed']) === SPAWN_REMOVED;
        const scriptId = v.getUint8(at + O['SpawnRecord.unique_id']);
        return [{ index, x: v.getInt16(at + O['SpawnRecord.x']), y: v.getInt16(at + O['SpawnRecord.y']), z: v.getInt16(at + O['SpawnRecord.z']), removed, scriptId }];
    });
}

/** The context zones among a level's zones. */
export const contextPads = (zones: readonly TriggerZone[]): ContextPad[] =>
    zones.flatMap((z, index) =>
        z.kind >> ZONE_TYPE_SHIFT === C.ZONE_TYPE_CONTEXT ? [{ index, x: z.pos[0], y: z.pos[1], z: z.pos[2], inactive: z.inactive === ZONE_INACTIVE }] : [],
    );

const MESH_MODEL = 0;
const HIDDEN_COLLISION_MODEL = 3;
const SPAWN_POINTS_ENTRY = 6;
const GROUPED_OBJECTS_ENTRY = 2;
const ZONES_ENTRY = 5;

/** The spawn points of a placement entry 6 file. Stricter than the game, which rounds a part record down: the US ROM has none. */
export function readSpawnPoints(file: Uint8Array): SpawnPoint[] {
    if (file.length % SIZES.SpawnPoint !== 0) throw new Error(`spawn points: ${file.length} bytes is not whole ${SIZES.SpawnPoint}-byte records`);
    const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
    return Array.from({ length: file.length / SIZES.SpawnPoint }, (_, index) => {
        const at = index * SIZES.SpawnPoint + O['SpawnPoint.pos'];
        return { index, x: v.getInt16(at), y: v.getInt16(at + 2), z: v.getInt16(at + 4) };
    });
}

/** The ids of the tasks a level loads (gLevelTaskIds), in its settings' order. */
export function readLevelTasks(tree: AssetTree, level: number): number[] {
    const file = tree.file(C.ROM_BANK_15, level);
    if (!file) return [];
    const entries = fileEntries(file);
    const header = entries[O['LevelSettingsAsset.header'] / SIZES.RomTableEntry];
    const ids = entries[O['LevelSettingsAsset.idList'] / SIZES.RomTableEntry];
    if (!header || header.length < SIZES.LevelHeader) throw new Error(`level ${level}: settings with a header of ${header?.length ?? 0} bytes, not ${SIZES.LevelHeader}`);
    const count = new DataView(header.buffer, header.byteOffset, header.byteLength).getUint8(O['LevelHeader.taskCount']);
    if (count === 0) return [];
    if (!ids || ids.length < count * 2) throw new Error(`level ${level}: ${count} tasks and an id list of ${ids?.length ?? 0} bytes`);
    const v = new DataView(ids.buffer, ids.byteOffset, ids.byteLength);
    return Array.from({ length: count }, (_, k) => v.getUint16(k * 2));
}

/** A reader of the ROM's levels by `enum LevelId`, with the grouped objects' defaults from its game data. */
export function levelReader(tree: AssetTree, groupedDefaults: GroupedDefaults): (level: number) => ConkerLevelData {
    return level => {
        const models = tree.file(C.ROM_BANK_04, level);
        if (!models) throw new Error(`level ${level} has no level models`);
        const entries = fileEntries(models);
        const mesh = entries[MESH_MODEL];
        if (!mesh) throw new Error(`level ${level} has no level mesh (model ${MESH_MODEL})`);
        /* level_loadModels leaves display list 3 NULL without model 3, and collision_addDlTris adds nothing for NULL */
        const hidden = entries[HIDDEN_COLLISION_MODEL] ?? null;
        const spawns = tree.file(C.ROM_BANK_0C, level, SPAWN_POINTS_ENTRY);
        if (!spawns) throw new Error(`level ${level} has no spawn points (bank 0x0C entry ${SPAWN_POINTS_ENTRY})`);
        const ungrouped = tree.file(C.ROM_BANK_0B, level);
        const grouped = tree.file(C.ROM_BANK_0C, level, GROUPED_OBJECTS_ENTRY);
        const zones = tree.file(C.ROM_BANK_0C, level, ZONES_ENTRY);
        const zoneRecords = zones ? readTriggerZones(zones) : [];
        const spawnTable = tree.file(C.ROM_BANK_0E, level);
        const ungroupedObjects = ungrouped ? readObjectSpawns(ungrouped) : [];
        const groupedObjects = grouped ? readObjectSpawns(grouped) : [];
        const objectModels = { level: entries, object: (id: number) => tree.file(C.ROM_BANK_03, id), grouped: groupedDefaults };
        return {
            triangles: [...modelTriangles(mesh, 'mesh'), ...(hidden ? modelTriangles(hidden, 'hidden') : [])],
            objects: [...objectTriangles(ungroupedObjects, 'ungrouped', objectModels), ...objectTriangles(groupedObjects, 'grouped', objectModels)],
            spawns: readSpawnPoints(spawns),
            water: [
                ...propWater(ungroupedObjects, 'ungrouped', entries),
                ...propWater(groupedObjects, 'grouped', entries),
                ...zoneWater(zoneRecords),
            ],
            laterWater: laterWater(
                [
                    { list: 'ungrouped', objects: ungroupedObjects },
                    { list: 'grouped', objects: groupedObjects },
                ],
                zoneRecords,
                entries,
                () =>
                    readLevelTasks(tree, level).map(id => {
                        const script = tree.file(C.ROM_BANK_14, id);
                        if (!script) throw new Error(`level ${level}: task ${id} has no script`);
                        return { id, ...targetCommands(script, level) };
                    }),
            ),
            cash: spawnTable ? readCashRecords(spawnTable) : [],
            contextPads: contextPads(zoneRecords),
        };
    };
}

/** Whether the ROM has level models for a level: cheap, it unpacks nothing. */
export const hasLevelModels = (tree: AssetTree, level: number): boolean => tree.has(C.ROM_BANK_04, level);

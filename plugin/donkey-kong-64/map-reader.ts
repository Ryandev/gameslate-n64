/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { assetReader, gunzipAsset, type AssetSegment } from './asset-table.js';
import { readFloors, readMapHeader, readSpawnPoints, readWalls, readWaterSurfaces, type FloorSurface, type SpawnPoint, type Surface } from './collision.js';
import { objectFloors, readModelCollision, readPlacements, type ModelCollision } from './objects.js';

/*
 * A map from the ROM, along the game's load path (mapLoadLevel's GAME_MODE_PLAY branch,
 * src/global/450_main_loop.c): assetLoad(1, map) is the map file, whose header mapHeaderLoad
 * reads; collisionInitStaticCache loads table 2 (the walls) and collisionBuildCellTable table 3
 * (the floors), each gunzipped when the header says; effectWaterInitNodes reads the
 * water surfaces from the map file; playerLoadSpawnerAsset loads table 0x17 (the
 * spawn points); the setup, table 9, places the map's models, each a file of table 4
 * (modelSlotsLoadMap, modelSlotInitFromAsset), whose floors objects.ts reads. Tables 1, 4 and 9
 * are stored gzipped (sAssetTableCompressed), and table 0x1A's asset n is table n's unpacked
 * sizes, a u32 per asset (assetInitTables).
 */

const MAP_FILES = 1;
const WALLS = 2;
const FLOORS = 3;
const MODELS = 4;
const SETUPS = 9;
const SPAWN_POINTS = 0x17;
const UNPACKED_SIZES = 0x1a;

export interface DkMapData {
    /** the map's own collision: floors, water, hazards and walls */
    surfaces: Surface[];
    /** the floors of the models its setup places (objects.ts) */
    objects: FloorSurface[];
    exits: SpawnPoint[];
}

/** A reader of the ROM's maps by map id; it reads each asset table once. */
export function mapReader(rom: Uint8Array, segment: AssetSegment): (mapId: number) => DkMapData {
    const asset = assetReader(rom, segment);
    /* a gzipped table's asset, unpacked to the size its table of sizes gives; null when the entry is empty */
    const unpacked = (table: number, plural: string, noun: string) => {
        const sizes = asset(UNPACKED_SIZES, table);
        if (!sizes) throw new Error(`the ${plural} have no table of unpacked sizes`);
        const view = new DataView(sizes.buffer, sizes.byteOffset, sizes.byteLength);
        return (index: number, name: string): Uint8Array | null => {
            if ((index + 1) * 4 > sizes.length) throw new Error(`${noun} ${index} is past the table of unpacked sizes`);
            const bytes = asset(table, index);
            return bytes && gunzipAsset(bytes, view.getUint32(index * 4), name);
        };
    };
    const mapFile = unpacked(MAP_FILES, 'map files', 'map');
    const setup = unpacked(SETUPS, 'setups', 'the setup of map');
    const modelFile = unpacked(MODELS, 'models', 'model');
    const models = new Map<number, ModelCollision | null>();
    const modelOf = (type: number) => {
        if (models.has(type)) return models.get(type) ?? null;
        const what = `model ${type}`;
        /* modelSlotInitFromAsset reads the header of whatever assetLoad returns: no file is a misread */
        const bytes = modelFile(type, what);
        if (!bytes) throw new Error(`${what} has no file`);
        const model = readModelCollision(bytes, what);
        models.set(type, model);
        return model;
    };
    const stored = (table: number, mapId: number, what: string) => {
        const bytes = asset(table, mapId);
        if (!bytes) throw new Error(`map ${mapId} has no ${what}`);
        return bytes;
    };
    return mapId => {
        const file = mapFile(mapId, `map ${mapId}'s file`);
        if (!file) throw new Error(`map ${mapId} has no map file`);
        const header = readMapHeader(file);
        const unpack = (bytes: Uint8Array, size: number | null, what: string) => (size === null ? bytes : gunzipAsset(bytes, size, what));
        const walls = unpack(stored(WALLS, mapId, 'walls'), header.wallBytes, `map ${mapId}'s walls`);
        const floors = unpack(stored(FLOORS, mapId, 'floors'), header.floorBytes, `map ${mapId}'s floors`);
        return {
            surfaces: [...readFloors(floors, header.floorCells), ...readWaterSurfaces(file), ...readWalls(walls, header.wallCells)],
            /* modelSlotsLoadMap takes a map with no setup as one placing nothing */
            objects: objectFloors(readPlacements(setup(mapId, `map ${mapId}'s setup`)), modelOf),
            exits: readSpawnPoints(asset(SPAWN_POINTS, mapId)),
        };
    };
}

/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { assetReader, gunzipAsset, type AssetSegment } from './asset-table.js';
import { readFloors, readMapHeader, readSpawnPoints, readWalls, readWaterSurfaces, type SpawnPoint, type Surface } from './collision.js';

/*
 * A map from the ROM, along the game's load path (mapLoadLevel's GAME_MODE_PLAY branch,
 * src/global/450_main_loop.c): assetLoad(1, map) is the map file, whose header mapHeaderLoad
 * reads; collisionInitStaticCache loads table 2 (the walls) and collisionBuildCellTable table 3
 * (the floors), each gunzipped when the header says; effectWaterInitNodes reads the
 * water surfaces from the map file; playerLoadSpawnerAsset loads table 0x17 (the
 * spawn points). Table 1 is stored gzipped (sAssetTableCompressed), and its unpacked sizes are
 * table 0x1A's asset 1, a u32 per map (assetInitTables).
 */

const MAP_FILES = 1;
const WALLS = 2;
const FLOORS = 3;
const SPAWN_POINTS = 0x17;
const UNPACKED_SIZES = 0x1a;

export interface DkMapData {
    surfaces: Surface[];
    exits: SpawnPoint[];
}

/** A reader of the ROM's maps by map id; it reads each asset table once. */
export function mapReader(rom: Uint8Array, segment: AssetSegment): (mapId: number) => DkMapData {
    const asset = assetReader(rom, segment);
    const sizes = asset(UNPACKED_SIZES, MAP_FILES);
    if (!sizes) throw new Error('the map files have no table of unpacked sizes');
    const sizeView = new DataView(sizes.buffer, sizes.byteOffset, sizes.byteLength);
    const stored = (table: number, mapId: number, what: string) => {
        const bytes = asset(table, mapId);
        if (!bytes) throw new Error(`map ${mapId} has no ${what}`);
        return bytes;
    };
    return mapId => {
        if ((mapId + 1) * 4 > sizes.length) throw new Error(`map ${mapId} is past the table of unpacked sizes`);
        const file = gunzipAsset(stored(MAP_FILES, mapId, 'map file'), sizeView.getUint32(mapId * 4), `map ${mapId}'s file`);
        const header = readMapHeader(file);
        const unpack = (bytes: Uint8Array, size: number | null, what: string) => (size === null ? bytes : gunzipAsset(bytes, size, what));
        const walls = unpack(stored(WALLS, mapId, 'walls'), header.wallBytes, `map ${mapId}'s walls`);
        const floors = unpack(stored(FLOORS, mapId, 'floors'), header.floorBytes, `map ${mapId}'s floors`);
        return {
            surfaces: [...readFloors(floors, header.floorCells), ...readWaterSurfaces(file), ...readWalls(walls, header.wallCells)],
            exits: readSpawnPoints(asset(SPAWN_POINTS, mapId)),
        };
    };
}

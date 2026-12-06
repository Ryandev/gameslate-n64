/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { assetReader, gunzipAsset, type AssetSegment } from './asset-table.js';
import { readFloors, readMapHeader, readSpawnPoints, readWalls, readWaterSurfaces, type FloorSurface, type SpawnPoint, type Surface } from './collision.js';
import type { MapLandmark } from '@gameslate/sdk';
import { collectiblePins, type MapPlacements } from './collectibles.js';
import { checkMaplessGivenOnce } from './scripted.js';
import { exitLabels, loadingZones, type LoadingZone } from './exits.js';
import { readGlobalTables } from './global-data.js';
import { getMap, MAP_COUNT } from './maps.js';
import { objectFloors, readModelCollision, readPlacements, type ModelCollision } from './objects.js';
import { readModelScripts, readPathRewards } from './scripts.js';
import { readActorRecords, readSpawnNodes, readVolumeTriggers } from './setup.js';

/*
 * A map from the ROM, along the game's load path (mapLoadLevel's GAME_MODE_PLAY branch,
 * src/global/450_main_loop.c): assetLoad(1, map) is the map file, whose header mapHeaderLoad
 * reads; collisionInitStaticCache loads table 2 (the walls) and collisionBuildCellTable table 3
 * (the floors), each gunzipped when the header says; effectWaterInitNodes reads the
 * water surfaces from the map file; playerLoadSpawnerAsset loads table 0x17 (the
 * spawn points); the setup, table 9, places the map's models, each a file of table 4
 * (modelSlotsLoadMap, modelSlotInitFromAsset), whose floors objects.ts reads; table 0xA holds the
 * placed models' scripts (csScriptLoad) and table 8 the map's camera paths (camInit), which
 * scripts.ts reads for what they hand out. Tables 1, 4, 8, 9 and 0xA are stored gzipped
 * (sAssetTableCompressed), and table 0x1A's asset n is table n's unpacked
 * sizes, a u32 per asset (assetInitTables).
 */

const MAP_FILES = 1;
const WALLS = 2;
const FLOORS = 3;
const MODELS = 4;
const CAMERA_PATHS = 8;
const SETUPS = 9;
const MODEL_SCRIPTS = 0xa;
const SPAWN_NODES = 0x10;
const TRIGGERS = 0x12;
const SPAWN_POINTS = 0x17;
const UNPACKED_SIZES = 0x1a;

export interface DkMapData {
    /** the map's own collision: floors, water, hazards and walls */
    surfaces: Surface[];
    /** the floors of the models its setup places (objects.ts) */
    objects: FloorSurface[];
    exits: SpawnPoint[];
    /** the exits a loading zone leads to, named by where (exits.ts) */
    exitLabels: Map<number, string>;
    /** the collectibles it places, each with its save bit (collectibles.ts) */
    collectibles: MapLandmark[];
}

/* modelTypeCountsInit and actorListInitOffsets walk every map's setup, 0 to 0xDC */
const SETUP_MAPS = MAP_COUNT;
/* getMap throws for a zone to a map the game can't load: none in the US ROM */
const nameOfMap = (map: number) => getMap(map).name;

/** What a map takes from every map: its collectibles' pins and every loading zone (exits.ts). */
export interface MapIndex {
    pins: ReadonlyMap<number, MapLandmark[]>;
    zones: LoadingZone[];
}

/* a gzipped table's asset, unpacked to the size its table of sizes gives; null when the entry is empty */
function unpackedReader(asset: ReturnType<typeof assetReader>) {
    return (table: number, plural: string, noun: string) => {
        const sizes = asset(UNPACKED_SIZES, table);
        if (!sizes) throw new Error(`the ${plural} have no table of unpacked sizes`);
        const view = new DataView(sizes.buffer, sizes.byteOffset, sizes.byteLength);
        return (index: number, name: string): Uint8Array | null => {
            if ((index + 1) * 4 > sizes.length) throw new Error(`${noun} ${index} is past the table of unpacked sizes`);
            const bytes = asset(table, index);
            return bytes && gunzipAsset(bytes, view.getUint32(index * 4), name);
        };
    };
}

/**
 * The collectibles of every map and every loading zone, read from every map's setup, spawn nodes
 * and triggers: their save bits and the exits' names count across maps.
 */
export function readMapIndex(rom: Uint8Array, segment: AssetSegment): MapIndex {
    const unpacked = unpackedReader(assetReader(rom, segment));
    const setup = unpacked(SETUPS, 'setups', 'the setup of map');
    const spawnNodes = unpacked(SPAWN_NODES, 'spawn nodes', 'the spawn nodes of map');
    const triggers = unpacked(TRIGGERS, 'triggers', 'the triggers of map');
    const scripts = unpacked(MODEL_SCRIPTS, 'model scripts', 'the model scripts of map');
    const cameraPaths = unpacked(CAMERA_PATHS, 'camera paths', 'the camera paths of map');
    const tables = readGlobalTables(rom);
    const maps: MapPlacements[] = [];
    const zones: LoadingZone[] = [];
    for (let map = 0; map < SETUP_MAPS; map++) {
        const setupBytes = setup(map, `map ${map}'s setup`);
        maps.push({
            map,
            placements: readPlacements(setupBytes),
            actors: readActorRecords(setupBytes, `map ${map}'s setup`),
            spawnNodes: readSpawnNodes(spawnNodes(map, `map ${map}'s spawn nodes`), `map ${map}'s spawn nodes`),
            scripts: readModelScripts(scripts(map, `map ${map}'s model scripts`), `map ${map}'s model scripts`),
            pathRewards: readPathRewards(cameraPaths(map, `map ${map}'s camera paths`), `map ${map}'s camera paths`),
        });
        for (const zone of loadingZones(map, readVolumeTriggers(triggers(map, `map ${map}'s triggers`), `map ${map}'s triggers`), tables.hooks)) zones.push(zone);
    }
    const pins = collectiblePins(tables, maps);
    checkMaplessGivenOnce(pins);
    return { pins, zones };
}

/** A reader of the ROM's maps by map id; it reads each asset table once, and the index when a map is first read. */
export function mapReader(rom: Uint8Array, segment: AssetSegment, indexOf: () => MapIndex): (mapId: number) => DkMapData {
    const asset = assetReader(rom, segment);
    const unpacked = unpackedReader(asset);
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
    let index: MapIndex | null = null;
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
        const exits = readSpawnPoints(asset(SPAWN_POINTS, mapId));
        index ??= indexOf();
        const { pins, zones } = index;
        /* readMapIndex pins every map with a setup, an empty list for one with nothing: a gap is a misread */
        const collectibles = pins.get(mapId);
        if (!collectibles) throw new Error(`map ${mapId} is missing from the collectibles' index`);
        return {
            surfaces: [...readFloors(floors, header.floorCells), ...readWaterSurfaces(file), ...readWalls(walls, header.wallCells)],
            /* modelSlotsLoadMap takes a map with no setup as one placing nothing */
            objects: objectFloors(readPlacements(setup(mapId, `map ${mapId}'s setup`)), modelOf),
            exits,
            exitLabels: exitLabels(mapId, exits, zones, nameOfMap),
            collectibles,
        };
    };
}

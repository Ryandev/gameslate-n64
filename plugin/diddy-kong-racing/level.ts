/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors) */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { assetSection, findAssetTable, offsetTable, tableItem, unzipAsset } from './asset-table.js';
import { readLevelModel, surfaceKind, type DkrSurface } from './level-model.js';
import { headerLookup, readGoldenBalloons, readMapEntries, readSetupPoints, readTajBalloons, type GoldenBalloon, type MapEntry, type SetupPoint, type TajBalloon } from './object-map.js';
import { readLevelThings, type LevelThings } from './level-things.js';
import { readObjectCollision, type Triangle } from './object-model.js';
import { placementMatrix, placePoint, readSolidObjects, type SolidObject } from './solid-objects.js';

/*
 * A level from the ROM, along the game's load path (level_load, game.c → init_track, tracks.c):
 * the level header (ASSET_LEVEL_HEADERS, by map id) names its geometry (an index into
 * ASSET_LEVEL_MODELS, unpacked by generate_track) and its two object maps, unkBA then
 * collectables (track_spawn_objects(…, 0) and (…, 1)). The first holds the setup points; both
 * spawn collidable objects, whose models (ASSET_OBJECT_MODELS, by the header's model ids) are
 * unpacked by object_model_init.
 *
 * generate_track, load_level_game and object_model_init fall back to model 0 or Central Area for
 * an index out of range; here that throws, since it means the ROM isn't the one these formats
 * were read from.
 */

export interface DkrLevel {
    /** the level model's surfaces */
    surfaces: DkrSurface[];
    /** the collidable objects, each with its surfaces where it spawns (solid-objects.ts) */
    objects: Array<{ solid: SolidObject; surfaces: DkrSurface[] }>;
    /** setup points for player 1 (racer 0), one per entrance */
    starts: SetupPoint[];
    /** the golden balloons lying in it */
    balloons: GoldenBalloon[];
    /** the ones Taj leaves, where they wait once his challenge is won */
    tajBalloons: TajBalloon[];
    /** keys, coins, ways out and the rest (level-things.ts) */
    things: LevelThings;
}

const H = 'struct LevelHeader';

/** A solid object's collision in the world, sorted by the game's normal as the level's is. */
export function objectToSurfaces(solid: SolidObject, model: readonly Triangle[]): DkrSurface[] {
    const m = placementMatrix(solid.placement);
    return model.flatMap(t => {
        const corners: Triangle = [placePoint(m, t[0]), placePoint(m, t[1]), placePoint(m, t[2])];
        const kind = surfaceKind(corners, false);
        return kind ? [{ kind, corners }] : [];
    });
}

/** A reader of the ROM's levels by map id; it reads the asset tables once. */
export function levelReader(rom: Uint8Array): (mapId: number) => DkrLevel {
    const table = findAssetTable(rom);
    const section = (index: number) => assetSection(table, index);
    const headerOffsets = offsetTable(section(C.ASSET_LEVEL_HEADERS_TABLE));
    if (headerOffsets.length - 1 !== C.ASSET_LEVEL_HEADERS_COUNT)
        throw new Error(`the ROM has ${headerOffsets.length - 1} level headers, not ${C.ASSET_LEVEL_HEADERS_COUNT}`);
    const headers = section(C.ASSET_LEVEL_HEADERS);
    const modelOffsets = offsetTable(section(C.ASSET_LEVEL_MODELS_TABLE));
    const models = section(C.ASSET_LEVEL_MODELS);
    const mapOffsets = offsetTable(section(C.ASSET_LEVEL_OBJECT_MAPS_TABLE));
    const maps = section(C.ASSET_LEVEL_OBJECT_MAPS);
    const headerOf = headerLookup(section(C.ASSET_LEVEL_OBJECT_TRANSLATION_TABLE), offsetTable(section(C.ASSET_OBJECT_HEADERS_TABLE)), section(C.ASSET_OBJECTS));
    const objectModelOffsets = offsetTable(section(C.ASSET_OBJECT_MODELS_TABLE));
    const objectModels = section(C.ASSET_OBJECT_MODELS);
    const collisionOf = new Map<number, Triangle[]>();
    const objectCollision = (modelId: number) => {
        const known = collisionOf.get(modelId);
        if (known) return known;
        const read = readObjectCollision(unzipAsset(tableItem(objectModels, objectModelOffsets, modelId, 'object model'), `object model ${modelId}`));
        collisionOf.set(modelId, read);
        return read;
    };
    /* track_spawn_objects spawns nothing from an empty map */
    const entriesOf = (index: number, what: string): MapEntry[] => {
        const packed = tableItem(maps, mapOffsets, index, 'object map');
        return packed.length === 0 ? [] : readMapEntries(unzipAsset(packed, what));
    };
    return mapId => {
        const header = tableItem(headers, headerOffsets, mapId, 'level header');
        if (header.length < SIZES[H]) throw new Error(`level header ${mapId} is ${header.length} bytes, not ${SIZES[H]}`);
        const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
        const model = unzipAsset(tableItem(models, modelOffsets, view.getInt16(O[`${H}.geometry`]), 'level model'), `level ${mapId}'s model`);
        const first = entriesOf(view.getInt16(O[`${H}.unkBA`]), `level ${mapId}'s object map`);
        const second = entriesOf(view.getInt16(O[`${H}.collectables`]), `level ${mapId}'s second object map`);
        const all = [...first, ...second];
        const solids = readSolidObjects(all, headerOf);
        return {
            surfaces: readLevelModel(model),
            objects: solids.map(solid => ({ solid, surfaces: objectToSurfaces(solid, objectCollision(solid.modelId)) })),
            starts: readSetupPoints(first, headerOf)
                .filter(p => p.racer === 0)
                .sort((a, b) => a.entrance - b.entrance),
            balloons: readGoldenBalloons(all, headerOf),
            tajBalloons: readTajBalloons(all, headerOf),
            things: readLevelThings(all, headerOf),
        };
    };
}

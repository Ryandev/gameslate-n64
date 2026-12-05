/*! Derived from DavidSM64/Diddy-Kong-Racing (CC0 1.0, its contributors) */
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { assetSection, findAssetTable, offsetTable, tableItem, unzipAsset } from './asset-table.js';
import { readLevelModel, type DkrSurface } from './level-model.js';
import { behaviourLookup, readSetupPoints, type SetupPoint } from './object-map.js';

/*
 * A level from the ROM, along the game's load path (level_load, game.c → init_track, tracks.c):
 * the level header (ASSET_LEVEL_HEADERS, by map id) names its geometry (an index into
 * ASSET_LEVEL_MODELS, unpacked by generate_track) and its first object map (unkBA, spawned by
 * track_spawn_objects(…, 0), which holds the setup points). The header's race_type decides
 * gIsInRace: a plain or boss race, the only levels the game can mirror.
 *
 * generate_track and load_level_game fall back to model 0 or Central Area for an index out of
 * range; here that throws, since it means the ROM isn't the one these formats were read from.
 */

export interface DkrLevel {
    surfaces: DkrSurface[];
    /** gIsInRace for this level */
    race: boolean;
    /** setup points for player 1 (racer 0), one per entrance */
    starts: SetupPoint[];
}

const H = 'struct LevelHeader';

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
    const behaviourOf = behaviourLookup(
        section(C.ASSET_LEVEL_OBJECT_TRANSLATION_TABLE),
        offsetTable(section(C.ASSET_OBJECT_HEADERS_TABLE)),
        section(C.ASSET_OBJECTS),
    );
    return mapId => {
        const header = tableItem(headers, headerOffsets, mapId, 'level header');
        if (header.length < SIZES[H]) throw new Error(`level header ${mapId} is ${header.length} bytes, not ${SIZES[H]}`);
        const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
        const raceType = view.getInt8(O[`${H}.race_type`]);
        const model = unzipAsset(tableItem(models, modelOffsets, view.getInt16(O[`${H}.geometry`]), 'level model'), `level ${mapId}'s model`);
        const packedMap = tableItem(maps, mapOffsets, view.getInt16(O[`${H}.unkBA`]), 'object map');
        /* track_spawn_objects spawns nothing from an empty map */
        const points = packedMap.length === 0 ? [] : readSetupPoints(unzipAsset(packedMap, `level ${mapId}'s object map`), behaviourOf);
        return {
            surfaces: readLevelModel(model),
            race: raceType === C.RACETYPE_DEFAULT || raceType === C.RACETYPE_BOSS,
            starts: points
                .filter(p => p.racer === 0)
                .sort((a, b) => a.entrance - b.entrance),
        };
    };
}

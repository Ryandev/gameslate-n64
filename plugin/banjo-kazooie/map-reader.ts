import type { MapLandmark } from '@gameslate/sdk';
import { assetReader, type AssetSegment } from './asset-table.js';
import { readModelBounds, readModelCollision, type BkSurface } from './collision.js';
import { cubeGrid, MAP_MODELS } from './map-models.js';
import { GIVEN } from './given.js';
import { overlayReader } from './overlays.js';
import { collectiblePins } from './pins.js';
import { propSurfaces } from './props.js';
import { readSetup, SETUP_ASSET_BASE, type BkExit, type BkWarpNode } from './setup.js';

/*
 * A map from the ROM, along the game's load path: mapModel_init loads the map's opaque and
 * translucent models (map-models.ts) and collides with both, and gsworld_load reads its setup
 * file, which places the exits, the warps, the model props (props.ts) and the collectibles (pins.ts). The opaque model always has
 * collision (mapModel_init keeps its list unchecked); a translucent one may have none.
 */

export interface BkMap {
    /** the map's own models */
    surfaces: BkSurface[];
    /** the model props its setup file places */
    props: BkSurface[];
    exits: BkExit[];
    /** the warp nodes Banjo sets off */
    warps: BkWarpNode[];
    /** the jiggies, honeycomb pieces, Mumbo tokens, Jinjos and notes its setup file places, the rewards its code hands out, and the lair's switches, barriers and cauldrons (pins.ts) */
    collectibles: MapLandmark[];
}

/** A reader of the ROM's maps by map id; it reads the asset table once. */
export function mapReader(rom: Uint8Array, segment: AssetSegment): (mapId: number) => BkMap {
    const asset = assetReader(rom, segment);
    const rewards = { table: GIVEN, overlays: overlayReader(rom) };
    return mapId => {
        const models = MAP_MODELS.get(mapId);
        if (!models) throw new Error(`map ${mapId} has no map model`);
        const opaqueModel = asset(models.opa);
        const opaque = readModelCollision(opaqueModel);
        if (!opaque) throw new Error(`map ${mapId}'s model ${models.opa} has no collision`);
        const translucent = models.xlu === null ? null : readModelCollision(asset(models.xlu));
        const setup = readSetup(asset(SETUP_ASSET_BASE + mapId));
        const grid = cubeGrid(models, readModelBounds(opaqueModel));
        return {
            surfaces: [...opaque, ...(translucent ?? [])],
            props: propSurfaces(setup.modelProps, asset),
            exits: setup.exits,
            warps: setup.warps,
            collectibles: collectiblePins(mapId, setup, grid, rewards),
        };
    };
}

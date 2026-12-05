import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId, readRom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import { US_ASSETS } from './asset-table.js';
import { mapReader, type DkMapData } from './map-reader.js';
import { mapToLocation } from './map.js';
import { MAPS } from './maps.js';

/*
 * Donkey Kong 64's maps, built from the player's own ROM on their PC: one location per named map
 * the kong walks on. Only the US ROM: the formats, the asset tables and the asset segment's place
 * are the decomp's, which builds that one.
 */

export const DK64_US = 'NDOE.0';
/* Donkey Kong 64's game code in any region and revision (NDOE US, NDOP Europe, NDOJ Japan) */
const DK64_CODE = /^NDO.\./;

/*
 * Named maps with no map drawn: the startup screens and the main menu read as title and menu, and
 * the intro story, the DK Rap and the level intros are cutscene maps, so none places the kong; the
 * arcade game and Jetpac are drawn flat on the screen, over the test map's file (their map file
 * entries redirect to map 0).
 */
const UNMAPPED: ReadonlySet<number> = new Set([
    C.MAP_STARTUP,
    C.MAP_MAIN_MENU,
    C.MAP_INTRO_STORY,
    C.MAP_DK_RAP,
    C.MAP_LEVEL_INTROS,
    C.MAP_ARCADE,
    C.MAP_JETPAC,
]);

/** The places with a map: the named maps the kong walks on. */
export const MAPPED_MAPS = MAPS.filter(m => !UNMAPPED.has(m.id));

/** One extractor per run: it keeps the ROM's asset tables between places. */
export function dk64Extractor(): AssetExtractor {
    let cached: { file: InputFile; map: (mapId: number) => DkMapData } | null = null;
    const mapOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === DK64_US);
        if (!file) throw new Error('no Donkey Kong 64 (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, map: mapReader(readRom(file).bytes, US_ASSETS) };
        return cached.map;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === DK64_US)) return { assets: MAPPED_MAPS.map(m => ({ id: m.slug, label: `${m.name} map` })), notes: [] };
            const other = ids.find(f => f.id && DK64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Donkey Kong 64 ${other.id}; maps are built from the US ROM (NDOE.0) only.`
                        : 'No Donkey Kong 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const place = MAPPED_MAPS.find(m => m.slug === id);
            if (!place) throw new Error(`no Donkey Kong 64 place ${id}`);
            const { drawing, location } = mapToLocation({ id, name: place.name }, mapOf(inputs)(place.id));
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

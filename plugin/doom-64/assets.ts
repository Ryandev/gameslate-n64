import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { readLevel } from './level.js';
import { levelToLocation } from './map.js';
import { MAPS, mapId, PLACES } from './places.js';
import { mapLumpName, mapWad, romWad, type Wad } from './wad.js';
import { peekBuildId, readRom } from '../rom.js';

/*
 * Doom 64's level maps, built from the player's own ROM on their PC: one floorplan and one location
 * per level, from the levels in the ROM's WAD. Only the US 1.0 ROM: the WAD's offset is its code's.
 */

export const D64_US = 'NDME.0';
/* Doom 64's game code in any region and revision */
const D64_CODE = /^NDM.\./;

/** One extractor per run: it keeps the ROM's WAD between levels. */
export function d64Extractor(): AssetExtractor {
    let cached: { file: InputFile; wad: Wad } | null = null;
    const wadOf = (inputs: readonly InputFile[]): Wad => {
        const file = inputs.find(f => peekBuildId(f) === D64_US);
        if (!file) throw new Error('no Doom 64 (US 1.0) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, wad: romWad(readRom(file).bytes, D64_US) };
        return cached.wad;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === D64_US))
                return { assets: MAPS.map((name, i) => ({ id: mapId(i + 1), label: `${name} map` })), notes: [] };
            const other = ids.find(f => f.id && D64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Doom 64 ${other.id}; maps are built from the US 1.0 ROM (NDME.0) only.`
                        : 'No Doom 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const map = MAPS.findIndex((_, i) => mapId(i + 1) === id) + 1;
            const name = PLACES.get(id);
            if (map < 1 || !name) throw new Error(`no level ${id}`);
            const level = readLevel(mapWad(wadOf(inputs), map), mapLumpName(map));
            const { drawing, location } = levelToLocation(level, { id, name });
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

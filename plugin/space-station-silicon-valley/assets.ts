import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { readLevel } from './level.js';
import { LEVELS, levelId } from './levels.js';
import { terrainToLocation } from './map.js';
import { placementsToPins } from './pins.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Space Station Silicon Valley's level maps, built from the player's own US ROM on their PC: one
 * floorplan and one location per level, from its terrain grid, pinned with the objects it places. Only the US ROM: the level table's
 * offset is its overlay's.
 */

export const SSV_US = 'NSVE.0';
/* the game's code in any region */
const SSV_CODE = /^NSV.\./;

/** One extractor per run: it keeps the ROM it read between levels. */
export function ssvExtractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === SSV_US);
        if (!file) throw new Error('no Space Station Silicon Valley (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === SSV_US))
                return { assets: [...LEVELS].map(([level, name]) => ({ id: levelId(level), label: `${name} map` })), notes: [] };
            const other = ids.find(f => f.id && SSV_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Space Station Silicon Valley ${other.id}; maps are built from the US ROM (NSVE.0) only.`
                        : 'No Space Station Silicon Valley ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const entry = [...LEVELS].find(([level]) => levelId(level) === id);
            if (!entry) throw new Error(`Space Station Silicon Valley has no level ${id}`);
            const [level, name] = entry;
            const { terrain, placements } = readLevel(romOf(inputs).bytes, level);
            const { drawing, location } = terrainToLocation(terrain, { id, name, pins: placementsToPins(level, placements, id) });
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

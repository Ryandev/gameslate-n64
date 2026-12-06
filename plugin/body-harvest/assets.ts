import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { readLevelTables } from './level-tables.js';
import { levelToLocation } from './map.js';
import { readMissionMap } from './missions.js';
import { levelPins } from './pins.js';
import { PLACES } from './places.js';
import { LEVELS } from './source.js';
import { readLevel } from './terrain.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Body Harvest's level maps, built from the player's own US ROM on their PC: one floorplan and one
 * location per level, from its height map, with its vehicles, signposts and mission targets as
 * pins. Only the US ROM: the level table's offset is its code's.
 */

export const BH_US = 'NBHE.0';
/* Body Harvest's game code in any region */
const BH_CODE = /^NBH.\./;

/** One extractor per run: it keeps the ROM it read between levels. */
export function bhExtractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === BH_US);
        if (!file) throw new Error('no Body Harvest (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === BH_US)) return { assets: [...LEVELS.values()].map(id => ({ id, label: `${PLACES[id]} map` })), notes: [] };
            const other = ids.find(f => f.id && BH_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Body Harvest ${other.id}; maps are built from the US ROM (NBHE.0) only.`
                        : 'No Body Harvest ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const entry = [...LEVELS].find(([, place]) => place === id);
            if (!entry) throw new Error(`Body Harvest has no level ${id}`);
            const [level, place] = entry;
            const rom = romOf(inputs);
            const { ground, tablesAt } = readLevel(rom, level);
            const tables = readLevelTables(rom, tablesAt);
            const pins = levelPins(tables, readMissionMap(tables.missions), ground, id);
            const { drawing, location } = levelToLocation(ground, { id, name: PLACES[place], pins });
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { BOARDS } from './data.js';
import { boardToLocation } from './map.js';
import { readBoardSpaces } from './spaces.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/* Mario Party's board maps, built on the player's PC from their own US ROM (`CLBE.0`): the eight
 * boards, the tutorial board and Mini-Game Stadium. */

export const MP1_US = 'CLBE.0';
const MP1_CODE = /^CLB.\./;

export function mp1Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === MP1_US);
        if (!file) throw new Error('no Mario Party (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === MP1_US)) return { assets: BOARDS.map(b => ({ id: b.slug, label: `${b.name} map` })), notes: [] };
            const other = ids.find(f => f.id && MP1_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Mario Party ${other.id}; maps are built from the US ROM (CLBE.0) only.`
                        : 'No Mario Party ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const spec = BOARDS.find(b => b.slug === id);
            if (!spec) throw new Error(`no Mario Party board ${id}`);
            const { drawing, location } = boardToLocation(spec, readBoardSpaces(romOf(inputs), spec.spacesFile, id));
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

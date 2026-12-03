import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { MP3_BOARD_SPECS, readMp3Board } from './masu.js';
import { boardToLocation } from './map.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Mario Party 3's board & Duel maps, built clean-room on the player's PC from their own US ROM
 * (`NMVE.0`): all 6 Party boards, the Tutorial board, and all 7 Duel maps.
 */

export const MP3_US = 'NMVE.0';
const MP3_CODE = /^NMV.\./;

export function mp3Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === MP3_US);
        if (!file) throw new Error('no Mario Party 3 (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === MP3_US)) {
                return {
                    assets: MP3_BOARD_SPECS.map(spec => ({ id: spec.id, label: `${spec.name} map` })),
                    notes: [],
                };
            }
            const other = ids.find(f => f.id && MP3_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Mario Party 3 ${other.id}; maps are built from the US ROM (NMVE.0) only.`
                        : 'No Mario Party 3 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const spec = MP3_BOARD_SPECS.find(s => s.id === id);
            if (!spec) throw new Error(`no Mario Party 3 board ${id}`);
            const board = readMp3Board(romOf(inputs), spec);
            const { drawing, location } = boardToLocation(board);
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

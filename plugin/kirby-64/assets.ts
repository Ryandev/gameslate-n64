import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { readK64StageRooms } from './level.js';
import { stageToLocation } from './map.js';
import { K64_STAGE_SPECS } from './stages.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Kirby 64: The Crystal Shards stage & boss room maps, built clean-room on the player's PC from
 * their own US ROM (`NK4E.0`): all 29 playable stages (174 rooms total).
 */

export const K64_US = 'NK4E.0';
const K64_CODE = /^NK4.\./;

export function k64Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === K64_US);
        if (!file) throw new Error('no Kirby 64 (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === K64_US)) {
                return {
                    assets: K64_STAGE_SPECS.map(spec => ({ id: spec.id, label: `${spec.name} map` })),
                    notes: [],
                };
            }
            const other = ids.find(f => f.id && K64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Kirby 64 ${other.id}; maps are built from the US ROM (NK4E.0) only.`
                        : 'No Kirby 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const spec = K64_STAGE_SPECS.find(s => s.id === id);
            if (!spec) throw new Error(`no Kirby 64 stage ${id}`);
            const rooms = readK64StageRooms(romOf(inputs), spec);
            const { drawings, location } = stageToLocation(spec, rooms);
            return [
                ...drawings.map(({ id: roomLayerId, drawing }): AssetOutput => ({ kind: 'floorplan', id: roomLayerId, drawing })),
                { kind: 'location', id, location },
            ];
        },
    };
}

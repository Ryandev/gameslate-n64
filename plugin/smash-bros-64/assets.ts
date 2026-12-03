import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId, readRom, type Rom } from '../rom.js';
import { SSB_LOCATION_SPECS } from './data.js';
import { ssbLocationToAssets } from './map.js';
import { readSsbLocationRooms, SsbRelocReader } from './stage.js';

/*
 * Super Smash Bros. (`NALE.0`) clean-room 2D stage extractor: builds all 19 location maps
 * (41 `GRKind` stages including all 12 Break the Targets and 12 Board the Platforms layouts)
 * directly from the player's own US ROM.
 */

export const SSB_US = 'NALE.0';
const SSB_CODE = /^NAL.\./;

export function ssbExtractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom; reader: SsbRelocReader } | null = null;
    const readerOf = (inputs: readonly InputFile[]): { rom: Rom; reader: SsbRelocReader } => {
        const file = inputs.find(f => peekBuildId(f) === SSB_US);
        if (!file) throw new Error('no Super Smash Bros. (US) ROM in the chosen files');
        if (cached?.file !== file) {
            const rom = readRom(file);
            cached = { file, rom, reader: new SsbRelocReader(rom) };
        }
        return { rom: cached.rom, reader: cached.reader };
    };

    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === SSB_US)) {
                return {
                    assets: SSB_LOCATION_SPECS.map(spec => ({ id: spec.id, label: `${spec.name} map` })),
                    notes: [],
                };
            }
            const other = ids.find(f => f.id && SSB_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Super Smash Bros. ${other.id}; maps are built from the US ROM (NALE.0) only.`
                        : 'No Super Smash Bros. ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const spec = SSB_LOCATION_SPECS.find(s => s.id === id);
            if (!spec) throw new Error(`no Super Smash Bros. stage ${id}`);
            const { rom, reader } = readerOf(inputs);
            const rooms = readSsbLocationRooms(reader, rom, spec);
            const { drawings, location } = ssbLocationToAssets(spec, rooms);
            return [
                ...drawings.map(
                    ({ id: layerId, drawing }): AssetOutput => ({ kind: 'floorplan', id: layerId, drawing }),
                ),
                { kind: 'location', id, location },
            ];
        },
    };
}

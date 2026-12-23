import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { mapToLocation } from './map.js';
import { Q64_MAPS } from './maps.js';
import { readMapThings } from './things.js';
import { readMapSubmaps } from './walls.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Quest 64's maps, built from the player's US ROM on their PC: one location per map (towns,
 * fields, houses, dungeons), a floorplan per submap. Only the US ROM: the table's address is the
 * decomp's, which builds that one.
 */

export const Q64_US = 'NETE.0';
/* Quest 64's game code with any region letter (NETE is the US) */
const Q64_CODE = /^NET.\./;

/** One extractor per run: it keeps the ROM it read between maps. */
export function q64Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === Q64_US);
        if (!file) throw new Error('no Quest 64 (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === Q64_US))
                return { assets: [...Q64_MAPS.values()].map(([id, name]) => ({ id, label: `${name} map` })), notes: [] };
            const other = ids.find(f => f.id && Q64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Quest 64 ${other.id}; maps are built from the US ROM (NETE.0) only.`
                        : 'No Quest 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const entry = [...Q64_MAPS].find(([, [slug]]) => slug === id);
            if (!entry) throw new Error(`no map ${id}`);
            const [map, [, name]] = entry;
            const rom = romOf(inputs);
            const { drawings, location } = mapToLocation({ id, map, name }, readMapSubmaps(rom, map, name), readMapThings(rom, map, name));
            return [
                ...drawings.map(({ id: drawingId, drawing }): AssetOutput => ({ kind: 'floorplan', id: drawingId, drawing })),
                { kind: 'location', id, location },
            ];
        },
    };
}

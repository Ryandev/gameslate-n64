import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { HM64_PLAYABLE_MAPS, readMapGrid, readMapRomRanges } from './grid.js';
import { gridToLocation } from './map.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';
import { buildItemIcons } from './item-icons.js';

/*
 * Harvest Moon 64's maps, extracted from the player's US ROM (NYWE.0) on their PC: one floorplan
 * per playable location (47 in total: farm, house, village, mountain, beach, shops, caves, winter
 * mine). Seasonal maps use their Spring base slice (note: Mountain 1's Winter lake freezes in map
 * 20, while the base floorplan shows its three-season shoreline).
 */

export const HM64_US = 'NYWE.0';
/* the pause screen's tool and key item pictures as the app's icons (item-icons.ts) */
export const ITEM_ICON_ASSET = 'item-icons';
const HM64_CODE = /^NYW.\./;

/** One extractor per run: caches the decoded ROM, and the loadMapAddresses table across all 47 maps. */
export function hm64Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom; ranges?: ReadonlyMap<number, readonly [number, number]> } | null = null;
    const romOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === HM64_US);
        if (!file) throw new Error('no Harvest Moon 64 (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached;
    };
    /* the map table is read only for a map: the icons don't need it */
    const mapRomOf = (inputs: readonly InputFile[]) => {
        const c = romOf(inputs);
        c.ranges ??= readMapRomRanges(c.rom);
        return { rom: c.rom, ranges: c.ranges };
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === HM64_US)) {
                return {
                    assets: [...HM64_PLAYABLE_MAPS.map(m => ({ id: m.id, label: `${m.name} map` })), { id: ITEM_ICON_ASSET, label: 'Icons (tools and key items)' }],
                    notes: [],
                };
            }
            const other = ids.find(f => f.id && HM64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Harvest Moon 64 ${other.id}; maps are built from the US ROM (NYWE.0) only.`
                        : 'No Harvest Moon 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === ITEM_ICON_ASSET) return buildItemIcons(romOf(inputs).rom.bytes);
            const spec = HM64_PLAYABLE_MAPS.find(m => m.id === id);
            if (!spec) throw new Error(`no map ${id}`);
            const { rom, ranges } = mapRomOf(inputs);
            const grid = readMapGrid(rom, spec.baseMap, spec.name, ranges);
            const { drawing, location } = gridToLocation({ id: spec.id, name: spec.name }, grid);
            return [
                { kind: 'floorplan', id: spec.id, drawing },
                { kind: 'location', id: spec.id, location },
            ];
        },
    };
}

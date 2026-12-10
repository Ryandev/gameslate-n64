import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId, readRom } from '../rom.js';
import { assetReader, US_ASSETS } from './asset-table.js';
import { buildHudIcons } from './hud-icons.js';
import { mapReader, type BkMap } from './map-reader.js';
import { mapToLocation } from './map.js';
import { BK_LOCATIONS } from './maps.js';

/*
 * Banjo-Kazooie's maps, built from the player's own ROM on their PC: one location per place the
 * reader reports (every map but the cutscene ones and file select). Only the US 1.0 ROM: the
 * formats, asset ids and the assets segment's place are the decomp's, which builds that one.
 */

export const BK_US = 'NBKE.0';
/* Banjo-Kazooie's game code in any region and revision (NBKE US, NBKP Europe, NBKJ Japan) */
const BK_CODE = /^NBK.\./;
/* the HUD's own pictures as the app's icons (hud-icons.ts) */
export const HUD_ICON_ASSET = 'hud-icons';

/** One extractor per run: it keeps the ROM's asset table between places. */
export function bkExtractor(): AssetExtractor {
    let cached: { file: InputFile; map: (mapId: number) => BkMap } | null = null;
    const mapOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === BK_US);
        if (!file) throw new Error('no Banjo-Kazooie (US 1.0) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, map: mapReader(readRom(file).bytes, US_ASSETS) };
        return cached.map;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === BK_US))
                return {
                    assets: [
                        ...BK_LOCATIONS.map(p => ({ id: p.slug, label: `${p.name} map` })),
                        { id: HUD_ICON_ASSET, label: 'Icons (the HUD\'s honeycombs, eggs, feathers, token, Jinjo and head)' },
                    ],
                    notes: [],
                };
            const other = ids.find(f => f.id && BK_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Banjo-Kazooie ${other.id}; maps are built from the US 1.0 ROM (NBKE.0) only.`
                        : 'No Banjo-Kazooie ROM found: choose your US 1.0 dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === HUD_ICON_ASSET) {
                const file = inputs.find(f => peekBuildId(f) === BK_US);
                if (!file) throw new Error('no Banjo-Kazooie (US 1.0) ROM in the chosen files');
                return buildHudIcons(assetReader(readRom(file).bytes, US_ASSETS));
            }
            const place = BK_LOCATIONS.find(p => p.slug === id);
            if (!place) throw new Error(`no Banjo-Kazooie place ${id}`);
            const { drawing, location } = mapToLocation({ id, name: place.name }, mapOf(inputs)(place.mapId));
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId, readRom } from '../rom.js';
import { findAssetTable } from './asset-table.js';
import { buildHudIcons } from './hud-icons.js';
import { levelReader, type DkrLevel } from './level.js';
import { levelToLocation } from './map.js';
import { DKR_PLACES } from './tracks.js';

/*
 * Diddy Kong Racing's maps, built from the player's own ROM on their PC: one location per place
 * the reader reports (every level but the cutscene ones). Only
 * the US 1.1 ROM: the formats and asset indices are the decomp's, which builds that one.
 */

export const DKR_US = 'NDYE.1';
/* Diddy Kong Racing's game code in any region and revision (NDYE US, NDYP Europe, NDYJ Japan) */
const DKR_CODE = /^NDY.\./;
/* the HUD's and menus' own pictures as the app's icons (hud-icons.ts) */
export const HUD_ICON_ASSET = 'hud-icons';

/** The places with a map: everything the reader reports as a location of its own. */
export const MAPPED_PLACES = DKR_PLACES.filter(p => p.kind !== 'scene');

/** One extractor per run: it keeps the ROM's asset tables between places. */
export function dkrExtractor(): AssetExtractor {
    let cached: { file: InputFile; level: (mapId: number) => DkrLevel } | null = null;
    const levelOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === DKR_US);
        if (!file) throw new Error('no Diddy Kong Racing (US 1.1) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, level: levelReader(readRom(file).bytes) };
        return cached.level;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === DKR_US))
                return {
                    assets: [
                        ...MAPPED_PLACES.map(p => ({ id: p.slug, label: `${p.name} map` })),
                        { id: HUD_ICON_ASSET, label: 'Icons (balloons, banana, trophy, key and amulets)' },
                    ],
                    notes: [],
                };
            const other = ids.find(f => f.id && DKR_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Diddy Kong Racing ${other.id}; maps are built from the US 1.1 ROM (NDYE.1) only.`
                        : 'No Diddy Kong Racing ROM found: choose your US 1.1 dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === HUD_ICON_ASSET) {
                const file = inputs.find(f => peekBuildId(f) === DKR_US);
                if (!file) throw new Error('no Diddy Kong Racing (US 1.1) ROM in the chosen files');
                return buildHudIcons(findAssetTable(readRom(file).bytes));
            }
            const place = MAPPED_PLACES.find(p => p.slug === id);
            if (!place) throw new Error(`no Diddy Kong Racing place ${id}`);
            const { drawing, location } = levelToLocation({ id, name: place.name }, levelOf(inputs)(place.mapId));
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

import type { AssetList, AssetOutput } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { peekBuildId } from './rom.js';
import { CHART_ID, chartLocations } from './sf64-chart.js';

/*
 * Star Fox 64's route chart, offered once the player has the US 1.0 ROM the live reader knows.
 * The chart is drawn from route facts, so nothing is read from the ROM beyond its header.
 */

export const SF64_US_1_0 = 'NFXE.0';

export function sf64Extractor(): AssetExtractor {
    return {
        listAssets(inputs): AssetList {
            return inputs.some(f => peekBuildId(f) === SF64_US_1_0)
                ? { assets: [{ id: CHART_ID, label: 'Lylat route chart' }], notes: [] }
                : { assets: [], notes: ['No Star Fox 64 (US 1.0) ROM found: choose your dump (.z64, .v64 or .n64).'] };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id !== CHART_ID) throw new Error(`no asset ${id}`);
            if (!inputs.some(f => peekBuildId(f) === SF64_US_1_0)) throw new Error('no Star Fox 64 (US 1.0) ROM');
            const { drawing, locations } = chartLocations();
            return [
                { kind: 'floorplan', id: CHART_ID, drawing },
                ...locations.map(([locationId, location]): AssetOutput => ({ kind: 'location', id: locationId, location })),
            ];
        },
    };
}

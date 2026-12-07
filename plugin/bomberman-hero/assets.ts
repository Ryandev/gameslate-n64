import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { mapToLocation } from './map.js';
import type { MapRecord } from './addresses.js';
import { isPlayMap, readMapRecords, readMapTriangles } from './maps.js';
import { mapLocationId } from './places.js';
import { placementsToPins, readPlacements } from './placements.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Bomberman Hero's stage maps, built from the player's own US ROM on their PC: one floorplan and
 * one location a map the game plays on, named by the planet, area and stage its record gives, with
 * pins for its gold bombs and treasures (placements.ts).
 * Only the US ROM: the tables' offsets are its code's.
 */

export const BMH_US = 'NBDE.0';
/* Bomberman Hero's game code in any region */
const BMH_CODE = /^NBD.\./;

/** A map's name: its planet, area and stage, and its number when another map shares them. */
export function mapName(record: MapRecord, records: readonly MapRecord[]): string {
    const place = `Planet ${record.planet}, area ${record.area}, stage ${record.stage}`;
    const shared = records.filter(r => isPlayMap(r) && r.planet === record.planet && r.area === record.area && r.stage === record.stage);
    return shared.length > 1 ? `${place} (map ${record.index.toString(16).toUpperCase().padStart(2, '0')})` : place;
}

/** One extractor per run: it keeps the ROM it read between maps. */
export function bmhExtractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom; records: MapRecord[] } | null = null;
    const romOf = (inputs: readonly InputFile[]) => {
        const file = inputs.find(f => peekBuildId(f) === BMH_US);
        if (!file) throw new Error('no Bomberman Hero (US) ROM in the chosen files');
        if (cached?.file !== file) {
            const rom = readRom(file);
            cached = { file, rom, records: readMapRecords(rom) };
        }
        return cached;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === BMH_US)) {
                const { records } = romOf(inputs);
                return { assets: records.filter(isPlayMap).map(r => ({ id: mapLocationId(r.index), label: `${mapName(r, records)} map` })), notes: [] };
            }
            const other = ids.find(f => f.id && BMH_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Bomberman Hero ${other.id}; maps are built from the US ROM (NBDE.0) only.`
                        : 'No Bomberman Hero ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const { rom, records } = romOf(inputs);
            const record = records.find(r => mapLocationId(r.index) === id);
            if (!record || !isPlayMap(record)) throw new Error(`Bomberman Hero has no stage map ${id}`);
            const pins = placementsToPins(record.index, readPlacements(rom, record.index), id);
            const { drawing, location } = mapToLocation(readMapTriangles(rom, record.index), { id, name: mapName(record, records), pins });
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

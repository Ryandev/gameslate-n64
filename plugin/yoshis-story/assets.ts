import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { YS_COURSE_SPECS } from './courses.js';
import { readYsCourseRooms } from './level.js';
import { courseToLocation } from './map.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Yoshi's Story course & area maps, built clean-room on the player's PC from their own US ROM
 * (`NYSE.0`): all 24 storybook courses (`p1-1` … `p6-4`, 120 playable rooms total).
 */

export const YS_US = 'NYSE.0';
const YS_CODE = /^NYS.\./;

export function ysExtractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === YS_US);
        if (!file) throw new Error("no Yoshi's Story (US) ROM in the chosen files");
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === YS_US)) {
                return {
                    assets: YS_COURSE_SPECS.map(spec => ({ id: spec.id, label: `${spec.name} map` })),
                    notes: [],
                };
            }
            const other = ids.find(f => f.id && YS_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Yoshi's Story ${other.id}; maps are built from the US ROM (NYSE.0) only.`
                        : "No Yoshi's Story ROM found: choose your US dump (.z64, .v64 or .n64).",
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const spec = YS_COURSE_SPECS.find(s => s.id === id);
            if (!spec) throw new Error(`no Yoshi's Story course ${id}`);
            const rooms = readYsCourseRooms(romOf(inputs), spec);
            const { drawings, location } = courseToLocation(spec, rooms);
            return [
                ...drawings.map(({ id: areaLayerId, drawing }): AssetOutput => ({ kind: 'floorplan', id: areaLayerId, drawing })),
                { kind: 'location', id, location },
            ];
        },
    };
}

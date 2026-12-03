import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { readRom, peekBuildId, type Rom } from '../rom.js';
import { readCourseLayouts } from './course.js';
import { COURSES } from './data.js';
import { courseToLocation } from './map.js';
import { readCourseTerrain } from './terrain.js';

/*
 * Wave Race 64's course maps, built from the player's own ROM on their PC: one floorplan and one
 * location per course. Only US rev1: the tables are the decomp's, which builds that one.
 */

export const WR64_US_REV1 = 'NWRE.1';
/* Wave Race 64's game code in any region and revision */
const WR64_CODE = /^NWR.\./;

/** One extractor per run: it keeps the ROM it read between courses. */
export function wr64Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === WR64_US_REV1);
        if (!file) throw new Error('no Wave Race 64 (US rev1) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === WR64_US_REV1))
                return { assets: COURSES.map(c => ({ id: c.id, label: `${c.name} map` })), notes: [] };
            const other = ids.find(f => f.id && WR64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Wave Race 64 ${other.id}; maps are built from the US rev1 ROM (NWRE.1) only.`
                        : 'No Wave Race 64 ROM found: choose your US rev1 dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            const course = COURSES.findIndex(c => c.id === id);
            const meta = COURSES[course];
            if (!meta) throw new Error(`no course ${id}`);
            const rom = romOf(inputs);
            const { drawing, location } = courseToLocation(readCourseLayouts(rom, course), readCourseTerrain(rom, course), {
                course,
                id,
                name: meta.name,
            });
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

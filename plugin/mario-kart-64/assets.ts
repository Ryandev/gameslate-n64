import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { COURSE_COUNT, readCourse } from './course.js';
import { CUPS, COURSES } from './data.js';
import { courseToLocation } from './map.js';
import { buildHudIcons } from './hud-icons.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Mario Kart 64's course maps, built from the player's own ROM on their PC: one floorplan and one
 * location per course. Only the US ROM: the offsets are the decomp's, which builds that one.
 */

export const MK64_US = 'NKTE.0';
/* Mario Kart 64's game code in any region (NKTE US, NKTP Europe, NKTJ Japan) */
const MK64_CODE = /^NKT.\./;
/* the item window's pictures and the drivers' portraits as the app's icons (hud-icons.ts) */
export const HUD_ICON_ASSET = 'hud-icons';

const cupOf = (courseId: number) => CUPS.find(cup => cup.courses.some(c => c === courseId))?.name ?? 'Battle';

/** One extractor per run: it keeps the ROM it read between courses. */
export function mk64Extractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === MK64_US);
        if (!file) throw new Error('no Mario Kart 64 (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === MK64_US))
                return {
                    assets: [
                        ...COURSES.slice(0, COURSE_COUNT).map(c => ({ id: c.id, label: `${c.name} map` })),
                        { id: HUD_ICON_ASSET, label: 'Icons (the items and the drivers)' },
                    ],
                    notes: [],
                };
            const other = ids.find(f => f.id && MK64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Mario Kart 64 ${other.id}; maps are built from the US ROM (NKTE.0) only.`
                        : 'No Mario Kart 64 ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === HUD_ICON_ASSET) return buildHudIcons(romOf(inputs));
            const courseId = COURSES.findIndex(c => c.id === id);
            const course = COURSES[courseId];
            if (!course || courseId >= COURSE_COUNT) throw new Error(`no course ${id}`);
            const { drawing, location } = courseToLocation(readCourse(romOf(inputs), courseId), {
                id,
                name: course.name,
                act: cupOf(courseId),
            });
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

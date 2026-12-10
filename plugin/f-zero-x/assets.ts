import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { courseId } from './source.js';
import { CONSTANTS as C } from './addresses.js';
import { COURSE_TABLE_ENTRIES, readCourse, trackOutline } from './course.js';
import { COURSES, CUPS, RACES_PER_CUP } from './data.js';
import { buildHudIcons } from './hud-icons.js';
import { courseToLocation } from './map.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * F-Zero X's course maps, built from the player's own ROM on their PC: one floorplan and one
 * location per cup course and Death Race. Only the US ROM: the course table's offset is the
 * decomp's, which builds that one. The X Cup's courses are generated per run and the edit
 * courses live on a 64DD disk, so neither is in the ROM to draw.
 */

export const FZX_US = 'CFZE.0';
/* the pilots' portraits and the "1st" marker as the app's icons (hud-icons.ts) */
export const HUD_ICON_ASSET = 'hud-icons';
/* F-Zero X's game code in any region (CFZE US, CFZP Europe, CFZJ Japan) */
const FZX_CODE = /^CFZ.\./;

/* the table entry's course id as the live reader names it (Death Race is entry 24, course 54) */
const courseOf = (entry: number) => (entry < COURSES.length ? entry : C.COURSE_DEATH_RACE);

const nameOf = (entry: number) => COURSES[entry]?.name ?? 'Death Race';
const cupOf = (entry: number) => CUPS[Math.floor(entry / RACES_PER_CUP)]?.name;

/** One extractor per run: it keeps the ROM it read between courses. */
export function fzxExtractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === FZX_US);
        if (!file) throw new Error('no F-Zero X (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === FZX_US))
                return {
                    assets: [
                        ...COURSE_TABLE_ENTRIES.map(entry => ({
                            id: courseId(courseOf(entry)),
                            label: `${nameOf(entry)} map`,
                        })),
                        { id: HUD_ICON_ASSET, label: 'Icons (the pilots and the place marker)' },
                    ],
                    notes: [],
                };
            const other = ids.find(f => f.id && FZX_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is F-Zero X ${other.id}; maps are built from the US ROM (CFZE.0) only.`
                        : 'No F-Zero X ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === HUD_ICON_ASSET) return buildHudIcons(romOf(inputs));
            const entry = COURSE_TABLE_ENTRIES.find(e => courseId(courseOf(e)) === id);
            if (entry === undefined) throw new Error(`no course ${id}`);
            const course = readCourse(romOf(inputs), entry);
            const cup = cupOf(entry);
            const { drawing, location } = courseToLocation(course, trackOutline(course), {
                id,
                name: nameOf(entry),
                ...(cup ? { act: cup } : {}),
            });
            return [
                { kind: 'floorplan', id, drawing },
                { kind: 'location', id, location },
            ];
        },
    };
}

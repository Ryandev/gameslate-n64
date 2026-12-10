import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { CONSTANTS as C } from './addresses.js';
import { COURSES, courseRecordIndex } from './data.js';
import { readHole, type Hole } from './hole.js';
import { buildGolferFaces } from './golfer-faces.js';
import { courseToLocation, MAIN_GROUND, MINI_GOLF_GROUND, type Ground } from './map.js';
import { peekBuildId, readRom, type Rom } from '../rom.js';

/*
 * Mario Golf's hole maps, built from the player's own US ROM on their PC: one location a course
 * (GameState.courseIndex), one floorplan a hole. The mini-golf rounds of a course share its course
 * record's 18 holes, so each round's location draws the same holes. Only the US ROM: the offsets are
 * the decomp's, which builds that one.
 */

export const MG64_US = 'NMFE.0';
/** the golfers' faces, built with the hole maps */
export const FACE_ICON_ASSET = 'golfer-faces';
/* Mario Golf's game code in any region (NMFE US, NMFP Europe, NMFJ Japan) */
const MG64_CODE = /^NMF.\./;

/** How a course is drawn: the ground its texels cover, how many holes it plays, and whether they shrink. */
export interface CourseLayout {
    ground: Ground;
    holeCount: number;
    /** GameState.isMiniGolf: the courses from MINI_GOLF_COURSE_INDEX up to the driving range */
    mini: boolean;
}

export function courseLayout(courseIndex: number): CourseLayout {
    if (!COURSES[courseIndex]) throw new Error(`Mario Golf has no course ${courseIndex}`);
    const mini = courseIndex >= C.MINI_GOLF_COURSE_INDEX && courseIndex < C.DRIVING_RANGE_COURSE_INDEX;
    /* the driving range plays its record's one hole, the rest all eighteen */
    const holeCount = courseIndex >= C.DRIVING_RANGE_COURSE_INDEX ? 1 : C.COURSE_HOLE_COUNT;
    return { ground: mini ? MINI_GOLF_GROUND : MAIN_GROUND, holeCount, mini };
}

/** The holes a course plays, read from the ROM. */
export function readCourseHoles(rom: Rom, courseIndex: number): Hole[] {
    const record = courseRecordIndex(courseIndex);
    const { holeCount, mini } = courseLayout(courseIndex);
    return Array.from({ length: holeCount }, (_, hole) => readHole(rom, record, hole, mini));
}

/** One extractor per run: it keeps the ROM it read between courses. */
export function mgExtractor(): AssetExtractor {
    let cached: { file: InputFile; rom: Rom } | null = null;
    const romOf = (inputs: readonly InputFile[]): Rom => {
        const file = inputs.find(f => peekBuildId(f) === MG64_US);
        if (!file) throw new Error('no Mario Golf (US) ROM in the chosen files');
        if (cached?.file !== file) cached = { file, rom: readRom(file) };
        return cached.rom;
    };
    return {
        listAssets(inputs): AssetList {
            const ids = inputs.map(f => ({ name: f.name, id: peekBuildId(f) }));
            if (ids.some(f => f.id === MG64_US))
                return { assets: [...COURSES.map(c => ({ id: c.id, label: `${c.name} hole maps` })), { id: FACE_ICON_ASSET, label: "Icons (the golfers' faces)" }], notes: [] };
            const other = ids.find(f => f.id && MG64_CODE.test(f.id));
            return {
                assets: [],
                notes: [
                    other
                        ? `${other.name} is Mario Golf ${other.id}; maps are built from the US ROM (NMFE.0) only.`
                        : 'No Mario Golf ROM found: choose your US dump (.z64, .v64 or .n64).',
                ],
            };
        },
        buildAsset(id, inputs): AssetOutput[] {
            if (id === FACE_ICON_ASSET) return buildGolferFaces(romOf(inputs));
            const courseIndex = COURSES.findIndex(c => c.id === id);
            const course = COURSES[courseIndex];
            if (!course) throw new Error(`Mario Golf has no course ${id}`);
            const { drawings, location } = courseToLocation({ id, name: course.name, ground: courseLayout(courseIndex).ground }, readCourseHoles(romOf(inputs), courseIndex));
            return [...drawings.map(({ id: layerId, drawing }): AssetOutput => ({ kind: 'floorplan', id: layerId, drawing })), { kind: 'location', id, location }];
        },
    };
}

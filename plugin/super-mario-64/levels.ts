/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { CONSTANTS as C } from './addresses.js';
import { courseByNum } from './stars.js';

/*
 * Which of the pack's places each level is in, from levels/level_defines.h (n64decomp/sm64):
 * level numbers are level_table.h's order, and a level's course is its DEFINE_LEVEL's. A course
 * level's place is its course, found as the reader finds it (courseByNum); the castle's three
 * levels (COURSE_NONE) are their own places, and source.ts reads them from CASTLE_PLACES here.
 * The Bowser arenas are levels of their own that share their course with the stage before them.
 * The cake ending (LEVEL_ENDING) has no Mario to place, so no map.
 */

export interface Sm64Level {
    num: number;
    /** its course number (gCurrCourseNum in it), COURSE_NONE for the castle */
    course: number;
    /** the place the pack reports for it (a course slug or castle-*), which is the asset id */
    location: string;
    /** what its layers are named after when its place has several levels */
    name: string;
    /** its layers' ids start with this: the place's id, or another for a place's second level */
    key: string;
    /** names for its areas, where the area number says nothing */
    areaNames?: Readonly<Record<number, string>>;
}

/** The castle's levels and the places the reader reports for them. */
export const CASTLE_PLACES: ReadonlyMap<number, string> = new Map([
    [C.LEVEL_CASTLE, 'castle-inside'],
    [C.LEVEL_CASTLE_GROUNDS, 'castle-grounds'],
    [C.LEVEL_CASTLE_COURTYARD, 'castle-courtyard'],
]);

/* [level, course] for each level with a course: LEVEL_BBH is 4 and in COURSE_BBH (5), … */
const LEVEL_COURSE: ReadonlyArray<readonly [level: number, course: number]> = [
    [4, 5],
    [5, 4],
    [7, 6],
    [8, 8],
    [9, 1],
    [10, 10],
    [11, 11],
    [12, 3],
    [13, 13],
    [14, 14],
    [15, 15],
    [17, 16],
    [18, 22],
    [19, 17],
    [20, 24],
    [21, 18],
    [22, 7],
    [23, 9],
    [24, 2],
    [27, 19],
    [28, 20],
    [29, 21],
    [31, 23],
    [36, 12],
];

/* LEVEL_BOWSER_1..3: the arenas at the end of each Bowser stage, in its course */
const BOWSER_ARENAS: ReadonlyArray<readonly [level: number, course: number]> = [
    [30, 16],
    [33, 17],
    [34, 18],
];

function courseLevel(num: number, courseNum: number, arena: boolean): Sm64Level {
    const course = courseByNum(courseNum);
    if (!course) throw new Error(`no Super Mario 64 course ${courseNum}`);
    return arena
        ? { num, course: courseNum, location: course.slug, name: 'Bowser arena', key: `${course.slug}-arena` }
        : { num, course: courseNum, location: course.slug, name: course.name, key: course.slug };
}

const castleLevel = (num: number, name: string, areaNames?: Sm64Level['areaNames']): Sm64Level => {
    const location = CASTLE_PLACES.get(num);
    if (!location) throw new Error(`level ${num} is not the castle`);
    return { num, course: C.COURSE_NONE, location, name, key: location, ...(areaNames ? { areaNames } : {}) };
};

export const SM64_LEVELS: readonly Sm64Level[] = [
    /* castle_inside's areas, told apart by their floors: area 1 holds the lobby where MARIO_POS
     * starts Mario, area 2 the floors above it, area 3 the floors below it */
    castleLevel(C.LEVEL_CASTLE, 'Inside the Castle', { 1: 'Ground floor', 2: 'Upper floors', 3: 'Basement' }),
    castleLevel(C.LEVEL_CASTLE_GROUNDS, 'Castle Grounds'),
    castleLevel(C.LEVEL_CASTLE_COURTYARD, 'Castle Courtyard'),
    ...LEVEL_COURSE.map(([num, course]) => courseLevel(num, course, false)),
    ...BOWSER_ARENAS.map(([num, course]) => courseLevel(num, course, true)),
];

/** The places that have a map, in the order the pack's catalogue lists them. */
export const MAPPED_LOCATIONS: readonly string[] = [...new Set(SM64_LEVELS.map(l => l.location))];

/* gAreas holds 8 areas (area.c), so an area index is 0..7 */
const AREAS_PER_LEVEL = 8;

/** The `roomId` the reader reports and a layer lists: the level and its area in one number. */
export function roomOf(level: number, area: number): number {
    if (!Number.isInteger(area) || area < 0 || area >= AREAS_PER_LEVEL)
        throw new Error(`Super Mario 64 area ${area} is not 0..${AREAS_PER_LEVEL - 1}`);
    return level * AREAS_PER_LEVEL + area;
}

/**
 * The flag the reader sets, while Mario is in a room, for each red coin and secret a macro object
 * places there: whether it has been taken this visit. The macro list entry is the object's
 * identity (spawn_macro_objects keeps it as the object's respawnInfo), and its position names it.
 */
export const takenFlag = (room: number, x: number, y: number, z: number) => `taken_${room}_${x}_${y}_${z}`;

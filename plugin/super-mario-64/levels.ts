/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { CONSTANTS as C } from './addresses.js';
import { SM64_COURSES } from './stars.js';

/*
 * Which of the pack's places each level is in, from levels/level_defines.h (n64decomp/sm64): a
 * level's course is its DEFINE_LEVEL's course, and the castle's three levels (COURSE_NONE) are
 * their own places, as source.ts reports them. Level numbers are level_table.h's order. The
 * Bowser arenas are levels of their own that share their course with the stage before them.
 * The cake ending (LEVEL_ENDING) has no Mario to place, so no map.
 */

export interface Sm64Level {
    num: number;
    /** the place the pack reports for it (a course slug or castle-*), which is the asset id */
    location: string;
    /** what its layers are named after when its place has several levels */
    name: string;
    /** its layers' ids start with this: the place's id, or another for a place's second level */
    key: string;
    /** names for its areas, where the area number says nothing */
    areaNames?: Readonly<Record<number, string>>;
}

const LEVEL_COURSE: ReadonlyArray<readonly [level: number, course: string]> = [
    [4, 'bbh'],
    [5, 'ccm'],
    [7, 'hmc'],
    [8, 'ssl'],
    [9, 'bob'],
    [10, 'sl'],
    [11, 'wdw'],
    [12, 'jrb'],
    [13, 'thi'],
    [14, 'ttc'],
    [15, 'rr'],
    [17, 'bitdw'],
    [18, 'vcutm'],
    [19, 'bitfs'],
    [20, 'sa'],
    [21, 'bits'],
    [22, 'lll'],
    [23, 'ddd'],
    [24, 'wf'],
    [27, 'pss'],
    [28, 'cotmc'],
    [29, 'totwc'],
    [31, 'wmotr'],
    [36, 'ttm'],
];

/* LEVEL_BOWSER_1..3: the arenas at the end of each Bowser stage */
const BOWSER_ARENAS: ReadonlyArray<readonly [level: number, course: string, name: string]> = [
    [30, 'bitdw', 'Bowser arena'],
    [33, 'bitfs', 'Bowser arena'],
    [34, 'bits', 'Bowser arena'],
];

const courseName = (slug: string) => {
    const course = SM64_COURSES.find(c => c.slug === slug);
    if (!course) throw new Error(`no Super Mario 64 course ${slug}`);
    return course.name;
};

export const SM64_LEVELS: readonly Sm64Level[] = [
    /* castle_inside's areas, by their floors' heights in the US ROM: area 1's floors lie at
     * y -511..1280 (the lobby, MARIO_POS), area 2's at -275..4927, area 3's at -4606..384 */
    {
        num: C.LEVEL_CASTLE,
        location: 'castle-inside',
        name: 'Inside the Castle',
        key: 'castle-inside',
        areaNames: { 1: 'Ground floor', 2: 'Upper floors', 3: 'Basement' },
    },
    { num: C.LEVEL_CASTLE_GROUNDS, location: 'castle-grounds', name: 'Castle Grounds', key: 'castle-grounds' },
    { num: C.LEVEL_CASTLE_COURTYARD, location: 'castle-courtyard', name: 'Castle Courtyard', key: 'castle-courtyard' },
    ...LEVEL_COURSE.map(([num, slug]) => ({ num, location: slug, name: courseName(slug), key: slug })),
    ...BOWSER_ARENAS.map(([num, location, name]) => ({ num, location, name, key: `${location}-arena` })),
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

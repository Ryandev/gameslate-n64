import { CONSTANTS as C } from './addresses.js';
import { COURSES } from './data.js';

/*
 * The Time Attack records of the 24 cup courses, from gCourseInfos[course] (CourseInfo): timeRecord[0]
 * is the best of the five race times, bestTime the best lap, both in ms. Save_Load copies them from
 * the save at boot (save.c Save_LoadCourseRecord); a course with no record holds MAX_TIMER
 * (Save_InitCourseRecord). Before that load the bss reads 0. A
 * save can hold 0 for a best lap beside a set race time (a shared one does), so 0 alone isn't unloaded.
 */

export interface FzxRecord {
    raceMs: number;
    lapMs: number;
}

type CourseId = (typeof COURSES)[number]['id'];

export const raceRecordCounter = (course: CourseId) => `record_${course}`;
export const lapRecordCounter = (course: CourseId) => `best_lap_${course}`;
/** how many courses have a record: present once the save has loaded */
export const RECORDS_SET = 'records_set';

const NOT_LOADED = 0;

/** whether a course has a race record: streamed for all 24 once the save has loaded, so "none yet" isn't "not read" */
export const hasRecordFlag = (course: CourseId) => `has_record_${course}`;

/*
 * The records as read, or undefined while the save hasn't loaded. Save_Load copies the courses in
 * order, so a poll during the copy sees loaded courses, then unloaded ones, both of whose times read
 * 0: that's still loading. A real save can hold a best lap of 0 beside a set race time, so one 0
 * alone isn't "unloaded". A loaded course after an unloaded one means the read is wrong, and throws.
 * A poll between the last course's race time and its best lap shows that lap as 0 until the next.
 */
export function loadedRecords(records: readonly FzxRecord[]): readonly FzxRecord[] | undefined {
    const loaded = (r: FzxRecord) => r.raceMs !== NOT_LOADED || r.lapMs !== NOT_LOADED;
    const copying = records.findIndex(r => !loaded(r));
    if (copying === -1) return records;
    const stray = records.slice(copying + 1).filter(loaded).length;
    if (stray > 0) throw new Error(`F-Zero X's course records read course ${copying} as not yet loaded but ${stray} after it as loaded`);
    return undefined;
}

/*
 * MAX_TIMER is the game's own "no record". Any other time is shown as the save holds it, a hacked
 * one (0 ms, past the timer) too: the pinned build rules out a wrong read (decided 2026-12-17).
 */
const recordMs = (ms: number): number | undefined => (ms === C.MAX_TIMER ? undefined : ms);

/** Each course's hasRecordFlag; none before the save has loaded. */
export function recordFlags(records: readonly FzxRecord[] | undefined): Record<string, boolean> {
    if (!records) return {};
    return Object.fromEntries(
        records.map((r, i) => {
            const course = COURSES[i];
            if (!course) throw new Error(`F-Zero X has no course ${i}`);
            return [hasRecordFlag(course.id), recordMs(r.raceMs) !== undefined];
        }),
    );
}

/** A counter per record set, and how many courses have one; none before the save has loaded. */
export function recordCounters(records: readonly FzxRecord[] | undefined): Record<string, number> {
    if (!records) return {};
    if (records.length !== COURSES.length) throw new Error(`F-Zero X read ${records.length} course records for ${COURSES.length} courses`);
    const counters: Record<string, number> = {};
    let set = 0;
    records.forEach((r, i) => {
        const course = COURSES[i];
        if (!course) throw new Error(`F-Zero X has no course ${i}`);
        const race = recordMs(r.raceMs);
        const lap = recordMs(r.lapMs);
        if (race !== undefined) {
            counters[raceRecordCounter(course.id)] = race;
            set++;
        }
        if (lap !== undefined) counters[lapRecordCounter(course.id)] = lap;
    });
    return { ...counters, [RECORDS_SET]: set };
}

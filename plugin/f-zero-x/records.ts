import { CONSTANTS as C } from './addresses.js';
import { COURSES } from './data.js';

/*
 * The Time Attack records of the 24 cup courses, from gCourseInfos[course] (CourseInfo): timeRecord[0]
 * is the best of the five race times, bestTime the best lap, both in ms. Save_Load copies them from
 * the save at boot (save.c Save_LoadCourseRecord); a course with no record holds MAX_TIMER
 * (Save_InitCourseRecord). Before that load the bss reads 0, which no record can be.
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

/*
 * The records as read, or undefined while the save hasn't loaded. Save_Load copies the courses in
 * order, each one's race times before its best lap (Save_LoadCourseRecord), so a poll during the
 * copy sees loaded courses, then one whose best lap still reads 0, then unloaded ones: that's still
 * loading. A loaded course after an unloaded one means the read is wrong, and throws.
 */
export function loadedRecords(records: readonly FzxRecord[]): readonly FzxRecord[] | undefined {
    const copying = records.findIndex(r => r.lapMs === NOT_LOADED);
    if (copying === -1) return records;
    const stray = records.slice(copying + 1).filter(r => r.raceMs !== NOT_LOADED || r.lapMs !== NOT_LOADED).length;
    if (stray > 0) throw new Error(`F-Zero X's course records read course ${copying} as not yet loaded but ${stray} after it as loaded`);
    return undefined;
}

function recordMs(ms: number, what: string, course: string): number | undefined {
    if (ms === C.MAX_TIMER) return undefined;
    if (ms <= 0 || ms > C.MAX_TIMER) throw new Error(`F-Zero X's ${what} on ${course} reads ${ms} ms, which no time can be`);
    return ms;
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
        const race = recordMs(r.raceMs, 'record', course.name);
        const lap = recordMs(r.lapMs, 'best lap', course.name);
        if (race !== undefined) {
            counters[raceRecordCounter(course.id)] = race;
            set++;
        }
        if (lap !== undefined) counters[lapRecordCounter(course.id)] = lap;
    });
    return { ...counters, [RECORDS_SET]: set };
}

const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1000;

/** As the records screen draws a time: 1'23"456 */
export function formatRecord(ms: number): string {
    const minutes = Math.floor(ms / MS_PER_MINUTE);
    const seconds = Math.floor((ms % MS_PER_MINUTE) / MS_PER_SECOND);
    const thousandths = ms % MS_PER_SECOND;
    return `${minutes}'${String(seconds).padStart(2, '0')}"${String(thousandths).padStart(3, '0')}`;
}

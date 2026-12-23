/*! Derived from n64decomp/sm64 (CC0 1.0, n64decomp contributors) */
import { CONSTANTS as C } from './addresses.js';
import { SM64_LEVELS } from './levels.js';
import { SM64_COURSES } from './stars.js';

/*
 * Where Mario's cap is, from the file (save_file.c, interaction.c, cap.inc.c): with none of the
 * four flags he has it (init_mario gives it back). Blown off, it lies in the level capLevel names,
 * and is there again on a later visit. Loading the file moves it from Klepto's, Ukiki's or Mr.
 * Blizzard's course to them, and gives it back from any other; one that sinks goes to them too, from
 * another course to Klepto. The counter's value is capLevel for a cap on the ground (a level is
 * never 0), or one of the values below, past any level.
 */

export const CAP_WITH_MARIO = 0;
/* level_table.h stops short of 64 */
const WITH_KLEPTO = 100;
const WITH_UKIKI = 101;
const WITH_MR_BLIZZARD = 102;

const HOLDERS = [
    [C.SAVE_FLAG_CAP_ON_KLEPTO, WITH_KLEPTO],
    [C.SAVE_FLAG_CAP_ON_UKIKI, WITH_UKIKI],
    [C.SAVE_FLAG_CAP_ON_MR_BLIZZARD, WITH_MR_BLIZZARD],
] as const;

/** The cap counter's value, from the file's flags and capLevel. */
export function capWhereabouts(save: { flags: number; capLevel: number }): number {
    if ((save.flags & C.SAVE_FLAG_CAP_ON_GROUND) !== 0) return save.capLevel;
    return HOLDERS.find(([mask]) => (save.flags & mask) !== 0)?.[1] ?? CAP_WITH_MARIO;
}

const courseName = (slug: string) => {
    const course = SM64_COURSES.find(c => c.slug === slug);
    if (!course) throw new Error(`Super Mario 64 has no course ${slug}`);
    return course.name;
};
/* an arena is named by the course it ends */
const groundName = (level: (typeof SM64_LEVELS)[number]) => (level.course === C.COURSE_NONE ? level.name : courseName(level.location));

/** What the counter says, by its value. */
export const CAP_DISPLAY: Readonly<Record<string, string>> = {
    ...Object.fromEntries(SM64_LEVELS.map(level => [String(level.num), `On the ground: ${groundName(level)}`])),
    [CAP_WITH_MARIO]: 'Mario has it',
    [WITH_KLEPTO]: `Klepto has it: ${courseName('ssl')}`,
    [WITH_UKIKI]: `Ukiki has it: ${courseName('ttm')}`,
    [WITH_MR_BLIZZARD]: `A Mr. Blizzard has it: ${courseName('sl')}`,
};

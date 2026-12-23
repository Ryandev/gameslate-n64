import type { CollectibleSet } from '@gameslate/sdk';
import { COURSES, CUPS, RACES_PER_CUP } from './data.js';
import { hasRecordFlag, RECORDS_SET } from './records.js';

/*
 * The checklist Items' Courses with a Time Attack record opens (design rule 12): the 24 cup courses
 * under their cups, ticked once the save holds a race record. The game writes one when a Time Attack
 * race is finished (racer.c func_80089BD0, once the player's last lap ends).
 */

const LAST_CUP = CUPS.length - 1;
/* the Joker Cup's courses: common.c func_8007E2B4 opens it once each other cup is won on Standard or harder */
const JOKER_NEEDS = ' Opens once the Jack, Queen and King Cups are each won on Standard or harder.';

export const RECORDS_CHECKLIST: CollectibleSet = {
    id: 'time-attack-records',
    title: 'Time Attack records',
    noun: 'course',
    counter: RECORDS_SET,
    entries: COURSES.map((course, i) => {
        const cup = CUPS[Math.floor(i / RACES_PER_CUP)];
        if (!cup) throw new Error(`F-Zero X's course ${i} is in no cup`);
        return {
            id: `record-${course.id}`,
            name: course.name,
            locationName: cup.name,
            where: `Finish it in Time Attack.${cup === CUPS[LAST_CUP] ? JOKER_NEEDS : ''}`,
            collectedBy: { flag: hasRecordFlag(course.id) },
        };
    }),
};

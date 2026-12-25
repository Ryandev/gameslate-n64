import type { ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { courseName, CUPS, DRIVERS } from './data.js';
import { MK64_BATTLE, MK64_COURSE_NOTES, MK64_DRIVERS, MK64_HOW_TO_PLAY, MK64_MODES, MK64_WEIGHTS } from './manual-text.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): how to play, the drivers and
 * their weights, the cups and what each course throws at you, and the modes. The text is
 * manual-text.ts. A racer has no story to hold back, and the one thing it opens later, Extra
 * (mirror mode), is listed from the start by decision (pack.ts, 2026-12-01), so no entry here
 * takes a `revealWhen`.
 */

export const DRIVERS_SECTION_ID = 'drivers';

function howToPlay(): ReferenceSection {
    return {
        id: 'how_to_play',
        pad: 'n64',
        title: 'How to Play',
        intro: 'The Nintendo 64 controller, the getaway, sliding, items and getting out of trouble.',
        entries: MK64_HOW_TO_PLAY.map(h => ({
            id: `how_${h.id}`,
            title: h.title,
            summary: h.summary,
            ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
            ...(h.notes ? { notes: [...h.notes] } : {}),
        })),
    };
}

function drivers(): ReferenceSection {
    return {
        id: DRIVERS_SECTION_ID,
        title: 'Drivers',
        intro: 'Weight, not top speed, is what sets the eight drivers apart: it changes the getaway, the corners and every collision.',
        /* `icon`, not `item`: the save holds only the driver in use, so an item row would mark the
         * other seven missing */
        entries: DRIVERS.map((d): ReferenceEntry => {
            const t = MK64_DRIVERS[d.id];
            return { id: `driver_${d.id}`, title: d.name, icon: `driver_${d.id}`, summary: t.summary, notes: [...MK64_WEIGHTS[t.weight].notes] };
        }),
    };
}

function cups(): ReferenceSection {
    return {
        id: 'cups',
        title: 'Cups and courses',
        defaultOpen: true,
        intro: 'Four races to a cup. The Mushroom Cup is the gentle one, and the Special Cup’s courses are the longest and hardest.',
        entries: [
            ...CUPS.map(cup => ({
                id: cup.id,
                title: cup.name,
                rows: cup.courses.map((id, i) => ({ label: `Race ${i + 1}`, detail: courseName(id) })),
                notes: [...MK64_COURSE_NOTES[cup.id]],
            })),
            { id: 'battle_courses', title: 'Battle arenas', summary: MK64_BATTLE.summary, notes: [...MK64_BATTLE.notes] },
        ],
    };
}

/** Classes and modes: the pack's classes and Grand Prix scoring, then each mode. */
function modes(): ReferenceSection {
    return {
        id: 'modes',
        title: 'Classes and modes',
        entries: [
            {
                id: 'classes',
                title: 'Classes',
                notes: [
                    '50cc, 100cc and 150cc race the same courses faster each time.',
                    'Extra mirrors every course at 150cc speed. It opens once every cup has a 150cc gold trophy.',
                ],
            },
            {
                id: 'grand_prix',
                title: 'Grand Prix trophies',
                notes: ['Each cup is four races. Points go 9, 6, 3, 1 for 1st to 4th; the overall top three win gold, silver and bronze.'],
            },
            ...MK64_MODES.map(m => ({ id: `mode_${m.id}`, title: m.title, summary: m.summary, notes: [...m.notes] })),
        ],
    };
}

/** The Ref page before Items, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    return [howToPlay(), drivers(), cups(), modes()];
}

export const MK64_MANUAL: ReferenceSection[] = manualSections();

import { n64Theme } from '../n64-theme.js';
import { findHeldName, keyedIdName } from '../table-key.js';
import { formatDuration, type GamePack } from '@gameslate/sdk';
import { GAME_ID } from './source.js';
import { CLASSES, COURSES, CUPS, MODES, PILOTS, RACES_PER_CUP, SUPER_MACHINES } from './data.js';
import { RECORDS_CHECKLIST } from './checklists.js';
import { lapRecordCounter, raceRecordCounter, RECORDS_SET } from './records.js';

/*
 * What F-Zero X means to GameSlate: the pilot and machine, race counters, the four cups as
 * missions (a step per class, from gCupNumDifficultiesCleared), and a reference to the cups and
 * classes. Every condition names an id this file declares (the contract test checks).
 */

const cupCourses = (cup: number) => COURSES.slice(cup * RACES_PER_CUP, (cup + 1) * RACES_PER_CUP);

/* gCupNumDifficultiesCleared keeps only the hardest class won + 1 per cup (common.c), so a step
 * reads "this class or a harder one". The X Cup isn't in it, so it isn't a mission. */
const CLEARED_DISPLAY = Object.fromEntries([
    ['0', 'None'] as const,
    ...CLASSES.map((cls, i) => [String(i + 1), cls.name] as const),
]);

const missions = CUPS.map((cup, c) => ({
    id: `gp_${cup.id}`,
    title: cup.name,
    group: 'main' as const,
    section: 'Grand Prix',
    detail: `${cupCourses(c).map(course => course.name).join(', ')}.`,
    done: { counter: `cleared_${cup.id}`, gte: CLASSES.length },
    steps: CLASSES.map((cls, i) => ({
        id: cls.id,
        label: `Won on ${cls.name} or harder`,
        done: { counter: `cleared_${cup.id}`, gte: i + 1 },
    })),
    ask: `How do I win the ${cup.name} on the harder classes in F-Zero X?`,
}));

/* The Time Attack records: how many courses have one, and this course's, once the save has loaded */
function recordFacts(locationId: string, c: Readonly<Record<string, number>>): string[] {
    const set = c[RECORDS_SET];
    if (set === undefined) return [];
    const course = COURSES.find(k => k.id === locationId);
    const race = course ? c[raceRecordCounter(course.id)] : undefined;
    const lap = course ? c[lapRecordCounter(course.id)] : undefined;
    return [
        `Time Attack records on ${set} of ${COURSES.length} courses`,
        ...(course && race !== undefined ? [`record on ${course.name}: ${formatDuration(race)}`] : []),
        ...(course && lap !== undefined ? [`best lap on ${course.name}: ${formatDuration(lap)}`] : []),
        ...(course && race === undefined && lap === undefined ? [`no Time Attack record on ${course.name} yet`] : []),
    ];
}

export const fzxPack: GamePack = {
    /* the race HUD's gold and the purple track */
    theme: {
        ...n64Theme({ base: '#0d0a1a', accent: '#fad188', page: ['#e0a8dc', '#c07cbc'] }),
        /* the HUD's own pictures (hud-icons.ts); the app's stand in until the player's assets are built */
        tabIcons: { inventory: 'pilot_captain_falcon', missions: 'place_first' },
    },
    id: GAME_ID,
    title: 'F-Zero X',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [
            ...PILOTS.map(p => ({ id: `pilot_${p.id}`, label: p.name, category: 'Pilot', icon: `pilot_${p.id}` })),
            ...PILOTS.map(p => ({ id: `machine_${p.id}`, label: p.machine, category: 'Machine', source: p.name })),
            ...SUPER_MACHINES.map(m => ({ id: `machine_${m.id}`, label: m.name, category: 'Machine' })),
        ],
        counters: [
            /* no picture: the HUD's "1ST" beside a read place of 3 would say two things (ICONS-11) */
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'place', label: 'Place', max: 30, amount: true },
            { id: 'lap', label: 'Lap', max: 'laps', amount: true },
            { id: 'laps', label: 'Laps' },
            { id: 'energy', label: 'Energy', role: 'health', max: 'maxEnergy' },
            { id: 'maxEnergy', label: 'Max energy' },
            { id: 'raceTime', label: 'Race time (s)' },
            ...CUPS.map(cup => ({ id: `cleared_${cup.id}`, label: `${cup.name} won on`, display: CLEARED_DISPLAY })),
            ...COURSES.flatMap(course => [
                { id: raceRecordCounter(course.id), label: `${course.name} record`, format: 'duration' as const },
                { id: lapRecordCounter(course.id), label: `${course.name} best lap`, format: 'duration' as const },
            ]),
            { id: RECORDS_SET, label: 'Courses with a Time Attack record', max: COURSES.length },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'race', title: 'Race', counters: ['place', 'lap', 'energy', 'raceTime'] },
            {
                kind: 'slotGrid',
                id: 'pilot',
                title: 'Pilot',
                columns: 5,
                slots: PILOTS.map(p => `pilot_${p.id}`),
                /* the pilot racing, not a roster: no count, the others not greyed (the core's ITEMS-19) */
                pick: 'one',
            },
            {
                kind: 'counters',
                id: 'grand_prix',
                title: 'Grand Prix',
                counters: CUPS.map(cup => `cleared_${cup.id}`),
            },
            {
                /* only the courses with a record: a blank save shows the count alone */
                kind: 'counters',
                id: 'time_attack',
                title: 'Time Attack records',
                counters: [RECORDS_SET, ...COURSES.flatMap(course => [raceRecordCounter(course.id), lapRecordCounter(course.id)])],
                hideMissing: true,
            },
        ],
        missions,
        /* true of every cup: said once, under the section's title */
        missionSections: [
            {
                section: 'Grand Prix',
                note: 'The save keeps the hardest class won, so winning a harder class ticks the easier ones too.',
            },
        ],
        collectibles: [RECORDS_CHECKLIST],
        reference: [
            {
                id: 'cups',
                title: 'Cups and courses',
                defaultOpen: true,
                entries: CUPS.map((cup, c) => ({
                    id: cup.id,
                    title: cup.name,
                    rows: cupCourses(c).map((course, i) => ({ label: `Race ${i + 1}`, detail: course.name })),
                })),
            },
            {
                id: 'classes',
                title: 'Classes',
                entries: [
                    {
                        id: 'classes',
                        title: 'Classes',
                        notes: [
                            `${CLASSES.map(cls => cls.name).join(', ')}: rivals get tougher at each step, and you start with fewer spare machines.`,
                            'Master and the X Cup open once the other four cups are won on Expert.',
                        ],
                    },
                ],
            },
        ],
        chips: [
            {
                id: 'course_tips',
                label: 'Tips for this course',
                prompt: 'Give me tips for {location} in F-Zero X: the racing line, boost spots and hazards.',
                when: { any: MODES.map(m => ({ variant: m.id })) },
            },
            {
                id: 'beat_record',
                label: 'Beat my record here',
                prompt: 'In F-Zero X Time Attack on {location}, where can I take time off my record: shortcuts, boost use and the racing line?',
                /* only where there is a record to beat */
                when: {
                    all: [
                        { variant: 'time_attack' },
                        { any: COURSES.map(course => ({ all: [{ at: course.id }, { counter: raceRecordCounter(course.id), gte: 1 }] })) },
                    ],
                },
            },
        ],
        pinRules: [],
        variants: MODES.map(m => ({ id: m.id, label: m.name })),
    },
    describeState: state => {
        const c = state.counters ?? {};
        const records = recordFacts(state.locationId, c);
        if (state.phase !== 'in_stage') return records;
        /* an unread inventory names no pilot; one past the pilots by its number */
        const pilot = findHeldName(state.inventory, 'pilot');
        return [
            `racing ${state.locationId} (${state.variant ?? '?'}${state.difficulty ? `, ${keyedIdName(state.difficulty, 'class')}` : ''})`,
            `place ${c.place ?? '?'}, lap ${c.lap ?? '-'} of ${c.laps ?? '-'}, energy ${c.energy ?? '?'} of ${c.maxEnergy ?? '?'}`,
            ...(pilot ? [`piloting as ${pilot}`] : []),
            ...records,
        ];
    },
};

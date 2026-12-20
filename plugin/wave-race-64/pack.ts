import { n64Theme } from '../n64-theme.js';
import { findHeldName, keyedIdName } from '../table-key.js';
import { formatDuration, type CatalogueMission, type GamePack } from '@gameslate/sdk';
import { PIN_CATEGORIES } from './pin-categories.js';
import { GAME_ID } from './source.js';
import { COURSES, DIFFICULTIES, MODES, RIDERS } from './data.js';

/*
 * What Wave Race 64 means to GameSlate: the rider, place, lap and race clock while racing, the
 * Championship won on each difficulty (the save's flags byte, source.ts) as missions, and a
 * reference to the courses, modes and difficulties.
 */

const missions: CatalogueMission[] = DIFFICULTIES.map(d => ({
    id: `championship_${d.id}`,
    title: `${d.name} Championship`,
    group: 'main',
    section: 'Championship',
    done: { flag: `won_${d.id}` },
    ask: `How do I win the ${d.name} Championship in Wave Race 64?`,
}));

export const wr64Pack: GamePack = {
    /* Sunny Beach's sea */
    theme: n64Theme({ base: '#04202a', accent: '#33d7e4', page: ['#bfeaf7', '#5fb4d8'] }),
    id: GAME_ID,
    title: 'Wave Race 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: RIDERS.map(r => ({ id: `rider_${r.id}`, label: r.name, category: 'Rider' })),
        counters: [
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'place', label: 'Place', max: 4, amount: true },
            { id: 'lap', label: 'Lap', max: 'laps', amount: true },
            { id: 'laps', label: 'Laps' },
            { id: 'raceTime', label: 'Time', format: 'duration' },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'race', title: 'Race', counters: ['place', 'lap', 'raceTime'] },
            { kind: 'slotGrid', id: 'rider', title: 'Rider', columns: 4, slots: RIDERS.map(r => `rider_${r.id}`) },
        ],
        missions,
        /* true of every difficulty: said once, under the section's title */
        missionSections: [
            { section: 'Championship', note: 'Qualify in every race of the cup to reach the award ceremony.' },
        ],
        collectibles: [],
        reference: [
            {
                id: 'courses',
                title: 'Courses',
                defaultOpen: true,
                entries: [
                    {
                        id: 'courses',
                        title: 'Courses',
                        rows: COURSES.map((course, i) => ({ label: `Course ${i + 1}`, detail: course.name })),
                    },
                ],
            },
            {
                id: 'modes',
                title: 'Modes and difficulties',
                entries: [
                    {
                        id: 'modes',
                        title: 'Modes',
                        notes: [`${MODES.map(m => m.name).join(', ')}. Warm-up is a free run around Dolphin Park.`],
                    },
                    {
                        id: 'difficulties',
                        title: 'Championship difficulties',
                        notes: [DIFFICULTIES.map(d => d.name).join(', ')],
                    },
                ],
            },
        ],
        chips: [
            {
                id: 'course_tips',
                label: 'Tips for this course',
                prompt: 'Give me tips for {location} in Wave Race 64: the line through the buoys, shortcuts and hazards.',
                when: { any: MODES.map(m => ({ variant: m.id })) },
            },
        ],
        pinRules: [],
        pinCategories: [{ id: PIN_CATEGORIES.buoys, label: 'Buoys', shownByDefault: true }],
        variants: MODES.map(m => ({ id: m.id, label: m.name })),
    },
    describeState: state => {
        if (state.phase !== 'in_stage') return [];
        const c = state.counters ?? {};
        /* an unread inventory names no rider; one past the four by its number */
        const rider = findHeldName(state.inventory, 'rider');
        return [
            `racing ${keyedIdName(state.locationId, 'course')} (${state.variant ?? '?'}${state.difficulty ? `, ${keyedIdName(state.difficulty, 'difficulty')}` : ''})`,
            ...(c.place !== undefined ? [`place ${c.place}`] : []),
            ...(c.lap !== undefined ? [`lap ${c.lap} of ${c.laps ?? '?'}`] : []),
            ...(c.raceTime !== undefined ? [`race clock ${formatDuration(c.raceTime)}`] : []),
            ...(rider ? [`riding as ${rider}`] : []),
        ];
    },
};

import type { GamePack } from '@gameslate/sdk';
import { PIN_CATEGORIES } from './pin-categories.js';
import { GAME_ID } from './source.js';
import { COURSES, DIFFICULTIES, MODES, RIDERS } from './data.js';

/*
 * What Wave Race 64 means to GameSlate: the rider, place and lap while racing, and a reference to
 * the courses, modes and difficulties. No missions: the decomp doesn't name the save's layout yet
 * (wr64_save.c's structs are all unk), so championship wins can't be read without guessing.
 */

export const wr64Pack: GamePack = {
    id: GAME_ID,
    title: 'Wave Race 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: RIDERS.map(r => ({ id: `rider_${r.id}`, label: r.name, category: 'Rider' })),
        counters: [
            { id: 'place', label: 'Place', max: 4 },
            { id: 'lap', label: 'Lap', max: 'laps' },
            { id: 'laps', label: 'Laps' },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'race', title: 'Race', counters: ['place', 'lap'] },
            { kind: 'slotGrid', id: 'rider', title: 'Rider', columns: 4, slots: RIDERS.map(r => `rider_${r.id}`) },
        ],
        missions: [],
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
        /* an unread inventory names no rider */
        const rider = state.inventory?.find(id => id.startsWith('rider_'));
        return [
            `racing ${state.locationId} (${state.variant ?? '?'}${state.difficulty ? `, ${state.difficulty}` : ''})`,
            ...(c.place !== undefined ? [`place ${c.place}`] : []),
            ...(c.lap !== undefined ? [`lap ${c.lap} of ${c.laps ?? '?'}`] : []),
            ...(rider ? [`riding as ${rider.slice('rider_'.length).replaceAll('_', ' ')}`] : []),
        ];
    },
};

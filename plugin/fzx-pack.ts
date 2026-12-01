import type { GamePack } from '@gameslate/sdk';
import { GAME_ID } from './f-zero-x.js';
import { CLASSES, COURSES, CUPS, MODES, PILOTS, RACES_PER_CUP, SUPER_MACHINES } from './fzx-data.js';

/*
 * What F-Zero X means to GameSlate: the pilot and machine, race counters, the four cups as
 * missions (a step per class, from gCupNumDifficultiesCleared), and a reference to the cups and
 * classes. Every condition names an id this file declares (the contract test checks).
 */

const cupCourses = (cup: number) => COURSES.slice(cup * RACES_PER_CUP, (cup + 1) * RACES_PER_CUP);

/* gCupNumDifficultiesCleared keeps only the hardest class won + 1 per cup (common.c), so a step
 * reads "this class or a harder one". The X Cup isn't in it, so it isn't a mission. */
const CLEARED_DISPLAY = Object.fromEntries([
    ['0', 'None'],
    ...CLASSES.map((cls, i) => [String(i + 1), cls.name]),
]);

const missions = CUPS.map((cup, c) => ({
    id: `gp_${cup.id}`,
    title: cup.name,
    group: 'main' as const,
    section: 'Grand Prix',
    detail: `${cupCourses(c).map(course => course.name).join(', ')}. The save keeps the hardest class won, so winning a harder class ticks the easier ones too.`,
    done: { counter: `cleared_${cup.id}`, gte: CLASSES.length },
    steps: CLASSES.map((cls, i) => ({
        id: cls.id,
        label: `Won on ${cls.name} or harder`,
        done: { counter: `cleared_${cup.id}`, gte: i + 1 },
    })),
    ask: `How do I win the ${cup.name} on the harder classes in F-Zero X?`,
}));

export const fzxPack: GamePack = {
    id: GAME_ID,
    title: 'F-Zero X',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [
            ...PILOTS.map(p => ({ id: `pilot_${p.id}`, label: p.name, category: 'Pilot' })),
            ...PILOTS.map(p => ({ id: `machine_${p.id}`, label: p.machine, category: 'Machine', source: p.name })),
            ...SUPER_MACHINES.map(m => ({ id: `machine_${m.id}`, label: m.name, category: 'Machine' })),
        ],
        counters: [
            { id: 'place', label: 'Place', max: 30 },
            { id: 'lap', label: 'Lap', max: 'laps' },
            { id: 'laps', label: 'Laps' },
            { id: 'energy', label: 'Energy', role: 'health', max: 'maxEnergy' },
            { id: 'maxEnergy', label: 'Max energy' },
            { id: 'raceTime', label: 'Race time (s)' },
            ...CUPS.map(cup => ({ id: `cleared_${cup.id}`, label: `${cup.name} won on`, display: CLEARED_DISPLAY })),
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
            },
            {
                kind: 'counters',
                id: 'grand_prix',
                title: 'Grand Prix',
                counters: CUPS.map(cup => `cleared_${cup.id}`),
            },
        ],
        missions,
        collectibles: [],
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
                        notes: [`${CLASSES.map(cls => cls.name).join(', ')}: each faster and with sharper rivals.`],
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
        ],
        pinRules: [],
        variants: MODES.map(m => ({ id: m.id, label: m.name })),
    },
    describeState: state => {
        if (state.phase !== 'in_stage') return [];
        const c = state.counters ?? {};
        const pilot = state.inventory.find(id => id.startsWith('pilot_'));
        return [
            `racing ${state.locationId} (${state.variant ?? '?'}${state.difficulty ? `, ${state.difficulty}` : ''})`,
            `place ${c.place ?? '?'}, lap ${c.lap ?? '-'} of ${c.laps ?? '-'}, energy ${c.energy ?? '?'} of ${c.maxEnergy ?? '?'}`,
            ...(pilot ? [`piloting as ${pilot.slice('pilot_'.length).replaceAll('_', ' ')}`] : []),
        ];
    },
};

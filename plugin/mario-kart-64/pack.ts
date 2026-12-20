import { n64Theme } from '../n64-theme.js';
import { findHeldName, keyedIdName } from '../table-key.js';
import type { GamePack } from '@gameslate/sdk';
import { GAME_ID, trophyFlag } from './source.js';
import { CLASSES, COURSES, CUPS, DRIVERS, ITEMS, MODES, TROPHIES } from './data.js';

/*
 * What Mario Kart 64 means to GameSlate: drivers and items, race and record counters, the Grand
 * Prix as missions (a trophy per cup and class, from the save), and a reference to the cups,
 * courses and items. Every condition names an id this file declares (the contract test checks).
 */

const courseName = (id: number) => COURSES[id]?.name ?? `Course ${id}`;
const items = ITEMS.flatMap(item => (item ? [item] : []));

/* courses with a time-trial record slot: the 16 of the four cups */
const RACE_COURSES = CUPS.flatMap(cup => cup.courses.flatMap(id => COURSES[id] ?? []));

/* Extra (mirror mode) opens with a 150cc gold trophy in every cup (has_unlocked_extra_mode in the
 * decomp). Its cups are listed from the start, with that rule as their section's note: hidden
 * until unlocked, a player looking for mirror mode couldn't find it (2026-12-01). */
const EXTRA_SECTION = 'Extra (Mirror) Grand Prix';
const EXTRA_UNLOCK_RULE = 'Mirror mode: unlocks with a gold trophy in every 150cc cup.';

const missions = CLASSES.flatMap(cls =>
    CUPS.map(cup => ({
        id: `gp_${cls.id}_${cup.id}`,
        title: `${cup.name}, ${cls.name}`,
        group: 'main' as const,
        section: cls.id === 'extra' ? EXTRA_SECTION : `${cls.name} Grand Prix`,
        detail: cup.courses.map(courseName).join(', '),
        done: { flag: trophyFlag(cls.id, cup.id, 'gold') },
        steps: TROPHIES.map(trophy => ({
            id: trophy.id,
            label: `${trophy.name} trophy`,
            done: { flag: trophyFlag(cls.id, cup.id, trophy.id) },
        })),
        ask: `How do I win the ${cup.name} on ${cls.name} in Mario Kart 64?`,
    })),
);

export const mk64Pack: GamePack = {
    /* the title's blue and sky */
    theme: {
        ...n64Theme({ base: '#050a3a', accent: '#ffd23f', page: ['#cfe3ff', '#8ab8ff'] }),
        /* the item window's own pictures (hud-icons.ts); the app's stand in until the player's assets are built */
        tabIcons: { inventory: 'item_mushroom', missions: 'item_star' },
    },
    id: GAME_ID,
    title: 'Mario Kart 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [
            ...DRIVERS.map(d => ({ id: `driver_${d.id}`, label: d.name, category: 'Driver', icon: `driver_${d.id}` })),
            ...items.map(i => ({
                id: `item_${i.id}`,
                icon: `item_${i.id}`,
                label: i.name,
                category: 'Item',
                source: 'Item boxes',
            })),
        ],
        counters: [
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'place', label: 'Place', max: 8, amount: true },
            { id: 'lap', label: 'Lap', max: 3, amount: true },
            { id: 'raceTime', label: 'Race time (s)' },
            { id: 'lap1Time', label: 'Lap 1 (s)' },
            { id: 'lap2Time', label: 'Lap 2 (s)' },
            { id: 'lap3Time', label: 'Lap 3 (s)' },
            { id: 'trophies', label: 'GP trophies', max: 16 },
            { id: 'goldTrophies', label: 'Gold trophies', max: 16 },
            ...RACE_COURSES.map(c => ({ id: `record_${c.id}`, label: `${c.name} record (s)` })),
        ],
        flagSets: [],
        inventoryLayouts: [
            {
                kind: 'slotGrid',
                id: 'driver',
                title: 'Driver',
                columns: 4,
                slots: DRIVERS.map(d => `driver_${d.id}`),
            },
            {
                kind: 'slotGrid',
                id: 'item',
                title: 'Item',
                columns: 5,
                slots: items.map(i => `item_${i.id}`),
            },
            {
                kind: 'counters',
                id: 'race',
                title: 'Race',
                counters: ['place', 'lap', 'raceTime', 'lap1Time', 'lap2Time', 'lap3Time'],
            },
            { kind: 'counters', id: 'grand_prix', title: 'Grand Prix', counters: ['trophies', 'goldTrophies'] },
            {
                kind: 'counters',
                id: 'records',
                title: 'Time trial records',
                counters: RACE_COURSES.map(c => `record_${c.id}`),
            },
        ],
        missions,
        /* said once, under the section's title, not on each of its cups (SECTIONS-01) */
        missionSections: [{ section: EXTRA_SECTION, note: EXTRA_UNLOCK_RULE }],
        collectibles: [],
        reference: [
            {
                id: 'cups',
                title: 'Cups and courses',
                defaultOpen: true,
                entries: CUPS.map(cup => ({
                    id: cup.id,
                    title: cup.name,
                    rows: cup.courses.map((id, i) => ({
                        label: `Race ${i + 1}`,
                        detail: courseName(id),
                    })),
                })),
            },
            {
                id: 'items',
                title: 'Items',
                entries: items.map(i => ({ id: i.id, title: i.name, notes: [i.does] })),
            },
            {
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
                        notes: [
                            'Each cup is four races. Points go 9, 6, 3, 1 for 1st to 4th; the overall top three win gold, silver and bronze.',
                        ],
                    },
                ],
            },
        ],
        chips: [
            {
                id: 'course_tips',
                label: 'Tips for this course',
                prompt: 'Give me tips for {location} in Mario Kart 64: the racing line, shortcuts and hazards.',
                when: { variant: 'grand_prix' },
            },
            {
                id: 'item_use',
                label: 'Best use of my item',
                prompt: "I'm racing {location} in Mario Kart 64. What's the best way to use the item I'm holding?",
                when: { any: items.map(i => ({ has: `item_${i.id}` })) },
            },
        ],
        pinRules: [],
        variants: MODES.map(id => ({ id, label: id.replace('_', ' ') })),
    },
    describeState: state => {
        if (state.phase !== 'in_stage') return [];
        const counters = state.counters ?? {};
        /* an unread inventory names no driver or item; one past its table by its number */
        const driver = findHeldName(state.inventory, 'driver');
        const held = findHeldName(state.inventory, 'item');
        return [
            `racing ${state.locationId} (${state.variant ?? '?'}, ${state.difficulty === undefined ? '?' : keyedIdName(state.difficulty, 'class')})`,
            `place ${counters.place ?? '?'}, lap ${counters.lap ?? '?'} of 3`,
            ...(driver ? [`driving as ${driver}`] : []),
            ...(held ? [`holding ${held}`] : []),
        ];
    },
};

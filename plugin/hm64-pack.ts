import type { GamePack } from '@gameslate/sdk';
import { BACHELORETTES, GAME_ID, UPGRADABLE_TOOLS, WEATHER } from './harvest-moon-64.js';
import { HM64_HELD_ITEMS, HM64_TOOLS } from './hm64-items.js';
import { HM64_MAPS } from './hm64-maps.js';

/*
 * What Harvest Moon 64 means to GameSlate: the calendar and clock, weather, gold and stamina, and
 * how each bachelorette feels about you. Every condition names an id this file declares.
 */

/* npcAffection is a u8 per NPC */
const toolName = (t: string) => t.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
const MAX_AFFECTION = 255;

export const hm64Pack: GamePack = {
    id: GAME_ID,
    title: 'Harvest Moon 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'gold', label: 'Gold' },
            { id: 'stamina', label: 'Stamina', role: 'health', max: 'maxStamina' },
            { id: 'maxStamina', label: 'Max stamina' },
            { id: 'year', label: 'Year' },
            { id: 'day', label: 'Day', max: 30 },
            { id: 'hour', label: 'Hour' },
            { id: 'minute', label: 'Minute' },
            { id: 'weather', label: 'Weather', display: WEATHER },
            ...BACHELORETTES.map(b => ({ id: `affection_${b.id}`, label: b.name, max: MAX_AFFECTION })),
            { id: 'tool', label: 'Tool in hand', display: HM64_TOOLS },
            { id: 'heldItem', label: 'Carrying', display: HM64_HELD_ITEMS },
            ...UPGRADABLE_TOOLS.map(t => ({ id: `toolLevel_${t}`, label: `${toolName(t)} upgrades` })),
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'farmer', title: 'Farmer', counters: ['gold', 'stamina'] },
            { kind: 'counters', id: 'calendar', title: 'Calendar', counters: ['year', 'day', 'hour', 'minute', 'weather'] },
            {
                kind: 'counters',
                id: 'tools',
                title: 'Tools',
                counters: ['tool', 'heldItem', ...UPGRADABLE_TOOLS.map(t => `toolLevel_${t}`)],
            },
            {
                kind: 'counters',
                id: 'hearts',
                title: 'Affection',
                counters: BACHELORETTES.map(b => `affection_${b.id}`),
            },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'bachelorettes',
                title: 'Bachelorettes',
                defaultOpen: true,
                entries: BACHELORETTES.map(b => ({ id: b.id, title: b.name })),
            },
        ],
        chips: [
            {
                id: 'today',
                label: 'What should I do today?',
                prompt: 'It is day {counter:day} in Harvest Moon 64 and I am at {location}. What should I prioritise today?',
                when: { not: { at: 'menus' } },
            },
            {
                id: 'tired',
                label: "I'm getting tired",
                prompt: "My stamina is {counter:stamina} in Harvest Moon 64. How do I recover, and what's worth doing before bed?",
                when: { counter: 'stamina', lte: 50 },
            },
        ],
        pinRules: [],
        variants: [
            { id: 'spring', label: 'Spring' },
            { id: 'summer', label: 'Summer' },
            { id: 'autumn', label: 'Autumn' },
            { id: 'winter', label: 'Winter' },
        ],
    },
    describeState: state => {
        if (state.locationId === 'menus') return [];
        const c = state.counters ?? {};
        const place = [...HM64_MAPS.values()].find(([id]) => id === state.locationId)?.[1] ?? state.locationId;
        const time = `${String(c.hour ?? 0).padStart(2, '0')}:${String(c.minute ?? 0).padStart(2, '0')}`;
        return [
            `${state.variant ?? '?'} ${c.day ?? '?'}, year ${c.year ?? '?'}, ${time}, at ${place}`,
            `${c.gold ?? '?'} gold, stamina ${c.stamina ?? '?'} of ${c.maxStamina ?? '?'}`,
        ];
    },
};

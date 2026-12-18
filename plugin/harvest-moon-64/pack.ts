import { n64Theme } from '../n64-theme.js';
import { evaluate, type GamePack } from '@gameslate/sdk';
import { BACHELORETTES, GAME_ID, UPGRADABLE_TOOLS, WEATHER } from './source.js';
import { HM64_ITEMS, KEY_ITEM_IDS, ownedNamesOf, TOOL_IDS } from './inventory.js';
import { HM64_HELD_ITEMS, HM64_TOOLS } from './items.js';
import { HM64_MAPS } from './maps.js';
import { HM64_MISSIONS } from './milestones.js';

/*
 * What Harvest Moon 64 means to GameSlate: the calendar and clock, weather, gold and stamina, and
 * how each bachelorette feels about you, the tools, key items and goods Pete owns, and his milestones. Every condition names an id this file declares.
 */

/* npcAffection is a u8 per NPC */
const toolName = (t: string) => t.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
const MAX_AFFECTION = 255;

const listOr = (names: string[], none: string) => (names.length > 0 ? names.join(', ') : none);

function describeOwned(inventory: readonly string[]): string[] {
    return [
        `tools: ${listOr(ownedNamesOf('tool', inventory), 'none')}`,
        `key items: ${listOr(ownedNamesOf('key', inventory), 'none')}`,
        `rucksack: ${listOr(ownedNamesOf('item', inventory), 'empty')}`,
    ];
}

export const hm64Pack: GamePack = {
    /* the opening's cherry blossom over the town's paving (its parchment matched Quest 64's) */
    theme: {
        ...n64Theme({ base: '#1a1408', accent: '#f59ab8', page: ['#ffe3ec', '#f0b3c6'] }),
        /* the pause screen's own tool picture (item-icons.ts); the app's stands in until the player's assets are built */
        tabIcons: { inventory: 'tool-watering-can' },
    },
    id: GAME_ID,
    title: 'Harvest Moon 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [...HM64_ITEMS],
        counters: [
            { id: 'gold', label: 'Gold' },
            { id: 'stamina', label: 'Stamina', role: 'health', max: 'maxStamina' },
            { id: 'maxStamina', label: 'Max stamina' },
            { id: 'year', label: 'Year' },
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'day', label: 'Day', max: 30, amount: true },
            { id: 'hour', label: 'Hour' },
            { id: 'minute', label: 'Minute' },
            { id: 'weather', label: 'Weather', display: WEATHER },
            /* a meter of how each girl feels, not progress toward a whole: there is nothing to list (design rule 12) */
            ...BACHELORETTES.map(b => ({ id: `affection_${b.id}`, label: b.name, max: MAX_AFFECTION, amount: true as const })),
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
                /* the tool in hand is marked in Tools owned (state.equipped), not named here */
                counters: ['heldItem', ...UPGRADABLE_TOOLS.map(t => `toolLevel_${t}`)],
            },
            { kind: 'slotGrid', id: 'owned-tools', title: 'Tools owned (rucksack and toolbox)', columns: 6, slots: TOOL_IDS },
            { kind: 'slotGrid', id: 'key-items', title: 'Key items', columns: 6, slots: KEY_ITEM_IDS },
            {
                kind: 'counters',
                id: 'hearts',
                title: 'Affection',
                counters: BACHELORETTES.map(b => `affection_${b.id}`),
            },
        ],
        missions: HM64_MISSIONS,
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
            `${HM64_MISSIONS.filter(m => evaluate(m.done, state) === 'met').length} of ${HM64_MISSIONS.length} milestones reached`,
            /* an unread inventory says nothing, not "none" */
            ...(state.inventory ? describeOwned(state.inventory) : []),
        ];
    },
};

import type { GamePack } from '@gameslate/sdk';
import { Q64_MAPS } from './q64-maps.js';
import { GAME_ID } from './quest-64.js';

/*
 * What Quest 64 means to GameSlate: Brian's health, magic, agility, defence, experience and spirit
 * total, where he is and the day. Every condition names an id this file declares.
 */

const placeName = (id: string) => [...Q64_MAPS.values()].find(([slug]) => slug === id)?.[1] ?? id;

export const q64Pack: GamePack = {
    id: GAME_ID,
    title: 'Quest 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'hp', label: 'HP', role: 'health', max: 'maxHp' },
            { id: 'maxHp', label: 'Max HP' },
            { id: 'mp', label: 'MP', max: 'maxMp' },
            { id: 'maxMp', label: 'Max MP' },
            { id: 'agility', label: 'Agility' },
            { id: 'defense', label: 'Defence' },
            { id: 'exp', label: 'Experience' },
            { id: 'spirits', label: 'Spirit levels (all elements)' },
            { id: 'day', label: 'Day' },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'brian', title: 'Brian', counters: ['hp', 'mp', 'agility', 'defense'] },
            { kind: 'counters', id: 'growth', title: 'Growth', counters: ['exp', 'spirits', 'day'] },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'places',
                title: 'Places',
                defaultOpen: false,
                entries: [...new Map([...Q64_MAPS.values()]).entries()].map(([id, name]) => ({ id, title: name })),
            },
        ],
        chips: [
            {
                id: 'where-next',
                label: 'Where do I go next?',
                prompt: 'In Quest 64 I am at {location}. Where should I go next, and what should I watch out for?',
                when: { not: { at: 'menus' } },
            },
            {
                id: 'low-hp',
                label: "I'm nearly out of HP",
                prompt: 'In Quest 64 Brian has {counter:hp} HP left at {location}. How do I recover safely?',
                when: { counter: 'hp', lte: 15 },
            },
        ],
        pinRules: [],
        variants: [],
    },
    describeState: state => {
        if (state.locationId === 'menus') return [];
        const c = state.counters ?? {};
        return [
            `at ${placeName(state.locationId)}, day ${c.day ?? '?'}`,
            `HP ${c.hp ?? '?'} of ${c.maxHp ?? '?'}, MP ${c.mp ?? '?'} of ${c.maxMp ?? '?'}, agility ${c.agility ?? '?'}, defence ${c.defense ?? '?'}`,
        ];
    },
};

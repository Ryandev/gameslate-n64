import { n64Theme } from '../n64-theme.js';
import type { GamePack } from '@gameslate/sdk';
import { bossFlag, bossTitle, Q64_BOSSES } from './bosses.js';
import { getItemLabel, heldCounter, Q64_ITEMS } from './items.js';
import { Q64_MANUAL } from './manual.js';
import { Q64_MAPS } from './maps.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { GAME_ID } from './source.js';

/*
 * What Quest 64 means to GameSlate: Brian's health, magic, agility, defence, experience and spirit
 * total, what his pouch holds, where he is and the day. Every condition names an id this file declares.
 */

const placeName = (id: string) => [...Q64_MAPS.values()].find(([slug]) => slug === id)?.[1] ?? id;

function describePouch(inventory: readonly string[], c: Readonly<Record<string, number>>): string {
    const pouch = inventory.map(id => {
        const label = getItemLabel(id);
        const held = c[heldCounter(id)];
        if (held === undefined) throw new Error(`Quest 64's pouch holds ${id} but not how many`);
        return held > 1 ? `${label} ×${held}` : label;
    });
    return pouch.length > 0 ? `pouch: ${pouch.join(', ')}` : 'the pouch is empty';
}

export const q64Pack: GamePack = {
    /* its menus' brown leather (the demo shows only its pak prompt) */
    theme: n64Theme({ base: '#1a1009', accent: '#e8c27a', page: ['#e3c4b9', '#b8876a'] }),
    id: GAME_ID,
    title: 'Quest 64',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: Q64_ITEMS.map(({ id, label }) => ({ id, label, count: heldCounter(id) })),
        counters: [
            { id: 'hp', label: 'HP', role: 'health', max: 'maxHp' },
            { id: 'maxHp', label: 'Max HP' },
            /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
            { id: 'mp', label: 'MP', max: 'maxMp', amount: true },
            { id: 'maxMp', label: 'Max MP' },
            { id: 'agility', label: 'Agility' },
            { id: 'defense', label: 'Defence' },
            { id: 'exp', label: 'Experience' },
            { id: 'spirits', label: 'Spirit levels (all elements)' },
            { id: 'day', label: 'Day' },
            ...Q64_ITEMS.map(({ id, label }) => ({ id: heldCounter(id), label: `${label} held` })),
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'brian', title: 'Brian', counters: ['hp', 'mp', 'agility', 'defense'] },
            { kind: 'counters', id: 'growth', title: 'Growth', counters: ['exp', 'spirits', 'day'] },
            { kind: 'slotGrid', id: 'pouch', title: 'Pouch', columns: 6, slots: Q64_ITEMS.map(item => item.id) },
        ],
        missions: Q64_BOSSES.map(b => ({
            id: `boss-${b.index}`,
            title: bossTitle(b),
            group: 'main' as const,
            location: Q64_MAPS.get(b.map)?.[0],
            done: { flag: bossFlag(b) },
        })),
        collectibles: [],
        reference: [
            {
                id: 'places',
                title: 'Places',
                defaultOpen: false,
                entries: [...new Map([...Q64_MAPS.values()]).entries()].map(([id, name]) => ({ id, title: name })),
            },
            ...Q64_MANUAL,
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
        pinCategories: [
            { id: PIN_CATEGORIES.spirits, label: 'Spirits', shownByDefault: true, icon: 'powerup', doneWord: 'Collected' },
            { id: PIN_CATEGORIES.chests, label: 'Chests', shownByDefault: true, icon: 'item', doneWord: 'Opened' },
            { id: PIN_CATEGORIES.inns, label: 'Places to rest and save', shownByDefault: true, icon: 'start' },
            { id: PIN_CATEGORIES.givers, label: 'People with gifts', shownByDefault: true, icon: 'npc' },
        ],
        variants: [],
    },
    describeState: state => {
        if (state.locationId === 'menus') return [];
        const c = state.counters ?? {};
        const beaten = Q64_BOSSES.filter(b => state.flags[bossFlag(b)]).length;
        return [
            `at ${placeName(state.locationId)}, day ${c.day ?? '?'}`,
            `${beaten} of ${Q64_BOSSES.length} bosses beaten`,
            `HP ${c.hp ?? '?'} of ${c.maxHp ?? '?'}, MP ${c.mp ?? '?'} of ${c.maxMp ?? '?'}, agility ${c.agility ?? '?'}, defence ${c.defense ?? '?'}`,
            /* an unread pouch says nothing, not "empty" */
            ...(state.inventory ? [describePouch(state.inventory, c)] : []),
        ];
    },
};

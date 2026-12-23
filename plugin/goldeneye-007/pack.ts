import { n64Theme } from '../n64-theme.js';
import type { GamePack } from '@gameslate/sdk';
import { bestTimeCounter, GAME_ID } from './source.js';
import { DIFFICULTIES, HELD_ITEMS, STAGES } from './data.js';
import { UNTRACKED_COUNTER } from './objectives.js';
import { GE_MANUAL } from './manual.js';

/*
 * What GoldenEye 007 means to GameSlate: Bond's health, body armour and weapon with its ammo, the
 * stage's objectives, and the 20 missions as missions from the selected folder's save (a step
 * per difficulty: the save keeps a best time for Agent, Secret Agent and 00 Agent, and 007 isn't
 * kept per mission). Every condition names an id this file declares (the contract test checks).
 */

/* the save's three difficulties; flagSet `completed` holds bit 1 << DIFFICULTY per mission */
const SAVED = DIFFICULTIES.slice(0, 3);

/* each mission's best time on each saved difficulty, mission by mission as the folder lists them */
const BEST_TIMES = STAGES.flatMap(stage =>
    SAVED.map(d => ({ id: bestTimeCounter(stage, d), label: `${stage.name} best time (${d.name})`, format: 'duration' as const })),
);

const missions = STAGES.map((stage, i) => ({
    id: `mission_${stage.id.replaceAll('-', '_')}`,
    title: stage.name,
    group: 'main' as const,
    section: stage.part,
    location: stage.id,
    done: { all: SAVED.map(d => ({ bit: { set: 'completed', index: i, mask: 1 << d.value } })) },
    steps: SAVED.map(d => ({
        id: d.id,
        label: `Completed on ${d.name}`,
        done: { bit: { set: 'completed', index: i, mask: 1 << d.value } },
    })),
    ask: `How do I complete ${stage.name} in GoldenEye 007 on the harder difficulties?`,
}));

const parts = [...new Set(STAGES.map(s => s.part))];

export const gePack: GamePack = {
    /* gunmetal, the logo gold and the briefing folder; not the opening's red, which means danger here */
    theme: n64Theme({ base: '#0d0f10', accent: '#e0b64f', page: ['#dcc898', '#bfa56a'] }),
    id: GAME_ID,
    title: 'GoldenEye 007',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: HELD_ITEMS.map(i => ({ id: `item_${i.id}`, label: i.name, category: 'In hand' })),
        counters: [
            { id: 'health', label: 'Health', role: 'health', max: 100, format: 'percent' },
            { id: 'armour', label: 'Body armour', role: 'armor', max: 100, format: 'percent' },
            { id: 'ammo', label: 'Magazine' },
            { id: 'ammoReserve', label: 'Ammo held' },
            { id: UNTRACKED_COUNTER, label: 'Objectives not tracked' },
            ...BEST_TIMES,
        ],
        flagSets: ['completed'],
        inventoryLayouts: [
            { kind: 'counters', id: 'bond', title: 'Bond', counters: ['health', 'armour', 'ammo', 'ammoReserve'] },
            {
                kind: 'slotGrid',
                id: 'in_hand',
                title: 'In hand',
                columns: 6,
                slots: HELD_ITEMS.map(i => `item_${i.id}`),
            },
            {
                /* only the times the save keeps: a mission not completed on a difficulty has none */
                kind: 'counters',
                id: 'best_times',
                title: 'Best times',
                counters: BEST_TIMES.map(c => c.id),
                hideMissing: true,
            },
        ],
        missions,
        collectibles: [],
        reference: [
            {
                id: 'missions',
                title: 'Missions',
                defaultOpen: true,
                entries: parts.map(part => ({
                    id: part.toLowerCase().replace(/[^a-z]+/g, '_'),
                    title: part,
                    rows: STAGES.filter(s => s.part === part).map(s => ({ label: s.name, detail: `Mission stage ${s.sp + 1} of 20` })),
                })),
            },
            {
                id: 'difficulties',
                title: 'Difficulties',
                entries: [
                    {
                        id: 'difficulties',
                        title: 'Difficulties',
                        notes: [
                            `${DIFFICULTIES.map(d => d.name).join(', ')}. Harder difficulties list more objectives; the watch letters only those listed.`,
                        ],
                    },
                ],
            },
            ...GE_MANUAL,
        ],
        chips: [
            {
                id: 'stage_tips',
                label: 'Tips for this mission',
                prompt: 'Give me tips for {location} in GoldenEye 007 on {difficulty}: the objectives, routes and where the body armour is.',
                when: { any: STAGES.map(s => ({ at: s.id })) },
            },
        ],
        pinRules: [],
        variants: [],
    },
    describeState: state => {
        if (state.phase !== 'in_stage' && state.phase !== 'paused') return [];
        const c = state.counters ?? {};
        /* the objectives' own text is the stage location's (local assets), so counts here */
        const statuses = Object.values(state.objectives);
        const failed = statuses.filter(s => s === 'failed').length;
        const left = statuses.filter(s => s === 'incomplete').length;
        const untracked = c[UNTRACKED_COUNTER] ?? 0;
        const total = statuses.length + untracked;
        const rightName = state.equipped ? state.equipped.slice('item_'.length).replaceAll('_', ' ') : undefined;
        /* an unread inventory names no other hand */
        const otherHand = state.inventory
            ?.find(id => id !== state.equipped)
            ?.slice('item_'.length)
            .replaceAll('_', ' ');
        const heldLine = rightName
            ? otherHand
                ? `dual-wielding ${rightName} + ${otherHand}`
                : state.flags.dualWield
                  ? `dual-wielding ${rightName}`
                  : `holding ${rightName}`
            : undefined;
        return [
            `on ${state.locationId}${state.difficulty ? ` (${state.difficulty})` : ''}`,
            `health ${c.health ?? '?'}%, body armour ${c.armour ?? '?'}%`,
            ...(heldLine ? [heldLine] : []),
            ...(c.ammo !== undefined ? [`${c.ammo} in the magazine, ${c.ammoReserve ?? '?'} held`] : []),
            ...(c.ammo === undefined && c.ammoReserve !== undefined ? [`${c.ammoReserve} held`] : []),
            ...(left || failed || untracked
                ? [`objectives: ${left} left${failed ? `, ${failed} failed` : ''} of ${total}${untracked ? ` (${untracked} not tracked)` : ''}`]
                : []),
        ];
    },
};

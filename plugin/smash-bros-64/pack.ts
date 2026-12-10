import { n64Theme } from '../n64-theme.js';
import type { GamePack } from '@gameslate/sdk';
import { FIGHTERS, GAME_ID, SSB_UNLOCKS } from './data.js';
import { RECORD_COUNTERS, RECORD_MISSIONS } from './records.js';
import { fighterName } from './source.js';

/*
 * What Super Smash Bros. means to GameSlate: each port's fighter, damage, stocks, falls and KOs
 * during a battle, the time left, the stage and kind of battle, where every fighter and item is on
 * the stage map, and the save's unlocks (the four secret fighters, Mushroom Kingdom, Sound Test
 * and Item Switch). Every condition names an id this file declares.
 */

const PORTS = [1, 2, 3, 4] as const;
/* every kind a battle can hold, playable or the 1P game's own (Master Hand … Giant DK) */
const fighterNames = Object.fromEntries(
    Array.from({ length: 32 }, (_, k) => [String(k), fighterName(k)] as const).flatMap(([k, n]) => (n ? [[k, n]] : [])),
);

export const ssbPack: GamePack = {
    /* the intro's desk and paper */
    theme: n64Theme({ base: '#1a1206', accent: '#ffbd5a', page: ['#fefeb4', '#e0c87a'] }),
    id: GAME_ID,
    title: 'Super Smash Bros.',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            ...PORTS.flatMap(p => [
                { id: `p${p}Fighter`, label: `P${p} fighter`, display: fighterNames },
                { id: `p${p}Damage`, label: `P${p} damage %` },
                { id: `p${p}Stocks`, label: `P${p} stocks` },
                { id: `p${p}Falls`, label: `P${p} falls` },
                { id: `p${p}Kos`, label: `P${p} KOs` },
            ]),
            { id: 'timeLeft', label: 'Time left (s)' },
            ...RECORD_COUNTERS,
        ],
        flagSets: [],
        inventoryLayouts: [
            ...PORTS.map(p => ({
                kind: 'counters' as const,
                id: `p${p}`,
                title: `Player ${p}`,
                counters: [`p${p}Fighter`, `p${p}Damage`, `p${p}Stocks`, `p${p}Falls`, `p${p}Kos`],
            })),
            { kind: 'counters', id: 'match', title: 'Match', counters: ['timeLeft'] },
        ],
        missions: [
            ...SSB_UNLOCKS.map(u => ({
                id: `unlock_${u.id}`,
                title: u.title,
                group: 'main' as const,
                section: u.section,
                detail: u.detail,
                done: { flag: u.flag },
            })),
            ...RECORD_MISSIONS,
        ],
        collectibles: [],
        reference: [
            {
                id: 'fighters',
                title: 'Fighters',
                defaultOpen: true,
                entries: FIGHTERS.map(name => ({ id: name.toLowerCase().replace(/[^a-z]+/g, '-'), title: name })),
            },
        ],
        chips: [
            {
                id: 'matchup',
                label: 'How do I win this matchup?',
                prompt: 'In Super Smash Bros. (N64) on {location}, give me tips for my fighter against my opponents.',
                when: { not: { at: 'menus' } },
            },
        ],
        pinRules: [],
        variants: [
            { id: 'vs', label: 'VS' },
            { id: '1p', label: '1P Game' },
            { id: 'bonus', label: 'Bonus stage' },
            { id: 'training', label: 'Training' },
        ],
    },
    describeState: state => {
        if (state.phase !== 'in_stage') return [];
        const c = state.counters ?? {};
        const ports = PORTS.flatMap(p => {
            const fighter = c[`p${p}Fighter`];
            if (fighter === undefined) return [];
            const cpu = state.flags[`p${p}Cpu`] ? ' (CPU)' : '';
            return [
                `P${p} ${fighterName(fighter) ?? '?'}${cpu}: ${c[`p${p}Damage`] ?? '?'}%, ${c[`p${p}Stocks`] ?? '?'} stocks`,
            ];
        });
        return [`${state.variant ?? 'battle'} on ${state.locationId}`, ...ports];
    },
};

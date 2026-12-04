import type { GamePack } from '@gameslate/sdk';
import { GAME_ID, RULES, SPEEDS } from './source.js';

/*
 * What Dr. Mario 64 means to GameSlate: the bottle being played (score, viruses left, virus level,
 * speed), the player mode and rules, and a reference to the rules. Every condition names an id
 * this file declares.
 */

const titleCase = (id: string) => id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export const dm64Pack: GamePack = {
    id: GAME_ID,
    title: 'Dr. Mario 64',
    world: { unitsPerMeter: 1 },
    /* play is a single screen (the bottle, the panel stack): a map wouldn't help */
    panels: { map: false },
    catalogue: {
        items: [],
        counters: [
            { id: 'score', label: 'Score' },
            { id: 'viruses', label: 'Viruses left' },
            /* Classic keeps going past level 20, up to 99 (dm_game_main.c) */
            { id: 'level', label: 'Virus level', max: 99 },
            { id: 'speed', label: 'Speed', display: SPEEDS },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'bottle', title: 'Bottle', counters: ['viruses', 'level', 'speed', 'score'] },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'rules',
                title: 'Rules',
                defaultOpen: true,
                entries: [
                    {
                        id: 'basics',
                        title: 'Clearing a bottle',
                        notes: [
                            'Line up four or more of one colour, viruses and capsule halves together, in a row or a column to clear them.',
                            'The bottle is cleared when no viruses are left; it ends if capsules reach the neck.',
                        ],
                    },
                    {
                        id: 'modes',
                        title: 'Rule sets',
                        notes: RULES.map(r => titleCase(r)),
                    },
                ],
            },
        ],
        chips: [
            {
                id: 'tips',
                label: 'Tips for this bottle',
                prompt: 'Give me Dr. Mario 64 tips for clearing {counter:viruses} viruses at virus level {counter:level}.',
                when: { counter: 'viruses', gte: 1 },
            },
        ],
        pinRules: [],
        variants: RULES.map(r => ({ id: r, label: titleCase(r) })),
    },
    describeState: state => {
        if (state.phase !== 'in_stage' && state.phase !== 'paused') return [];
        const c = state.counters ?? {};
        return [
            `${titleCase(state.locationId)}, ${titleCase(state.variant ?? 'classic')} rules`,
            `virus level ${c.level ?? '?'}, ${c.viruses ?? '?'} viruses left, score ${c.score ?? '?'}`,
            ...(state.flags.stageClear ? ['bottle cleared'] : []),
            ...(state.flags.gameOver ? ['game over'] : []),
        ];
    },
};


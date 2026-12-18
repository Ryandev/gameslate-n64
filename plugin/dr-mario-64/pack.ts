import { n64Theme } from '../n64-theme.js';
import type { GamePack } from '@gameslate/sdk';
import { GAME_ID, RIVALS, RULES, SPEEDS } from './source.js';

/*
 * What Dr. Mario 64 means to GameSlate: the bottle being played (score, viruses left, virus level,
 * speed), the player mode and rules, and a reference to the rules. Every condition names an id
 * this file declares.
 */

const titleCase = (id: string) => id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

function describeRival(p: string, counters: Record<string, number>, flags: Record<string, boolean>): string[] {
    /* only the bottles in play are counted: a 2-player game has no p3 or p4 */
    const viruses = counters[`${p}Viruses`];
    if (viruses === undefined) return [];
    const level = counters[`${p}Level`];
    if (level === undefined) throw new Error(`Dr. Mario 64: ${p} has viruses but no level`);
    const who = `${p.toUpperCase()}${flags[`${p}Com`] ? ' (COM)' : ''}`;
    const outcome = flags[`${p}Cleared`] ? ', cleared' : flags[`${p}Out`] ? ', out' : flags[`${p}Draw`] ? ', a draw' : '';
    return [`${who}: ${viruses} viruses left at virus level ${level}${outcome}`];
}

export const dm64Pack: GamePack = {
    /* the title's sky, the logo's yellow and its red outline (navy matched Diddy Kong Racing's) */
    theme: n64Theme({ base: '#2a0808', accent: '#ffd23f', page: ['#8fd0ff', '#4aa0e8'] }),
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
            /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
            { id: 'level', label: 'Virus level', max: 99, amount: true },
            { id: 'speed', label: 'Speed', display: SPEEDS },
            ...RIVALS.flatMap(p => [
                { id: `${p}Viruses`, label: `${p.toUpperCase()} viruses left` },
                { id: `${p}Level`, label: `${p.toUpperCase()} virus level`, max: 99 },
            ]),
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'bottle', title: 'Bottle', counters: ['viruses', 'level', 'speed', 'score'] },
            { kind: 'counters', id: 'rivals', title: 'Other bottles', counters: RIVALS.map(p => `${p}Viruses`), hideMissing: true },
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
                            'A bottle is won once its last virus is gone, and lost when capsules stack up to its top.',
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
            ...RIVALS.flatMap(p => describeRival(p, c, state.flags)),
        ];
    },
};


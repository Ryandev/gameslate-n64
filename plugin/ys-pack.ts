import type { GamePack } from '@gameslate/sdk';
import { FRUITS_PER_LEVEL, LEVELS_PER_PAGE, MAX_PETALS, PAGES } from './ys-addresses.js';
import { GAME_ID } from './yoshis-story.js';

/*
 * What Yoshi's Story means to GameSlate: the level being played (fruit eaten out of 30, melons,
 * petals, score) and how many of the storybook's levels are cleared. Every condition names an id
 * this file declares.
 */

export const ysPack: GamePack = {
    id: GAME_ID,
    title: "Yoshi's Story",
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'fruit', label: 'Fruit eaten', max: FRUITS_PER_LEVEL },
            { id: 'melons', label: 'Melons', max: FRUITS_PER_LEVEL },
            { id: 'petals', label: 'Petals', max: MAX_PETALS, role: 'health' },
            { id: 'score', label: 'Score' },
            { id: 'levelsCleared', label: 'Levels cleared', max: PAGES * LEVELS_PER_PAGE },
        ],
        flagSets: [],
        inventoryLayouts: [
            {
                kind: 'counters',
                id: 'level',
                title: 'This level',
                counters: ['fruit', 'melons', 'petals', 'score'],
            },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'basics',
                title: 'Clearing a level',
                defaultOpen: true,
                entries: [
                    {
                        id: 'fruit',
                        title: 'Thirty fruit',
                        notes: [
                            'A level ends when Yoshi has eaten 30 fruit; melons and the Lucky Fruit score most.',
                            'Each storybook page has four levels; one per page is played on the way to the end.',
                        ],
                    },
                ],
            },
        ],
        chips: [
            {
                id: 'fruit',
                label: 'Where are the melons?',
                prompt: "I'm on {location} in Yoshi's Story with {counter:melons} melons of 30 fruit eaten. Where are the rest of the melons?",
                when: { counter: 'fruit', gte: 1 },
            },
        ],
        pinRules: [],
        variants: [],
    },
    describeState: state => {
        if (state.phase !== 'in_stage' && state.phase !== 'cutscene') return [];
        const c = state.counters ?? {};
        return [
            `level ${state.locationId}`,
            `${c.fruit ?? '?'} of 30 fruit eaten, ${c.melons ?? '?'} melons, ${c.petals ?? '?'} petals, score ${c.score ?? '?'}`,
            ...(state.flags.allFruit ? ['all 30 fruit eaten'] : []),
        ];
    },
};

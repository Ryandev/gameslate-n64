import { n64Theme } from '../n64-theme.js';
import type { GamePack } from '@gameslate/sdk';
import { FRUITS_PER_LEVEL, LEVELS_PER_PAGE, PAGES, ROM_TABLES } from './addresses.js';
import { FRUIT_NAMES, LUCKY_FRUIT_DISPLAY, YOSHI_COLOURS, YOSHI_DISPLAY, goneSet } from './courses.js';
import { GAME_ID } from './source.js';

/*
 * What Yoshi's Story means to GameSlate: the active Yoshi colour, Lucky Fruit, Special Hearts
 * (`0..3`), fruit eaten out of 30, melons, petals, score, and storybook levels cleared. Every
 * condition names an id this file declares.
 */

export const ysPack: GamePack = {
    /* the storybook's sky; Yoshi pink */
    theme: n64Theme({ base: '#0a1a3a', accent: '#ff8fb3', page: ['#bff8f0', '#49c9d8'] }),
    id: GAME_ID,
    title: "Yoshi's Story",
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: YOSHI_COLOURS.map(y => ({
            id: `yoshi_${y.slug}`,
            label: y.name,
            category: 'Yoshi',
            source: `Favorite: ${y.favoriteFruit}`,
        })),
        counters: [
            { id: 'yoshiColour', label: 'Active Yoshi', display: YOSHI_DISPLAY },
            { id: 'petals', label: 'Petals', role: 'health' },
            /* this level's amounts, no list of what's left (design rule 12): any 30 fruit end a level, the
             * Map's pins show the melons found so far in the ROM, and the game keeps only a count of the
             * hearts, which no placement list holds (README, Limitations) */
            { id: 'fruit', label: 'Fruit eaten', max: FRUITS_PER_LEVEL, amount: true },
            { id: 'melons', label: 'Melons', max: FRUITS_PER_LEVEL, amount: true },
            { id: 'specialHearts', label: 'Special Hearts', max: 3, amount: true },
            { id: 'luckyFruit', label: 'Lucky Fruit', display: LUCKY_FRUIT_DISPLAY },
            { id: 'score', label: 'Score' },
            { id: 'levelsCleared', label: 'Levels cleared', max: PAGES * LEVELS_PER_PAGE },
        ],
        /* each area's placement list while Yoshi is in it, which the melon pins read (courses.ts) */
        flagSets: Array.from({ length: ROM_TABLES.AREA_COUNT }, (_, areaId) => goneSet(areaId)),
        inventoryLayouts: [
            {
                kind: 'counters',
                id: 'level',
                title: 'This level',
                counters: ['yoshiColour', 'petals', 'fruit', 'melons', 'specialHearts', 'luckyFruit', 'score'],
            },
            {
                kind: 'slotGrid',
                id: 'yoshi-team',
                title: 'Yoshi Team',
                columns: 4,
                slots: YOSHI_COLOURS.map(y => `yoshi_${y.slug}`),
            },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'yoshis',
                title: 'Yoshis & Favorite Fruits',
                defaultOpen: true,
                entries: [
                    {
                        id: 'favorites',
                        title: 'Favorite Fruit Bonuses',
                        rows: YOSHI_COLOURS.map(y => ({
                            label: y.name,
                            detail: y.favoriteFruit,
                        })),
                    },
                ],
            },
            {
                id: 'basics',
                title: 'Clearing a level',
                entries: [
                    {
                        id: 'fruit',
                        title: 'Thirty fruit & Special Hearts',
                        notes: [
                            'A level ends when Yoshi has eaten 30 fruit; melons (30 in every level) and the Lucky Fruit score most.',
                            'Collecting 1–3 Special Hearts in a course unlocks courses 2–4 on the next storybook page.',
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
            {
                id: 'special-hearts',
                label: 'Where are the 3 Special Hearts?',
                prompt: 'Where are the three Special Hearts hidden in {location} in Yoshi\'s Story?',
                when: { not: { at: 'storybook' } },
            },
        ],
        pinRules: [],
        variants: [],
    },
    describeState: state => {
        if (state.phase !== 'in_stage' && state.phase !== 'cutscene') return [];
        const c = state.counters ?? {};
        const yoshiName = c.yoshiColour !== undefined ? YOSHI_COLOURS[c.yoshiColour]?.name : undefined;
        const luckyName = c.luckyFruit !== undefined ? FRUIT_NAMES[c.luckyFruit] : undefined;
        const heartsPart = c.specialHearts !== undefined ? `, ${c.specialHearts}/3 special hearts` : '';
        const luckyPart = luckyName ? `, lucky fruit: ${luckyName}` : '';
        return [
            `level ${state.locationId}${yoshiName ? ` (${yoshiName})` : ''}`,
            `${c.fruit ?? '?'} of 30 fruit eaten, ${c.melons ?? '?'} melons, ${c.petals ?? '?'} petals, score ${c.score ?? '?'}${heartsPart}${luckyPart}`,
            ...(state.flags.allFruit ? ['all 30 fruit eaten'] : []),
        ];
    },
};

import type { GamePack } from '@gameslate/sdk';
import { GAME_ID, LEVEL_NAMES, SHARDS_PER_STAGE, STAGES, WORLDS } from './kirby-64.js';

/*
 * What Kirby 64 means to GameSlate: Kirby's health, lives and stars in a level, and the Crystal
 * Shards: three in every stage before a world's boss, tracked per stage and per world as missions.
 * Every condition names an id this file declares.
 */

/* gKirbyHp is 6.0 at full (func_800A34C8) */
const MAX_HP = 6;
const SHARD_WORLDS = WORLDS.slice(0, -1).map((world, w) => ({
    ...world,
    stages: STAGES.filter(s => s.world === w),
}));
const TOTAL_SHARDS = STAGES.length * SHARDS_PER_STAGE;

export const kirby64Pack: GamePack = {
    id: GAME_ID,
    title: 'Kirby 64: The Crystal Shards',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'hp', label: 'Health', role: 'health', max: MAX_HP },
            { id: 'lives', label: 'Lives' },
            { id: 'stars', label: 'Stars' },
            { id: 'percent', label: 'File complete %', max: 100 },
            { id: 'shards', label: 'Crystal Shards', max: TOTAL_SHARDS },
            ...SHARD_WORLDS.map(w => ({ id: `shards_${w.id}`, label: w.name, max: w.stages.length * SHARDS_PER_STAGE })),
            ...STAGES.map(s => ({ id: `shards_${s.id}`, label: s.name, max: SHARDS_PER_STAGE })),
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'kirby', title: 'Kirby', counters: ['hp', 'lives', 'stars'] },
            {
                kind: 'counters',
                id: 'shards',
                title: 'Crystal Shards',
                counters: ['shards', 'percent', ...SHARD_WORLDS.map(w => `shards_${w.id}`)],
            },
        ],
        missions: SHARD_WORLDS.map(world => ({
            id: `shards-${world.id}`,
            title: `${world.name} shards`,
            group: 'main' as const,
            section: 'Crystal Shards',
            done: { counter: `shards_${world.id}`, gte: world.stages.length * SHARDS_PER_STAGE },
            progress: { counter: `shards_${world.id}`, target: world.stages.length * SHARDS_PER_STAGE },
            steps: world.stages.map(s => ({
                id: s.id,
                label: `${s.name}: all three shards`,
                done: { counter: `shards_${s.id}`, gte: SHARDS_PER_STAGE },
            })),
            ask: `In Kirby 64: The Crystal Shards, where are the crystal shards in each ${world.name} stage?`,
        })),
        collectibles: [],
        reference: [
            {
                id: 'worlds',
                title: 'Worlds',
                defaultOpen: true,
                entries: WORLDS.map(w => ({
                    id: w.id,
                    title: w.name,
                    notes: [w.levels === 1 ? 'Only its boss.' : `${w.levels - 1} stages and a boss.`],
                })),
            },
        ],
        chips: [
            {
                id: 'shards-here',
                label: 'Where are the shards here?',
                prompt: 'In Kirby 64: The Crystal Shards, where are the three crystal shards in {location}, and which copy ability do I need for each?',
                /* bosses and Dark Star hold no shards */
                when: { any: STAGES.map(s => ({ at: s.id })) },
            },
        ],
        pinRules: [],
        variants: [],
    },
    describeState: state => {
        if (state.phase !== 'in_stage') return [];
        const c = state.counters ?? {};
        const level = LEVEL_NAMES.get(state.locationId) ?? state.locationId;
        return [
            `in ${level}: health ${c.hp ?? '?'} of ${MAX_HP}, ${c.lives ?? '?'} lives, ${c.stars ?? '?'} stars`,
            `${c.shards ?? '?'} of ${TOTAL_SHARDS} crystal shards`,
        ];
    },
};

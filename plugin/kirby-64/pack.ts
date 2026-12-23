import { n64Theme } from '../n64-theme.js';
import type { GamePack } from '@gameslate/sdk';
import { FILE_CHECKLIST, K64_CHECKLISTS } from './checklists.js';
import { K64_MANUAL } from './manual.js';
import { ABILITY_BY_ID, ABILITY_DISPLAY, abilityLabel, BASES, K64_ABILITIES } from './abilities.js';
import { SHARD_SET } from './shards.js';
import { GAME_ID, LEVEL_NAMES, SHARDS_PER_STAGE, STAGES, WORLDS } from './source.js';

/*
 * What Kirby 64 means to GameSlate: Kirby's health, lives, stars, active Copy Ability / Power Combo
 * (`D_800D6E54`), and the Crystal Shards: three in every stage before a world's boss, tracked per
 * stage and per world as missions. Every condition names an id this file declares.
 */

/* gKirbyHp is 6.0 at full (func_800A34C8) */
const MAX_HP = 6;
const SHARD_WORLDS = WORLDS.slice(0, -1).map((world, w) => ({
    ...world,
    stages: STAGES.filter(s => s.world === w),
}));
const TOTAL_SHARDS = STAGES.length * SHARDS_PER_STAGE;

export const kirby64Pack: GamePack = {
    /* the storybook frame and night sky; Kirby pink */
    theme: n64Theme({ base: '#0f1440', accent: '#ffb3d1', page: ['#efe2b4', '#cdb385'] }),
    id: GAME_ID,
    title: 'Kirby 64: The Crystal Shards',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: K64_ABILITIES.map(a => ({
            id: `ability_${a.slug}`,
            label: abilityLabel(a),
            category: a.bases.length === 1 ? 'Copy Ability' : 'Power Combo',
            source: a.notes,
        })),
        counters: [
            { id: 'hp', label: 'Health', role: 'health', max: MAX_HP },
            { id: 'lives', label: 'Lives' },
            { id: 'stars', label: 'Stars' },
            { id: 'ability', label: 'Copy Ability', display: ABILITY_DISPLAY },
            { id: 'percent', label: 'File complete', max: 100, format: 'percent', opens: { checklist: FILE_CHECKLIST } },
            { id: 'shards', label: 'Crystal Shards', max: TOTAL_SHARDS },
            ...SHARD_WORLDS.map(w => ({ id: `shards_${w.id}`, label: w.name, max: w.stages.length * SHARDS_PER_STAGE })),
            ...STAGES.map(s => ({ id: `shards_${s.id}`, label: s.name, max: SHARDS_PER_STAGE })),
        ],
        /* the file's shard bits (shards.ts), which each extracted shard pin is collected by */
        flagSets: [SHARD_SET],
        inventoryLayouts: [
            { kind: 'counters', id: 'kirby', title: 'Kirby', counters: ['hp', 'lives', 'stars', 'ability'] },
            {
                kind: 'slotGrid',
                id: 'base-abilities',
                title: 'Base Copy Abilities',
                columns: 4,
                slots: K64_ABILITIES.filter(a => a.bases.length === 1).map(a => `ability_${a.slug}`),
            },
            {
                kind: 'slotGrid',
                id: 'power-combos',
                title: 'Power Combos (28)',
                columns: 4,
                slots: K64_ABILITIES.filter(a => a.bases.length === 2).map(a => `ability_${a.slug}`),
            },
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
        collectibles: K64_CHECKLISTS,
        reference: [
            {
                id: 'combos',
                title: 'Power Combos (28)',
                defaultOpen: true,
                entries: BASES.map(base => ({
                    id: `combos-${base.toLowerCase()}`,
                    title: `${base} Combos`,
                    rows: K64_ABILITIES.filter(a => a.bases.length === 2 && a.bases.includes(base)).map(a => ({
                        label: a.name,
                        detail: a.notes,
                    })),
                })),
            },
            {
                id: 'worlds',
                title: 'Worlds',
                entries: WORLDS.map(w => ({
                    id: w.id,
                    title: w.name,
                    notes: [w.levels === 1 ? 'One short stage that leads to the final boss; it opens only with every crystal shard.' : `${w.levels - 1} stages and a boss.`],
                })),
            },
            /* the manual (manual.ts) */
            ...K64_MANUAL,
        ],
        chips: [
            {
                id: 'shards-here',
                label: 'Where are the shards here?',
                prompt: 'In Kirby 64: The Crystal Shards, where are the three crystal shards in {location}, and which copy ability do I need for each?',
                /* bosses and Dark Star hold no shards */
                when: { any: STAGES.map(s => ({ at: s.id })) },
            },
            {
                id: 'combo-tips',
                label: 'Best combos for this stage?',
                prompt: 'In Kirby 64: The Crystal Shards, what are the most useful Power Combos for {location}?',
                when: { not: { at: 'menus' } },
            },
        ],
        pinRules: [],
        variants: [],
    },
    describeState: state => {
        if (state.phase !== 'in_stage' && state.phase !== 'paused') return [];
        const c = state.counters ?? {};
        const level = LEVEL_NAMES.get(state.locationId) ?? state.locationId;
        const abilityDef = c.ability !== undefined ? ABILITY_BY_ID.get(c.ability) : undefined;
        const abilityNote = abilityDef
            ? `, power: ${abilityLabel(abilityDef)}`
            : c.ability === 0
              ? ', power: None'
              : c.ability !== undefined
                ? `, power #${c.ability}`
                : '';
        return [
            `in ${level}: health ${c.hp ?? '?'} of ${MAX_HP}, ${c.lives ?? '?'} lives, ${c.stars ?? '?'} stars${abilityNote}`,
            `${c.shards ?? '?'} of ${TOTAL_SHARDS} crystal shards`,
        ];
    },
};

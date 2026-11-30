import type { GamePack } from '@gameslate/sdk';
import { chapterCounter, GAME_ID, itemId } from './paper-mario-64.js';
import { AREAS, CHAPTERS, GEAR, PARTNERS } from './pm64-data.js';
import { PM64_ITEMS } from './pm64-items.js';
import { PM64_STORY } from './pm64-story.js';

/*
 * What Paper Mario means to GameSlate: Mario's stats and gear, partners, the items, key items
 * and badges he carries, and the story as missions (a chapter is done once the save's story
 * progress passes its end). Every condition names an id this file declares.
 */

/* item categories the inventory lists (DUMMY and UNUSED entries are left out) */
const CATEGORY_LABELS: Readonly<Record<string, string>> = {
    CONSUMABLE: 'Item',
    KEY: 'Key item',
    BADGE: 'Badge',
    QUEST: 'Key item',
    UTILITY: 'Key item',
    GEAR: 'Gear',
};

const items = PM64_ITEMS.flatMap(([, name, category], id) => {
    const label = CATEGORY_LABELS[category];
    const inventoryId = itemId(id);
    return label && inventoryId ? [{ id: inventoryId, label: name, category: label }] : [];
});

const joining = PARTNERS.filter(p => p.joins);

export const pm64Pack: GamePack = {
    id: GAME_ID,
    title: 'Paper Mario',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [...PARTNERS.map(p => ({ id: `partner_${p.id}`, label: p.name, category: 'Partner' })), ...items],
        counters: [
            { id: 'hp', label: 'HP', role: 'health', max: 'maxHp' },
            { id: 'maxHp', label: 'Max HP' },
            { id: 'fp', label: 'FP', role: 'magic', max: 'maxFp' },
            { id: 'maxFp', label: 'Max FP' },
            { id: 'bp', label: 'BP' },
            { id: 'bpUsed', label: 'BP used', max: 'bp' },
            { id: 'level', label: 'Level' },
            { id: 'starPoints', label: 'Star Points', max: 100 },
            { id: 'coins', label: 'Coins', max: 999 },
            { id: 'starPieces', label: 'Star Pieces' },
            { id: 'starSpirits', label: 'Star Spirits', max: 7 },
            { id: 'starPower', label: 'Star Power', max: 'starSpirits' },
            { id: 'boots', label: 'Boots', display: GEAR.boots },
            { id: 'hammer', label: 'Hammer', display: GEAR.hammer },
            { id: 'story', label: 'Story progress' },
            ...CHAPTERS.map((c, i) => ({
                id: chapterCounter(i),
                label: `${c.title.split(':')[0] ?? c.title} progress`,
                max: PM64_STORY[i]?.length ?? 1,
            })),
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'mario', title: 'Mario', counters: ['hp', 'fp', 'bp', 'bpUsed', 'level', 'starPoints', 'coins'] },
            { kind: 'counters', id: 'gear', title: 'Gear', counters: ['boots', 'hammer'] },
            { kind: 'counters', id: 'stars', title: 'Stars', counters: ['starSpirits', 'starPower', 'starPieces'] },
            {
                kind: 'slotGrid',
                id: 'partners',
                title: 'Partners',
                columns: 4,
                slots: joining.map(p => `partner_${p.id}`),
            },
        ],
        missions: CHAPTERS.map((chapter, i) => ({
            id: chapter.id,
            title: chapter.title,
            group: 'main' as const,
            section: 'Story',
            done: { counter: 'story', gte: chapter.endsAt },
            /* how far through the chapter's story values, without naming what's ahead */
            progress: { counter: chapterCounter(i), target: PM64_STORY[i]?.length ?? 1 },
            ...(i > 0 ? { availableWhen: { mission: CHAPTERS[i - 1]?.id ?? chapter.id } } : {}),
            ask: `In Paper Mario, what do I need to do next in ${chapter.title}?`,
        })),
        collectibles: [],
        reference: [
            {
                id: 'partners',
                title: 'Partners',
                defaultOpen: true,
                entries: joining.map(p => ({ id: p.id, title: p.name })),
            },
            {
                id: 'areas',
                title: 'Areas',
                entries: AREAS.slice(0, 24).map(a => ({ id: a.id, title: a.name })),
            },
        ],
        chips: [
            {
                id: 'next_step',
                label: 'What do I do next?',
                prompt: "I'm in {location} in Paper Mario. What should I do next, without spoiling the rest of the chapter?",
                when: { not: { at: 'menus' } },
            },
            {
                id: 'low_hp',
                label: 'Low on HP',
                prompt: "I'm low on HP in {location} in Paper Mario. Where's the nearest place to heal?",
                when: { counter: 'hp', lte: 5 },
            },
        ],
        pinRules: [],
        variants: [
            { id: 'field', label: 'Field' },
            { id: 'battle', label: 'Battle' },
        ],
    },
    describeState: state => {
        if (state.phase !== 'in_stage' && state.phase !== 'paused') return [];
        const c = state.counters ?? {};
        return [
            `${state.variant === 'battle' ? 'in a battle' : 'exploring'} ${state.locationId} (map ${state.position?.roomId ?? '?'})`,
            `HP ${c.hp ?? '?'}/${c.maxHp ?? '?'}, FP ${c.fp ?? '?'}/${c.maxFp ?? '?'}, level ${c.level ?? '?'}, ${c.coins ?? '?'} coins`,
            ...(state.equipped ? [`partner: ${state.equipped.slice('partner_'.length)}`] : []),
        ];
    },
};

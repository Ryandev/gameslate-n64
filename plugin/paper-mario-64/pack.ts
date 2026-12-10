import { n64Theme } from '../n64-theme.js';
import type { CatalogueMission, Condition, GamePack } from '@gameslate/sdk';
import { chapterCounter, GAME_ID, itemId } from './source.js';
import { AREAS, CHAPTERS, GEAR, PARTNERS } from './data.js';
import { PM64_ITEMS, PM64_OBTAINABLE_BADGES } from './items.js';
import { PM64_STORY } from './story.js';
import { GAME_FLAGS_SET, PIN_CATEGORIES } from './pin-categories.js';
import { starPieceCollectibles } from './star-pieces.js';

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

const DOJO_CARDS = [
    { item: 'item_FirstDegreeCard', label: 'Defeat Chan for the First-Degree Card' },
    { item: 'item_SecondDegreeCard', label: 'Defeat Lee for the Second-Degree Card' },
    { item: 'item_ThirdDegreeCard', label: 'Defeat The Master (1st form) for the Third-Degree Card' },
    { item: 'item_FourthDegreeCard', label: 'Defeat The Master (2nd form) for the Fourth-Degree Card' },
    { item: 'item_Diploma', label: 'Defeat The Master (final form) for the Dojo Diploma' },
] as const;

const dojoCardOrHigher = (idx: number): Condition => ({
    any: DOJO_CARDS.slice(idx).map(c => ({ has: c.item })),
});

const sideMissions: CatalogueMission[] = [
    {
        id: 'dojo',
        title: 'Toad Town Dojo',
        group: 'side',
        section: 'Side Quests',
        detail: 'Challenge Chan, Lee, and The Master in Toad Town',
        done: { has: 'item_Diploma' },
        steps: DOJO_CARDS.map((c, i) => ({
            id: `dojo_${i + 1}`,
            label: c.label,
            done: dojoCardOrHigher(i),
        })),
        ask: 'Which Toad Town Dojo challenger am I up to and how should I prepare?',
    },
    {
        id: 'koopa_koot_credits',
        title: "Koopa Koot's Favors & Playroom",
        group: 'side',
        section: 'Side Quests',
        detail: 'Koopa Village favors for Silver & Gold Playroom Credits',
        done: { has: 'item_GoldCredit' },
        steps: [
            {
                id: 'silver_credit',
                label: 'Complete Koopa Koot favors through the Silver Credit',
                done: { any: [{ has: 'item_SilverCredit' }, { has: 'item_GoldCredit' }] },
            },
            {
                id: 'gold_credit',
                label: 'Complete Koopa Koot favors through the Gold Credit',
                done: { has: 'item_GoldCredit' },
            },
        ],
        ask: "How do Koopa Koot's favors and Toad Town Playroom credits work?",
    },
    {
        id: 'ultra_stone',
        title: 'Ultra Stone (Partner Ultra Rank)',
        group: 'side',
        section: 'Gear & Upgrades',
        detail: 'Raphael the Raven on Lavalava Island unlocks Ultra-Rank Super Blocks',
        done: { has: 'item_UltraStone' },
        ask: 'Where do I get the Ultra Stone so Super Blocks can upgrade partners twice?',
    },
    {
        id: 'boots_upgrades',
        title: 'Boots Upgrades',
        group: 'side',
        section: 'Gear & Upgrades',
        detail: "Boo's Mansion (Super Boots) → Toad Town Tunnels (Ultra Boots)",
        done: { counter: 'boots', gte: 2 },
        steps: [
            { id: 'super_boots', label: "Find the Super Boots in Boo's Mansion", done: { counter: 'boots', gte: 1 } },
            { id: 'ultra_boots', label: 'Find the Ultra Boots deep in Toad Town Tunnels', done: { counter: 'boots', gte: 2 } },
        ],
        ask: 'Where do I find my next Boots upgrade in Paper Mario?',
    },
    {
        id: 'hammer_upgrades',
        title: 'Hammer Upgrades',
        group: 'side',
        section: 'Gear & Upgrades',
        detail: 'Goomba Village → Dry Dry Ruins → Mt. Lavalava',
        done: { counter: 'hammer', gte: 2 },
        steps: [
            { id: 'base_hammer', label: 'Find the Hammer in Goomba Village', done: { counter: 'hammer', gte: 0 } },
            { id: 'super_hammer', label: 'Find the Super Hammer in Dry Dry Ruins', done: { counter: 'hammer', gte: 1 } },
            { id: 'ultra_hammer', label: 'Find the Ultra Hammer inside Mt. Lavalava', done: { counter: 'hammer', gte: 2 } },
        ],
        ask: 'Where do I find my next Hammer upgrade in Paper Mario?',
    },
];

const badgeCollectibles = PM64_ITEMS.flatMap(([rawId, label, category, bp], idx) => {
    const invId = itemId(idx);
    if (category !== 'BADGE' || !invId || !PM64_OBTAINABLE_BADGES.has(rawId)) return [];
    return [
        {
            id: `badge_${rawId}`,
            name: `${label} (${bp} BP)`,
            collectedBy: { has: invId },
        },
    ];
});

export const pm64Pack: GamePack = {
    /* the prologue's night sky and paper; Star Point orange */
    theme: {
        ...n64Theme({ base: '#121a3d', accent: '#ff9f1c', page: ['#fbf3dc', '#e7d6a8'] }),
        /* the menus' own icons (menu-icons.ts); the app's stand in until the player's assets are built */
        tabIcons: { missions: 'star_point', inventory: 'hammer' },
    },
    id: GAME_ID,
    title: 'Paper Mario',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [...PARTNERS.map(p => ({ id: `partner_${p.id}`, label: p.name, category: 'Partner' })), ...items],
        counters: [
            { id: 'hp', label: 'HP', role: 'health', max: 'maxHp', icon: 'heart' },
            { id: 'maxHp', label: 'Max HP' },
            { id: 'fp', label: 'FP', role: 'magic', max: 'maxFp', icon: 'flower' },
            { id: 'maxFp', label: 'Max FP' },
            { id: 'bp', label: 'BP' },
            { id: 'bpUsed', label: 'BP used', max: 'bp' },
            { id: 'level', label: 'Level' },
            { id: 'starPoints', label: 'Star Points', max: 100, icon: 'star_point' },
            { id: 'coins', label: 'Coins', max: 999, icon: 'coin' },
            { id: 'starPieces', label: 'Star Pieces', icon: 'star_piece' },
            { id: 'starSpirits', label: 'Star Spirits', max: 7 },
            { id: 'starPower', label: 'Star Power', max: 'starSpirits' },
            { id: 'boots', label: 'Boots', display: GEAR.boots, icon: 'boots' },
            { id: 'hammer', label: 'Hammer', display: GEAR.hammer, icon: 'hammer' },
            { id: 'story', label: 'Story progress' },
            ...CHAPTERS.map((c, i) => ({
                id: chapterCounter(i),
                label: `${c.title.split(':')[0] ?? c.title} progress`,
                max: PM64_STORY[i]?.length ?? 1,
            })),
        ],
        flagSets: [GAME_FLAGS_SET],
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
        missions: [
            ...CHAPTERS.map((chapter, i) => ({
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
            ...sideMissions,
        ],
        collectibles: [
            {
                id: 'badges',
                title: 'Badges',
                noun: 'Badge',
                entries: badgeCollectibles,
            },
            {
                id: 'star_pieces',
                title: 'Star Pieces',
                noun: 'Star Piece',
                entries: starPieceCollectibles(),
            },
        ],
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
        pinCategories: [
            { id: PIN_CATEGORIES.badges, label: 'Badges', shownByDefault: false, icon: 'item' },
            { id: PIN_CATEGORIES.starPieces, label: 'Star Pieces', shownByDefault: false, icon: 'bonus' },
            { id: PIN_CATEGORIES.items, label: 'Items', shownByDefault: true, icon: 'powerup' },
            { id: PIN_CATEGORIES.keyItems, label: 'Key items and gear', shownByDefault: true, icon: 'key' },
        ],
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

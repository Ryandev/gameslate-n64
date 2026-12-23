import { n64Theme } from '../n64-theme.js';
import { rawKeyName } from '../table-key.js';
import type { GamePack } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { GAME_ID, PLAYERS, STORY_CHARACTERS, STORY_RANK_COUNTERS } from './source.js';
import { STORY_CHECKLIST } from './checklists.js';
import { BOARDS, CHARACTERS, ITEMS, MINIGAME_NAMES, PARTNERS } from './data.js';
import { findDuelMapName } from './duel-maps.js';

/*
 * What Mario Party 3 means to GameSlate: on a board, the turn, whose go it is, and each player's
 * character, coins, stars and items; in a minigame, which one. Every condition names an id this
 * file declares.
 */

const ITEM_SLOTS = [1, 2, 3] as const;
/* a duel has two players, each with a front and a back partner */
const DUELLISTS = [1, 2] as const;
const PARTNER_SLOTS = ['Front', 'Back'] as const;
const partnerCounterIds = (p: number) =>
    PARTNER_SLOTS.flatMap(s => [`p${p}${s}Partner`, `p${p}${s}PartnerHp`, `p${p}${s}PartnerPower`, `p${p}${s}PartnerCost`]);
const RANK_LABELS: Readonly<Record<(typeof STORY_RANK_COUNTERS)[number], string>> = { S: 'S', A: 'A', BelowA: 'below A', Unlettered: 'with no letter' };
/* Story Mode's difficulty, enum CPU_DIFFICULTY: the strength it gives the CPU opponents, in our words */
const DIFFICULTIES: Readonly<Record<string, string>> = {
    [C.CPU_EASY]: 'Easy',
    [C.CPU_NORMAL]: 'Normal',
    [C.CPU_HARD]: 'Hard',
    [C.CPU_VERY_HARD]: 'Very hard',
};
const STORY_RECORDS = Array.from({ length: STORY_CHARACTERS }, (_, chr) => chr);
const recordName = (chr: number) => `${CHARACTERS[String(chr)] ?? `Character ${chr}`}'s kept story`;
const rankList = (c: Readonly<Record<string, number>>, prefix: string) => [
    ...STORY_RANK_COUNTERS.flatMap(r => (c[`${prefix}${r}`] ? [`${c[`${prefix}${r}`]} ${RANK_LABELS[r]}`] : [])),
];
/* a difficulty or character past the labels (a hacked save's) is named by its number (HACKED-02) */
const difficultyName = (d: number): string => DIFFICULTIES[String(d)] ?? rawKeyName('difficulty', d);
const characterName = (chr: number): string => CHARACTERS[String(chr)] ?? rawKeyName('character', chr);
const onDifficulty = (d: number | undefined): string => (d === undefined ? '' : ` on ${difficultyName(d)}`);
/** Story Mode's progress for the AI: whose story, on what difficulty, the stages cleared and the ranks won */
function describeStory(c: Readonly<Record<string, number>>): string[] {
    const chr = c.storyCharacter;
    if (chr === undefined) return [];
    const ranks = rankList(c, 'storyRanks');
    return [
        `Story Mode as ${characterName(chr)}${onDifficulty(c.storyDifficulty)}: ${c.storyStages ?? '?'} of ${c.storyStagesTotal ?? '?'} stages cleared${ranks.length ? `, ranked ${ranks.join(', ')}` : ''}`,
    ];
}
/** each character's kept story, for the AI on the menus */
function describeRecords(c: Readonly<Record<string, number>>): string[] {
    if (c.storyRecords === undefined) return ['Story Mode records not read'];
    if (c.storyRecords === 0) return ['No character has a kept Story Mode story'];
    return STORY_RECORDS.flatMap(chr => {
        /* every kept story has its difficulty and rank tallies */
        if (c[`storyRecord${chr}RanksS`] === undefined) return [];
        return [`${recordName(chr)}: cleared${onDifficulty(c[`storyRecord${chr}Difficulty`])}, ranked ${rankList(c, `storyRecord${chr}Ranks`).join(', ')}`];
    });
}
const placeName = (id: string): string =>
    BOARDS.find(b => b.id === id)?.name ??
    findDuelMapName(id) ??
    [...MINIGAME_NAMES].find(([overlay]) => overlay.replace(/_/g, '-') === id)?.[1] ??
    (id === 'tutorial-board' ? 'the tutorial board' : id.replace(/^duel-map-/, 'Duel map ').replace(/^board-/, 'Board '));

export const mp3Pack: GamePack = {
    /* the intro's purple space, its glowing star and the story's cream text boxes */
    theme: n64Theme({ base: '#120a3c', accent: '#8fd8ff', page: ['#fbf3d0', '#e0cf93'] }),
    id: GAME_ID,
    title: 'Mario Party 3',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'turn', label: 'Turn', max: 'totalTurns', amount: true },
            { id: 'totalTurns', label: 'Turns' },
            { id: 'currentPlayer', label: "Whose turn (player)" },
            { id: 'bankCoins', label: 'Koopa Bank coins' },
            ...PLAYERS.flatMap(p => [
                { id: `p${p}Character`, label: `P${p}`, display: CHARACTERS },
                { id: `p${p}Coins`, label: `P${p} coins` },
                { id: `p${p}Stars`, label: `P${p} stars` },
                ...ITEM_SLOTS.map(s => ({ id: `p${p}Item${s}`, label: `P${p} item ${s}`, display: ITEMS })),
                { id: `p${p}MinigameCoins`, label: `P${p} minigame coins` },
                { id: `p${p}MostCoins`, label: `P${p} most coins held` },
                { id: `p${p}Happening`, label: `P${p} Happening spaces` },
            ]),
            ...DUELLISTS.flatMap(p =>
                PARTNER_SLOTS.flatMap(s => [
                    { id: `p${p}${s}Partner`, label: `P${p} ${s.toLowerCase()} partner`, display: PARTNERS },
                    { id: `p${p}${s}PartnerHp`, label: `P${p} ${s.toLowerCase()} partner HP` },
                    { id: `p${p}${s}PartnerPower`, label: `P${p} ${s.toLowerCase()} partner attack` },
                    { id: `p${p}${s}PartnerCost`, label: `P${p} ${s.toLowerCase()} partner salary` },
                ]),
            ),
            { id: 'storyCharacter', label: 'Story Mode character', display: CHARACTERS },
            { id: 'storyStages', label: 'Story Mode stages cleared', max: 'storyStagesTotal' },
            { id: 'storyStagesTotal', label: 'Story Mode stages' },
            { id: 'storyDifficulty', label: 'Story Mode difficulty', display: DIFFICULTIES },
            ...STORY_RANK_COUNTERS.map(r => ({ id: `storyRanks${r}`, label: `Stages ranked ${RANK_LABELS[r]}` })),
            { id: 'storyRecords', label: 'Characters with a kept story' },
            ...STORY_RECORDS.flatMap(chr => [
                { id: `storyRecord${chr}Difficulty`, label: `${recordName(chr)}: difficulty`, display: DIFFICULTIES },
                ...STORY_RANK_COUNTERS.map(r => ({ id: `storyRecord${chr}Ranks${r}`, label: `${recordName(chr)}: stages ranked ${RANK_LABELS[r]}` })),
            ]),
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'turn', title: 'Turn', counters: ['turn', 'currentPlayer', 'bankCoins'] },
            {
                kind: 'counters',
                id: 'bonus',
                title: 'Bonus star races',
                counters: PLAYERS.flatMap(p => [`p${p}MinigameCoins`, `p${p}MostCoins`, `p${p}Happening`]),
            },
            ...PLAYERS.map(p => ({
                kind: 'counters' as const,
                id: `p${p}`,
                title: `Player ${p}`,
                counters: [`p${p}Character`, `p${p}Coins`, `p${p}Stars`, ...ITEM_SLOTS.map(s => `p${p}Item${s}`)],
            })),
            ...DUELLISTS.map(p => ({
                kind: 'counters' as const,
                id: `p${p}-partners`,
                title: `Player ${p} duel partners`,
                counters: partnerCounterIds(p),
            })),
            {
                kind: 'counters',
                id: 'story',
                title: 'Story Mode',
                counters: ['storyCharacter', 'storyDifficulty', 'storyStages', ...STORY_RANK_COUNTERS.map(r => `storyRanks${r}`)],
            },
            {
                kind: 'counters',
                id: 'story-records',
                title: 'Story Mode records',
                counters: ['storyRecords', ...STORY_RECORDS.flatMap(chr => [`storyRecord${chr}Difficulty`, ...STORY_RANK_COUNTERS.map(r => `storyRecord${chr}Ranks${r}`)])],
                hideMissing: true,
            },
        ],
        missions: [],
        collectibles: [STORY_CHECKLIST],
        reference: [
            { id: 'boards', title: 'Boards', defaultOpen: true, entries: BOARDS.map(b => ({ id: b.id, title: b.name })) },
            {
                id: 'items',
                title: 'Items',
                defaultOpen: false,
                entries: Object.entries(ITEMS).map(([id, name]) => ({ id: `item-${id}`, title: name })),
            },
        ],
        chips: [
            {
                id: 'strategy',
                label: 'How do I catch up?',
                prompt: 'In Mario Party 3 on {location}, it is turn {counter:turn} of {counter:totalTurns}. What should I do to win stars?',
                when: { variant: 'board' },
            },
            {
                id: 'minigame',
                label: 'How do I win this minigame?',
                prompt: 'In Mario Party 3, how do I win the minigame {location}?',
                when: { variant: 'minigame' },
            },
        ],
        pinRules: [],
        variants: [
            { id: 'board', label: 'Party board' },
            { id: 'duel', label: 'Duel map' },
            { id: 'minigame', label: 'Minigame' },
        ],
    },
    describeState: state => {
        const c = state.counters ?? {};
        const story = describeStory(c);
        if (state.locationId === 'menus') return [...story, ...describeRecords(c)];
        const place = placeName(state.locationId);
        if (state.variant === 'minigame') return [`playing the minigame ${place}`, ...story];
        const players = PLAYERS.flatMap(p => {
            const chr = c[`p${p}Character`];
            if (chr === undefined) return [];
            const cpu = state.flags[`p${p}Cpu`] ? ' (CPU)' : '';
            const stars = c[`p${p}Stars`];
            const tally = `${stars === undefined ? '' : `${stars} stars, `}${c[`p${p}Coins`] ?? '?'} coins`;
            const partners = PARTNER_SLOTS.flatMap(s => {
                const id = c[`p${p}${s}Partner`];
                if (id === undefined) return [];
                const hp = c[`p${p}${s}PartnerHp`];
                return [`${s.toLowerCase()} ${PARTNERS[String(id)] ?? '?'} (${hp ?? '?'} HP)`];
            });
            return [`P${p} ${CHARACTERS[String(chr)] ?? '?'}${cpu}: ${tally}${partners.length ? `; partners: ${partners.join(', ')}` : ''}`];
        });
        return [`${place}, turn ${c.turn ?? '?'} of ${c.totalTurns ?? '?'}, player ${c.currentPlayer ?? '?'} to go`, ...players, ...story];
    },
};

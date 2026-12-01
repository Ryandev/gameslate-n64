import type { GamePack } from '@gameslate/sdk';
import { GAME_ID, PLAYERS } from './mario-party-3.js';
import { BOARDS, CHARACTERS, ITEMS, MINIGAME_NAMES } from './mp3-data.js';

/*
 * What Mario Party 3 means to GameSlate: on a board, the turn, whose go it is, and each player's
 * character, coins, stars and items; in a minigame, which one. Every condition names an id this
 * file declares.
 */

const ITEM_SLOTS = [1, 2, 3] as const;
const placeName = (id: string): string =>
    BOARDS.find(b => b.id === id)?.name ??
    [...MINIGAME_NAMES].find(([overlay]) => overlay.replace(/_/g, '-') === id)?.[1] ??
    (id === 'tutorial-board' ? 'the tutorial board' : id.replace(/^duel-map-/, 'Duel map ').replace(/^board-/, 'Board '));

export const mp3Pack: GamePack = {
    id: GAME_ID,
    title: 'Mario Party 3',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'turn', label: 'Turn', max: 'totalTurns' },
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
        ],
        missions: [],
        collectibles: [],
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
        if (state.locationId === 'menus') return [];
        const c = state.counters ?? {};
        const place = placeName(state.locationId);
        if (state.variant === 'minigame') return [`playing the minigame ${place}`];
        const players = PLAYERS.flatMap(p => {
            const chr = c[`p${p}Character`];
            if (chr === undefined) return [];
            const cpu = state.flags[`p${p}Cpu`] ? ' (CPU)' : '';
            const stars = c[`p${p}Stars`];
            const tally = `${stars === undefined ? '' : `${stars} stars, `}${c[`p${p}Coins`] ?? '?'} coins`;
            return [`P${p} ${CHARACTERS[String(chr)] ?? '?'}${cpu}: ${tally}`];
        });
        return [`${place}, turn ${c.turn ?? '?'} of ${c.totalTurns ?? '?'}, player ${c.currentPlayer ?? '?'} to go`, ...players];
    },
};

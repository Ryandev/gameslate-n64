import type { GamePack } from '@gameslate/sdk';
import { ALL_MINIGAMES, BOARDS, CHARACTERS } from './data.js';
import { GAME_ID } from './source.js';

/*
 * What Mario Party means to GameSlate: on a board, the turn, whose go it is, and each player's
 * character, coins and stars, with the tallies behind the three bonus stars; in a mini-game,
 * which one. Every condition names an id this file declares.
 */

const PLAYERS = [1, 2, 3, 4] as const;
const CHARACTER_NAMES: Readonly<Record<string, string>> = Object.fromEntries(CHARACTERS.map((name, id) => [String(id), name]));

const PLACES: Readonly<Record<string, string>> = {
    menus: 'the menus',
    ...Object.fromEntries(BOARDS.map(b => [b.slug, b.name])),
    ...Object.fromEntries(ALL_MINIGAMES.map(m => [m.slug, m.name])),
};

export function placeName(locationId: string): string {
    const name = PLACES[locationId];
    if (name === undefined) throw new Error(`Mario Party location ${locationId} is not a place`);
    return name;
}

export const mp1Pack: GamePack = {
    id: GAME_ID,
    title: 'Mario Party',
    /* the board maps' world units (`player_obj->coords`), as Mario Party 3's */
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'turn', label: 'Turn', max: 'maxTurns' },
            { id: 'maxTurns', label: 'Turns' },
            { id: 'currentPlayer', label: 'Whose turn (player)' },
            ...PLAYERS.flatMap(p => [
                { id: `p${p}Character`, label: `P${p}`, display: CHARACTER_NAMES },
                { id: `p${p}Coins`, label: `P${p} coins` },
                { id: `p${p}Stars`, label: `P${p} stars` },
                { id: `p${p}MinigameCoins`, label: `P${p} mini-game coins` },
                { id: `p${p}MostCoins`, label: `P${p} most coins held` },
                { id: `p${p}Happening`, label: `P${p} Happening spaces` },
            ]),
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'turn', title: 'Turn', counters: ['turn', 'currentPlayer'] },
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
                counters: [`p${p}Character`, `p${p}Coins`, `p${p}Stars`],
            })),
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'boards',
                title: 'Boards',
                defaultOpen: true,
                entries: BOARDS.filter(b => b.slug !== 'tutorial-board').map(b => ({ id: b.slug, title: b.name })),
            },
            {
                id: 'bonus-stars',
                title: 'Bonus stars',
                defaultOpen: false,
                entries: [
                    { id: 'minigame', title: 'Mini-Game Star', notes: ['The most coins won in mini-games.'] },
                    { id: 'coin', title: 'Coin Star', notes: ['The most coins held at once.'] },
                    { id: 'happening', title: 'Happening Star', notes: ['The most Happening spaces landed on.'] },
                ],
            },
        ],
        chips: [
            {
                id: 'strategy',
                label: 'How do I catch up?',
                prompt: 'In Mario Party on {location}, it is turn {counter:turn} of {counter:maxTurns}. What should I do to win stars?',
                when: { variant: 'board' },
            },
            {
                id: 'minigame',
                label: 'How do I win this mini-game?',
                prompt: 'In Mario Party, how do I win the mini-game {location}?',
                when: { variant: 'minigame' },
            },
        ],
        pinRules: [],
        variants: [
            { id: 'board', label: 'Party board' },
            { id: 'minigame', label: 'Mini-game' },
        ],
    },
    describeState: state => {
        if (state.locationId === 'menus') return [];
        const place = placeName(state.locationId);
        if (state.variant === 'minigame') return [`playing the mini-game ${place}`];
        /* on a board and in its calls the source sends every party counter */
        const get = (id: string): number => {
            const value = state.counters?.[id];
            if (value === undefined) throw new Error(`Mario Party state on ${state.locationId} has no counter ${id}`);
            return value;
        };
        const players = PLAYERS.map(p => {
            const name = CHARACTER_NAMES[String(get(`p${p}Character`))];
            if (name === undefined) throw new Error(`Mario Party P${p} character is not one of the six`);
            const cpu = state.flags[`p${p}Cpu`] ? ' (CPU)' : '';
            return `P${p} ${name}${cpu}: ${get(`p${p}Stars`)} stars, ${get(`p${p}Coins`)} coins`;
        });
        return [`${place}, turn ${get('turn')} of ${get('maxTurns')}, player ${get('currentPlayer')} to go`, ...players];
    },
};

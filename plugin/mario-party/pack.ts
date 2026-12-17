import { n64Theme } from '../n64-theme.js';
import type { GamePack } from '@gameslate/sdk';
import { ALL_MINIGAMES, BOARD_EVENT_NAMES, BOARDS, CHARACTERS } from './data.js';
import { GAME_ID } from './source.js';
import { LIVE_SPACE_TYPES } from './spaces.js';

/*
 * What Mario Party means to GameSlate: on a board, the turn, whose go it is, and each player's
 * character, coins and stars, with the tallies behind the three bonus stars; in a mini-game,
 * which one. Every condition names an id this file declares.
 */

const PLAYERS = [1, 2, 3, 4] as const;
const CHARACTER_NAMES: Readonly<Record<string, string>> = Object.fromEntries(CHARACTERS.map((name, id) => [String(id), name]));
const EVENT_NAMES: Readonly<Record<string, string>> = Object.fromEntries([...BOARD_EVENT_NAMES].map(([overlay, name]) => [String(overlay), name]));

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
    /* the board's grass and sand */
    theme: n64Theme({ base: '#0e1a02', accent: '#f4e879', page: ['#f8ee9a', '#d8c24a'] }),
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
            { id: 'boardEvent', label: 'Now', display: EVENT_NAMES },
            { id: 'islandLives', label: 'Mini-Game Island lives' },
            { id: 'islandCoins', label: 'Mini-Game Island coins' },
            ...PLAYERS.flatMap(p => [
                { id: `p${p}Character`, label: `P${p}`, display: CHARACTER_NAMES },
                { id: `p${p}Coins`, label: `P${p} coins` },
                { id: `p${p}Stars`, label: `P${p} stars` },
                { id: `p${p}MinigameCoins`, label: `P${p} mini-game coins` },
                { id: `p${p}MostCoins`, label: `P${p} most coins held` },
                { id: `p${p}Happening`, label: `P${p} Happening spaces` },
            ]),
        ],
        flagSets: [LIVE_SPACE_TYPES],
        inventoryLayouts: [
            { kind: 'counters', id: 'turn', title: 'Turn', counters: ['turn', 'currentPlayer'] },
            /* only during a call the decomp names, and only on the island: hidden elsewhere */
            { kind: 'counters', id: 'event', title: 'Board event', counters: ['boardEvent'], hideMissing: true },
            { kind: 'counters', id: 'island', title: 'Mini-Game Island', counters: ['islandLives', 'islandCoins'], hideMissing: true },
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
        if (state.locationId === 'menus') {
            const { islandLives: lives, islandCoins: coins } = state.counters ?? {};
            return lives === undefined || coins === undefined ? [] : [`on Mini-Game Island with ${lives} lives and ${coins} coins`];
        }
        const place = placeName(state.locationId);
        if (state.variant === 'minigame') return [`playing the mini-game ${place}`];
        /* on a board and in its calls the source sends every party counter */
        const get = (id: string): number => {
            const value = state.counters?.[id];
            if (value === undefined) throw new Error(`Mario Party state on ${state.locationId} has no counter ${id}`);
            return value;
        };
        /* the source leaves a character past the six, and a turn past the four players, out (source.ts) */
        const players = PLAYERS.map(p => {
            const character = state.counters?.[`p${p}Character`];
            const name = character === undefined ? undefined : CHARACTER_NAMES[String(character)];
            if (character !== undefined && name === undefined) throw new Error(`Mario Party P${p} character is not one of the six`);
            const cpu = state.flags[`p${p}Cpu`] ? ' (CPU)' : '';
            return `P${p}${name === undefined ? '' : ` ${name}`}${cpu}: ${get(`p${p}Stars`)} stars, ${get(`p${p}Coins`)} coins`;
        });
        /* the source sends boardEvent only for a named call */
        const event = state.counters?.['boardEvent'];
        const eventName = event === undefined ? undefined : EVENT_NAMES[String(event)];
        if (event !== undefined && eventName === undefined) throw new Error(`Mario Party board event ${event} has no name`);
        const now = eventName === undefined ? [] : [`now: ${eventName}`];
        const whose = state.counters?.['currentPlayer'];
        return [`${place}, turn ${get('turn')} of ${get('maxTurns')}${whose === undefined ? '' : `, player ${whose} to go`}`, ...now, ...players];
    },
};

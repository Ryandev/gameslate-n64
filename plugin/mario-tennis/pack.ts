import type { GamePack, GameState } from '@gameslate/sdk';
import { GAME_ID } from './source.js';

/*
 * What Mario Tennis means to GameSlate in its first cut: the player's match (source.ts). Every
 * condition names an id this file declares.
 */

/* the character ids the replays showed on court (addresses.ts); the rest go by number */
const CHARACTER_NAMES: Readonly<Record<string, string>> = {
    2: 'Mario',
    9: 'Wario',
    10: 'Luigi',
    12: 'Birdo',
};

export function characterName(id: number): string {
    return CHARACTER_NAMES[String(id)] ?? `character ${id}`;
}

const PLACES: ReadonlyMap<string, string> = new Map([
    ['match', 'A match'],
    ['demo', 'An attract demo'],
    ['menus', 'The title or a menu'],
    ['loading', 'Loading'],
]);

export function placeName(id: string): string {
    const name = PLACES.get(id);
    if (name === undefined) throw new Error(`${id} is not a Mario Tennis place`);
    return name;
}

/* a counter every match state has (source.ts) */
function count(state: GameState, id: string): number {
    const value = state.counters?.[id];
    if (value === undefined) throw new Error(`Mario Tennis's match has no ${id}`);
    return value;
}

/* a side's points as called, or its unread raw index (past forty or a tiebreak, source.ts) */
function sidePoints(state: GameState, side: 'p1' | 'p2'): string {
    const called = state.counters?.[`${side}Points`];
    if (called !== undefined) return String(called);
    return `unread value ${count(state, `${side}PointsUnread`)}`;
}

function points(state: GameState): string {
    const text = `points ${sidePoints(state, 'p1')}-${sidePoints(state, 'p2')}`;
    return text.includes('unread') ? `${text} (past forty or a tiebreak: not read yet)` : text;
}

function describeMatch(state: GameState): string[] {
    const near = characterName(count(state, 'p1Character'));
    const far = characterName(count(state, 'p2Character'));
    return [
        `${near} (near court) v ${far} (far court)`,
        `sets ${count(state, 'p1Sets')}-${count(state, 'p2Sets')}, games ${count(state, 'p1Games')}-${count(state, 'p2Games')}, ${points(state)}`,
        `service aces ${count(state, 'p1Aces')}-${count(state, 'p2Aces')}`,
    ];
}

export const mtPack: GamePack = {
    id: GAME_ID,
    title: 'Mario Tennis',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'p1Points', label: 'Points (near)' },
            { id: 'p2Points', label: 'Points (far)' },
            { id: 'p1Games', label: 'Games (near)' },
            { id: 'p2Games', label: 'Games (far)' },
            { id: 'p1Sets', label: 'Sets (near)' },
            { id: 'p2Sets', label: 'Sets (far)' },
            { id: 'p1Aces', label: 'Aces (near)' },
            { id: 'p2Aces', label: 'Aces (far)' },
            { id: 'p1PointsUnread', label: 'Points, unread value (near)' },
            { id: 'p2PointsUnread', label: 'Points, unread value (far)' },
            { id: 'p1Character', label: 'Near court', display: CHARACTER_NAMES },
            { id: 'p2Character', label: 'Far court', display: CHARACTER_NAMES },
        ],
        flagSets: [],
        inventoryLayouts: [
            {
                kind: 'counters',
                id: 'score',
                title: 'Score',
                /* no hideMissing: unread points, and everything outside a match, show as not tracked */
                counters: ['p1Sets', 'p2Sets', 'p1Games', 'p2Games', 'p1Points', 'p2Points', 'p1Aces', 'p2Aces'],
            },
            { kind: 'counters', id: 'players', title: 'Players', counters: ['p1Character', 'p2Character'] },
        ],
        missions: [],
        collectibles: [],
        reference: [],
        chips: [
            {
                id: 'serve-help',
                label: 'Serving tips?',
                prompt: 'In Mario Tennis I am in a match and have served {counter:p1Aces} aces. How do I serve aces, and how do I return them?',
                when: { at: 'match' },
            },
        ],
        pinRules: [],
    },
    describeState: state => (state.phase === 'in_stage' ? describeMatch(state) : [placeName(state.locationId)]),
};

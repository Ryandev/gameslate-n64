import { n64Theme } from '../n64-theme.js';
import type { GamePack, GameState } from '@gameslate/sdk';
import { CHARACTER_NAMES, characterName } from './characters.js';
import { UNITS_PER_METRE } from './court.js';
import { PLACES } from './places.js';
import { GAME_ID } from './source.js';

/*
 * What Mario Tennis means to GameSlate in its first cut: the player's match (source.ts). Every
 * condition names an id this file declares.
 */

export { characterName };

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

/*
 * which end P1 plays, from P1's place: the players change ends with the games, so the score's sides
 * aren't ends. Nothing during a replay (no place), nor on the net's line (z 0), which is neither end.
 */
function p1End(state: GameState): string[] {
    if (!state.position || state.position.z === 0) return [];
    return [`P1 is at the ${state.position.z > 0 ? 'near' : 'far'} end of the court`];
}

const player = (state: GameState, n: number): string => characterName(count(state, `p${n}Character`));

/* doubles carries P3's and P4's characters and no score (source.ts: the score was only checked in singles) */
function describeDoubles(state: GameState): string[] {
    return [
        `${player(state, 1)} and ${player(state, 3)} (P1 and P3) v ${player(state, 2)} and ${player(state, 4)} (P2 and P4), doubles`,
        "the score isn't read in doubles",
        ...p1End(state),
    ];
}

function describeMatch(state: GameState): string[] {
    if (state.counters?.['p3Character'] !== undefined) return describeDoubles(state);
    return [
        `${player(state, 1)} (P1) v ${player(state, 2)} (P2)`,
        `sets ${count(state, 'p1Sets')}-${count(state, 'p2Sets')}, games ${count(state, 'p1Games')}-${count(state, 'p2Games')}, ${points(state)}`,
        `service aces ${count(state, 'p1Aces')}-${count(state, 'p2Aces')}`,
        ...p1End(state),
    ];
}

export const mtPack: GamePack = {
    /* the court's teal and clay */
    theme: n64Theme({ base: '#0b1a14', accent: '#ffd23f', page: ['#c8b08a', '#a88a4e'] }),
    id: GAME_ID,
    title: 'Mario Tennis',
    world: { unitsPerMeter: UNITS_PER_METRE },
    catalogue: {
        items: [],
        counters: [
            { id: 'p1Points', label: 'Points (P1)' },
            { id: 'p2Points', label: 'Points (P2)' },
            { id: 'p1Games', label: 'Games (P1)' },
            { id: 'p2Games', label: 'Games (P2)' },
            { id: 'p1Sets', label: 'Sets (P1)' },
            { id: 'p2Sets', label: 'Sets (P2)' },
            { id: 'p1Aces', label: 'Aces (P1)' },
            { id: 'p2Aces', label: 'Aces (P2)' },
            { id: 'p1PointsUnread', label: 'Points, unread value (P1)' },
            { id: 'p2PointsUnread', label: 'Points, unread value (P2)' },
            { id: 'p1Character', label: 'P1', display: CHARACTER_NAMES },
            { id: 'p2Character', label: 'P2', display: CHARACTER_NAMES },
            { id: 'p3Character', label: 'P3', display: CHARACTER_NAMES },
            { id: 'p4Character', label: 'P4', display: CHARACTER_NAMES },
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
            {
                kind: 'counters',
                id: 'players',
                title: 'Players',
                /* P3 and P4 only in doubles */
                hideMissing: true,
                counters: ['p1Character', 'p3Character', 'p2Character', 'p4Character'],
            },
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

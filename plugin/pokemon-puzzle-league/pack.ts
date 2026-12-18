import { n64Theme } from '../n64-theme.js';
import { rawKeyName } from '../table-key.js';
import type { GamePack, GameState } from '@gameslate/sdk';
import { MODES, PLACES } from './places.js';
import { DIFFICULTIES, GAME_ID, isMatchPlace } from './source.js';

/*
 * What Pokémon Puzzle League means to GameSlate: the round being played (score, speed level, the
 * clock, the difficulty, Line Clear's stage and 1P VS's opponent), the match against player 2 or
 * the computer (rounds and matches won), its mode and 2D or 3D, and the rules. Every condition
 * names an id this file declares.
 */

export function placeName(id: string): string {
    const name = PLACES[id];
    if (name === undefined) throw new Error(`${id} is not a Puzzle League place`);
    return name;
}

const VIEWS: Readonly<Record<string, string>> = { '2d': '2D', '3d': '3D' };

function viewName(variant: string | undefined): string {
    const name = variant === undefined ? undefined : VIEWS[variant];
    if (name === undefined) throw new Error(`a Puzzle League round is 2D or 3D, not ${variant}`);
    return name;
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

function describeRound(state: GameState): string {
    const c = state.counters ?? {};
    const { score, speedLevel, timeSec } = c;
    if (score === undefined || timeSec === undefined) throw new Error('a Puzzle League round has a score and a clock');
    if (speedLevel === undefined && !isMatchPlace(state.locationId)) throw new Error(`a Puzzle League ${state.locationId} round has a speed level`);
    const difficulty = c.difficulty !== undefined ? `${difficultyName(c.difficulty)}, ` : c.rawDifficulty !== undefined ? `${rawKeyName('difficulty', c.rawDifficulty)}, ` : '';
    const opponent = c.opponent === undefined ? '' : `opponent ${c.opponent}, `;
    const stage = c.stage !== undefined && c.stageStep !== undefined ? `stage ${c.stage}-${c.stageStep}, ` : '';
    const speed = speedLevel === undefined ? '' : `, speed level ${speedLevel}`;
    return `${difficulty}${opponent}${stage}score ${score}${speed}, ${clock(timeSec)} played${state.flags.roundOver ? ', round over' : ''}`;
}

function difficultyName(value: number): string {
    const name = DIFFICULTIES[value];
    if (name === undefined) throw new Error(`Puzzle League difficulty ${value} has no name`);
    return name;
}

/* "label a-b" when both sides are there, '' when neither is: one side alone is a broken read */
function pairText(label: string, mine: number | undefined, theirs: number | undefined): string {
    if (mine === undefined && theirs === undefined) return '';
    if (mine === undefined || theirs === undefined) throw new Error(`a Puzzle League match has both sides' ${label} or neither`);
    return `, ${label} ${mine}-${theirs}`;
}

function describeMatch(state: GameState): string[] {
    if (!isMatchPlace(state.locationId)) return [];
    const { roundsWon, p2RoundsWon, roundsToWin, matchesWon, p2MatchesWon, p2Score, level, p2Level } = state.counters ?? {};
    if (roundsWon === undefined || p2RoundsWon === undefined || roundsToWin === undefined)
        throw new Error('a Puzzle League match has both sides\' rounds and the rounds to win');
    const matches = pairText('matches', matchesWon, p2MatchesWon);
    const rival = p2Score === undefined ? '' : `, player 2's score ${p2Score}`;
    const levels = pairText('levels', level, p2Level);
    return [`rounds won ${roundsWon}-${p2RoundsWon} (first to ${roundsToWin})${matches}${levels}${rival}`];
}

export const pplPack: GamePack = {
    /* the title's purple space and yellow logo, the puzzle board's purple frame (its screens come
     * from RetroArch: BizHawk never plays the boot video) */
    theme: n64Theme({ base: '#14082e', accent: '#ffcb05', page: ['#c4b4ff', '#8a70e8'] }),
    id: GAME_ID,
    title: 'Pokémon Puzzle League',
    world: { unitsPerMeter: 1 },
    /* play is a single screen (the bottle, the panel stack): a map wouldn't help */
    panels: { map: false },
    catalogue: {
        items: [],
        counters: [
            { id: 'score', label: 'Score' },
            /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
            { id: 'speedLevel', label: 'Speed level', max: 99, amount: true },
            { id: 'timeSec', label: 'Time (s)' },
            { id: 'players', label: 'Players', max: 2 },
            { id: 'stage', label: 'Stage' },
            { id: 'stageStep', label: 'Stage step' },
            { id: 'difficulty', label: 'Difficulty', display: DIFFICULTIES },
            /* a difficulty past the mode's names (a hacked round's), as its number */
            { id: 'rawDifficulty', label: 'Difficulty' },
            /* where the player stands now, not progress toward a whole: there is nothing to list (design rule 12) */
            { id: 'opponent', label: 'Opponent', max: 16, amount: true },
            { id: 'roundsWon', label: 'Rounds won' },
            { id: 'p2RoundsWon', label: "Opponent's rounds won" },
            { id: 'roundsToWin', label: 'Rounds to win' },
            /* a quantity held (health, ammo, money, a level), not progress toward a whole (design rule 12) */
            { id: 'matchesWon', label: 'Matches won', max: 99, amount: true },
            { id: 'p2MatchesWon', label: "Player 2's matches won", max: 99, amount: true },
            { id: 'p2Score', label: "Player 2's score" },
            { id: 'level', label: 'Level' },
            { id: 'p2Level', label: "Player 2's level" },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'round', title: 'Round', counters: ['difficulty', 'rawDifficulty', 'opponent', 'score', 'speedLevel', 'timeSec', 'stage', 'stageStep'], hideMissing: true },
            {
                kind: 'counters',
                id: 'match',
                title: 'Match',
                counters: ['roundsWon', 'p2RoundsWon', 'roundsToWin', 'matchesWon', 'p2MatchesWon', 'level', 'p2Level', 'p2Score'],
                hideMissing: true,
            },
        ],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'rules',
                title: 'Rules',
                defaultOpen: true,
                entries: [
                    {
                        id: 'basics',
                        title: 'Clearing panels',
                        notes: [
                            'Swap two side-by-side panels to line up three or more of one kind, across or down.',
                            'Panels rise from below; the round ends when the stack reaches the top.',
                            'A combo clears four or more at once, and a chain clears again as panels fall: both earn bonus points and stop the stack for a moment.',
                        ],
                    },
                    { id: 'modes', title: 'Modes', notes: MODES.map(m => m.name) },
                ],
            },
        ],
        chips: [
            {
                id: 'tips',
                label: 'Tips for this speed',
                prompt: 'Give me Pokémon Puzzle League tips for building chains at speed level {counter:speedLevel}.',
                when: { counter: 'speedLevel', gte: 1 },
            },
        ],
        pinRules: [],
        variants: Object.entries(VIEWS).map(([id, label]) => ({ id, label })),
    },
    describeState: state => {
        if (state.locationId === 'menus') return [placeName(state.locationId)];
        return [`${placeName(state.locationId)}, ${viewName(state.variant)}`, describeRound(state), ...describeMatch(state)];
    },
};

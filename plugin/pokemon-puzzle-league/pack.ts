import type { GamePack, GameState } from '@gameslate/sdk';
import { MODES, PLACES } from './places.js';
import { GAME_ID } from './source.js';

/*
 * What Pokémon Puzzle League means to GameSlate: the round being played (score, speed level, the
 * clock, and Line Clear's stage), its mode and 2D or 3D, and the rules. Every condition names an
 * id this file declares.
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
    if (score === undefined || speedLevel === undefined || timeSec === undefined) throw new Error('a Puzzle League round has a score, speed level and clock');
    const stage = c.stage !== undefined && c.stageStep !== undefined ? `stage ${c.stage}-${c.stageStep}, ` : '';
    return `${stage}score ${score}, speed level ${speedLevel}, ${clock(timeSec)} played${state.flags.roundOver ? ', round over' : ''}`;
}

export const pplPack: GamePack = {
    id: GAME_ID,
    title: 'Pokémon Puzzle League',
    world: { unitsPerMeter: 1 },
    /* play is a single screen (the bottle, the panel stack): a map wouldn't help */
    panels: { map: false },
    catalogue: {
        items: [],
        counters: [
            { id: 'score', label: 'Score' },
            { id: 'speedLevel', label: 'Speed level', max: 99 },
            { id: 'timeSec', label: 'Time (s)' },
            { id: 'players', label: 'Players', max: 4 },
            { id: 'stage', label: 'Stage' },
            { id: 'stageStep', label: 'Stage step' },
        ],
        flagSets: [],
        inventoryLayouts: [
            { kind: 'counters', id: 'round', title: 'Round', counters: ['score', 'speedLevel', 'timeSec', 'stage', 'stageStep'] },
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
        return [`${placeName(state.locationId)}, ${viewName(state.variant)}`, describeRound(state)];
    },
};

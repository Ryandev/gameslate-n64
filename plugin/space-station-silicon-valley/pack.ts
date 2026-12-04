import type { GamePack, GameState } from '@gameslate/sdk';
import { LEVELS, levelId } from './levels.js';
import { GAME_ID } from './source.js';

/*
 * What Space Station Silicon Valley means to GameSlate in its first cut: the level, the score and
 * how many levels are open (source.ts). Every condition names an id this file declares.
 */

const PLACES: ReadonlyMap<string, string> = new Map([
    ['intro', 'The intro'],
    ['bank-select', 'Bank select'],
    ...[...LEVELS].map(([level, name]): [string, string] => [levelId(level), name]),
]);

export function placeName(id: string): string {
    const name = PLACES.get(id);
    if (name === undefined) throw new Error(`${id} is not a Space Station Silicon Valley place`);
    return name;
}

function describeLevel(state: GameState): string[] {
    const { score, levelsOpen } = state.counters ?? {};
    if (score === undefined || levelsOpen === undefined)
        throw new Error('a Space Station Silicon Valley level has its score and open levels');
    return [placeName(state.locationId), `score ${score}`, `${levelsOpen} levels open`];
}

export const ssvPack: GamePack = {
    id: GAME_ID,
    title: 'Space Station Silicon Valley',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'score', label: 'Score' },
            { id: 'levelsOpen', label: 'Levels open', max: LEVELS.size },
        ],
        flagSets: [],
        inventoryLayouts: [{ kind: 'counters', id: 'progress', title: 'Progress', counters: ['score', 'levelsOpen'] }],
        missions: [],
        collectibles: [],
        reference: [
            {
                id: 'levels',
                title: 'Levels',
                entries: [{ id: 'names', title: 'Levels in order', notes: [...LEVELS.values()] }],
            },
        ],
        chips: [
            {
                id: 'level-help',
                label: 'Stuck here?',
                prompt: 'In Space Station Silicon Valley I am on {location}. What are its objectives, and which animal do I need?',
                /* any level: the score is read only in one */
                when: { counter: 'score', gte: 0 },
            },
        ],
        pinRules: [],
    },
    describeState: state => (state.phase === 'in_stage' ? describeLevel(state) : [placeName(state.locationId)]),
};

import type { GamePack, GameState } from '@gameslate/sdk';
import { cellsSet, OPEN_SET, PROGRESS_SET, tasksSet } from './flag-sets.js';
import { LEVELS, PLACES } from './levels.js';
import { CELL_LEVELS, CELLS_PER_LEVEL, MISSIONS } from './missions.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { GAME_ID } from './source.js';

/*
 * What Space Station Silicon Valley means to GameSlate: the level, the score, how many levels are
 * open and the power cells still out in the level (source.ts, flag-sets.ts). Every condition names an id this file declares.
 */

export function placeName(id: string): string {
    const name = PLACES.get(id);
    if (name === undefined) throw new Error(`${id} is not a Space Station Silicon Valley place`);
    return name;
}

function describeLevel(state: GameState): string[] {
    const { score, levelsOpen, levelsDone, cellsSaved, powerCells } = state.counters ?? {};
    if (score === undefined || levelsOpen === undefined || levelsDone === undefined || cellsSaved === undefined)
        throw new Error('a Space Station Silicon Valley level has its score, open and completed levels and saved cells');
    return [
        placeName(state.locationId),
        `score ${score}`,
        `${levelsOpen} levels open`,
        `${levelsDone} of ${LEVELS.size} levels completed`,
        `${cellsSaved} of ${CELLS_SAVED_MAX} power cells kept in the save`,
        ...(powerCells === undefined ? [] : [`${powerCells} of ${CELLS_PER_LEVEL} power cells taken on this visit`]),
    ];
}

const CELLS_SAVED_MAX = CELL_LEVELS.length * CELLS_PER_LEVEL;

export const ssvPack: GamePack = {
    id: GAME_ID,
    title: 'Space Station Silicon Valley',
    world: { unitsPerMeter: 1 },
    catalogue: {
        items: [],
        counters: [
            { id: 'score', label: 'Score' },
            { id: 'levelsOpen', label: 'Levels open', max: LEVELS.size },
            { id: 'levelsDone', label: 'Levels completed', max: LEVELS.size },
            { id: 'cellsSaved', label: 'Power cells kept', max: CELLS_SAVED_MAX },
            { id: 'powerCells', label: 'Power cells this visit', max: CELLS_PER_LEVEL },
        ],
        flagSets: [OPEN_SET, PROGRESS_SET, ...[...LEVELS.keys()].flatMap(level => [cellsSet(level), tasksSet(level)])],
        inventoryLayouts: [
            {
                kind: 'counters',
                id: 'progress',
                title: 'Progress',
                counters: ['powerCells', 'score', 'levelsOpen', 'levelsDone', 'cellsSaved'],
                hideMissing: true,
            },
        ],
        missions: MISSIONS,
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
        pinCategories: [
            { id: PIN_CATEGORIES.powerCells, label: 'Power cells', shownByDefault: true, icon: 'item' },
            { id: PIN_CATEGORIES.teleporters, label: 'Teleporters', shownByDefault: true, icon: 'door' },
        ],
    },
    describeState: state => (state.phase === 'in_stage' ? describeLevel(state) : [placeName(state.locationId)]),
};

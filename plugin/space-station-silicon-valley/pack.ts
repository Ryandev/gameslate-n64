import { n64Theme } from '../n64-theme.js';
import type { GamePack, GameState } from '@gameslate/sdk';
import { CELLS_CHECKLIST, SSV_CHECKLISTS } from './checklists.js';
import { cellsSet, OPEN_SET, PROGRESS_SET, tasksSet } from './flag-sets.js';
import { LEVELS, PLACES } from './levels.js';
import { CELL_LEVELS, CELLS_PER_LEVEL, MISSIONS } from './missions.js';
import { SSV_MANUAL } from './manual.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { ENERGY_MAX, GAME_ID, SUIT_PIECES } from './source.js';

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
    const { score, levelsOpen, levelsDone, cellsSaved, powerCells, energy } = state.counters ?? {};
    if (score === undefined || levelsOpen === undefined || levelsDone === undefined || cellsSaved === undefined)
        throw new Error('a Space Station Silicon Valley level has its score, open and completed levels and saved cells');
    return [
        placeName(state.locationId),
        `score ${score}`,
        `${levelsOpen} levels open`,
        `${levelsDone} of ${LEVELS.size} levels completed`,
        `${cellsSaved} of ${CELLS_SAVED_MAX} power cells kept in the save`,
        ...(powerCells === undefined ? [] : [`${powerCells} of ${CELLS_PER_LEVEL} power cells taken on this visit`]),
        ...(energy === undefined ? [] : [`energy ${Math.round((energy / ENERGY_MAX) * 100)}%`]),
    ];
}

const CELLS_SAVED_MAX = CELL_LEVELS.length * CELLS_PER_LEVEL;
const CRITICAL_ENERGY = 0x14;

export const ssvPack: GamePack = {
    /* the intro's white rooms and the title's gold */
    theme: n64Theme({ base: '#120804', accent: '#cc9306', page: ['#d6d9de', '#8a9099'] }),
    id: GAME_ID,
    title: 'Space Station Silicon Valley',
    world: { unitsPerMeter: 1 },
    catalogue: {
        /* no source: which region gives which piece is told once all four are back (SSVREF-05) */
        items: SUIT_PIECES.map(({ id, label }) => ({ id, label, category: 'suit' })),
        counters: [
            { id: 'score', label: 'Score' },
            { id: 'levelsOpen', label: 'Levels open', max: LEVELS.size },
            { id: 'levelsDone', label: 'Levels completed', max: LEVELS.size },
            { id: 'cellsSaved', label: 'Power cells kept', max: CELLS_SAVED_MAX, opens: { checklist: CELLS_CHECKLIST } },
            /* an amount: the cells still out are the Map's pins (design rule 12) */
            { id: 'powerCells', label: 'Power cells this visit', max: CELLS_PER_LEVEL, amount: true },
            { id: 'energy', label: 'Energy', max: ENERGY_MAX, role: 'health', format: 'percent' },
        ],
        flagSets: [OPEN_SET, PROGRESS_SET, ...[...LEVELS.keys()].flatMap(level => [cellsSet(level), tasksSet(level)])],
        inventoryLayouts: [
            {
                kind: 'counters',
                id: 'progress',
                title: 'Progress',
                counters: ['energy', 'powerCells', 'score', 'levelsOpen', 'levelsDone', 'cellsSaved'],
                hideMissing: true,
            },
            { kind: 'slotGrid', id: 'suit', title: "Evo's suit", columns: 4, slots: SUIT_PIECES.map(p => p.id) },
        ],
        missions: MISSIONS,
        collectibles: SSV_CHECKLISTS,
        reference: [
            {
                id: 'levels',
                title: 'Levels',
                entries: [{ id: 'names', title: 'Levels in order', notes: [...LEVELS.values()] }],
            },
            ...SSV_MANUAL,
        ],
        chips: [
            {
                id: 'level-help',
                label: 'Stuck here?',
                prompt: 'In Space Station Silicon Valley I am on {location}. What are its objectives, and which animal do I need?',
                /* any level: the score is read only in one */
                when: { counter: 'score', gte: 0 },
            },
            {
                id: 'low-energy',
                label: 'Energy critical',
                prompt: "In Space Station Silicon Valley my animal's energy is down to {counter:energy} on {location}. Where can I get energy back here, or which animal should I take over instead?",
                /* the game's own line: criticalHealthThreshold, 0x14 for every species (func_802C7C80) */
                when: { counter: 'energy', gte: 1, lte: CRITICAL_ENERGY },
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

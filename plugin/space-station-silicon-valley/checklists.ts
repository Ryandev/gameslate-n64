import type { CollectibleEntry, CollectibleSet, Condition } from '@gameslate/sdk';
import { CONSTANTS as C } from './decomp.js';
import { progressBit } from './flag-sets.js';
import { LEVELS, levelId } from './levels.js';
import { REGION_LEVELS } from './manual.js';
import type { SsvRegion } from './manual-text.js';
import { allCellsKept, BONUS_LEVELS, CELL_LEVELS, CELLS_PER_LEVEL, levelOpen, PROGRESS_COMPLETED, TASKS_PER_LEVEL } from './missions.js';

/*
 * The checklists Items' Levels open, Levels completed and Power cells kept open (design rule 12),
 * a row a level under its region, read from the bytes the counts are made of. Power cells kept
 * counts cells, so its rows are the levels that keep them, ticked at all 15.
 * What opens a level is the game's determine_available_levels (ui_main_menu.c). No row waits: Ref's
 * Levels in order already names them all. None says which region gives a suit piece (SSVREF-05).
 */

export const CELLS_CHECKLIST = 'power-cells-kept';

const REGIONS: ReadonlyArray<{ id: SsvRegion; name: string }> = [
    { id: 'euro', name: 'Euro Eden' },
    { id: 'arctic', name: 'Arctic Kingdom' },
    { id: 'jungle', name: 'Jungle Safari' },
    { id: 'desert', name: 'Desert Adventure' },
];
/** levels of a region completed that open the next region */
const LEVELS_TO_OPEN_REGION = 3;

const nameOf = (level: number): string => {
    const name = LEVELS.get(level);
    if (!name) throw new Error(`Space Station Silicon Valley has no level ${level}`);
    return name;
};

function howItOpens(level: number): string {
    if (level === C.BIG_CELEBRATION_PARADE) return "Opens once all four pieces of Evo's suit are back.";
    if (level === 1) return 'Open from the start.';
    const before = nameOf(level - 1);
    const region = REGIONS.findIndex(r => REGION_LEVELS[r.id][0] === level);
    const last = REGIONS[region - 1];
    return last ? `Opens once any ${LEVELS_TO_OPEN_REGION} levels of ${last.name}, or ${before}, are completed.` : `Opens once ${before} is completed.`;
}

function howToComplete(level: number): string {
    if (level === C.BIG_CELEBRATION_PARADE) return 'The last level.';
    if (BONUS_LEVELS.has(level)) return 'A bonus level.';
    const tasks = TASKS_PER_LEVEL.get(level);
    if (!tasks) throw new Error(`level ${level} has no objectives`);
    return `Meet its ${tasks === 1 ? 'objective' : `${tasks} objectives`}, then leave by the exit teleporter.`;
}

const levelRow = (prefix: string, level: number, where: string, collectedBy: Condition): CollectibleEntry => ({
    id: `${prefix}-${levelId(level)}`,
    name: nameOf(level),
    /* no locationId: rows are headed by region, not by level */
    locationName: REGIONS.find(r => REGION_LEVELS[r.id].includes(level))?.name ?? 'After the four regions',
    where,
    collectedBy,
});

const ALL_LEVELS = [...LEVELS.keys()];

export const SSV_CHECKLISTS: CollectibleSet[] = [
    { id: 'levels-open', title: 'Levels open', noun: 'level', counter: 'levelsOpen', entries: ALL_LEVELS.map(l => levelRow('open', l, howItOpens(l), levelOpen(l))) },
    {
        id: 'levels-completed',
        title: 'Levels completed',
        noun: 'level',
        counter: 'levelsDone',
        entries: ALL_LEVELS.map(l => levelRow('completed', l, howToComplete(l), progressBit(l, PROGRESS_COMPLETED))),
    },
    {
        id: CELLS_CHECKLIST,
        title: `Levels with all ${CELLS_PER_LEVEL} power cells kept`,
        noun: 'level',
        entries: CELL_LEVELS.map(l => levelRow('cells', l, `Take all ${CELLS_PER_LEVEL} in one visit: the save keeps your best visit.`, allCellsKept(l))),
    },
];

import type { CatalogueMission, Condition } from '@gameslate/sdk';
import { CONSTANTS as C } from './decomp.js';
import { OPEN_SET, progressBit, taskDone } from './flag-sets.js';
import { LEVELS, levelId } from './levels.js';

/*
 * One mission per level: done once the save marks it completed, shown once it's open, with the
 * mission brief's tasks as steps ("Objective 1"…: the brief's words are the game's and stay in
 * it), the souvenir and all 15 power cells.
 *
 * - Tasks: gTasksCompleted bit i is the brief's task i (the script's ST_SET_TASKS_COMPLETED sets
 *   it; init_level clears the word). The brief's tasks are the level's text messages that open
 *   with two 307 glyphs, counted in the US ROM's English text (map.test.ts recounts them from
 *   SSSV_ROM). Every value the replay's snapshots read stayed inside its level's count.
 * - Progress (gPlayerEeprom.level, level n at byte n - 1): bit 0x02 is set as Evo leaves by the
 *   exit teleporter, 0x01 is the souvenir, the high nibble the most cells taken in one visit. On
 *   the bonus levels the high nibble holds a time and there is no souvenir, so they have neither step.
 */

/** Tasks in each level's mission brief, by level byte (the US ROM's English text). */
export const TASKS_PER_LEVEL: ReadonlyMap<number, number> = new Map([
    [1, 2], [2, 2], [3, 3], [4, 3], [5, 3], [6, 2], [7, 2], [8, 3], [9, 2], [10, 0],
    [11, 3], [12, 1], [13, 2], [14, 2], [15, 2], [16, 2], [17, 0], [18, 2], [19, 2], [20, 3],
    [21, 3], [22, 3], [23, 0], [24, 2], [25, 3], [26, 2], [27, 2], [28, 3], [29, 2], [30, 0],
    [31, 0],
]);

export const BONUS_LEVELS: ReadonlySet<number> = new Set([C.GIVE_A_DOG_A_BONUS, C.WALRACE_64, C.EVOS_ESCAPE, C.PUNCHUP_PYRAMID]);
/** Levels whose cells count toward the suits (get_player_progress skips the bonus levels and the parade). */
export const CELL_LEVELS: readonly number[] = [...LEVELS.keys()].filter(l => !BONUS_LEVELS.has(l) && l !== C.BIG_CELEBRATION_PARADE);
export const CELLS_PER_LEVEL = 15;

export const PROGRESS_COMPLETED = 0x02;
export const PROGRESS_SOUVENIR = 0x01;
const CELL_NIBBLE_BITS = [0x10, 0x20, 0x40, 0x80];
const OPEN_BYTE_ON = 1;

export const levelOpen = (level: number): Condition => ({ bit: { set: OPEN_SET, index: level - 1, mask: OPEN_BYTE_ON } });

/** The save's best visit to a cell level took all 15: the Progress byte's high nibble is full. */
export const allCellsKept = (level: number): Condition => ({ all: CELL_NIBBLE_BITS.map(mask => progressBit(level, mask)) });

function levelMission(level: number, name: string): CatalogueMission {
    const tasks = TASKS_PER_LEVEL.get(level);
    if (tasks === undefined) throw new Error(`level ${level} has no task count`);
    const id = levelId(level);
    const cells = CELL_LEVELS.includes(level);
    return {
        id,
        title: name,
        group: BONUS_LEVELS.has(level) ? 'side' : 'main',
        location: id,
        done: progressBit(level, PROGRESS_COMPLETED),
        availableWhen: levelOpen(level),
        steps: [
            ...Array.from({ length: tasks }, (_, task) => ({ id: `${id}.objective-${task + 1}`, label: `Objective ${task + 1}`, done: taskDone(level, task) })),
            ...(cells
                ? [
                      { id: `${id}.souvenir`, label: 'Souvenir', done: progressBit(level, PROGRESS_SOUVENIR) },
                      { id: `${id}.cells`, label: `All ${CELLS_PER_LEVEL} power cells`, done: allCellsKept(level) },
                  ]
                : []),
        ],
    };
}

export const MISSIONS: CatalogueMission[] = [...LEVELS].map(([level, name]) => levelMission(level, name));

/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import type { Condition } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { taskDone } from './chapters.js';

/*
 * Which tasks bring out each cash record, by level and the record's index in the level's spawn
 * table (bank 0x0E). Every US cash record is `removed`: collision_trySpawnRecord leaves it out as
 * the level loads, and a task's script brings it out with `start` (script_spawnActor, by the
 * record's unique_id). A task runs its START, INIT and RUN entries only while its done bit is
 * clear (script_getTask, script_runTasks, taskset.c), and none of these tasks brings cash out in
 * its DONE entry, so once every task listed for a record is done the game never brings it out
 * again. A done bit says the wad was picked up only where the task pays the cash itself
 * (ACTOR_CMD_ADD_SCORE, or the end arena's SET_SCORE) and sets its own bit (TASK_CMD_SET_DONE) in
 * its running entries: a record any of whose tasks doesn't is left out (the barn's 0x40-0x42 and
 * the lava race's 0x82/0x83 pay nothing, so their done bits don't prove the pickup). The bits are
 * the save's (gTaskDoneBits), so a wad stays taken.
 *
 * Only ids: the levels (enum LevelId), record indexes and task ids (enum TaskId) are facts like an
 * offset, read from the player's ROM by the ROM-gated test (cash.test.ts) through the tasks each
 * level loads (its settings' gLevelTaskIds, bank 0x15) and their scripts (bank 0x14,
 * task-scripts.ts), which checks this copy. The cash records no task script of their level brings
 * out (a cutscene or a character's animation does, timedevent.c's event_respawnObject and the
 * cutscene tracks) aren't here either: they have no taken state.
 */
export const CASH_TASKS: ReadonlyMap<number, ReadonlyMap<number, readonly number[]>> = new Map([
    [C.LEVEL_W1_BRONTO_CAVERN, new Map([[32, [0x5f]]])],
    [
        C.LEVEL_THE_WINDMILL,
        new Map([
            [17, [0x12]],
            [33, [0x1e]],
        ]),
    ],
    [
        C.LEVEL_W1_DOG_FISH,
        new Map([
            [17, [0x4a]],
            [18, [0x4a]],
            [19, [0x4a]],
        ]),
    ],
    [C.LEVEL_W1_COG_LAND, new Map([[10, [0x56]]])],
    [
        C.LEVEL_W1_BARN_OUTSIDE,
        new Map([
            [27, [0x39]],
            [32, [0x34]],
            [35, [0x3a]],
        ]),
    ],
    [C.LEVEL_W1_INSIDE_SAFE, new Map([[2, [0x4f]]])],
    [C.LEVEL_W1_VOLCANO_INSIDE, new Map([[4, [0x7f]]])],
    [C.LEVEL_W1_TRAINING, new Map([[5, [0x09]]])],
    [C.LEVEL_W1_POO_CABIN, new Map([[1, [0x79]]])],
    [C.LEVEL_W1_ROCK_SOLID, new Map([[14, [0x6e]]])],
    [C.LEVEL_W1_POO_BOSS, new Map([[9, [0x7d]]])],
    [C.LEVEL_W1_U_BEND, new Map([[13, [0x74]]])],
    [
        C.LEVEL_W1_WINDMILL_EXPLODED,
        new Map([
            [3, [0x12]],
            [4, [0x1e]],
        ]),
    ],
    [C.LEVEL_W5_END_ARENA, new Map(Array.from({ length: 15 }, (_, i): [number, number[]] => [5 + i, [0xb4]]))],
]);

/**
 * When the wads at one spot are taken: every task bringing any of them out is done. Null when one
 * of them has no task in the table, so the spot has no taken state.
 */
export function cashTakenBy(level: number, recordIndexes: readonly number[], table: ReadonlyMap<number, ReadonlyMap<number, readonly number[]>> = CASH_TASKS): Condition | null {
    const byRecord = table.get(level);
    const tasks = new Set<number>();
    for (const index of recordIndexes) {
        const by = byRecord?.get(index);
        if (!by) return null;
        for (const t of by) tasks.add(t);
    }
    const conditions = [...tasks].sort((a, b) => a - b).map(taskDone);
    const [only] = conditions;
    if (!only) throw new Error(`level ${level}: a cash spot with no records`);
    return conditions.length === 1 ? only : { all: conditions };
}

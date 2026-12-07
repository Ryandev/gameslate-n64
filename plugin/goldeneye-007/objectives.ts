import type { Condition, GameState, ObjectiveMeta } from '@gameslate/sdk';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { DIFFICULTIES } from './data.js';

/*
 * GoldenEye 007's stage objectives, shared by the reader (source.ts), which streams their state,
 * and the extractor (setup.ts, assets.ts), which lists them on the stage's location (the Missions
 * panel's objectives) and gives their pins a done state.
 *
 * add_ptr_to_objective (objective.c) files each objective under its objective_entry.menu, so
 * objectiveStatuses[menu] is its status and the setup file's OBJECTIVE_START record names the
 * same menu: one number joins the panel's row, the pin and the game's slot. The watch letters
 * only the objectives listed at the difficulty (display_objective_status_text_on_status_change),
 * which the reader streams in menu order.
 *
 * A target pin (setup.ts) whose objective has no other pin takes the objective's own condition,
 * `objectiveDone`, the very object the reader's flag answers. One of several takes its own
 * criterion's record where the game keeps one (get_status_of_objective checks each criterion):
 * - DESTROY_OBJECT: the tagged object, done once objFindByTagId finds none, or one with no prop or
 *   not healthy (objIsHealthy: objGetDestroyedLevel is 0, so PROPSTATE_DESTROYED is clear or
 *   (int)maxdamage >> 2 is -1);
 * - PHOTOGRAPH and ENTER_ROOM: the criterion's flag (objectiveTakePictureHandler and
 *   objectivestatusCheckRoomEntered set it at +8);
 * - DEPOSIT_OBJECT_IN_ROOM: its flag at +0xC (objectivestatusCheckDeposit).
 * COLLECT_OBJECT asks Bond's inventory (bondinvHasPropInInv) and COMPLETE_CONDITION a stage flag
 * the AI sets, neither per target, so those pins take the objective's state.
 */

/*
 * Where the records keep what's read. TagObjectRecord `inherits PropDefHeaderRecord`, which the
 * probe's clang drops, so its fields are the probe's plus the header (objFindByTagId's compiled
 * code: lhu 0x4 for ID, lw 0xc for TaggedObject). The criteria structs spell their first word out
 * (unk00), so the probe's offsets are theirs (lw/sw 0x8 in objectiveTakePictureHandler and
 * objectivestatusCheckRoomEntered, 0xc in objectivestatusCheckDeposit).
 */
export const TAG = {
    id: SIZES.PropDefHeaderRecord + O['TagObjectRecord.ID'],
    taggedObject: SIZES.PropDefHeaderRecord + O['TagObjectRecord.TaggedObject'],
} as const;
/* MissionObjectiveRecord.ObjRefID: the tag a DESTROY/COLLECT criterion names (lw 0x4) */
export const CRITERION_TAG = 0x04;
/** Where each criterion with a flag keeps it. */
export const CRITERION_FLAG: Readonly<Record<number, number>> = {
    [C.PROPDEF_OBJECTIVE_PHOTOGRAPH]: O['struct criteria_picture.flag'],
    [C.PROPDEF_OBJECTIVE_ENTER_ROOM]: O['struct criteria_roomentered.status'],
    [C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM]: O['struct criteria_deposit.flag'],
};
/* RUNTIMEBITFLAG_TAGGED: bondconstants.h's BITFLAG list expands only under IDO, so the probe can't
 * fold it; objFindByTagId's andi 0x10 on runtime_bitflags (lw 0x64) */
export const RUNTIMEBITFLAG_TAGGED = 0x10;

/** The objective's id: its row in the Missions panel and its key in state.objectives. */
export const objectiveId = (level: number, menu: number) => `objective_${level}_${menu}`;

/** The objective's row in the Missions panel: listed at its difficulty and above, under the
 * watch's own line for it (the game's text, read on the player's PC). */
export function objectiveMeta(level: number, objective: { menu: number; minDifficulty: number }, text: string): ObjectiveMeta {
    /* the watch wraps a long line with a newline and an indent */
    const label = text.trim().replace(/\s+/g, ' ');
    if (!label) throw new Error(`objective ${objective.menu} of stage ${level} has no text`);
    return {
        id: objectiveId(level, objective.menu),
        label: label.charAt(0).toUpperCase() + label.slice(1),
        difficulties: DIFFICULTIES.filter(d => d.value >= objective.minDifficulty).map(d => d.id),
    };
}

/** The stage's objectives as the Missions panel lists them, in the setup file's order, each under
 * the watch's line for its text id (`text`, lang.ts on the player's ROM). */
export function stageObjectives(
    level: number,
    objectives: readonly { menu: number; minDifficulty: number; text: number }[],
    text: (id: number) => string,
): ObjectiveMeta[] {
    return objectives.map(o => objectiveMeta(level, o, text(o.text)));
}

const objectiveCompleteFlag = (level: number, menu: number) => `${objectiveId(level, menu)}_complete`;

/* one object per objective, so a pin's collectedBy is the condition itself, not a copy */
const DONE = new Map<string, Condition>();

/** The objective is complete: the condition its pins take. */
export function objectiveDone(level: number, menu: number): Condition {
    const flag = objectiveCompleteFlag(level, menu);
    let done = DONE.get(flag);
    if (!done) {
        done = { flag };
        DONE.set(flag, done);
    }
    return done;
}

/** The criteria that hold an objective open until met (get_status_of_objective). Not
 * FAIL_CONDITION, which can only fail it, nor the NULL placeholder. */
export const CRITERIA_TO_COMPLETE: ReadonlySet<number> = new Set([
    C.PROPDEF_OBJECTIVE_DESTROY_OBJECT,
    C.PROPDEF_OBJECTIVE_COMPLETE_CONDITION,
    C.PROPDEF_OBJECTIVE_COLLECT_OBJECT,
    C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT,
    C.PROPDEF_OBJECTIVE_PHOTOGRAPH,
    C.PROPDEF_OBJECTIVE_ENTER_ROOM,
    C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM,
    C.PROPDEF_OBJECTIVE_COPY_ITEM,
]);

/** The criteria whose own record says whether their target is done. */
export const CRITERIA_WITH_RECORD: ReadonlySet<number> = new Set([
    C.PROPDEF_OBJECTIVE_DESTROY_OBJECT,
    C.PROPDEF_OBJECTIVE_PHOTOGRAPH,
    C.PROPDEF_OBJECTIVE_ENTER_ROOM,
    C.PROPDEF_OBJECTIVE_DEPOSIT_OBJECT_IN_ROOM,
]);

const criterionFlag = (level: number, index: number) => `target_${level}_${index}`;

/** The criterion (by propdef index) is met: a destroyed target, a photo taken, a room reached. */
export const criterionDone = (level: number, index: number): Condition => ({ flag: criterionFlag(level, index) });

/** One objective as the game holds it: OBJECTIVESTATUS objectiveStatuses[menu] and
 * objective_entry.difficulty, the lowest difficulty that lists it. */
export interface GeObjective {
    status: number;
    difficulty: number;
}

const OBJECTIVE_STATUSES: Readonly<Record<number, GameState['objectives'][string]>> = {
    [C.OBJECTIVESTATUS_INCOMPLETE]: 'incomplete',
    [C.OBJECTIVESTATUS_COMPLETE]: 'complete',
    [C.OBJECTIVESTATUS_FAILED]: 'failed',
};

/** The objectives listed at this difficulty (`objectives` by menu), each under its id with its
 * complete flag beside it, both from the one status. One the game counts but that can't be
 * reported, a status outside the enum or a slot the setup names no objective for (undefined),
 * is left out of both and counted `untracked`. */
export function objectiveReport(
    level: number,
    difficulty: number,
    objectives: readonly (GeObjective | undefined)[],
): { objectives: GameState['objectives']; flags: Record<string, boolean>; untracked: number } {
    const out: GameState['objectives'] = {};
    const flags: Record<string, boolean> = {};
    let untracked = 0;
    objectives.forEach((o, menu) => {
        /* get_difficulty_for_objective reads 0 for an empty slot: every difficulty lists it */
        if ((o?.difficulty ?? 0) > difficulty) return;
        const status = o && OBJECTIVE_STATUSES[o.status];
        if (!status) {
            untracked++;
            return;
        }
        out[objectiveId(level, menu)] = status;
        flags[objectiveCompleteFlag(level, menu)] = status === 'complete';
    });
    return { objectives: out, flags, untracked };
}

/** The counter that says how many objectives the game counts but the report leaves out. */
export const UNTRACKED_COUNTER = 'objectivesUntracked';

/** A criterion's record as read: `flag` for one that keeps its own (photo, room, deposit), the
 * tagged object for DESTROY_OBJECT (undefined when objFindByTagId finds none). */
export type CriterionRead =
    | { index: number; kind: 'flag'; flag: number }
    | {
          index: number;
          kind: 'destroy';
          target?: { prop: number; state: number; maxdamage: number };
      };

/** Whether objIsHealthy would call the object healthy. */
const healthy = (t: { state: number; maxdamage: number }) =>
    (t.state & C.PROPSTATE_DESTROYED) === 0 || Math.trunc(t.maxdamage) >> 2 === -1;

/** Whether get_status_of_objective would count the criterion complete. */
export function criterionMet(c: CriterionRead): boolean {
    if (c.kind === 'flag') return c.flag !== 0;
    return !c.target || c.target.prop === 0 || !healthy(c.target);
}

/** The stage's criterion flags, one per criterion with a record. */
export function criterionFlags(level: number, criteria: readonly CriterionRead[]): Record<string, boolean> {
    const out: Record<string, boolean> = {};
    for (const c of criteria) out[criterionFlag(level, c.index)] = criterionMet(c);
    return out;
}

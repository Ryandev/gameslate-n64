import type { CollectibleEntry, CollectibleSet, Condition } from '@gameslate/sdk';
import { STAGE_STATE, stageCleared, stageIndex, STAGES, STAGES_CLEARED, STAGE_STATES, stageId, type StageId } from './stages.js';

/*
 * The checklists Items' Stages cleared and Clear points open (design rule 12): a row a stage,
 * read from its byte in the game's stage table. Clear points' rows are its stages, not its points:
 * a stage ticks at its full 5. No row waits: Missions and Ref already list every stage by number.
 */

export const CLEAR_POINTS_CHECKLIST = 'stages-top-rated';

const stateIs = (s: StageId, eq: number): Condition => ({ byte: { set: STAGE_STATES, index: stageIndex(s), eq } });

function stageRow(prefix: string, s: StageId, where: string, collectedBy: Condition): CollectibleEntry {
    return {
        id: `${prefix}-${stageId(s)}`,
        name: `Stage ${s.stage}`,
        /* no locationId: rows are headed by planet and area, not by the map each stage plays on */
        locationName: `Planet ${s.planet}, area ${s.area}`,
        where,
        collectedBy,
    };
}

export const STAGE_CHECKLISTS: CollectibleSet[] = [
    {
        id: 'stages',
        title: 'Stages',
        noun: 'stage',
        counter: STAGES_CLEARED,
        entries: STAGES.map(s => stageRow('cleared', s, 'Finish it: any rating counts.', stageCleared(s))),
    },
    {
        id: CLEAR_POINTS_CHECKLIST,
        title: `Stages at ${STAGE_STATE.maxPoints} clear points`,
        noun: 'stage',
        entries: STAGES.map(s => stageRow('top', s, `Finish it with the top rating, ${STAGE_STATE.maxPoints} clear points.`, stateIs(s, STAGE_STATE.maxPoints))),
    },
];

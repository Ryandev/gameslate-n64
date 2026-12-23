import type { CollectibleEntry, CollectibleSet } from '@gameslate/sdk';
import { BOARDS } from './data.js';
import { findDuelMapName } from './duel-maps.js';
import { STAGE_KIND_DUEL, STAGE_KIND_FINAL, STORY_STAGE_KINDS, STORY_STAGE_MAPS } from './source.js';

/*
 * The checklist Items' Story Mode stages cleared opens (design rule 12): the 13 stages in the order
 * the game plays them (msetup's tables, source.ts). Clearing one opens the next, so the count alone
 * says which are done, and a stage's row waits for the one before it.
 */

function stageWhere(stage: number): string {
    const map = STORY_STAGE_MAPS[stage];
    const kind = STORY_STAGE_KINDS[stage];
    if (map === undefined || kind === undefined) throw new Error(`Story Mode has no stage ${stage}`);
    if (kind === STAGE_KIND_FINAL) return 'The final battle.';
    /* a stage's map is a board's index, or on a duel stage the duel map's: duel-map-1 is the first */
    const name = kind === STAGE_KIND_DUEL ? findDuelMapName(`duel-map-${map + 1}`) : BOARDS[map]?.name;
    if (!name) throw new Error(`Story Mode's stage ${stage} is on map ${map}, which has no name`);
    return `${kind === STAGE_KIND_DUEL ? 'Duel' : 'Board'}: ${name}.`;
}

const stageRow = (stage: number): CollectibleEntry => ({
    id: `story-stage-${stage + 1}`,
    name: `Stage ${stage + 1}`,
    where: stageWhere(stage),
    collectedBy: { counter: 'storyStages', gte: stage + 1 },
    ...(stage === 0 ? {} : { revealWhen: { counter: 'storyStages', gte: stage } }),
});

export const STORY_CHECKLIST: CollectibleSet = {
    id: 'story-stages',
    title: 'Story Mode stages',
    noun: 'stage',
    counter: 'storyStages',
    entries: STORY_STAGE_MAPS.map((_, stage) => stageRow(stage)),
};

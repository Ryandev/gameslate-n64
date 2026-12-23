import { evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { bhPack } from './pack.js';
import { STAGE_STATE, STAGE_STATES, STAGE_TABLE_BYTES, STAGES, STAGES_CLEARED, stageIndex } from './stages.js';

const rowsOf = (counter: string): CollectibleEntry[] => {
    const rows = findCounterChecklist(bhPack.catalogue, counter)?.entries;
    if (!rows) throw new Error(`${counter} opens no rows`);
    return rows;
};
/* a state with these stage bytes, both flag sets as the source fills them (source.test.ts holds it to that) */
function stateWith(bytes: Record<number, number>): GameState {
    const table = Array.from({ length: STAGE_TABLE_BYTES }, (_, i) => bytes[i] ?? STAGE_STATE.locked);
    const cleared = table.map(n => (n >= 1 && n <= STAGE_STATE.maxPoints ? 1 : 0));
    return {
        phase: 'in_stage',
        provenance: { source: 'ram', asOf: 0 },
        locationId: 'map-02',
        position: null,
        inventory: [],
        objectives: {},
        flags: {},
        flagSets: { [STAGES_CLEARED]: cleared, [STAGE_STATES]: table },
    };
}
const ticked = (counter: string, state: GameState) =>
    rowsOf(counter).flatMap((r, i) => {
        if (!r.collectedBy) throw new Error(`${r.id} has no state`);
        return evaluate(r.collectedBy, state) === 'met' ? [i] : [];
    });

describe('BMH-01: the stage lists Stages cleared and Clear points open (design rule 12)', () => {
    it('opens a list of the 72 stages from both counts, headed by planet and area', () => {
        expect(progressCountProblems(bhPack.catalogue)).toEqual([]);
        for (const counter of ['stagesCleared', 'clearPoints']) {
            const rows = rowsOf(counter);
            expect(rows.map(r => `${r.locationName}, ${r.name}`)).toEqual(STAGES.map(s => `Planet ${s.planet}, area ${s.area}, Stage ${s.stage}`));
        }
        expect(rowsOf('stagesCleared')).toHaveLength(72);
        expect([rowsOf('stagesCleared')[0]?.where, rowsOf('clearPoints')[0]?.where]).toEqual(['Finish it: any rating counts.', 'Finish it with the top rating, 5 clear points.']);
    });

    it('ticks a stage cleared at any rating, and top rated at 5 alone', () => {
        STAGES.forEach((s, i) => {
            const at = (byte: number) => stateWith({ [stageIndex(s)]: byte });
            const ticks = (byte: number) => [ticked('stagesCleared', at(byte)), ticked('clearPoints', at(byte))];
            expect(ticks(STAGE_STATE.locked)).toEqual([[], []]);
            expect(ticks(STAGE_STATE.open)).toEqual([[], []]);
            for (const rating of [1, 2, 3, 4]) expect(ticks(rating)).toEqual([[i], []]);
            expect(ticks(5)).toEqual([[i], [i]]);
        });
    });
});

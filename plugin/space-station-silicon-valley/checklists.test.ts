import { evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { OPEN_SET, PROGRESS_SET } from './flag-sets.js';
import { LEVELS } from './levels.js';
import { ssvPack } from './pack.js';

const rowsOf = (counter: string): CollectibleEntry[] => {
    const rows = findCounterChecklist(ssvPack.catalogue, counter)?.entries;
    if (!rows) throw new Error(`${counter} opens no rows`);
    return rows;
};
const bytes = (at: Record<number, number>) => Array.from({ length: LEVELS.size }, (_, i) => at[i + 1] ?? 0);
/* the save's bytes by level number, as the source streams them (source.test.ts) */
const stateWith = (progress: Record<number, number>, open: Record<number, number> = {}): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'level-01',
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    flagSets: { [PROGRESS_SET]: bytes(progress), [OPEN_SET]: bytes(open) },
});
const ticked = (counter: string, state: GameState) => rowsOf(counter).flatMap(r => (r.collectedBy && evaluate(r.collectedBy, state) === 'met' ? [r.name] : []));
const where = (counter: string, name: string) => rowsOf(counter).find(r => r.name === name)?.where;

describe("SSVREF-07: the lists Items' progress counts open (design rule 12)", () => {
    it('opens a list from each count but the cells of this visit, an amount', () => {
        expect(progressCountProblems(ssvPack.catalogue)).toEqual([]);
        expect(['levelsOpen', 'levelsDone', 'cellsSaved'].map(id => rowsOf(id).length)).toEqual([31, 31, 26]);
        expect(findCounterChecklist(ssvPack.catalogue, 'powerCells')).toBeFalsy();
    });

    it('ticks each level by its own byte alone', () => {
        [...LEVELS].forEach(([level, name]) => {
            expect(ticked('levelsOpen', stateWith({}, { [level]: 1 }))).toEqual([name]);
            expect(ticked('levelsDone', stateWith({ [level]: 0x02 }))).toEqual([name]);
            expect(ticked('levelsDone', stateWith({ [level]: 0xfd }))).toEqual([]);
        });
    });

    it('ticks a level\'s cells at 15 and no fewer, and no bonus level for its time', () => {
        for (let kept = 0; kept < 15; kept++) expect(ticked('cellsSaved', stateWith({ 1: kept << 4 }))).toEqual([]);
        expect(ticked('cellsSaved', stateWith({ 1: 15 << 4, 10: 15 << 4, 31: 15 << 4 }))).toEqual(['Smashing Start']);
    });

    it("says what opens each level, as the game's determine_available_levels does", () => {
        expect(where('levelsOpen', 'Smashing Start')).toBe('Open from the start.');
        expect(where('levelsOpen', 'Have A Nice Day')).toBe('Opens once Smashing Start is completed.');
        expect(where('levelsOpen', 'Snow Joke')).toBe('Opens once any 3 levels of Euro Eden, or Give A Dog A Bonus, are completed.');
        expect(where('levelsOpen', 'Jungle Japes')).toBe('Opens once any 3 levels of Arctic Kingdom, or Walrace 64, are completed.');
        expect(where('levelsOpen', 'Fun In The Sun')).toBe("Opens once any 3 levels of Jungle Safari, or Evo's Escape, are completed.");
        expect(where('levelsOpen', 'Big Celebration Parade')).toBe("Opens once all four pieces of Evo's suit are back.");
    });

    it("says how to keep all of a level's cells, and speaks of the suit only on the parade's row (SSVREF-05)", () => {
        expect(new Set(rowsOf('cellsSaved').map(r => r.where))).toEqual(new Set(['Take all 15 in one visit: the save keeps your best visit.']));
        const all = ['levelsOpen', 'levelsDone', 'cellsSaved'].flatMap(rowsOf);
        expect(all.filter(r => /suit|head|torso|arms|legs|piece/i.test(r.where ?? '')).map(r => r.id)).toEqual(['open-level-31']);
    });

    it('says how to complete a level, and heads the rows by region', () => {
        expect(where('levelsDone', 'Smashing Start')).toBe('Meet its 2 objectives, then leave by the exit teleporter.');
        expect(where('levelsDone', "Ice 'n' Easy Does It")).toBe('Meet its objective, then leave by the exit teleporter.');
        expect(where('levelsDone', 'Walrace 64')).toBe('A bonus level.');
        const sizes = new Map<string | undefined, number>();
        for (const r of rowsOf('levelsDone')) sizes.set(r.locationName, (sizes.get(r.locationName) ?? 0) + 1);
        expect([...sizes]).toEqual([['Euro Eden', 10], ['Arctic Kingdom', 7], ['Jungle Safari', 6], ['Desert Adventure', 7], ['After the four regions', 1]]);
    });
});

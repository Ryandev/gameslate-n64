import { evaluate, findCounterChecklist, progressCountProblems, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { COURSES } from './data.js';
import { fzxPack } from './pack.js';
import { recordCounters, recordFlags, RECORDS_SET, type FzxRecord } from './records.js';

const rows = findCounterChecklist(fzxPack.catalogue, RECORDS_SET)?.entries ?? [];
/* the flags and counters as the source streams them for these records (source.test.ts holds it to that) */
const stateWith = (records: FzxRecord[] | undefined): GameState => ({
    phase: 'menu',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'menus',
    position: null,
    inventory: [],
    objectives: {},
    flags: recordFlags(records),
    counters: recordCounters(records),
});
const recordOn = (index: number, record: Partial<FzxRecord>) => COURSES.map((_, i) => ({ raceMs: C.MAX_TIMER, lapMs: C.MAX_TIMER, ...(i === index ? record : {}) }));
const status = (state: GameState) => rows.map(r => (r.collectedBy ? evaluate(r.collectedBy, state) : null));

describe('FZX-01: the list Courses with a Time Attack record opens (design rule 12)', () => {
    it('lists the 24 cup courses under their cups, and what opens the Joker Cup', () => {
        expect(progressCountProblems(fzxPack.catalogue)).toEqual([]);
        expect(rows.map(r => r.name)).toEqual(COURSES.map(c => c.name));
        expect(rows.map(r => r.locationName)).toEqual(['Jack Cup', 'Queen Cup', 'King Cup', 'Joker Cup'].flatMap(cup => Array<string>(6).fill(cup)));
        expect(rows[0]?.where).toBe('Finish it in Time Attack.');
        expect(rows[18]?.where).toBe('Finish it in Time Attack. Opens once the Jack, Queen and King Cups are each won on Standard or harder.');
        expect(rows.flatMap((r, i) => (r.where?.includes('Opens once') ? [i] : []))).toEqual([18, 19, 20, 21, 22, 23]);
    });

    it("ticks each course by its own race record, a best lap alone not counting", () => {
        COURSES.forEach((_, i) => {
            const state = stateWith(recordOn(i, { raceMs: 90_000, lapMs: 30_000 }));
            expect(status(state)).toEqual(COURSES.map((_c, k) => (k === i ? 'met' : 'unmet')));
            expect(state.counters?.[RECORDS_SET]).toBe(1);
        });
        expect(status(stateWith(recordOn(0, { lapMs: 30_000 })))).toEqual(COURSES.map(() => 'unmet'));
    });

    it('claims nothing before the save has loaded', () => {
        expect(status(stateWith(undefined))).toEqual(COURSES.map(() => 'unknown'));
    });
});

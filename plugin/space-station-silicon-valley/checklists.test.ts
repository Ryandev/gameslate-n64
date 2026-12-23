import { evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry, type GameState } from '@gameslate/sdk';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { rdramMemory } from '../rdram-memory.js';
import { OPEN_SET, PROGRESS_SET } from './flag-sets.js';
import { LEVELS, levelId } from './levels.js';
import { REGION_LEVELS } from './manual.js';
import { ssvPack } from './pack.js';
import { ssvSource } from './source.js';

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

/*
 * On a full playthrough's snapshots, when given: SSSV_SNAPSHOTS=<a `gameslate drive tas` folder of
 * the replay in README, Verification>, never committed. Read in the run's order.
 */
const SNAPSHOTS = process.env.SSSV_SNAPSHOTS;
/* room to read a whole run's snapshots on a loaded machine; not a budget */
const READ_RUN_MS = 120_000;
/* each suit piece, by the region whose last zone gives it (func_8039BBB8_7AD268) */
const PIECE_AFTER = { 'suit-torso': 'euro', 'suit-head': 'arctic', 'suit-arms': 'jungle', 'suit-legs': 'desert' } as const;

describe.runIf(SNAPSHOTS)("the lists across a playthrough's snapshots", () => {
    const states = () =>
        fs
            .readdirSync(SNAPSHOTS ?? '')
            .filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')))
            .sort()
            .flatMap(frame => {
                const state = ssvSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin'))), 'NSVE.0'))?.poll();
                return state?.phase === 'in_stage' ? [{ frame, state }] : [];
            });

    it('ticks a level completed as the run leaves it, and unticks none', () => {
        let before: { completed: string[]; open: string[]; level: string | undefined } | null = null;
        let completions = 0;
        const played = states();
        for (const { frame, state } of played) {
            const [completed, open] = [ticked('levelsDone', state), ticked('levelsOpen', state)];
            expect([completed.length, open.length], frame).toEqual([state.counters?.levelsDone, state.counters?.levelsOpen]);
            if (before) {
                expect(completed, frame).toEqual(expect.arrayContaining(before.completed));
                expect(open, frame).toEqual(expect.arrayContaining(before.open));
                const newly = completed.filter(name => !before?.completed.includes(name));
                if (newly.length > 0) expect(newly, frame).toEqual([before.level]);
                completions += newly.length;
            }
            before = { completed, open, level: [...LEVELS].find(([l]) => levelId(l) === state.locationId)?.[1] };
        }
        /* more than the four that give a suit piece, and every one the run completes */
        expect(completions).toBeGreaterThan(Object.keys(PIECE_AFTER).length);
        expect(completions).toBe((played.at(-1)?.state.counters?.levelsDone ?? NaN) - (played[0]?.state.counters?.levelsDone ?? NaN));
    }, READ_RUN_MS);

    it("lights each suit piece when its region's last zone is completed, and not before", () => {
        const seen = new Set<string>();
        for (const { frame, state } of states()) {
            const completed = ticked('levelsDone', state);
            const due = Object.entries(PIECE_AFTER).flatMap(([piece, region]) => (completed.includes(LEVELS.get(REGION_LEVELS[region].at(-1) ?? 0) ?? '') ? [piece] : []));
            expect([...(state.inventory ?? [])].sort(), frame).toEqual(due.sort());
            due.forEach(piece => seen.add(piece));
        }
        expect([...seen].sort()).toEqual(Object.keys(PIECE_AFTER).sort());
    }, READ_RUN_MS);
});

import { describe, expect, it } from 'vitest';
import { evaluate } from '@gameslate/sdk';
import type { GameState } from '@gameslate/sdk';
import { FIGHTERS } from './data.js';
import { RECORD_COUNTERS, RECORD_MISSIONS, recordState, type SsbRecord } from './records.js';

const NONE: SsbRecord = { complete: false, targets: 0, platforms: 0 };
const blank = () => FIGHTERS.map(() => ({ ...NONE }));
const withRecord = (index: number, record: SsbRecord) => blank().map((r, i) => (i === index ? record : r));
const KIRBY = FIGHTERS.indexOf('Kirby');
const DK = FIGHTERS.indexOf('Donkey Kong');

function stateOf(records: SsbRecord[]): GameState {
    const { flags, counters } = recordState(records);
    return { phase: 'menu', provenance: { source: 'ram', asOf: 0 }, locationId: 'menus', position: null, inventory: [], objectives: {}, flags, counters };
}

describe("Smash 64's 1P records", () => {
    it.each([
        /* TAS 6069M, frame 18739: Kirby's clear reads is_spgame_complete 1 */
        ['a 1P clear', KIRBY, { complete: true, targets: 0, platforms: 0 }, { cleared1p_kirby: true }, { targets_kirby: 0, platforms_kirby: 0 }],
        ['targets broken', DK, { complete: false, targets: 7, platforms: 0 }, { 'cleared1p_donkey-kong': false }, { 'targets_donkey-kong': 7 }],
        ['platforms boarded', DK, { complete: false, targets: 0, platforms: 10 }, { 'cleared1p_donkey-kong': false }, { 'platforms_donkey-kong': 10 }],
    ])('reads %s', (_, index, record, flags, counters) => {
        const state = recordState(withRecord(index, record));
        expect(state.flags).toMatchObject(flags);
        expect(state.counters).toMatchObject(counters);
    });

    it('gives every fighter a flag and two counters', () => {
        const { flags, counters } = recordState(blank());
        expect(Object.keys(flags)).toHaveLength(FIGHTERS.length);
        expect(Object.keys(counters)).toHaveLength(FIGHTERS.length * 2);
        expect(flags.cleared1p_mario).toBe(false);
    });

    it('leaves the records untracked before the save has loaded', () => {
        expect(recordState(undefined)).toEqual({ flags: {}, counters: {} });
    });

    /* HACKED-01, decided 2026-12-17: a hacked save's counts are shown as the game holds them */
    it.each([
        ['more targets than a stage has', withRecord(0, { complete: false, targets: 11, platforms: 0 }), { targets_mario: 11 }],
        ['more platforms than a stage has', withRecord(1, { complete: false, targets: 0, platforms: 200 }), { platforms_fox: 200 }],
    ])('shows %s (a hacked save) as it reads', (_, records, counters) => {
        const state = recordState(records);
        expect(state.counters).toMatchObject(counters);
        expect(Object.keys(state.flags)).toHaveLength(FIGHTERS.length);
    });

    it('refuses too few records', () => {
        expect(() => recordState(blank().slice(1))).toThrow(/11 1P records for 12 fighters/);
    });

    it('has a mission per fighter for the 1P game and each bonus stage, done by the records', () => {
        expect(RECORD_MISSIONS).toHaveLength(FIGHTERS.length * 3);
        const counterIds = new Set(RECORD_COUNTERS.map(c => c.id));
        const state = stateOf(withRecord(KIRBY, { complete: true, targets: 10, platforms: 9 }));
        const doneOf = (id: string) => {
            const mission = RECORD_MISSIONS.find(m => m.id === id);
            if (!mission) throw new Error(`no mission ${id}`);
            return evaluate(mission.done, state);
        };
        expect(doneOf('clear-1p-kirby')).toBe('met');
        expect(doneOf('targets-kirby')).toBe('met');
        expect(doneOf('platforms-kirby')).toBe('unmet');
        expect(doneOf('clear-1p-mario')).toBe('unmet');
        for (const m of RECORD_MISSIONS) if (m.progress) expect(counterIds.has(m.progress.counter)).toBe(true);
    });
});

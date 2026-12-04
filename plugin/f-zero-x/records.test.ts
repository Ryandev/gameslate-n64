import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { COURSES } from './data.js';
import { fzxPack } from './pack.js';
import { formatRecord, loadedRecords, recordCounters, RECORDS_SET, type FzxRecord } from './records.js';
import { fzxState, type FzxRaw } from './source.js';

const NONE: FzxRecord = { raceMs: C.MAX_TIMER, lapMs: C.MAX_TIMER };
const UNLOADED: FzxRecord = { raceMs: 0, lapMs: 0 };
const blank = () => COURSES.map(() => ({ ...NONE }));
const SILENCE = COURSES.findIndex(c => c.id === 'silence');
const withRecord = (index: number, record: FzxRecord) => blank().map((r, i) => (i === index ? record : r));

describe("F-Zero X's Time Attack records", () => {
    it.each([
        /* a blank save, as BizHawk booted it on 2026-12-04: every course MAX_TIMER */
        ['a save with no records', blank(), { [RECORDS_SET]: 0 }],
        ['a record and best lap on Silence', withRecord(SILENCE, { raceMs: 83_456, lapMs: 27_001 }), { [RECORDS_SET]: 1, record_silence: 83_456, best_lap_silence: 27_001 }],
    ])('reads %s', (_, records, expected) => {
        expect(recordCounters(records)).toEqual(expected);
    });

    it('leaves a course with no record out, not 0', () => {
        expect(recordCounters(blank())).not.toHaveProperty('record_mute-city');
    });

    it('reads no records before the save has loaded, and refuses a half-loaded table', () => {
        expect(loadedRecords(COURSES.map(() => UNLOADED))).toBeUndefined();
        expect(loadedRecords(blank())).toHaveLength(COURSES.length);
        expect(() => loadedRecords(blank().map((r, i) => (i === 3 ? UNLOADED : r)))).toThrow(/1 of 24 courses as never loaded/);
        expect(recordCounters(undefined)).toEqual({});
    });

    it.each([
        ['a negative time', withRecord(0, { raceMs: -5, lapMs: C.MAX_TIMER }), /record on Mute City reads -5 ms/],
        ['a lap past the timer', withRecord(1, { raceMs: C.MAX_TIMER, lapMs: C.MAX_TIMER + 1 }), /best lap on Silence reads 3600000 ms/],
        ['too few courses', blank().slice(1), /23 course records for 24 courses/],
    ])('refuses %s', (_, records, message) => {
        expect(() => recordCounters(records)).toThrow(message);
    });

    it.each([
        [83_456, `1'23"456`],
        [27_001, `0'27"001`],
        [600_000, `10'00"000`],
    ])('writes %i ms as %s', (ms, text) => {
        expect(formatRecord(ms)).toBe(text);
    });
});

describe("F-Zero X's records for the AI", () => {
    const base: FzxRaw = {
        gameMode: C.GAMEMODE_TIME_ATTACK,
        changeState: C.GAMEMODE_UPDATE,
        titleDemo: C.TITLE_DEMO_INACTIVE,
        paused: 0,
        difficulty: 0,
        totalLaps: 3,
        course: SILENCE,
        cupsCleared: [0, 0, 0, 0],
        racer: { stateFlags: 0, energy: 100, maxEnergy: 100, raceTimeMs: 0, lap: 1, position: 1, character: 0, customType: 0, pos: [0, 0, 0], forward: [0, 0, -1] },
        players: 1,
        rivals: [],
    };
    const facts = (raw: FzxRaw) => fzxPack.describeState?.(fzxState(raw, 0)) ?? [];

    it("gives the course's record and best lap while racing it", () => {
        expect(facts({ ...base, records: withRecord(SILENCE, { raceMs: 83_456, lapMs: 27_001 }) })).toEqual(
            expect.arrayContaining(['Time Attack records on 1 of 24 courses', `record on Silence: 1'23"456`, `best lap on Silence: 0'27"001`]),
        );
    });

    it('says when the course has no record yet, and says nothing of records before the save loads', () => {
        expect(facts({ ...base, records: blank() })).toContain('no Time Attack record on Silence yet');
        expect(facts(base).some(f => f.includes('record'))).toBe(false);
    });

    it('counts the records in the menus too', () => {
        const menu = { ...base, gameMode: 8, records: withRecord(SILENCE, { raceMs: 83_456, lapMs: 27_001 }) };
        expect(facts(menu)).toEqual(['Time Attack records on 1 of 24 courses']);
    });
});

import { evaluate, getCounterView, layoutCounterIds, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { COURSES } from './data.js';
import { fzxPack } from './pack.js';
import { hasRecordFlag, lapRecordCounter, loadedRecords, raceRecordCounter, recordCounters, RECORDS_SET, type FzxRecord } from './records.js';
import { fzxState, type FzxRaw } from './source.js';

const NONE: FzxRecord = { raceMs: C.MAX_TIMER, lapMs: C.MAX_TIMER };
const UNLOADED: FzxRecord = { raceMs: 0, lapMs: 0 };
const blank = () => COURSES.map(() => ({ ...NONE }));
const SILENCE = COURSES.findIndex(c => c.id === 'silence');
const withRecord = (index: number, record: FzxRecord) => blank().map((r, i) => (i === index ? record : r));

describe("F-Zero X's Time Attack records", () => {
    it("shows each record and best lap as a time, as the game's records screen does", () => {
        const state: GameState = {
            phase: 'menu',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'menus',
            position: null,
            inventory: [],
            objectives: {},
            flags: {},
            counters: { [raceRecordCounter('silence')]: 83_456, [lapRecordCounter('silence')]: 27_012 },
        };
        const view = (id: string) => {
            const counter = fzxPack.catalogue.counters.find(c => c.id === id);
            if (!counter) throw new Error(`no counter ${id}`);
            return getCounterView(counter, state)?.text;
        };
        expect(view(raceRecordCounter('silence'))).toBe(`1'23"456`);
        expect(view(lapRecordCounter('silence'))).toBe(`0'27"012`);
    });

    it.each([
        /* a blank save, as BizHawk booted it on 2026-12-04: every course MAX_TIMER */
        ['a save with no records', blank(), { [RECORDS_SET]: 0 }],
        ['a record and best lap on Silence', withRecord(SILENCE, { raceMs: 83_456, lapMs: 27_001 }), { [RECORDS_SET]: 1, record_silence: 83_456, best_lap_silence: 27_001 }],
        ['a best lap with no race record', withRecord(SILENCE, { raceMs: C.MAX_TIMER, lapMs: 27_001 }), { [RECORDS_SET]: 0, best_lap_silence: 27_001 }],
    ])('reads %s', (_, records, expected) => {
        expect(recordCounters(records)).toEqual(expected);
    });

    /* 2026-12-05: a live Mute City record read fine but showed only in the AI chat: no layout listed it */
    it.each([
        ['a blank save shows the count alone', blank(), [RECORDS_SET]],
        [
            'a Mute City record adds its time and best lap',
            withRecord(COURSES.findIndex(c => c.id === 'mute-city'), { raceMs: 90_114, lapMs: 27_337 }),
            [RECORDS_SET, raceRecordCounter('mute-city'), lapRecordCounter('mute-city')],
        ],
    ] as const)('lists the Time Attack records in a panel: %s', (_, records, shown) => {
        const layout = fzxPack.catalogue.inventoryLayouts.find(l => l.id === 'time_attack');
        if (layout?.kind !== 'counters') throw new Error('the pack has a time_attack counters layout');
        const state: GameState = {
            phase: 'menu',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'menus',
            position: null,
            inventory: [],
            objectives: {},
            flags: {},
            counters: recordCounters(records),
        };
        expect(layoutCounterIds(layout, state)).toEqual(shown);
    });

    it('leaves a course with no record out, not 0', () => {
        expect(recordCounters(blank())).not.toHaveProperty('record_mute-city');
    });

    it('reads no records before the save has loaded, or while Save_Load is still copying them in order', () => {
        expect(loadedRecords(COURSES.map(() => UNLOADED))).toBeUndefined();
        /* review 2026-12-04: a poll mid-copy sees courses 0..11 loaded and the rest not yet */
        expect(loadedRecords(blank().map((r, i) => (i >= 12 ? UNLOADED : r)))).toBeUndefined();
        /* and course 12 with its race times copied but not yet its best lap */
        expect(loadedRecords(blank().map((r, i) => (i === 12 ? { raceMs: C.MAX_TIMER, lapMs: 0 } : i > 12 ? UNLOADED : r)))).toBeUndefined();
        expect(loadedRecords(blank())).toHaveLength(COURSES.length);
        expect(recordCounters(undefined)).toEqual({});
    });

    it('FZX-02: reads a save whose best laps are all 0 beside set race records, as a shared one holds them', () => {
        const noLaps = COURSES.map((_, i) => ({ raceMs: 60_000 + i, lapMs: 0 }));
        expect(loadedRecords(noLaps)).toEqual(noLaps);
        expect(recordCounters(loadedRecords(noLaps))).toMatchObject({ [RECORDS_SET]: COURSES.length, 'record_mute-city': 60_000, 'best_lap_mute-city': 0 });
        /* and the other way about, as an edited save could */
        const noRace = withRecord(0, { raceMs: 0, lapMs: C.MAX_TIMER });
        expect(loadedRecords(noRace)).toEqual(noRace);
    });

    it('refuses an unloaded course with loaded ones after it, which no copy leaves', () => {
        expect(() => loadedRecords(blank().map((r, i) => (i === 3 ? UNLOADED : r)))).toThrow(/course 3 as not yet loaded but 20 after it as loaded/);
    });

    /* HACKED-01, decided 2026-12-17: a hacked save's times are shown as the game holds them */
    it.each([
        ['a negative time', withRecord(0, { raceMs: -5, lapMs: C.MAX_TIMER }), { [RECORDS_SET]: 1, 'record_mute-city': -5 }],
        ['a zero race time', withRecord(0, { raceMs: 0, lapMs: C.MAX_TIMER }), { [RECORDS_SET]: 1, 'record_mute-city': 0 }],
        ['a lap past the timer', withRecord(SILENCE, { raceMs: C.MAX_TIMER, lapMs: C.MAX_TIMER + 1 }), { [RECORDS_SET]: 0, best_lap_silence: C.MAX_TIMER + 1 }],
    ])('shows %s from a hacked save as it reads', (_, records, expected) => {
        expect(recordCounters(records)).toEqual(expected);
    });

    it('refuses too few courses', () => {
        expect(() => recordCounters(blank().slice(1))).toThrow(/23 course records for 24 courses/);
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

    it('gives a best lap with no race record, and not "no record"', () => {
        const f = facts({ ...base, records: withRecord(SILENCE, { raceMs: C.MAX_TIMER, lapMs: 27_001 }) });
        expect(f).toContain(`best lap on Silence: 0'27"001`);
        expect(f.some(x => x.startsWith('no Time Attack record'))).toBe(false);
    });

    it('says when the course has no record yet, and says nothing of records before the save loads', () => {
        expect(facts({ ...base, records: blank() })).toContain('no Time Attack record on Silence yet');
        expect(facts(base).some(f => f.includes('record'))).toBe(false);
    });

    it('FZX-01: streams whether each course has a record, in a race and in the menus, and none before the save loads', () => {
        const records = withRecord(SILENCE, { raceMs: 83_456, lapMs: 27_001 });
        for (const gameMode of [C.GAMEMODE_TIME_ATTACK, 8]) {
            const { flags } = fzxState({ ...base, gameMode, records }, 0);
            expect([flags[hasRecordFlag('silence')], flags[hasRecordFlag('mute-city')]]).toEqual([true, false]);
        }
        expect(fzxState(base, 0).flags).toEqual({ finished: false, retired: false });
    });

    it('counts the records in the menus too', () => {
        const menu = { ...base, gameMode: 8, records: withRecord(SILENCE, { raceMs: 83_456, lapMs: 27_001 }) };
        expect(facts(menu)).toEqual(['Time Attack records on 1 of 24 courses']);
    });

    /* review 2026-12-04: the chip asked to beat a record that didn't exist */
    it('offers "Beat my record here" only in Time Attack on a course with a record', () => {
        const chip = fzxPack.catalogue.chips.find(c => c.id === 'beat_record');
        if (!chip?.when) throw new Error('no beat_record chip condition');
        const when = chip.when;
        const shown = (raw: FzxRaw) => evaluate(when, fzxState(raw, 0));
        const record = withRecord(SILENCE, { raceMs: 83_456, lapMs: 27_001 });
        expect(shown({ ...base, records: record })).toBe('met');
        expect(shown({ ...base, records: blank() })).not.toBe('met');
        expect(shown({ ...base, course: 0, records: record })).not.toBe('met');
        expect(shown({ ...base, gameMode: C.GAMEMODE_GP_RACE, records: record })).not.toBe('met');
    });
});

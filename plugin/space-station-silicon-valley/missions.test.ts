import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CELL_LEVELS, MISSIONS, TASKS_PER_LEVEL } from './missions.js';

const state = (flagSets: Record<string, number[]>): GameState => ({
    phase: 'in_stage',
    locationId: 'level-03',
    provenance: { source: 'ram', asOf: 0 },
    position: null,
    objectives: {},
    flags: {},
    counters: {},
    flagSets,
});
const progressWith = (level: number, byte: number) => Array.from({ length: 31 }, (_, i) => (i === level - 1 ? byte : 0));
const mission = (id: string) => {
    const m = MISSIONS.find(x => x.id === id);
    if (!m) throw new Error(`no mission ${id}`);
    return m;
};
const step = (missionId: string, stepId: string) => {
    const s = mission(missionId).steps?.find(x => x.id === `${missionId}.${stepId}`);
    if (!s) throw new Error(`no step ${stepId}`);
    return s.done;
};

describe('Space Station Silicon Valley missions', () => {
    it('gives each level a mission: its tasks numbered, then the souvenir and the cells where it has them', () => {
        expect(MISSIONS).toHaveLength(31);
        expect(mission('level-03').steps?.map(s => s.label)).toEqual(['Objective 1', 'Objective 2', 'Objective 3', 'Souvenir', 'All 15 power cells']);
        expect(mission('level-12').steps?.map(s => s.label)).toEqual(['Objective 1', 'Souvenir', 'All 15 power cells']);
        expect([mission('level-10').group, mission('level-10').steps]).toEqual(['side', []]);
        expect([mission('level-31').group, mission('level-31').steps]).toEqual(['main', []]);
        expect(CELL_LEVELS).toHaveLength(26);
        expect([...TASKS_PER_LEVEL.values()].reduce((a, b) => a + b, 0)).toBe(61);
    });

    it.each([
        ['completed', 0x02, 'met'],
        ['the souvenir only', 0x01, 'unmet'],
        ['cells only', 0xf0, 'unmet'],
        ['completed with everything', 0xf3, 'met'],
    ])('reads a level %s from its Progress byte', (_, byte, done) => {
        expect(evaluate(mission('level-03').done, state({ progress: progressWith(3, byte) }))).toBe(done);
        expect(evaluate(mission('level-04').done, state({ progress: progressWith(3, byte) }))).toBe('unmet');
    });

    it.each([
        [0xf0, 'met'],
        [0xe0, 'unmet'],
        [0x70, 'unmet'],
        [0x02, 'unmet'],
    ])('counts all 15 cells only with the whole nibble (0x%s)', (byte, done) => {
        expect(evaluate(step('level-03', 'cells'), state({ progress: progressWith(3, byte) }))).toBe(done);
    });

    it.each([
        [0, ['unmet', 'unmet', 'unmet']],
        [0b001, ['met', 'unmet', 'unmet']],
        [0b100, ['unmet', 'unmet', 'met']],
        [0b111, ['met', 'met', 'met']],
    ])('ticks objectives from gTasksCompleted %s, this visit only', (word, expected) => {
        const s = state({ 'tasks-level-03': [word, 0, 0, 0] });
        expect([1, 2, 3].map(i => evaluate(step('level-03', `objective-${i}`), s))).toEqual(expected);
        expect(evaluate(step('level-03', 'objective-1'), state({}))).toBe('unknown');
        expect(evaluate(step('level-03', 'objective-1'), state({ 'tasks-level-04': [1, 0, 0, 0] }))).toBe('unknown');
    });

    it('shows a level once it is open', () => {
        const open = Array.from({ length: 31 }, (_, i) => (i === 2 ? 1 : 0));
        expect(evaluate(mission('level-03').availableWhen ?? { flag: 'none' }, state({ open }))).toBe('met');
        expect(evaluate(mission('level-04').availableWhen ?? { flag: 'none' }, state({ open }))).toBe('unmet');
    });
});

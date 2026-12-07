import { createEvaluationContext, createPackViewContext, getMissionStatus, isMissionAvailable, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { LEVEL_MISSIONS, MISSION_COUNTS, missionId } from './level-missions.js';
import { MISSION_SETS, missionsSet, wordToFlagSet } from './mission-sets.js';
import { bodyHarvestPack } from './pack.js';
import { isLevelId } from './places.js';

const state = (locationId: string, words?: { active?: number; completed?: number; failed?: number }): GameState => ({
    provenance: { source: 'ram', asOf: 0 },
    position: null,
    objectives: {},
    flags: {},
    phase: 'in_stage',
    locationId,
    ...(words
        ? {
              flagSets: {
                  [MISSION_SETS.active]: wordToFlagSet(words.active ?? 0),
                  [MISSION_SETS.completed]: wordToFlagSet(words.completed ?? 0),
                  [MISSION_SETS.failed]: wordToFlagSet(words.failed ?? 0),
              },
          }
        : {}),
});
const bit = (mission: number) => (1 << mission) >>> 0;
const mission = (id: string) => {
    const found = LEVEL_MISSIONS.find(m => m.id === id);
    if (!found) throw new Error(`no ${id}`);
    return found;
};
/* what the Missions panel does with a mission: hidden, or shown with its status */
function row(id: string, s: GameState): string {
    const catalogue = bodyHarvestPack.catalogue;
    const ctx = createEvaluationContext(catalogue, s);
    const m = mission(id);
    return isMissionAvailable(m, s, ctx) ? getMissionStatus(m, s, ctx) : 'hidden';
}

describe("Body Harvest's Missions panel", () => {
    it('lists every mission of every level, numbered as the target pins are, under its level', () => {
        expect(LEVEL_MISSIONS).toHaveLength(23 + 24 + 23 + 22 + 24);
        expect(bodyHarvestPack.catalogue.missions).toBe(LEVEL_MISSIONS);
        expect(mission('greece.mission-1')).toMatchObject({ title: 'Mission 1', group: 'main', section: 'Greece, 1916' });
        expect(mission('comet.mission-24')).toMatchObject({ title: 'Mission 24', section: 'The Comet' });
        expect(LEVEL_MISSIONS.some(m => m.id === 'siberia.mission-23')).toBe(false);
        expect(missionId('java', 0)).toBe('java.mission-1');
    });

    it.each([
        ['at the frontend', 'greece.mission-1', state('frontend'), 'hidden'],
        ['in its level, the words unread (loading, before the first play frame)', 'greece.mission-1', state('greece'), 'unknown'],
        ['not started', 'greece.mission-1', state('greece', {}), 'hidden'],
        ['active', 'greece.mission-1', state('greece', { active: bit(0) }), 'active'],
        ['completed', 'greece.mission-1', state('greece', { completed: bit(0) }), 'done'],
        /* the game clears active on failing: the failed bit alone lists it, as Failed */
        ['failed', 'greece.mission-1', state('greece', { failed: bit(0) }), 'failed'],
        /* done wins: the game's end-of-level sets every completion bit, a failed one's too */
        ['completed and failed both', 'greece.mission-1', state('greece', { completed: bit(0), failed: bit(0) }), 'done'],
        ["active, another mission failed", 'greece.mission-2', state('greece', { active: bit(1), failed: bit(0) }), 'active'],
        ['failed, in the second byte (mission 12, bit 11)', 'greece.mission-12', state('greece', { failed: bit(11) }), 'failed'],
        ["with another mission's bits beside it", 'greece.mission-2', state('greece', { active: bit(0) | bit(2), completed: bit(0) | bit(2) }), 'hidden'],
        ['in the second byte (mission 10, bit 9)', 'greece.mission-10', state('greece', { active: bit(9) }), 'active'],
        ['the last of 24 (bit 23)', 'java.mission-24', state('java', { completed: bit(23) }), 'done'],
        /* the words are the level's own: another level's bit is another mission */
        ["in another level, its bit set by that level's words", 'java.mission-1', state('greece', { active: bit(0) }), 'hidden'],
        ['in another level, the words unread', 'java.mission-1', state('greece'), 'hidden'],
    ])('a mission %s reads %s', (_, id, s, expected) => {
        expect(row(id, s)).toBe(expected);
    });

    it('takes each level\'s count from its Missions stream', () => {
        expect(MISSION_COUNTS).toEqual({ greece: 23, java: 24, america: 23, siberia: 22, comet: 24 });
        for (const [level, count] of Object.entries(MISSION_COUNTS)) expect(LEVEL_MISSIONS.filter(m => m.id.startsWith(`${level}.`)), level).toHaveLength(count);
    });
});

describe('the levels', () => {
    it.each([
        ['frontend', false],
        ['greece', true],
        ['comet', true],
        ['nowhere', false],
    ])('%s is a level: %s', (id, level) => {
        expect(isLevelId(id)).toBe(level);
    });
});

describe("Body Harvest's mission words for the AI", () => {
    it('reads the missions a word sets, below the level\'s count, and nothing while unread', () => {
        const sets = (word: number[]) => ({ [MISSION_SETS.completed]: word });
        expect(missionsSet(sets(wordToFlagSet(bit(0) | bit(9) | bit(22))), MISSION_SETS.completed, 23)).toEqual([0, 9, 22]);
        /* the game's end-of-level sets every completion bit: only the level's missions count */
        expect(missionsSet(sets(wordToFlagSet(0xffffffff)), MISSION_SETS.completed, 23)).toHaveLength(23);
        expect(missionsSet(undefined, MISSION_SETS.completed, 23)).toBeUndefined();
        expect(missionsSet(sets(wordToFlagSet(bit(0))), MISSION_SETS.active, 23)).toBeUndefined();
        expect(() => missionsSet(sets([0xff]), MISSION_SETS.completed, 23)).toThrow(/1 bytes has no bit for mission 8/);
    });

    it('tells the AI which missions are under way, completed and failed, by their titles', () => {
        const facts = (s: GameState) => bodyHarvestPack.describeState?.(s).filter(f => f.startsWith('Missions'));
        expect(facts(state('greece'))).toEqual([]);
        expect(facts(state('greece', {}))).toEqual([]);
        expect(facts(state('greece', { active: bit(4) | bit(11), completed: bit(0) | bit(3), failed: bit(7) }))).toEqual([
            'Missions under way: Mission 5, Mission 12',
            'Missions completed: Mission 1, Mission 4',
            'Missions failed: Mission 8',
        ]);
        /* done wins, as on the panel: a mission with both bits is told as completed only */
        expect(facts(state('greece', { completed: bit(3), failed: bit(3) | bit(7) }))).toEqual(['Missions completed: Mission 4', 'Missions failed: Mission 8']);
        expect(facts(state('greece', { completed: bit(3), failed: bit(3) }))).toEqual(['Missions completed: Mission 4']);
        expect(facts(state('frontend', { active: bit(0) }))).toEqual([]);
        /* each level's own count: Siberia's end-of-level sets all 32 bits, and it has 22 missions */
        const upTo = (n: number) => Array.from({ length: n }, (_, m) => `Mission ${m + 1}`).join(', ');
        expect(facts(state('siberia', { completed: 0xffffffff }))).toEqual([`Missions completed: ${upTo(22)}`]);
        /* Java's 24th, bit 23 */
        expect(facts(state('java', { completed: bit(23) }))).toEqual(['Missions completed: Mission 24']);
        /* the titles the panel shows: an extracted label replaces the number */
        const labelled = createPackViewContext(bodyHarvestPack.catalogue, { 'greece.mission-5': 'A label' });
        expect(bodyHarvestPack.describeState?.(state('greece', { active: bit(4) }), labelled)).toContain('Missions under way: A label');
    });
});

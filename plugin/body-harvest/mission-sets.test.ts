import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { MISSION_SETS, missionFinished, wordToFlagSet } from './mission-sets.js';

const IN_GREECE: GameState = { provenance: { source: 'ram', asOf: 0 }, position: null, inventory: [], objectives: {}, flags: {}, phase: 'in_stage', locationId: 'greece' };
/* the three words as the game holds them, through the source's conversion */
const words = (active: number, completed: number, failed: number): GameState => ({
    ...IN_GREECE,
    flagSets: { [MISSION_SETS.active]: wordToFlagSet(active), [MISSION_SETS.completed]: wordToFlagSet(completed), [MISSION_SETS.failed]: wordToFlagSet(failed) },
});
const bit = (mission: number) => (1 << mission) >>> 0;

describe("Body Harvest's mission words", () => {
    it.each([
        ['off a level, the words unread', 0, IN_GREECE, 'unknown'],
        ['not started', 0, words(0, 0, 0), 'unmet'],
        ['active only', 0, words(bit(0), 0, 0), 'unmet'],
        ['completed', 0, words(0, bit(0), 0), 'met'],
        ['failed', 0, words(0, 0, bit(0)), 'met'],
        ["another mission's bits, next to it", 1, words(bit(1), bit(0) | bit(2), bit(0) | bit(2)), 'unmet'],
        ['completed, in the second byte', 9, words(0, bit(9), 0), 'met'],
        ['failed, the last mission (bit 23)', 23, words(0, 0, bit(23)), 'met'],
        ["completed, the top bit (the game's fail-all sets every completion bit)", 23, words(0, 0xffffffff, 0), 'met'],
    ])('reads %s (mission %i) as %s', (_, mission, state, result) => {
        expect(evaluate(missionFinished(mission), state)).toBe(result);
    });

    it('streams a word low byte first, as the save file stores it', () => {
        expect(wordToFlagSet(0x12345678)).toEqual([0x78, 0x56, 0x34, 0x12]);
        expect(wordToFlagSet(0xffffffff)).toEqual([0xff, 0xff, 0xff, 0xff]);
    });
});

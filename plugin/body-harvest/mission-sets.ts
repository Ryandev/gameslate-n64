import type { Condition } from '@gameslate/sdk';

/*
 * The level's mission words as flag sets: D_8004D150 (active), missionCompleteSet (D_8004D154) and
 * missionFailSet (D_8004D158). The game tests mission m as word & (1 << m), m being the mission's
 * ordinal in its level's stream from 0 (the parser's counter, which also numbers the map entries
 * the target pins come from). Streamed as the word's bytes from its low end, as the save file
 * stores them, so mission m is byte m >> 3, mask 1 << (m & 7).
 */

export const MISSION_SETS = {
    active: 'missionsActive',
    completed: 'missionsCompleted',
    failed: 'missionsFailed',
} as const;

/** One of the three mission words' flag sets. */
export type MissionSet = (typeof MISSION_SETS)[keyof typeof MISSION_SETS];

const BITS_PER_BYTE = 8;
const WORD_BYTES = 4;

/** A 32-bit mission word as its bytes, low byte first. */
export function wordToFlagSet(word: number): number[] {
    return Array.from({ length: WORD_BYTES }, (_, i) => (word >>> (i * BITS_PER_BYTE)) & 0xff);
}

const byteOf = (mission: number) => mission >> 3;
const maskOf = (mission: number) => 1 << (mission & (BITS_PER_BYTE - 1));

/** Mission `mission` (its ordinal from 0) has its bit set in a word. Unknown while the words aren't read. */
export const missionBit = (set: MissionSet, mission: number): Condition => ({ bit: { set, index: byteOf(mission), mask: maskOf(mission) } });

/** Mission `mission` is over: completed or failed. */
export function missionFinished(mission: number): Condition {
    return { any: [missionBit(MISSION_SETS.completed, mission), missionBit(MISSION_SETS.failed, mission)] };
}

/** The missions below `count` whose bit a streamed word sets; undefined while the word isn't read. */
export function missionsSet(flagSets: Readonly<Record<string, readonly number[]>> | undefined, set: MissionSet, count: number): number[] | undefined {
    const word = flagSets?.[set];
    if (word === undefined) return undefined;
    return Array.from({ length: count }, (_, m) => m).filter(m => {
        const byte = word[byteOf(m)];
        /* the source streams all four bytes: a shorter set isn't the word */
        if (byte === undefined) throw new Error(`Body Harvest: a mission word of ${word.length} bytes has no bit for mission ${m}`);
        return (byte & maskOf(m)) !== 0;
    });
}

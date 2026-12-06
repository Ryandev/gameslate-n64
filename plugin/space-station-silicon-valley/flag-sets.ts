import type { Condition } from '@gameslate/sdk';
import { CONSTANTS as C } from './decomp.js';
import { levelId } from './levels.js';

/*
 * The flag sets the source streams and the pins and missions test, one definition for both sides.
 *
 * Power cells: `load_level_data_sections` spawns a level's placed objects in order, the n-th into
 * gObjects.objects[MAX_OBJECTS - n] (the pool is reset at level load, and the game's own lookup
 * func_802C93E8 relies on it). Taking a cell (run_commands) sets the slot's unk26C and frees it, and
 * a script may spawn a later cell into the freed slot. So the set holds, for each placement n, a
 * fingerprint of the slot's start position while it holds a live power cell, and 0 otherwise: a
 * placed cell is still there while its byte is the fingerprint of its own placement.
 */

/** One byte per placement: MAX_OBJECTS + 1 slots. */
export const CELL_SLOTS = C.MAX_OBJECTS + 1;
const BYTE_MASK = 0xff;
const FINGERPRINT_VALUES = 255;
const FINGERPRINT_STRIDE = 31;
const U16_MASK = 0xffff;

export const cellsSet = (level: number) => `cells-${levelId(level)}`;
export const tasksSet = (level: number) => `tasks-${levelId(level)}`;
/** gPlayerEeprom.level: level n's Progress byte at n - 1 */
export const PROGRESS_SET = 'progress';
/** the levels open, level n at byte n - 1 */
export const OPEN_SET = 'open';

/** A start position's fingerprint, 1..255 (0 is "no live cell"). */
export const cellFingerprint = (x: number, z: number) => 1 + (((x & U16_MASK) * FINGERPRINT_STRIDE + (z & U16_MASK)) % FINGERPRINT_VALUES);

/** The game's slot for placement `index`. */
export function placementSlot(index: number): number {
    if (!Number.isInteger(index) || index < 0 || index > C.MAX_OBJECTS) throw new Error(`placement ${index} has no object slot (0..${C.MAX_OBJECTS})`);
    return C.MAX_OBJECTS - index;
}

const bit = (set: string, index: number, mask: number): Condition => ({ bit: { set, index, mask } });

/** True while byte `index` of `set` is exactly `value` (unknown while the set isn't streamed). */
function byteIs(set: string, index: number, value: number): Condition {
    const ones = [0, 1, 2, 3, 4, 5, 6, 7].map(b => 1 << b).filter(m => value & m);
    const zeros = ~value & BYTE_MASK;
    return { all: [...ones.map(m => bit(set, index, m)), ...(zeros ? [{ not: bit(set, index, zeros) }] : [])] };
}

/** A placed power cell is taken once its slot no longer holds it. */
export const cellTaken = (level: number, placement: { index: number; x: number; z: number }): Condition => ({
    not: byteIs(cellsSet(level), placement.index, cellFingerprint(placement.x, placement.z)),
});

/** Bit `mask` of level `level`'s Progress byte. */
export const progressBit = (level: number, mask: number): Condition => bit(PROGRESS_SET, level - 1, mask);

/** Task `task` (from 0) of the level's brief is done: gTasksCompleted bit `task`, streamed low byte first. */
export const taskDone = (level: number, task: number): Condition => bit(tasksSet(level), task >> 3, 1 << (task & 7));

/** A 32-bit word as its bytes, low byte first. */
export const wordToBytes = (word: number): number[] => [0, 8, 16, 24].map(shift => (word >>> shift) & BYTE_MASK);

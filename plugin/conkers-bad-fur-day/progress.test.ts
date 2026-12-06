import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { chapterProgress, TASK_BYTES } from './chapters.js';
import { fileProgress, hudCash, readRaceCashScale, readTaskBits } from './progress.js';

const bitsWith = (...tasks: number[]) => {
    const bits = new Array<number>(TASK_BYTES).fill(0);
    for (const t of tasks) bits[t >> 3] = (bits[t >> 3] ?? 0) | (1 << (t & 7));
    return bits;
};
const NONE = bitsWith();
/* the lava race: task 0x82 done, 0x83 not */
const RACING = bitsWith(C.TASK_82);
const NO_OFFSET = -1;

describe("the HUD's cash (hud_drawSinglePlayerHud)", () => {
    it.each([
        ['the score as stored', 1250, NONE, null, 0, NO_OFFSET, 1250],
        ['0x7D00 as 1000000', 0x7d00, NONE, null, 0, NO_OFFSET, 1000000],
        ['the race with task 0x83 not loaded: none', 1200, RACING, 'unloaded', 0, NO_OFFSET, 0],
        ["the race at 0x83's scale 0: none", 1200, RACING, 0, 0, NO_OFFSET, 0],
        ['the race at a third', 1000, RACING, 1, 0, NO_OFFSET, 333],
        ['the race at two thirds', 1000, RACING, 2, 0, NO_OFFSET, 666],
        ['the race at its full scale', 1000, RACING, 3, 0, NO_OFFSET, 1000],
        ['after the race (0x83 done): as stored', 1000, bitsWith(C.TASK_82, C.TASK_83), null, 0, NO_OFFSET, 1000],
        ["a cutscene's offset taken off", 2210, NONE, null, 1, 210, 2000],
        ["a cutscene's offset 0: none", 2210, NONE, null, 1, 0, 0],
        ["a cutscene's offset 0x7D00: 1000000", 2210, NONE, null, 1, 0x7d00, 1000000],
        ['an offset with no cutscene playing: as stored', 2210, NONE, null, 0, 210, 2210],
        ['an offset past the cash: none drawn', 100, NONE, null, 1, 300, 0],
    ] as const)('shows %s', (_, score, bits, race, cutscene, offset, shown) => {
        expect(hudCash(score, bits, race, cutscene, offset)).toBe(shown);
    });

    it("refuses the race without 0x83's scale, and a negative scale", () => {
        expect(() => hudCash(1000, RACING, null, 0, NO_OFFSET)).toThrow(/wasn't read/);
        expect(() => hudCash(1000, RACING, -1, 0, NO_OFFSET)).toThrow(/negative/);
    });
});

describe("the save's progress", () => {
    it('lists the chapters and scenes the menu would for these bits', () => {
        /* the first chapter is always listed */
        expect(chapterProgress(NONE)).toEqual({ chaptersReached: 1, scenesReached: 0 });
        /* the training's first scene, Windy's first two, and the bank's first */
        expect(chapterProgress(bitsWith(0x00, 0x0a, 0x75, 0x2a))).toEqual({ chaptersReached: 3, scenesReached: 4 });
        /* a task no scene names lists nothing */
        expect(chapterProgress(bitsWith(0x09))).toEqual({ chaptersReached: 1, scenesReached: 0 });
        expect(() => chapterProgress([0])).toThrow(/1 bytes/);
    });

    it("is a slot's only: none without one, a wrong slot refused", () => {
        expect(fileProgress(-1, NONE)).toBeNull();
        expect(fileProgress(2, bitsWith(0x0a))).toEqual({ flagSets: { tasks: bitsWith(0x0a) }, counters: { chaptersReached: 2, scenesReached: 1 } });
        expect(() => fileProgress(3, NONE)).toThrow(/no save slot/);
        expect(() => fileProgress(-2, NONE)).toThrow(/no save slot/);
    });
});

const BITS_AT = 0x80300000;
const MOVED_TO = 0x80300100;

/** console memory whose gTaskDoneBits pointer reads `pointers` in turn (the last one after) */
function movingBits(pointers: readonly number[]): GameMemory {
    const c = console64('NFUE.0');
    c.write(BITS_AT + 1, 1, 0x04);
    c.write(MOVED_TO + 1, 1, 0x08);
    let reads = 0;
    return {
        ...c.memory,
        read: (address, n) => {
            if (Number(address) === S.gTaskDoneBits) {
                const p = pointers[Math.min(reads++, pointers.length - 1)] ?? 0;
                c.write(S.gTaskDoneBits, 4, p | 0);
            }
            return c.memory.read(address, n);
        },
    };
}

describe('reading the task bits (gTaskDoneBits)', () => {
    it('reads the 0x1B bytes it points at', () => {
        expect(readTaskBits(movingBits([BITS_AT]))).toEqual([0, 0x04, ...new Array<number>(TASK_BYTES - 2).fill(0)]);
    });

    it('reads again when script_reallocTaskDoneBits moves the array under the read', () => {
        expect(readTaskBits(movingBits([BITS_AT, MOVED_TO, MOVED_TO, MOVED_TO]))[1]).toBe(0x08);
    });

    it('refuses a pointer outside RAM, and one that moves on every read', () => {
        expect(() => readTaskBits(movingBits([0]))).toThrow(/outside RAM/);
        expect(() => readTaskBits(movingBits([BITS_AT, MOVED_TO, BITS_AT, MOVED_TO, BITS_AT, MOVED_TO, BITS_AT]))).toThrow(/moved/);
    });
});

/** a working set of tasks at 0x80310000 + 0x100 each, every one with its BSS 0x40 in and unk64 = id */
function workingSet(ids: readonly number[], head = 0x80310000) {
    const c = console64('NFUE.0');
    c.write(S.gTaskWorkingSet + O['IdRecordList.count'], 2, ids.length);
    c.write(S.gTaskWorkingSet + O['IdRecordList.head'], 4, head | 0);
    ids.forEach((id, i) => {
        const node = head + i * 0x100;
        /* flag bits above TASK_ID_MASK, as a finished task carries */
        c.write(node + O['IdRecord.TaskID'], 2, id | 0x8000);
        c.write(node + O['IdRecord.BssOffset'], 2, SIZES.IdRecord + 0x20);
        c.write(node + O['IdRecord.NextTaskPtr'], 4, (node + 0x100) | 0);
        c.write(node + SIZES.IdRecord + 0x20 + O['Struct1509B570.unk64'], 4, id);
    });
    return c;
}

describe("task 0x83's money scale (script_getTaskBss)", () => {
    it('walks the working set to the task and reads its BSS', () => {
        expect(readRaceCashScale(workingSet([0x10, 0x82, C.TASK_83]).memory)).toBe(C.TASK_83);
    });

    it('is unloaded when the set has no such task', () => {
        expect(readRaceCashScale(workingSet([0x10, 0x82]).memory)).toBe('unloaded');
    });

    it('refuses a list that stays torn: a link outside RAM on every read', () => {
        const c = workingSet([0x10, C.TASK_83]);
        c.write(0x80310000 + O['IdRecord.NextTaskPtr'], 4, 0);
        expect(() => readRaceCashScale(c.memory)).toThrow(/torn/);
    });
});

/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */
import type { GameState } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { chapterProgress, isDone, SEEN_TEXT_BYTES, SEEN_TEXT_FLAG_SET, TASK_BYTES, TASKS_FLAG_SET, type SaveBits } from './chapters.js';

/*
 * The save's progress and the HUD's cash, from the task bits.
 *
 * gTaskDoneBits points at the 0x1B-byte bit array of done tasks (TASK_IS_DONE, script.h).
 * script_reallocTaskDoneBits moves it to a new heap block now and then (a copy, then the old one
 * freed), so the pointer is read before and after the bytes, and a moved array is read again.
 *
 * Whose bits they are: gCurrentSaveSlot is the save slot played (frontend.c sets it when a slot is
 * loaded, and -1 for a game started from the Chapters menu, multiplayer and a failed code check).
 * Outside a slot the bits are a scene's own (save_startListSelection marks its tasks done) or, in
 * the menus, the best file the EEPROM scan found (save_readFile), so progress is sent only in
 * play with a slot in use. The HUD's cash reads the bits whoever's they are.
 *
 * The cash is the figure hud_drawSinglePlayerHud draws, on the pause screen: it draws the cash
 * model and number only while the figure is above 0 (`hasValue`), so at 0 or below there is no
 * cash to show, and none is sent.
 */

const RAM_START = 0x80000000;
const RAM_END = 0x80800000;
const NO_SLOT = -1;
const SLOT_COUNT = 3;
/* a pointer read on each side of the bytes, tried this many times before the read is called wrong */
const MOVED_ATTEMPTS = 3;
/* the single-player HUD (hud_drawSinglePlayerHud, hudoverlay.c) draws a score of 0x7D00 as 1000000 */
export const CASH_SENTINEL = 0x7d00;
const CASH_SHOWN_FOR_SENTINEL = 1000000;
/* gCutsceneCashOffset while no cutscene sets one */
const NO_CUTSCENE_OFFSET = -1;
const CUTSCENE_PLAYING = 1;
/* task 0x83's money scale counts in thirds (hud_drawSinglePlayerHud, amounttext.c) */
const RACE_SCALE_THIRDS = 3;
/* TASK_ID: a working-set record's id without its flag bits (TASK_ID_MASK, structs.h) */
const TASK_ID_MASK = 0x3ff;

const at = (address: number) => BigInt(address);
const inRam = (p: number) => p >= RAM_START && p < RAM_END;

/** task 0x83's money scale when the HUD reads it: its BSS's unk64, or 'unloaded' when the task isn't in the working set */
export type RaceCashScale = number | 'unloaded';

/** Whether the HUD reads task 0x83's scale for these bits: task 0x82 done and 0x83 not (the lava race). */
export function needsRaceScale(bits: readonly number[]): boolean {
    return isDone(bits, C.TASK_82) && !isDone(bits, C.TASK_83);
}

/**
 * The cash as the single-player HUD draws it (hud_drawSinglePlayerHud, US), or null where it draws
 * none: the figure at 0 or below, its `hasValue` false.
 */
export function hudCash(score: number, bits: readonly number[], race: RaceCashScale | null, cutsceneState: number, cutsceneOffset: number): number | null {
    let value = score === CASH_SENTINEL ? CASH_SHOWN_FOR_SENTINEL : score;
    if (needsRaceScale(bits)) {
        if (race === null) throw new Error("Conker's HUD cash needs task 0x83's scale, which wasn't read");
        /* script_getTaskBss NULL, or unk64 0: value = 0; a scale of 3 or more leaves it whole */
        if (race === 'unloaded' || race === 0) value = 0;
        else if (race < 0) throw new Error(`Conker task 0x83's money scale ${race} is negative`);
        else if (race < RACE_SCALE_THIRDS) value = Math.trunc((value * race) / RACE_SCALE_THIRDS);
    }
    if (cutsceneState === CUTSCENE_PLAYING && cutsceneOffset !== NO_CUTSCENE_OFFSET) {
        if (cutsceneOffset === 0) value = 0;
        else value = cutsceneOffset === CASH_SENTINEL ? CASH_SHOWN_FOR_SENTINEL : value - cutsceneOffset;
    }
    return value > 0 ? value : null;
}

/** The save slot's progress, or null when no slot is in use (the bits aren't a file's). */
export function fileProgress(saveSlot: number, bits: SaveBits): Pick<GameState, 'flagSets' | 'counters'> | null {
    if (saveSlot === NO_SLOT) return null;
    if (saveSlot < 0 || saveSlot >= SLOT_COUNT) throw new Error(`Conker gCurrentSaveSlot ${saveSlot} is no save slot`);
    return { flagSets: { [TASKS_FLAG_SET]: [...bits.tasks], [SEEN_TEXT_FLAG_SET]: [...bits.seenText] }, counters: chapterProgress(bits) };
}

/** The 0x1B task bytes, read again when the array moves under the read. */
export function readTaskBits(memory: GameMemory): number[] {
    for (let attempt = 0; attempt < MOVED_ATTEMPTS; attempt++) {
        const before = memory.read(at(S.gTaskDoneBits), 4)?.readUInt32BE(0);
        if (before === undefined) throw new Error('Conker gTaskDoneBits: unreadable');
        if (!inRam(before)) throw new Error(`Conker gTaskDoneBits points at 0x${before.toString(16)}, outside RAM`);
        const bytes = memory.read(at(before), TASK_BYTES);
        const after = memory.read(at(S.gTaskDoneBits), 4)?.readUInt32BE(0);
        if (!bytes) throw new Error(`Conker task bits at 0x${before.toString(16)}: unreadable`);
        if (after === before) return Array.from({ length: TASK_BYTES }, (_, i) => bytes.readUInt8(i));
    }
    throw new Error(`Conker gTaskDoneBits moved under ${MOVED_ATTEMPTS} reads in a row`);
}

/**
 * Task 0x83's money scale, found as script_getTaskBss finds it: the working set's list
 * (script_findTask), its BSS at the record + BssOffset. A pointer outside RAM is a list caught
 * mid-change, read again; three in a row is a wrong read.
 */
export function readRaceCashScale(memory: GameMemory): RaceCashScale {
    for (let attempt = 0; attempt < MOVED_ATTEMPTS; attempt++) {
        const found = findTaskBss(memory, C.TASK_83);
        if (found === 'torn') continue;
        if (found === 'unloaded') return 'unloaded';
        const scale = memory.read(at(found + O['Struct1509B570.unk64']), 4)?.readInt32BE(0);
        if (scale === undefined) throw new Error(`Conker task 0x83's BSS at 0x${found.toString(16)}: unreadable`);
        return scale;
    }
    throw new Error(`Conker's task working set read torn ${MOVED_ATTEMPTS} times in a row`);
}

function readListHead(memory: GameMemory): { count: number; head: number } {
    const list = memory.read(at(S.gTaskWorkingSet), SIZES.IdRecordList);
    if (!list) throw new Error('Conker gTaskWorkingSet: unreadable');
    return { count: list.readUInt16BE(O['IdRecordList.count']), head: list.readUInt32BE(O['IdRecordList.head']) };
}

/* the list's count and head read on each side of the walk, as the task bits' pointer is: a change is a torn read */
function findTaskBss(memory: GameMemory, task: number): number | 'unloaded' | 'torn' {
    const before = readListHead(memory);
    const found = walkTaskList(memory, before, task);
    const after = readListHead(memory);
    return after.count === before.count && after.head === before.head ? found : 'torn';
}

function walkTaskList(memory: GameMemory, { count, head }: { count: number; head: number }, task: number): number | 'unloaded' | 'torn' {
    if (count > C.TASK_COUNT) return 'torn';
    let node = head;
    for (let i = 0; i < count; i++) {
        if (!inRam(node)) return 'torn';
        const record = memory.read(at(node), SIZES.IdRecord);
        if (!record) return 'torn';
        if ((record.readUInt16BE(O['IdRecord.TaskID']) & TASK_ID_MASK) === task) return node + record.readUInt16BE(O['IdRecord.BssOffset']);
        node = record.readUInt32BE(O['IdRecord.NextTaskPtr']);
    }
    return 'unloaded';
}

/** gSeenTextBits, one bit per context text shown. */
export function readSeenText(memory: GameMemory): number[] {
    const bytes = memory.read(at(S.gSeenTextBits), SEEN_TEXT_BYTES);
    if (!bytes) throw new Error('Conker gSeenTextBits: unreadable');
    return Array.from({ length: SEEN_TEXT_BYTES }, (_, i) => bytes.readUInt8(i));
}

/** gCurrentSaveSlot, an s8. */
export function readSaveSlot(memory: GameMemory): number {
    const slot = memory.read(at(S.gCurrentSaveSlot), 1);
    if (!slot) throw new Error('Conker gCurrentSaveSlot: unreadable');
    return slot.readInt8(0);
}

/** gCutsceneCashOffset, an s16. */
export function readCutsceneCashOffset(memory: GameMemory): number {
    const offset = memory.read(at(S.gCutsceneCashOffset), 2);
    if (!offset) throw new Error('Conker gCutsceneCashOffset: unreadable');
    return offset.readInt16BE(0);
}

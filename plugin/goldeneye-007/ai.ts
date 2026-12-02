import { OFFSETS as O, SIZES } from './addresses.js';

/*
 * GoldenEye 007 background AI bytecode walker (`chrai.c` `chraiitemsize` & `bondaicommands.h`).
 * Missions like Frigate, Dam, Facility, and Cradle complete objectives (`objective_bitfield_set_on`,
 * `0x9a`) and trigger stage exits (`trigger_fade_and_exit_level_on_button_press` `0xea` /
 * `exit_level` `0xd2`) from `0x1000+` background AI scripts in `stagesetup.ailists`.
 *
 * `CharArrayTo16` / `CharArrayTo32` (`bondconstants.h:4655-4663`) read unaligned big-endian 16-bit
 * and 32-bit operands directly from the bytecode stream.
 */

const BG_AILIST_MIN_ID = 0x1000;
const AI_END_LIST = 0x04;
const AI_DIST_TO_PAD_LT = 0x52;
const AI_BOND_IN_ROOM_PAD = 0x55;
const AI_ITEM_ATTACHED_OBJ = 0x58;
const AI_OBJ_EXISTS = 0x5a;
const AI_OBJ_NOT_DESTROYED = 0x5b;
const AI_OBJ_ACTIVATED = 0x5c;
const AI_GADGET_ON_OBJ = 0x5d;
const AI_SET_OBJ_BITFIELD = 0x9a;
const AI_PRINT = 0xad;
const AI_EXIT_LEVEL = 0xd2;
const AI_TRIGGER_EXIT = 0xea;

/* Exact instruction lengths for opcodes 0x00..0xff (`bondaicommands.h` `*_LENGTH` / `chraiitemsize`) */
const AI_CMD_SIZES = [
    2, 2, 2, 1, 1, 4, 3, 1, 1, 1, 9, 2, 1, 1, 2, 2, 2, 2, 2, 2, 6, 6, 6, 6, 4, 4, 2, 5, 3, 1, 3, 3,
    2, 1, 1, 2, 4, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 2, 3, 3, 2, 1, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
    3, 2, 2, 2, 4, 2, 2, 3, 3, 3, 3, 4, 4, 7, 7, 5, 5, 4, 6, 6, 5, 4, 3, 3, 4, 3, 3, 3, 3, 3, 2, 2,
    2, 2, 2, 2, 3, 4, 2, 2, 4, 3, 3, 3, 4, 3, 3, 3, 3, 3, 4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 4, 4, 3, 3,
    3, 2, 2, 2, 3, 2, 2, 2, 2, 3, 2, 3, 2, 2, 2, 3, 3, 2, 2, 2, 2, 2, 3, 3, 3, 4, 5, 5, 6, 5, 5, 6,
    6, 6, 7, 6, 6, 7, 6, 6, 7, 2, 3, 3, 4, 1, 1, 1, 1, 1, 2, 5, 5, 1, 1, 3, 1, 1, 2, 4, 4, 12, 11, 9,
    8, 5, 3, 3, 4, 5, 6, 6, 6, 2, 5, 2, 5, 5, 2, 2, 4, 2, 1, 1, 3, 6, 4, 2, 1, 5, 1, 1, 2, 1, 1, 2,
    3, 3, 4, 2, 2, 3, 5, 2, 2, 1, 1, 2, 1, 1, 13, 1, 2, 2, 3, 2, 4, 2, 1, 3, 3, 1, 1, 1, 2, 1, 1, 1,
] as const;

export interface GeAiHints {
    tagsByStageFlag: Map<number, number[]>;
    exitPads: number[];
}

function cmdLength(bytes: Uint8Array, pc: number): number {
    const op = bytes[pc] ?? AI_END_LIST;
    if (op === AI_PRINT) {
        let end = pc + 1;
        while (end < bytes.length && bytes[end] !== 0) end++;
        return end - pc + 1;
    }
    return AI_CMD_SIZES[op] ?? 1;
}

/** Scans background `0x1000+` AI scripts for stage-flag target tags and exit pads. */
export function scanSetupAiLists(bytes: Uint8Array, view: DataView): GeAiHints {
    const tagsByStageFlag = new Map<number, number[]>();
    const exitPads: number[] = [];
    const ailistsAt = view.getUint32(O['stagesetup.ailists']);
    if (ailistsAt === 0 || ailistsAt >= bytes.length) return { tagsByStageFlag, exitPads };

    for (let entry = ailistsAt; entry + SIZES.AIListRecord <= bytes.length; entry += SIZES.AIListRecord) {
        const listOff = view.getUint32(entry + O['AIListRecord.ailist']);
        const listId = view.getInt32(entry + O['AIListRecord.ID']);
        if (listOff === 0) break;
        if (listId < BG_AILIST_MIN_ID || listOff >= bytes.length) continue;

        const tags = new Set<number>();
        const flagsSet = new Set<number>();
        let lastBondPad: number | null = null;
        let exitsStage = false;

        for (let pc = listOff; pc < bytes.length; ) {
            const op = bytes[pc] ?? AI_END_LIST;
            const len = cmdLength(bytes, pc);
            if (op === AI_END_LIST || pc + len > bytes.length) break;
            if (
                op === AI_GADGET_ON_OBJ ||
                op === AI_OBJ_ACTIVATED ||
                op === AI_OBJ_NOT_DESTROYED ||
                op === AI_OBJ_EXISTS
            ) {
                tags.add(bytes[pc + 1] ?? 0);
            } else if (op === AI_ITEM_ATTACHED_OBJ) {
                tags.add(bytes[pc + 2] ?? 0);
            } else if (op === AI_SET_OBJ_BITFIELD) {
                flagsSet.add(view.getInt32(pc + 1));
            } else if (op === AI_BOND_IN_ROOM_PAD) {
                lastBondPad = view.getUint16(pc + 1);
            } else if (op === AI_DIST_TO_PAD_LT) {
                lastBondPad = view.getUint16(pc + 3);
            } else if (op === AI_TRIGGER_EXIT || op === AI_EXIT_LEVEL) {
                exitsStage = true;
            }
            pc += len;
        }

        if (tags.size > 0 && flagsSet.size > 0) {
            for (const bit of flagsSet) {
                const prev = tagsByStageFlag.get(bit) ?? [];
                tagsByStageFlag.set(bit, [...new Set([...prev, ...tags])]);
            }
        }
        if (exitsStage && lastBondPad !== null && !exitPads.includes(lastBondPad)) {
            exitPads.push(lastBondPad);
        }
    }

    return { tagsByStageFlag, exitPads };
}

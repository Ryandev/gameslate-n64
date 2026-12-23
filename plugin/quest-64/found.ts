import { CHEST_COUNT, SPIRIT_COUNT } from './things.js';

/*
 * The spirits taken and chests opened: a bit for each number (things.ts), bit n & 7 of byte n >> 3.
 * The game clears both for a new game (func_80011B40, func_800121F0) and copies both to and from
 * the Controller Pak (the loops at 0x8002E360 and 0x8002E38C). The decomp names neither.
 */
export const CHESTS_OPENED = { address: 0x800869d8, bytes: 32 } as const;
export const SPIRITS_TAKEN = { address: 0x80086ae8, bytes: 16 } as const;

export const chestFlag = (number: number) => `chest_${number}`;
export const spiritFlag = (number: number) => `spirit_${number}`;

const isSet = (bits: readonly number[], n: number) => (((bits[n >> 3] ?? 0) >> (n & 7)) & 1) !== 0;

/** Each chest and spirit, by flag: whether the save has it. */
export function foundFlags(chests: readonly number[], spirits: readonly number[]): Record<string, boolean> {
    const flags: Record<string, boolean> = {};
    for (let n = 0; n < CHEST_COUNT; n++) flags[chestFlag(n)] = isSet(chests, n);
    for (let n = 0; n < SPIRIT_COUNT; n++) flags[spiritFlag(n)] = isSet(spirits, n);
    return flags;
}

import { raToGuest, type N64ValueBytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';

/*
 * A value in the console's memory: its guest address (0x80…, big-endian), size and sign. Fields
 * come from a decompilation's symbol map when one builds byte-identical to the ROM (a source), or
 * from a RetroAchievements code note (a lead: see the README), stored as RA writes it and
 * translated here. A note's size can be half the real variable (a 16-bit note on the low half of
 * an s32), so sizes come from a decompilation's declarations wherever there is one.
 */

export interface Field {
    guest: number;
    size: N64ValueBytes;
    signed: boolean;
}

/** A field from a decompilation's symbol map. */
export const symbol = (guest: number, size: N64ValueBytes, signed = false): Field => ({
    guest,
    size,
    signed,
});

/** A field from an RA code note at `ra` (an RDRAM offset in the emulator's little-endian words). */
export const raNote = (ra: number, size: N64ValueBytes, signed = false): Field => ({
    guest: raToGuest(ra, size),
    size,
    signed,
});

/** A field's value; null when it can't be read. */
export function readField(memory: GameMemory, f: Field): number | null {
    const buf = memory.read(BigInt(f.guest), f.size);
    if (!buf) return null;
    if (f.size === 1) return f.signed ? buf.readInt8(0) : buf.readUInt8(0);
    if (f.size === 2) return f.signed ? buf.readInt16BE(0) : buf.readUInt16BE(0);
    return f.signed ? buf.readInt32BE(0) : buf.readUInt32BE(0);
}

/** Three big-endian floats from `guest` (a Vec3f); null when they can't be read. */
export function readVec3f(memory: GameMemory, guest: number): [number, number, number] | null {
    const buf = memory.read(BigInt(guest), 12);
    return buf ? [buf.readFloatBE(0), buf.readFloatBE(4), buf.readFloatBE(8)] : null;
}

/** Whether every value was read: a half-read state is no state. */
export function isComplete<K extends string>(
    values: Record<K, number | null>,
): values is Record<K, number> {
    return Object.values<number | null>(values).every(v => v !== null);
}

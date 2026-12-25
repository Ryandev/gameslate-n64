import { guardNotNull, type Bytes, type EnemyActor } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';

/*
 * Where a foe's full health is. A spawn (func_80198DBC_ovl7, ovl7/enelib.c) sets its health from the
 * first word, an f32, of its kind's record; the lookup before it (func_80198914_ovl7, read from the
 * US ROM's code) leaves that record's address at +0x88 of the block D_800E1B50 holds for the slot.
 */
const SETUP_RECORD = 0x88;
const RAM_START = 0x80000000;
const RAM_END = 0x80800000;
const isRamPtr = (ptr: number) => ptr >= RAM_START && ptr < RAM_END;

/* The full health its kind's record gives, or undefined where the slot has no record */
function readFullHealth(memory: GameMemory, setup: number): number | undefined {
    if (!isRamPtr(setup)) return undefined;
    const record = memory.read(BigInt(setup + SETUP_RECORD), 4);
    guardNotNull(record, () => `Kirby 64's entity block at 0x${setup.toString(16)} doesn't read`);
    const at = record.readUInt32BE(0);
    if (!isRamPtr(at)) return undefined;
    const full = memory.read(BigInt(at), 4);
    guardNotNull(full, () => `Kirby 64's entity record at 0x${at.toString(16)} doesn't read`);
    return full.readFloatBE(0);
}

/* Whole numbers: a part of a point still stands, so it counts as one, and a hurt foe never reads full */
function wholeHealth(left: number, full: number | undefined): EnemyActor['health'] {
    if (full === undefined || !(full > 0) || !Number.isFinite(full) || left > full) return { left: Math.ceil(left) };
    const whole = Math.ceil(full);
    return { left: left < full && whole > 1 ? Math.min(Math.ceil(left), whole - 1) : Math.ceil(left), full: whole };
}

/** The HUD's boss gauge (f32 left, f32 full): the fight's own, whatever slots the boss's body and parts take. None with no gauge up or an empty one. */
export function gaugeHealth(gauge: Bytes): EnemyActor['health'] {
    const left = gauge.readFloatBE(0);
    const full = gauge.readFloatBE(4);
    return full > 0 && left > 0 && Number.isFinite(left) ? wholeHealth(left, full) : undefined;
}

/** A foe's health in whole numbers. None once it is beaten. */
export function foeHealth(memory: GameMemory, hp: number, setup: number): EnemyActor['health'] {
    if (!(hp > 0) || !Number.isFinite(hp)) return undefined;
    return wholeHealth(hp, readFullHealth(memory, setup));
}

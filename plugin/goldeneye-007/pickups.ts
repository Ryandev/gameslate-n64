import type { Condition } from '@gameslate/sdk';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';

/*
 * GoldenEye 007's placed pickups (body armour, keys, weapons and gadgets the stage setup puts on a
 * pad or in a crate) and the game's record that Bond took one, shared by the map pins (setup.ts)
 * and the reader (source.ts). The setup file's propdef records are the objects themselves: the
 * stage loads the file into RAM (g_CurrentSetup.propDefs) and the game writes each object's state
 * into its own record, so a pin's propdef index names the same record in the ROM and in RAM.
 *
 * Taking one (propPickupByPlayer, propobj.c) leaves one of two marks:
 * - freed: armour and an untagged weapon return TICKOP_FREE, and objFree sets obj->prop to NULL;
 * - held: a key, or a tagged object, returns TICKOP_GIVETOPLAYER, and propExecuteTickOperation
 *   reparents its prop to Bond's (chrpropReparent), so prop->parent is g_CurrentPlayer->prop.
 * Every other way an object is freed in solo play goes through RUNTIMEBITFLAG_REMOVE (objTick then
 * frees it): a destroyed object with PROPFLAG2 0x2000 (objExplode), an exploding grenade or mine
 * (a placed one detonates when shot, objApplyDamage), a projectile slot taken back or aged out
 * (projectileAllocate, objTick). objFree never clears the bit, so a freed object without it was
 * taken. A guard can only be handed a tagged object by its AI (AI_ChrEquipObject), which
 * reparents it to the guard, not to Bond.
 *
 * Three things the marks alone can't tell:
 * - never set up: objects skipped at this difficulty (prop.c: flags2 & 1 << (difficulty + 4)),
 *   and one domakedefaultobj couldn't place (getposstan failed), keep prop NULL from the start.
 *   objInit sets obj->model with obj->prop and objFree never clears it, so a set-up object has a
 *   model; one without has no flag.
 * - reused: with its 30 weapon slots busy, weaponCreate takes a setup COLLECTABLE record for a
 *   new weapon (setupFindObjForReuse, loadobjectmodel.c): one whose prop is NULL (a gun Bond
 *   took), else an unheld, offscreen one it frees first (a gun still lying there), and
 *   create_new_item_instance_of_model overwrites the record with a blank weapon (obj, pad,
 *   flags2 and runtime_bitflags all new). So the reader latches taken for the stage visit, and a
 *   record whose obj or pad no longer match the setup's has no flag unless already latched.
 */

/* sizeof each propdef type in words (sizepropdef's jump table, verified in the compiled
 * loadobjectmodel.o) */
export const PROPDEF_WORDS = [
    0, 64, 2, 32, 33, 32, 59, 33, 34, 7, 64, 149, 32, 54, 3, 1, 1, 32, 3, 4, 45, 34, 4, 4, 1, 2,
    2, 2, 2, 2, 4, 1, 4, 5, 1, 4, 32, 10, 4, 44, 45, 1, 32, 32, 5, 56, 7, 37,
] as const;

/* A stage's propdef list is a few hundred records; more is a pointer read mid-load. */
const MAX_PROPDEFS = 4096;

/*
 * ObjectRecord's fields. The probe takes offsetof without the record's first member, the 4-byte
 * `inherits PropDefHeaderRecord;` (an anonymous struct IDO keeps and clang drops), so each is the
 * probe's offset plus sizeof(PropDefHeaderRecord). Checked in the compiled propobj.o: objFree
 * loads prop with lw 0x10 and stores NULL there, and loads model with lw 0x14 but never stores
 * it; objInit stores model at 0x14 and prop at 0x10; objTick tests lw 0x64 with andi 0x4 (REMOVE);
 * propPickupByPlayer tests lw 0x64 with andi 0x10 (TAGGED).
 */
export const OBJECT = {
    obj: SIZES.PropDefHeaderRecord + O['ObjectRecord.obj'],
    pad: SIZES.PropDefHeaderRecord + O['ObjectRecord.pad'],
    flags: SIZES.PropDefHeaderRecord + O['ObjectRecord.flags'],
    flags2: SIZES.PropDefHeaderRecord + O['ObjectRecord.flags2'],
    prop: SIZES.PropDefHeaderRecord + O['ObjectRecord.prop'],
    model: SIZES.PropDefHeaderRecord + O['ObjectRecord.model'],
    runtimeBitflags: SIZES.PropDefHeaderRecord + O['ObjectRecord.runtime_bitflags'],
    /* the header's own field, so the probe's offset is the record's: objGetDestroyedLevel's lbu 0x2 */
    state: O['PropDefHeaderRecord.state'],
    /* objGetDestroyedLevel's lwc1 0x70 */
    maxdamage: SIZES.PropDefHeaderRecord + O['ObjectRecord.maxdamage'],
} as const;

/* RUNTIMEBITFLAG_REMOVE: the third name in bondconstants.h's BITFLAG(RUNTIMEBITFLAG, …) list,
 * 1 << 2; the macro expands only under IDO (__sgi), so the probe can't fold it. objTick's andi 0x4. */
export const RUNTIMEBITFLAG_REMOVE = 0x4;

/** The propdef types Bond picks up (objIsCollectable's, less magazines, ammo boxes and hats,
 * which the map doesn't pin). */
export const PICKUP_TYPES: ReadonlySet<number> = new Set([C.PROPDEF_ARMOUR, C.PROPDEF_KEY, C.PROPDEF_COLLECTABLE]);

export interface PropDefSlot {
    /** the record's index in the list (setupCommandGetObject's) */
    index: number;
    /** its byte offset from the list's start */
    at: number;
    type: number;
}

/** Walks a propdef list to PROPDEF_END, given the type byte of the record at a byte offset from
 * the list's start (null when it can't be read, which makes the walk null). */
export function walkPropDefs(typeAt: (at: number) => number | null): PropDefSlot[] | null {
    const slots: PropDefSlot[] = [];
    let at = 0;
    for (let index = 0; index < MAX_PROPDEFS; index++) {
        const type = typeAt(at);
        if (type === null) return null;
        if (type === C.PROPDEF_END) return slots;
        const words = PROPDEF_WORDS[type];
        if (!words) throw new Error(`GoldenEye 007 propdef ${index} has unknown type ${type}`);
        slots.push({ index, at, type });
        at += words * 4;
    }
    throw new Error(`GoldenEye 007's propdef list has no end in ${MAX_PROPDEFS} records`);
}

/** A placed pickup's record as read. */
export interface PickupRead {
    index: number;
    /** flags2 as the setup file has it (the walk keeps it: a reused record gets new ones) */
    flags2: number;
    /** obj->prop: 0 once freed (or never set up) */
    prop: number;
    /** obj->model: 0 until objInit sets the object up */
    model: number;
    runtimeBitflags: number;
    /** prop->parent, when prop is set */
    parent?: number;
    /** obj or pad differ from the setup's: weaponCreate took the record for another weapon */
    reused: boolean;
}

/** Whether the setup makes the object at this difficulty (prop.c's per-difficulty skip). */
export const setUpAt = (flags2: number, difficulty: number) => (flags2 & (1 << (difficulty + 4))) === 0;

/** Whether Bond took it: freed without the REMOVE mark, or held by Bond's prop; undefined for a
 * record that was never set up or now holds another weapon. */
export function pickupTaken(o: PickupRead, bondProp: number): boolean | undefined {
    if (o.reused || o.model === 0) return undefined;
    if (o.prop === 0) return (o.runtimeBitflags & RUNTIMEBITFLAG_REMOVE) === 0;
    return o.parent === bondProp;
}

/** The flag a stage's pickup is reported under: by stage (LEVELID) and propdef index. */
export const takenFlag = (level: number, index: number) => `taken_${level}_${index}`;

/** A pickup pin's collectedBy. */
export const pickupCollectedBy = (level: number, index: number): Condition => ({ flag: takenFlag(level, index) });

/** The stage's taken flags, one per pickup the setup made at this difficulty: taken once seen
 * taken this visit (`latched`), else as its record reads, else none. */
export function takenFlags(
    level: number,
    difficulty: number,
    pickups: { bondProp: number; objects: readonly PickupRead[]; latched: ReadonlySet<number> },
): Record<string, boolean> {
    const out: Record<string, boolean> = {};
    for (const o of pickups.objects) {
        if (!setUpAt(o.flags2, difficulty)) continue;
        const taken = pickups.latched.has(o.index) || pickupTaken(o, pickups.bondProp);
        if (taken !== undefined) out[takenFlag(level, o.index)] = taken;
    }
    return out;
}

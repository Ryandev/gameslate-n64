import { evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import {
    OBJECT,
    PROPDEF_WORDS,
    pickupCollectedBy,
    pickupTaken,
    RUNTIMEBITFLAG_REMOVE,
    takenFlag,
    takenFlags,
    walkPropDefs,
    type PickupRead,
} from './pickups.js';

const BOND_PROP = 0x80210000;
const CRATE_PROP = 0x80220000;
const GUARD_PROP = 0x80230000;
const IN_WORLD = 0x80240000;
const RUNTIMEBITFLAG_TAGGED = 0x10;
const DONT_LOAD_AGENT = 1 << (C.DIFFICULTY_AGENT + 4);

const pickup = (o: Partial<PickupRead>): PickupRead => ({ index: 7, flags2: 0, prop: IN_WORLD, runtimeBitflags: 0, parent: 0, ...o });

describe('GoldenEye 007 pickups', () => {
    it('reads ObjectRecord where the compiled code does, past the header the probe drops', () => {
        /* objFree: lw/sw 0x10 (prop); objTick: lw 0x64, andi 0x4 (REMOVE); setup flags 0x8, flags2 0xc */
        expect(OBJECT).toEqual({ flags: 0x8, flags2: 0xc, prop: 0x10, runtimeBitflags: 0x64 });
        expect(RUNTIMEBITFLAG_REMOVE).toBe(0x4);
    });

    it.each([
        ['lying where the setup put it', pickup({}), false],
        ['freed by Bond taking it (armour, an untagged weapon)', pickup({ prop: 0, parent: undefined }), true],
        ['freed by Bond taking it, tagged for the AI', pickup({ prop: 0, parent: undefined, runtimeBitflags: RUNTIMEBITFLAG_TAGGED }), true],
        ['freed after the REMOVE mark (blown up, a projectile slot taken back)', pickup({ prop: 0, parent: undefined, runtimeBitflags: RUNTIMEBITFLAG_REMOVE }), false],
        ['held by Bond (a key, a tagged object)', pickup({ parent: BOND_PROP }), true],
        ['still inside its crate', pickup({ parent: CRATE_PROP }), false],
        ['handed to a guard by its AI', pickup({ parent: GUARD_PROP }), false],
    ])('reads a pickup %s', (_, o, taken) => {
        expect(pickupTaken(o, BOND_PROP)).toBe(taken);
    });

    it('gives a flag per pickup the setup made at this difficulty, none for one it skipped', () => {
        const objects = [pickup({ index: 3, prop: 0, parent: undefined }), pickup({ index: 9 }), pickup({ index: 12, flags2: DONT_LOAD_AGENT, prop: 0, parent: undefined })];
        expect(takenFlags(C.LEVELID_DAM, C.DIFFICULTY_AGENT, { bondProp: BOND_PROP, objects })).toEqual({ taken_33_3: true, taken_33_9: false });
        expect(takenFlags(C.LEVELID_DAM, C.DIFFICULTY_SECRET, { bondProp: BOND_PROP, objects })).toEqual({ taken_33_3: true, taken_33_9: false, taken_33_12: true });
    });

    it("collects a pin by its stage's flag, unknown where the flag isn't streamed", () => {
        const state = (flags: GameState['flags']): GameState => ({ phase: 'in_stage', provenance: { source: 'ram', asOf: 0 }, locationId: 'dam', position: null, inventory: [], equipped: null, objectives: {}, flags, counters: {} });
        const cond = pickupCollectedBy(C.LEVELID_DAM, 5);
        expect(cond).toEqual({ flag: takenFlag(C.LEVELID_DAM, 5) });
        expect(evaluate(cond, state({ taken_33_5: true }))).toBe('met');
        expect(evaluate(cond, state({ taken_33_5: false }))).toBe('unmet');
        /* another stage's pickup with the same index, and the menus */
        expect(evaluate(cond, state({ taken_34_5: true }))).toBe('unknown');
        expect(evaluate(cond, state({}))).toBe('unknown');
    });

    describe('the propdef walk', () => {
        const list = (types: number[]) => {
            const at = new Map<number, number>();
            let off = 0;
            for (const t of types) {
                at.set(off, t);
                off += (PROPDEF_WORDS[t] ?? 1) * 4;
            }
            return (o: number) => at.get(o) ?? 0xff;
        };

        it('steps each record by its type, to the end', () => {
            const walked = walkPropDefs(list([C.PROPDEF_GUARD, C.PROPDEF_ARMOUR, C.PROPDEF_COLLECTABLE, C.PROPDEF_END]));
            expect(walked).toEqual([
                { index: 0, at: 0, type: C.PROPDEF_GUARD },
                { index: 1, at: PROPDEF_WORDS[C.PROPDEF_GUARD] * 4, type: C.PROPDEF_ARMOUR },
                { index: 2, at: (PROPDEF_WORDS[C.PROPDEF_GUARD] + PROPDEF_WORDS[C.PROPDEF_ARMOUR]) * 4, type: C.PROPDEF_COLLECTABLE },
            ]);
        });

        it('is unread when a record is', () => {
            expect(walkPropDefs(o => (o === 0 ? C.PROPDEF_KEY : null))).toBeNull();
        });

        it('refuses a type it has no size for, and a list with no end', () => {
            expect(() => walkPropDefs(() => 0)).toThrow(/unknown type 0/);
            expect(() => walkPropDefs(() => C.PROPDEF_KEY)).toThrow(/no end/);
        });
    });
});

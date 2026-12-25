import { GameStateSchema } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { classifyChrs, readChrs, type GeChr } from './chrs.js';

const GUARD_BODY = 37;

const chr = (c: Partial<GeChr>): GeChr => ({
    slot: 0,
    chrnum: 7,
    bodynum: GUARD_BODY,
    actionType: 1,
    flags: 0,
    damage: 0,
    maxDamage: 4,
    pos: [1, 2, 3],
    ...c,
});
const shown = (c: Partial<GeChr>, stageNum: number = C.LEVELID_DAM) => classifyChrs([chr(c)], stageNum);
const fight = (c: Partial<GeChr>, stageNum?: number) => shown(c, stageNum).map(({ health, boss }) => ({ health, boss }));
const ordinary = (health: { left: number; full: number } | undefined) => [{ health, boss: undefined }];

describe("GE-08: an enemy's health on the Map", () => {
    it.each<[string, Partial<GeChr>, number, number]>([
        ['unhurt', {}, 50, 50],
        ['hurt', { damage: 1.5 }, 32, 50],
        ['as tough as Bond, half gone', { damage: 4, maxDamage: 8 }, 50, 100],
        ["with a sliver left, which isn't none", { damage: Math.fround(3.99) }, 1, 50],
        ['shot dead and not fallen yet', { damage: 9 }, 0, 50],
        /* the scripts' tenths, as the game multiplies and stores them */
        ['set in tenths', { maxDamage: Math.fround(170 * Math.fround(0.1)) }, 213, 213],
        ['set in tenths, to a whole', { maxDamage: Math.fround(44 * Math.fround(0.1)) }, 55, 55],
    ])("is on the scale of Bond's own bar: %s", (_, c, left, full) => {
        expect(fight(c)).toEqual(ordinary({ left, full }));
    });

    it('leaves armour out: full while it lasts, and falling once it is gone', () => {
        expect(fight({ damage: -30 })).toEqual(ordinary({ left: 50, full: 50 }));
        expect(fight({ damage: -0.1 })).toEqual(ordinary({ left: 50, full: 50 }));
        expect(fight({ damage: 0.4 })).toEqual(ordinary({ left: 45, full: 50 }));
    });

    it.each<[string, Partial<GeChr>]>([
        ['one with no health to lose', { maxDamage: 0 }],
        ['a damage that is no number', { damage: NaN }],
        ['a full amount that is no number', { maxDamage: NaN }],
        ['an endless full amount', { maxDamage: Infinity }],
    ])('shows the enemy with none for %s', (_, c) => {
        expect(fight(c)).toEqual(ordinary(undefined));
    });

    it.each<[string, Partial<GeChr>]>([
        ['a civilian', { flags: C.CHRFLAG_COUNT_DEATH_AS_CIVILIAN }],
        ['Natalya', { bodynum: C.BODY_Natalya_Skirt }],
    ])('has none for %s', (_, c) => {
        const [actor, ...rest] = shown({ damage: 2, ...c });
        expect(rest).toEqual([]);
        expect(actor?.side).toBe('npc');
        expect(actor).not.toHaveProperty('health');
    });

    it.each([C.ACT_DIE, C.ACT_DEAD])('has no dead enemy (action %i)', actionType => {
        expect(shown({ damage: 4, actionType })).toEqual([]);
    });

    it('is what the sdk takes', () => {
        const enemies = shown({ damage: 1.234, maxDamage: 28.0000019 }).map(({ side: _side, ...a }) => a);
        expect(GameStateSchema.shape.enemies.safeParse(enemies).success).toBe(true);
    });
});

describe("GE-09: a boss's bar", () => {
    const BOSSES: [string, number, number][] = [
        ['Xenia', C.LEVELID_JUNGLE, C.BODY_Xenia],
        ['Trevelyan', C.LEVELID_CRADLE, C.BODY_Trevelyan_Janus],
        ['Jaws', C.LEVELID_AZTEC, C.BODY_Jaws],
        ['Baron Samedi', C.LEVELID_EGYPT, C.BODY_Baron_Samedi],
    ];

    it.each(BOSSES)('is up for %s once hurt, not while unhurt or in armour', (label, stage, bodynum) => {
        const boss = { bodynum, maxDamage: 8 };
        expect(shown(boss, stage)).toMatchObject([{ label, health: { left: 100, full: 100 } }]);
        expect(shown(boss, stage)[0]).not.toHaveProperty('boss');
        expect(shown({ ...boss, damage: -12 }, stage)[0]).not.toHaveProperty('boss');
        expect(shown({ ...boss, damage: 2 }, stage)).toMatchObject([{ label, health: { left: 75, full: 100 }, boss: true }]);
    });

    it.each(BOSSES)("is no guard's there, nor %s's in another mission", (_, stage, bodynum) => {
        expect(fight({ damage: 2 }, stage)).toEqual(ordinary({ left: 25, full: 50 }));
        expect(fight({ bodynum, damage: 2 }, C.LEVELID_TRAIN)).toEqual(ordinary({ left: 25, full: 50 }));
    });
});

describe('the characters in RAM', () => {
    const SLOTS = 0x80250000;
    const PROP = 0x80260000;
    const FIRST = { damage: 1.5, maxDamage: 4 };
    const SECOND = { damage: -20, maxDamage: 50 };
    const seeded = () => {
        const c = console64('NGEE.0');
        c.write(S.g_ChrSlots, 4, SLOTS);
        c.write(S.g_NumChrSlots, 4, 2);
        [FIRST, SECOND].forEach((f, i) => {
            const at = SLOTS + i * SIZES.ChrRecord;
            c.write(at + O['ChrRecord.chrnum'], 2, i + 1);
            c.write(at + O['ChrRecord.model'], 4, 0x80270000);
            c.write(at + O['ChrRecord.prop'], 4, PROP + i * SIZES.PropRecord);
            c.writeFloat(at + O['ChrRecord.damage'], f.damage);
            c.writeFloat(at + O['ChrRecord.maxdamage'], f.maxDamage);
        });
        return c.memory;
    };

    it("reads each one's damage and the damage that kills, from its own slot", () => {
        expect(readChrs(seeded())).toMatchObject([
            { chrnum: 1, ...FIRST },
            { chrnum: 2, ...SECOND },
        ]);
    });

    it.each([
        ['the slot table', SLOTS],
        ["a character's place", PROP + SIZES.PropRecord + O['PropRecord.pos']],
        ["a character's stand tile", PROP + O['PropRecord.stan']],
    ])('reads nothing when %s fails', (_, address) => {
        const memory = seeded();
        const blocked: GameMemory = { ...memory, read: (where, n) => (where === BigInt(address) ? null : memory.read(where, n)) };
        expect(readChrs(blocked)).toBeNull();
    });
});

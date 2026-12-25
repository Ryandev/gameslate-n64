import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { q64Pack } from './pack.js';
import { MODE, q64Source } from './source.js';

/*
 * Q64BAR-01 to Q64BAR-03: a battle and the player's experience in the console's memory, read through
 * the pack's own session. The amounts are made up: the game's are read from its own table.
 */

/* the game's experience a level, as source.ts reads it */
const EXP_TABLE = 0x80053d3c;
const ENEMY_COUNT = 0x8007c990;
const ENEMIES = 0x8007c998;
const SLOTS = 6;

function playing() {
    const c = console64('NETE.0');
    c.write(S.gGameMode, 2, MODE.GAMEPLAY);
    for (let i = 0; i < SLOTS; i++) c.write(ENEMIES + i * SIZES.EnemyAction + O['EnemyAction.battleData'] + O['MonsterBattleData.monster_id'], 2, -1);
    /* a different amount a level, so the row read is this level's */
    for (let level = 0; level < 100; level++) c.write(EXP_TABLE + level * 4, 4, 500 + level);
    return c;
}
const poll = (memory: GameMemory) => q64Source.createSession(memory)?.poll();

/* the area's own monsters, and the bosses' eight rows */
const AREA_ROWS = 0x80210000;
const BOSS_ROWS = 0x803a9f20;
const ROW = SIZES.MonsterBaseData;
/* the slot's field after its HP: its magic, which spells take from and add to */
const MAGIC = 0xc;

interface Foe {
    slot: number;
    hp: number;
    maxHp: number;
    row?: number;
}
function fighting(foes: readonly Foe[]) {
    const c = playing();
    c.write(ENEMY_COUNT, 4, foes.length);
    for (const { slot, hp, maxHp, row = AREA_ROWS + slot * ROW } of foes) {
        const at = ENEMIES + slot * SIZES.EnemyAction;
        c.write(at + O['EnemyAction.battleData'] + O['MonsterBattleData.monster_id'], 2, 5);
        c.write(at + O['EnemyAction.currHP'], 2, hp);
        c.write(at + MAGIC, 2, 2);
        c.write(at + O['EnemyAction.monBaseData'], 4, row | 0);
        c.write(row + O['MonsterBaseData.maxHP'], 2, maxHp);
    }
    return c.memory;
}
const battle = (foes: readonly Foe[]) => poll(fighting(foes))?.enemies?.map(e => [e.id, e.health]);

describe("Q64BAR-01: a battle's monsters have their health", () => {
    it('is what each has left of what its kind has, not of its magic', () => {
        expect(
            battle([
                { slot: 1, hp: 40, maxHp: 40 },
                { slot: 3, hp: 1, maxHp: 25 },
            ]),
        ).toEqual([
            ['monster-1', { left: 40, full: 40 }],
            ['monster-3', { left: 1, full: 25 }],
        ]);
    });

    it('drops a felled one, falling and then gone, and the other keeps its own mark', () => {
        const other = { slot: 1, hp: 3, maxHp: 25 };
        const mark = [['monster-1', { left: 3, full: 25 }]];
        expect(battle([{ slot: 0, hp: 0, maxHp: 40 }, other])).toEqual(mark);
        expect(battle([other])).toEqual(mark);
    });

    it('has no full amount where the row holds none', () => {
        expect(battle([{ slot: 0, hp: 4, maxHp: 0 }])).toEqual([['monster-0', { left: 4 }]]);
    });

    it("gives no state while a monster's row cannot be read", () => {
        const memory = fighting([{ slot: 0, hp: 4, maxHp: 9 }]);
        const blocked: GameMemory = { ...memory, read: (at, n) => (at === BigInt(AREA_ROWS + O['MonsterBaseData.maxHP']) ? null : memory.read(at, n)) };
        expect(poll(memory)?.enemies).toHaveLength(1);
        expect(poll(blocked)).toBeNull();
    });
});

describe('Q64BAR-03: a boss in its battle', () => {
    const only = (row: number) => poll(fighting([{ slot: 0, hp: 90, maxHp: 100, row }]))?.enemies?.[0];

    it.each([0, 7])('is marked, whichever of the eight it is (%i)', i => {
        expect(only(BOSS_ROWS + i * ROW)).toMatchObject({ label: 'Boss', boss: true, health: { left: 90, full: 100 } });
    });

    it('is no other monster', () => {
        for (const row of [AREA_ROWS, BOSS_ROWS - ROW, BOSS_ROWS + 8 * ROW]) {
            expect(only(row)?.label).toBe('Monster');
            expect(only(row)).not.toHaveProperty('boss');
        }
    });

    it('is not on the Map before the battle puts it in a slot', () => {
        expect(battle([])).toEqual([]);
    });
});

function growth(level: number, exp: number) {
    const c = playing();
    c.write(S.gPlayerMainData + O['PlayerMainData.spiritLevel'], 1, level);
    c.write(S.gPlayerMainData + O['PlayerMainData.exp'], 4, exp);
    return c;
}

describe('Q64BAR-02: what the next spirit level needs', () => {
    it.each([
        ['nothing earned', 0, 0, { expToNext: 500, expStep: 500 }],
        ['part of a level', 7, 100, { expToNext: 407, expStep: 507 }],
        ['one short', 7, 506, { expToNext: 1, expStep: 507 }],
        ['the last level there is', 97, 1, { expToNext: 596, expStep: 597 }],
    ])('%s', (_, level, exp, expected) => {
        expect(poll(growth(level, exp).memory)?.counters).toMatchObject({ exp, ...expected });
    });

    it('sends nothing while a level is earned and not yet given', () => {
        const counters = poll(growth(7, 507).memory)?.counters;
        expect(counters?.exp).toBe(507);
        expect(counters).not.toHaveProperty('expToNext');
        expect(counters).not.toHaveProperty('expStep');
    });

    it('is the top level once the game takes no more', () => {
        const counters = poll(growth(98, 0).memory)?.counters;
        expect(counters?.expToNext).toBe(0);
        expect(counters).not.toHaveProperty('expStep');
    });

    it('is what the level bar reads', () => {
        expect(q64Pack.catalogue.levelProgress).toEqual({ toNext: 'expToNext', step: 'expStep' });
    });

    it('gives no state while the table cannot be read', () => {
        const { memory } = growth(7, 100);
        const blocked: GameMemory = { ...memory, read: (at, n) => (at === BigInt(EXP_TABLE + 7 * 4) ? null : memory.read(at, n)) };
        expect(poll(memory)).not.toBeNull();
        expect(poll(blocked)).toBeNull();
    });
});

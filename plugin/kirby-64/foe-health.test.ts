import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { ADDRESSES as A, kirby64Source, STATE } from './source.js';

const JOB = { kirby: 0x12, enemy: 0x17, rival: 0x18, boss: 0x19, helper: 0x20, miniBoss: 0x21 };
const setupAt = (slot: number) => 0x80300000 + slot * 0x100;
const recordAt = (slot: number) => 0x80310000 + slot * 0x100;

/** A room in play with Kirby and `foes` in slots 1 up; `full` null gives a slot no record. */
function room(foes: ReadonlyArray<{ job: number; hp: number; full: number | null; action?: number; gone?: boolean }>, gauge: { left: number; full: number } = { left: 0, full: 0 }) {
    const c = console64('NK4E.0');
    c.write(A.gGameState, 4, STATE.LEVEL);
    c.write(A.stageSubstate, 4, 1);
    c.writeFloat(A.gKirbyHp, 6);
    c.write(A.trackJobs, 4, JOB.kirby);
    c.write(A.trackGObjs, 4, 0x80210000);
    c.writeFloat(A.bossGauge, gauge.left);
    c.writeFloat(A.bossGauge + 4, gauge.full);
    foes.forEach(({ job, hp, full, action = 0, gone = false }, i) => {
        const slot = i + 1;
        c.write(A.trackJobs + slot * 4, 4, job);
        c.write(A.trackGObjs + slot * 4, 4, gone ? 0 : 0x80210000 + slot * 0x100);
        c.write(A.trackAction + slot, 1, action);
        c.writeFloat(A.trackHp + slot * 4, hp);
        c.write(A.trackSetup + slot * 4, 4, setupAt(slot));
        if (full === null) return;
        c.write(setupAt(slot) + 0x88, 4, recordAt(slot));
        c.writeFloat(recordAt(slot), full);
    });
    return c.memory;
}

const poll = (memory: ReturnType<typeof room>) => kirby64Source.createSession(memory)?.poll();
const foes = (memory: ReturnType<typeof room>) => poll(memory)?.enemies?.map(({ id, health, boss }) => ({ id, health, boss }));

describe("Kirby 64: foes' health", () => {
    it('K64FIGHT-01: a foe has the health it has left and what its kind begins with; a beaten one has none', () => {
        const memory = room([
            { job: JOB.enemy, hp: 1, full: 1 },
            { job: JOB.enemy, hp: 11, full: 30 },
            { job: JOB.enemy, hp: 0.25, full: 30 },
            { job: JOB.enemy, hp: 0, full: 30 },
            { job: JOB.enemy, hp: 2, full: null },
            { job: JOB.enemy, hp: 29.5, full: 30 },
            { job: JOB.enemy, hp: 0.5, full: 1 },
            { job: JOB.enemy, hp: 6, full: 4 },
        ]);
        expect(foes(memory)).toEqual([
            { id: 'enemy-1', health: { left: 1, full: 1 }, boss: undefined },
            { id: 'enemy-2', health: { left: 11, full: 30 }, boss: undefined },
            { id: 'enemy-3', health: { left: 1, full: 30 }, boss: undefined },
            { id: 'enemy-4', health: undefined, boss: undefined },
            { id: 'enemy-5', health: { left: 2 }, boss: undefined },
            { id: 'enemy-6', health: { left: 29, full: 30 }, boss: undefined },
            { id: 'enemy-7', health: { left: 1, full: 1 }, boss: undefined },
            { id: 'enemy-8', health: { left: 6 }, boss: undefined },
        ]);
    });

    it("K64FIGHT-02: a boss has the HUD gauge's health on its body, its parts none, and helpers none", () => {
        /* the slots' own health disagrees with the gauge, as Whispy Woods' does: the gauge is the fight's */
        const fight = [
            { job: JOB.enemy, hp: 1, full: 1 },
            { job: JOB.boss, hp: 3, full: 3 },
            { job: JOB.boss, hp: 1, full: 1, action: 3 },
            { job: JOB.helper, hp: 5, full: 5 },
        ];
        const with4 = (gauge: { left: number; full: number }) => foes(room(fight, gauge));
        const others = { first: { id: 'enemy-1', health: { left: 1, full: 1 }, boss: undefined }, part: { id: 'enemy-3', health: undefined, boss: undefined } };
        expect(with4({ left: 4, full: 6 })).toEqual([others.first, { id: 'enemy-2', health: { left: 4, full: 6 }, boss: true }, others.part]);
        /* before the gauge is up, and once it is empty */
        for (const gauge of [{ left: 0, full: 0 }, { left: 0, full: 6 }]) expect(with4(gauge)).toEqual([others.first, { id: 'enemy-2', health: undefined, boss: undefined }, others.part]);
        /* the body can take a later slot than its parts, and leave action 0 before they do */
        const part = { job: JOB.boss, hp: 4, full: 4, action: 4 };
        expect(foes(room([part, { ...part, action: 0 }], { left: 7, full: 12 }))).toEqual([{ id: 'enemy-1', health: undefined, boss: undefined }, { id: 'enemy-2', health: { left: 7, full: 12 }, boss: true }]);
        expect(foes(room([{ ...part, action: 1 }, part], { left: 7, full: 12 }))).toEqual([{ id: 'enemy-1', health: { left: 7, full: 12 }, boss: true }, { id: 'enemy-2', health: undefined, boss: undefined }]);
        /* a slot left behind by a boss that has gone holds nothing */
        expect(foes(room([{ ...part, action: 0, gone: true }, { ...part, action: 1 }], { left: 7, full: 12 }))).toEqual([{ id: 'enemy-2', health: { left: 7, full: 12 }, boss: true }]);
        expect(poll(room([{ ...part, action: 0 }, { job: JOB.rival, hp: 1, full: 1 }]))?.enemies?.map(e => e.label)).toEqual(['Boss', 'Rival Boss']);
        /* a mini-boss's marker has none: the monster is the first enemy slot, out of the gauge's full amount, not its kind's; a foe beside it keeps its own */
        const mini = (hp: number) => foes(room([{ job: JOB.miniBoss, hp: 0, full: null }, { job: JOB.enemy, hp, full: 4 }, { job: JOB.enemy, hp: 1, full: 1 }], { left: 1, full: 6 }))?.map(foe => foe.health);
        expect(mini(1)).toEqual([undefined, { left: 1, full: 6 }, { left: 1, full: 1 }]);
        /* a wave's gauge counts its foes: the last one standing keeps its own */
        const wave = [{ job: JOB.miniBoss, hp: 0, full: null }, { job: JOB.enemy, hp: 1, full: 1 }];
        expect(foes(room(wave, { left: 1, full: 8 }))?.[1]?.health).toEqual({ left: 1, full: 1 });
        /* the gauge is about something else */
        expect(mini(3)).toEqual([undefined, { left: 3, full: 4 }, { left: 1, full: 1 }]);
        expect(foes(room([{ job: JOB.rival, hp: 9, full: 9 }], { left: 2, full: 9 }))).toEqual([{ id: 'enemy-1', health: { left: 2, full: 9 }, boss: true }]);
        expect(poll(room(fight))?.npcs).toEqual([expect.not.objectContaining({ health: expect.anything() })]);
    });

    it("K64FIGHT-01: a read that fails shows nobody, or stops the sample where the game's own pointer led", () => {
        const memory = room([{ job: JOB.enemy, hp: 40, full: 60 }]);
        const blocking = (at: number) => ({ ...memory, read: (address: bigint, n: number) => (address === BigInt(at) ? null : memory.read(address, n)) });
        expect(foes(memory)).toHaveLength(1);
        for (const at of [A.trackHp, A.trackSetup, A.bossGauge, A.trackAction]) expect(poll(blocking(at)), `0x${at.toString(16)}`).toMatchObject({ position: null });
        for (const at of [A.trackHp, A.trackSetup, A.bossGauge, A.trackAction]) expect(foes(blocking(at))).toBeUndefined();
        expect(() => poll(blocking(setupAt(1) + 0x88))).toThrow(/entity block at 0x80300100 doesn't read/);
        expect(() => poll(blocking(recordAt(1)))).toThrow(/entity record at 0x80310100 doesn't read/);
    });
});

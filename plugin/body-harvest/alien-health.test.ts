import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { CONSTANTS as C, OFFSETS, SIZES, SYMBOLS } from './addresses.js';
import { healthOf } from './alien-health.js';
import { bodyHarvestSource } from './source.js';

const VEHICLE_AT = 0x80300000;
const FULL = { sniper: 75, boss: 5000, part: 700, daisy: 90 };
const SNIPER = 9;

/** Play in `level`, with `aliens` in the slots and every type above given a full amount. */
function playing(level: number, aliens: ReadonlyArray<{ type: number; hp: number; flags?: number }>) {
    const c = console64('NBHE.0');
    c.write(SYMBOLS.gameplayMode, 4, C.GAMEPLAY_MODE_NORMAL);
    c.write(SYMBOLS.currentLevel, 4, level);
    c.write(SYMBOLS.D_80052B34, 4, VEHICLE_AT | 0);
    const type = (index: number, full: number) => c.write(SYMBOLS.alienTypes + index * SIZES.AlienType + OFFSETS['AlienType.unk3A'], 2, full);
    type(SNIPER, FULL.sniper);
    type(C.ALIEN_TYPE_BOSS, FULL.boss);
    for (const part of [0x1c, 0x1d, 0x1e, 0x1f, 0x22]) type(part, FULL.part);
    type(0x23, FULL.daisy);
    aliens.forEach(({ type: typeIndex, hp, flags = 0 }, i) => {
        const at = SYMBOLS.alienInstances + i * SIZES.AlienInstance;
        c.write(at + OFFSETS['AlienInstance.typeIndex'], 1, typeIndex);
        c.write(at + OFFSETS['AlienInstance.hitPoints'], 2, hp);
        c.write(at + OFFSETS['AlienInstance.flags'], 4, flags);
    });
    return c.memory;
}

const enemies = (memory: ReturnType<typeof playing>) => bodyHarvestSource.createSession(memory)?.poll()?.enemies?.map(({ id, health, boss }) => ({ id, health, boss }));

describe("Body Harvest: the aliens' health", () => {
    it("BHFIGHT-01: a live alien has the hit points it has left and what its type starts with; a dead one is off the Map", () => {
        const memory = playing(C.LEVEL_JAVA, [
            { type: SNIPER, hp: 29 },
            { type: SNIPER, hp: FULL.sniper },
            { type: SNIPER, hp: 0 },
            { type: SNIPER, hp: -17 },
            { type: SNIPER, hp: 40, flags: C.ALIEN_FLAG_DEAD },
        ]);
        expect(enemies(memory)).toEqual([
            { id: 'alien-0', health: { left: 29, full: FULL.sniper }, boss: undefined },
            { id: 'alien-1', health: { left: FULL.sniper, full: FULL.sniper }, boss: undefined },
        ]);
    });

    it('BHFIGHT-01: humans, and Daisy in Greece, have none', () => {
        const memory = playing(C.LEVEL_GREECE, [{ type: C.ALIEN_TYPE_HUMAN, hp: 10 }, { type: 0x23, hp: 50 }]);
        const state = bodyHarvestSource.createSession(memory)?.poll();
        expect(state?.npcs).toEqual([{ id: 'alien-0', label: 'Human', x: 0, y: 0, z: 0 }]);
        expect(state?.enemies).toEqual([{ id: 'alien-1', label: 'Alien', x: 0, y: 0, z: 0 }]);
        /* the same number is another alien in another level */
        expect(enemies(playing(C.LEVEL_JAVA, [{ type: 0x23, hp: 50 }]))).toEqual([{ id: 'alien-0', health: { left: 50, full: FULL.daisy }, boss: undefined }]);
    });

    it('BHFIGHT-01: a type with no full amount sends what is left alone', () => {
        expect(healthOf({ typeIndex: 0x30, hitPoints: 30 }, [], C.LEVEL_JAVA)).toEqual({ health: { left: 30 } });
        expect(healthOf({ typeIndex: 5, hitPoints: 30 }, [0, 0, 0, 0, 0, 0], C.LEVEL_JAVA)).toEqual({ health: { left: 30 } });
    });

    it('BHFIGHT-02: the boss is marked as one, and its parts have no bar', () => {
        const memory = playing(C.LEVEL_COMET, [
            { type: C.ALIEN_TYPE_BOSS, hp: 1234 },
            ...[0x1c, 0x1d, 0x1e, 0x1f, 0x22].map(type => ({ type, hp: 600 })),
            { type: SNIPER, hp: 29 },
        ]);
        expect(enemies(memory)).toEqual([
            { id: 'alien-0', health: { left: 1234, full: FULL.boss }, boss: true },
            ...[1, 2, 3, 4, 5].map(i => ({ id: `alien-${i}`, health: undefined, boss: undefined })),
            { id: 'alien-6', health: { left: 29, full: FULL.sniper }, boss: undefined },
        ]);
        /* 0x22 is a part in the Comet only */
        expect(enemies(playing(C.LEVEL_GREECE, [{ type: 0x22, hp: 40 }]))).toEqual([{ id: 'alien-0', health: { left: 40, full: FULL.part }, boss: undefined }]);
    });

    it("BHFIGHT-01: alienTypes that doesn't read gives no sample", () => {
        const memory = playing(C.LEVEL_JAVA, [{ type: SNIPER, hp: 29 }]);
        const blocked = { ...memory, read: (address: bigint, n: number) => (address === BigInt(SYMBOLS.alienTypes) ? null : memory.read(address, n)) };
        expect(() => bodyHarvestSource.createSession(blocked)?.poll()).toThrow(/alienTypes at 0x80256680 doesn't read/);
    });
});

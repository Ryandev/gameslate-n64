import { GameStateSchema } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ACTOR_CAPACITY, ENEMIES, NPCS, bkActors, readActorSlots, type BkActorSlot } from './actors.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { bkSource } from './source.js';
import { console64 } from '../fake-console.js';

const slot = (actorId: number, x: number, despawned = false): BkActorSlot => ({ actorId, despawned, x, y: 10, z: -x });

describe('Banjo-Kazooie actors', () => {
    it('puts each actor id in one table at most, with a name', () => {
        const ids = [...ENEMIES.keys(), ...NPCS.keys()];
        expect(new Set(ids).size).toBe(ids.length);
        expect([...ENEMIES.values(), ...NPCS.values()].every(label => label.length > 0)).toBe(true);
    });

    it.each([
        ['an empty array', [], { enemies: [], npcs: [] }],
        [
            'an enemy and an NPC',
            [slot(C.ACTOR_6_GRUBLIN, 1), slot(C.ACTOR_37A_BOTTLES, 2)],
            {
                enemies: [{ id: 'actor-0', label: 'Grublin', x: 1, y: 10, z: -1 }],
                npcs: [{ id: 'actor-1', label: 'Bottles', x: 2, y: 10, z: -2 }],
            },
        ],
        [
            'a despawning actor left out',
            [slot(C.ACTOR_67_SNIPPET, 1, true), slot(C.ACTOR_67_SNIPPET, 2)],
            { enemies: [{ id: 'actor-1', label: 'Snippet', x: 2, y: 10, z: -2 }], npcs: [] },
        ],
        [
            'ids the tables don\'t name left out (a jiggy, a note door, an id no enum names)',
            [slot(C.ACTOR_46_JIGGY, 1), slot(C.ACTOR_203_NOTE_DOOR, 2), slot(0x3ff, 3), slot(C.ACTOR_7_MUMBO, 4)],
            { enemies: [], npcs: [{ id: 'actor-3', label: 'Mumbo Jumbo', x: 4, y: 10, z: -4 }] },
        ],
        [
            "the Jinjos by colour and Gruntilda's minions",
            [slot(C.ACTOR_61_JINJO_PINK, 1), slot(C.ACTOR_3C0_GRUNTLING_BLACK, 2), slot(C.ACTOR_350_SEAMAN_GRUBLIN, 3)],
            {
                enemies: [
                    { id: 'actor-1', label: 'Gruntling', x: 2, y: 10, z: -2 },
                    { id: 'actor-2', label: 'Seaman Grublin', x: 3, y: 10, z: -3 },
                ],
                npcs: [{ id: 'actor-0', label: 'Pink Jinjo', x: 1, y: 10, z: -1 }],
            },
        ],
    ])('reads %s', (_, slots, expected) => {
        expect(bkActors(slots)).toEqual(expected);
    });
});

/* lays out the array as the game does: a pointer to { cnt, max_cnt, Actor[cnt] } on the heap */
const ARRAY = 0x80200000;
function withActors(slots: ReadonlyArray<{ id: number; despawned?: boolean; flagsAround?: boolean; at: [number, number, number] }>, capacity = slots.length) {
    const c = console64('NBKE.0');
    c.write(S.sGameState + 4, 4, C.GAME_MODE_3_NORMAL);
    c.write(S.sGsWorldData + 4, 4, C.MAP_2_MM_MUMBOS_MOUNTAIN);
    c.write(S.suBaddieActorArray, 4, ARRAY);
    c.write(ARRAY + O['ActorArray.cnt'], 4, slots.length);
    c.write(ARRAY + O['ActorArray.max_cnt'], 4, capacity);
    slots.forEach((s, i) => {
        const actor = ARRAY + O['ActorArray.data'] + i * SIZES.Actor;
        /* unk44_31 and unk44_14 all ones beside the id, to catch a mask that runs over */
        const around = s.flagsAround ? (0xff << 24) | (0x3ff << 4) | 0x7 : 0;
        c.write(actor + 0x44, 4, around | (s.id << 14) | (s.despawned ? 1 << 3 : 0));
        s.at.forEach((v, axis) => c.writeFloat(actor + O['Actor.position'] + axis * 4, v));
    });
    return c;
}

describe('Banjo-Kazooie actor memory', () => {
    it('reads each slot at its stride, with the id and despawn bits from their word', () => {
        const c = withActors([
            { id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3], flagsAround: true },
            { id: C.ACTOR_7_MUMBO, at: [4, 5, 6], despawned: true },
            { id: C.ACTOR_5E_JINJO_YELLOW, at: [-7.5, 8, 9], flagsAround: true },
        ]);
        expect(readActorSlots(c.memory)).toEqual([
            { actorId: C.ACTOR_6_GRUBLIN, despawned: false, x: 1, y: 2, z: 3 },
            { actorId: C.ACTOR_7_MUMBO, despawned: true, x: 4, y: 5, z: 6 },
            { actorId: C.ACTOR_5E_JINJO_YELLOW, despawned: false, x: -7.5, y: 8, z: 9 },
        ]);
    });

    it('reads the pointer, the header and the used slots: three reads, sized by the count', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }, { id: C.ACTOR_7_MUMBO, at: [4, 5, 6] }], 20);
        const sizes: number[] = [];
        readActorSlots({ ...c.memory, read: (address, n) => (sizes.push(n), c.memory.read(address, n)) });
        expect(sizes).toEqual([4, SIZES.ActorArray, 2 * SIZES.Actor]);
    });

    it('reads no actors before the first spawn (a NULL array) or from an empty one', () => {
        const c = withActors([]);
        expect(readActorSlots(c.memory)).toEqual([]);
        c.write(S.suBaddieActorArray, 4, 0);
        expect(readActorSlots(c.memory)).toEqual([]);
    });

    it('reads only the used slots, not the spare capacity behind them', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }], 5);
        /* a stale actor past cnt, as __actor_free leaves it */
        c.write(ARRAY + O['ActorArray.data'] + SIZES.Actor + 0x44, 4, C.ACTOR_7_MUMBO << 14);
        expect(readActorSlots(c.memory)).toHaveLength(1);
    });

    it.each([
        ['more actors than its capacity', 3, 2],
        ['more actors than there are markers', ACTOR_CAPACITY + 1, ACTOR_CAPACITY + 1],
        ['a negative count', -1, 0],
    ])('refuses %s', (_, count, capacity) => {
        const c = withActors([]);
        c.write(ARRAY + O['ActorArray.cnt'], 4, count);
        c.write(ARRAY + O['ActorArray.max_cnt'], 4, capacity);
        expect(() => readActorSlots(c.memory)).toThrow(/actor array holds/);
    });

    it('refuses a pointer outside RDRAM and a position that is not a number', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [Number.NaN, 0, 0] }]);
        expect(() => readActorSlots(c.memory)).toThrow(/slot 0 has no finite position/);
        c.write(S.suBaddieActorArray, 4, 0x1234);
        expect(() => readActorSlots(c.memory)).toThrow(/outside RDRAM/);
    });

    it('shows the actors in play, schema-valid, and none in the menus', () => {
        const c = withActors([
            { id: C.ACTOR_67_SNIPPET, at: [100, 0, 200] },
            { id: C.ACTOR_12B_TUTORIAL_BOTTLES, at: [-50, 5, 60] },
        ]);
        const state = bkSource.createSession(c.memory)?.poll();
        expect(GameStateSchema.parse(state)).toMatchObject({
            enemies: [{ label: 'Snippet', x: 100, z: 200 }],
            npcs: [{ label: 'Bottles', x: -50, z: 60 }],
        });
        c.write(S.sGsWorldData + 4, 4, C.MAP_91_FILE_SELECT);
        expect(bkSource.createSession(c.memory)?.poll()).not.toHaveProperty('enemies');
        /* the array isn't read outside play: a bad pointer during a map change doesn't throw */
        c.write(S.sGameState + 4, 4, C.GAME_MODE_2_UNKNOWN);
        c.write(S.suBaddieActorArray, 4, 0x1234);
        expect(bkSource.createSession(c.memory)?.poll()).toMatchObject({ phase: 'loading' });
    });
});

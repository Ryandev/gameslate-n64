import { GameStateSchema } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { ACTOR_CAPACITY, ENEMIES, NPCS, bkActors, readActorSlots, type BkActorSlot } from './actors.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { bkSource } from './source.js';
import { console64 } from '../fake-console.js';

const slot = (actorId: number, x: number, despawned = false): BkActorSlot => ({ marker: 0x80300000 + x * 0x60, actorId, despawned, x, y: 10, z: -x });
const markerId = (x: number) => `actor-${(0x80300000 + x * 0x60).toString(16)}`;

describe('Banjo-Kazooie actors', () => {
    it('names 47 enemies and 39 NPCs, each id once, in one table', () => {
        /* a Map keeps one entry per key, so a duplicate inside a table shows as a smaller size */
        expect(ENEMIES.size).toBe(47);
        expect(NPCS.size).toBe(39);
        const ids = [...ENEMIES.keys(), ...NPCS.keys()];
        expect(new Set(ids).size).toBe(ids.length);
        expect([...ENEMIES.values(), ...NPCS.values()].every(label => label.length > 0)).toBe(true);
    });

    it.each([
        ['an empty array', [], { enemies: [], npcs: [] }],
        [
            'an enemy and an NPC, keyed by marker',
            [slot(C.ACTOR_6_GRUBLIN, 1), slot(C.ACTOR_37A_BOTTLES, 2)],
            {
                enemies: [{ id: markerId(1), label: 'Grublin', x: 1, y: 10, z: -1 }],
                npcs: [{ id: markerId(2), label: 'Bottles', x: 2, y: 10, z: -2 }],
            },
        ],
        [
            'a despawning actor left out',
            [slot(C.ACTOR_67_SNIPPET, 1, true), slot(C.ACTOR_67_SNIPPET, 2)],
            { enemies: [{ id: markerId(2), label: 'Snippet', x: 2, y: 10, z: -2 }], npcs: [] },
        ],
        [
            "ids the tables don't name left out (a jiggy, a note door, the last actor_e)",
            [slot(C.ACTOR_46_JIGGY, 1), slot(C.ACTOR_203_NOTE_DOOR, 2), slot(C.ACTOR_3CB_UNKNOWN, 3), slot(C.ACTOR_7_MUMBO, 4)],
            { enemies: [], npcs: [{ id: markerId(4), label: 'Mumbo Jumbo', x: 4, y: 10, z: -4 }] },
        ],
        [
            "the Jinjos by colour and Gruntilda's minions",
            [slot(C.ACTOR_61_JINJO_PINK, 1), slot(C.ACTOR_3C0_GRUNTLING_BLACK, 2), slot(C.ACTOR_350_SEAMAN_GRUBLIN, 3)],
            {
                enemies: [
                    { id: markerId(2), label: 'Gruntling', x: 2, y: 10, z: -2 },
                    { id: markerId(3), label: 'Seaman Grublin', x: 3, y: 10, z: -3 },
                ],
                npcs: [{ id: markerId(1), label: 'Pink Jinjo', x: 1, y: 10, z: -1 }],
            },
        ],
    ])('reads %s', (_, slots, expected) => {
        expect(bkActors(slots)).toEqual(expected);
    });
});

/* lays out the array as the game does: a pointer to { cnt, max_cnt, Actor[cnt] } on the heap */
const ARRAY = 0x80200000;
const MARKERS = 0x80300000;
const MARKER_SIZE = 0x60;
type FakeActor = { id: number; despawned?: boolean; flagsAround?: boolean; at: [number, number, number] };
function withActors(slots: readonly FakeActor[], capacity = slots.length) {
    const c = console64('NBKE.0');
    c.write(S.sGameState + 4, 4, C.GAME_MODE_3_NORMAL);
    c.write(S.sGsWorldData + 4, 4, C.MAP_2_MM_MUMBOS_MOUNTAIN);
    /* clearScoreStates leaves Banjo himself before any play (bsStoredState_clear) */
    c.write(S.bsStoredStateTransformation, 1, C.TRANSFORM_1_BANJO);
    c.write(S.suBaddieActorArray, 4, ARRAY);
    c.write(ARRAY + O['ActorArray.cnt'], 4, slots.length);
    c.write(ARRAY + O['ActorArray.max_cnt'], 4, capacity);
    slots.forEach((s, i) => writeActor(c, i, s));
    return c;
}
function writeActor(c: ReturnType<typeof console64>, i: number, s: FakeActor) {
    const actor = ARRAY + O['ActorArray.data'] + i * SIZES.Actor;
    c.write(actor + O['Actor.marker'], 4, MARKERS + i * MARKER_SIZE);
    /* unk44_31 and unk44_14 all ones beside the id, to catch a mask that runs over */
    const around = s.flagsAround ? (0xff << 24) | (0x3ff << 4) | 0x7 : 0;
    c.write(actor + 0x44, 4, around | (s.id << 14) | (s.despawned ? 1 << 3 : 0));
    s.at.forEach((v, axis) => c.writeFloat(actor + O['Actor.position'] + axis * 4, v));
}

/* the memory, with a change run before the reads of `watched` it names (its nth read, from 0);
 * each sample reads the pointer and the header twice, so sample k's are reads 2k and 2k + 1 */
function changing(memory: GameMemory, watched: number, changes: ReadonlyMap<number, () => void>): GameMemory {
    let reads = 0;
    return {
        ...memory,
        read: (address, n) => {
            if (address === BigInt(watched)) changes.get(reads++)?.();
            return memory.read(address, n);
        },
    };
}
const POINTER = S.suBaddieActorArray;

describe('Banjo-Kazooie actor memory', () => {
    it('reads each slot at its stride, with the marker, id and despawn bits', () => {
        const c = withActors([
            { id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3], flagsAround: true },
            { id: C.ACTOR_7_MUMBO, at: [4, 5, 6], despawned: true },
            { id: C.ACTOR_5E_JINJO_YELLOW, at: [-7.5, 8, 9], flagsAround: true },
        ]);
        expect(readActorSlots(c.memory)).toEqual([
            { marker: MARKERS, actorId: C.ACTOR_6_GRUBLIN, despawned: false, x: 1, y: 2, z: 3 },
            { marker: MARKERS + MARKER_SIZE, actorId: C.ACTOR_7_MUMBO, despawned: true, x: 4, y: 5, z: 6 },
            { marker: MARKERS + 2 * MARKER_SIZE, actorId: C.ACTOR_5E_JINJO_YELLOW, despawned: false, x: -7.5, y: 8, z: 9 },
        ]);
    });

    it('reads the pointer and header, the used slots, then the pointer and header again', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }, { id: C.ACTOR_7_MUMBO, at: [4, 5, 6] }], 20);
        const sizes: number[] = [];
        readActorSlots({ ...c.memory, read: (address, n) => (sizes.push(n), c.memory.read(address, n)) });
        expect(sizes).toEqual([4, SIZES.ActorArray, 2 * SIZES.Actor, 4, SIZES.ActorArray]);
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

    it('reads again when a spawn lands between its reads, and gets the new actor', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }], 5);
        /* actor_new: cnt goes up before the slot is written, here after the slots were read */
        const spawn = () => {
            c.write(ARRAY + O['ActorArray.cnt'], 4, 2);
            writeActor(c, 1, { id: C.ACTOR_67_SNIPPET, at: [4, 5, 6] });
        };
        const slots = readActorSlots(changing(c.memory, POINTER, new Map([[1, spawn]])));
        expect(slots?.map(s => s.actorId)).toEqual([C.ACTOR_6_GRUBLIN, C.ACTOR_67_SNIPPET]);
    });

    it('reads again over a slot not yet written, and gets it once it is', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [Number.NaN, 0, 0] }]);
        const write = () => writeActor(c, 0, { id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] });
        expect(readActorSlots(changing(c.memory, POINTER, new Map([[2, write]])))?.[0]).toMatchObject({ x: 1 });
    });

    it('reads again when a realloc moves the array between its reads', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }]);
        const MOVED = 0x80250000;
        /* bk_realloc copies the array and its header to a new block, then the pointer follows */
        const move = () => {
            c.write(MOVED + O['ActorArray.cnt'], 4, 1);
            c.write(MOVED + O['ActorArray.max_cnt'], 4, 1);
            c.write(MOVED + O['ActorArray.data'] + 0x44, 4, C.ACTOR_67_SNIPPET << 14);
            c.write(MOVED + O['ActorArray.data'] + O['Actor.marker'], 4, MARKERS);
            c.write(S.suBaddieActorArray, 4, MOVED);
        };
        expect(readActorSlots(changing(c.memory, POINTER, new Map([[1, move]])))?.map(s => s.actorId)).toEqual([C.ACTOR_67_SNIPPET]);
    });

    it("reads the last id actor_e defines", () => {
        expect(readActorSlots(withActors([{ id: C.ACTOR_3CB_UNKNOWN, at: [0, 0, 0] }]).memory)).toHaveLength(1);
    });

    it('reads an empty array when it is freed between its reads (a map exit)', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }]);
        /* actorArray_free sets the pointer to NULL */
        const free = () => c.write(POINTER, 4, 0);
        expect(readActorSlots(changing(c.memory, POINTER, new Map([[1, free]])))).toEqual([]);
    });

    it('reads again over a stale copy the game left inside cnt, under an unchanged header', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }, { id: C.ACTOR_7_MUMBO, at: [4, 5, 6] }]);
        /* __actor_free has copied slot 1 into slot 0 and not yet lowered cnt */
        const copy = (marker: number) => c.write(ARRAY + O['ActorArray.data'] + O['Actor.marker'], 4, marker);
        copy(MARKERS + MARKER_SIZE);
        const lowered = () => {
            copy(MARKERS);
            c.write(ARRAY + O['ActorArray.cnt'], 4, 1);
            c.write(ARRAY + O['ActorArray.max_cnt'], 4, 1);
        };
        expect(readActorSlots(changing(c.memory, POINTER, new Map([[2, lowered]])))).toHaveLength(1);
        copy(MARKERS + MARKER_SIZE);
        c.write(ARRAY + O['ActorArray.cnt'], 4, 2);
        c.write(ARRAY + O['ActorArray.max_cnt'], 4, 2);
        expect(() => readActorSlots(c.memory)).toThrow(/slot 1 shares marker 0x80300060 with an earlier slot/);
    });

    it('refuses a slot whose marker is 0 on every steady read', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }]);
        c.write(ARRAY + O['ActorArray.data'] + O['Actor.marker'], 4, 0);
        expect(() => readActorSlots(c.memory)).toThrow(/slot 0 has marker 0x0, outside RDRAM/);
    });

    it('throws when the samples since the array last moved were all impossible', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [Number.NaN, 0, 0] }], 5);
        const realloc = () => c.write(ARRAY + O['ActorArray.max_cnt'], 4, 6);
        expect(() => readActorSlots(changing(c.memory, ARRAY, new Map([[1, realloc]])))).toThrow(/no finite position/);
    });

    it('gives up as unknown, and logs it, when only one impossible sample followed the last move', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [Number.NaN, 0, 0] }], 5);
        let capacity = 5;
        const realloc = () => c.write(ARRAY + O['ActorArray.max_cnt'], 4, ++capacity);
        const lines: string[] = [];
        const memory = { ...changing(c.memory, ARRAY, new Map([[1, realloc], [3, realloc]])), log: (line: string) => lines.push(line) };
        expect(readActorSlots(memory)).toBeNull();
        expect(lines).toEqual(['actors unknown this poll: the actor array changed under 3 samples']);
    });

    it('gives the actors up as unknown, not as none, when the array moves under every read', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }], 5);
        let capacity = 5;
        const realloc = () => c.write(ARRAY + O['ActorArray.max_cnt'], 4, ++capacity);
        /* each sample's second header read sees a new max_cnt */
        expect(readActorSlots(changing(c.memory, ARRAY, new Map([[1, realloc], [3, realloc], [5, realloc]])))).toBeNull();
    });

    it.each([
        ['more actors than its capacity', 3, 2],
        ['more actors than there are markers', ACTOR_CAPACITY + 1, ACTOR_CAPACITY + 1],
        ['a negative count', -1, 0],
    ])('refuses %s on every steady read', (_, count, capacity) => {
        const c = withActors([]);
        c.write(ARRAY + O['ActorArray.cnt'], 4, count);
        c.write(ARRAY + O['ActorArray.max_cnt'], 4, capacity);
        expect(() => readActorSlots(c.memory)).toThrow(/actor array holds/);
    });

    it.each([
        ['a position that is not a number', { id: C.ACTOR_6_GRUBLIN, at: [Number.NaN, 0, 0] }, /slot 0 has no finite position/],
        ['an id past actor_e', { id: C.ACTOR_3CB_UNKNOWN + 1, at: [0, 0, 0] }, /actor id 0x3cc, past actor_e's last \(0x3cb\)/],
        ['the top id the bitfield holds', { id: 0x3ff, at: [0, 0, 0] }, /actor id 0x3ff/],
    ] as const)('refuses %s on every steady read', (_, actor, error) => {
        expect(() => readActorSlots(withActors([{ ...actor, at: [...actor.at] }]).memory)).toThrow(error);
    });

    it.each([
        ['a pointer below RDRAM', 0x1234, /outside RDRAM/],
        ['a pointer past RDRAM', 0x80800000, /outside RDRAM/],
        ["a header that doesn't read", 0x807ffffc, /doesn't read/],
    ])('refuses %s', (_, pointer, error) => {
        const c = withActors([]);
        c.write(S.suBaddieActorArray, 4, pointer);
        expect(() => readActorSlots(c.memory)).toThrow(error);
    });
});

describe('Banjo-Kazooie actors in a poll', () => {
    const twoActors = () =>
        withActors([
            { id: C.ACTOR_67_SNIPPET, at: [100, 0, 200] },
            { id: C.ACTOR_12B_TUTORIAL_BOTTLES, at: [-50, 5, 60] },
        ]);
    const poll = (memory: GameMemory) => bkSource.createSession(memory)?.poll();

    it('shows them in play and paused, schema-valid', () => {
        const c = twoActors();
        const expected = { enemies: [{ label: 'Snippet', x: 100, z: 200 }], npcs: [{ label: 'Bottles', x: -50, z: 60 }] };
        expect(GameStateSchema.parse(poll(c.memory))).toMatchObject(expected);
        c.write(S.sGameState + 4, 4, C.GAME_MODE_4_PAUSED);
        expect(poll(c.memory)).toMatchObject({ phase: 'paused', ...expected });
    });

    it.each([
        ['file select', C.GAME_MODE_3_NORMAL, C.MAP_91_FILE_SELECT, 'menu'],
        ['the title', C.GAME_MODE_3_NORMAL, C.MAP_1F_CS_START_RAREWARE, 'title'],
        ['a cutscene map', C.GAME_MODE_3_NORMAL, C.MAP_7C_CS_INTRO_BANJOS_HOUSE_1, 'cutscene'],
        ['a map change', C.GAME_MODE_2_UNKNOWN, C.MAP_2_MM_MUMBOS_MOUNTAIN, 'loading'],
    ])('reads no array on %s, where a bad pointer does not throw', (_, mode, map, phase) => {
        const c = twoActors();
        c.write(POINTER, 4, 0x1234);
        c.write(S.sGameState + 4, 4, mode);
        c.write(S.sGsWorldData + 4, 4, map);
        const state = poll(c.memory);
        expect(state).toMatchObject({ phase });
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
    });

    it('leaves enemies and NPCs out, as unknown, when the array kept moving, and keeps the rest', () => {
        const c = twoActors();
        let capacity = 2;
        const realloc = () => c.write(ARRAY + O['ActorArray.max_cnt'], 4, ++capacity);
        const state = poll(changing(c.memory, ARRAY, new Map([[1, realloc], [3, realloc], [5, realloc]])));
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'mm-mumbos-mountain' });
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
    });
});

import { GameStateSchema } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { ACTOR_CAPACITY, ENEMIES, NPCS, bkActors, readActorSlots, type BkActorSlot } from './actors.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { bkSource, bkState } from './source.js';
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

/* the memory, with `change` run before every read it names (counted from 0) */
function changing(memory: GameMemory, changes: ReadonlyMap<number, () => void>): GameMemory {
    let reads = 0;
    return {
        ...memory,
        read: (address, n) => {
            changes.get(reads++)?.();
            return memory.read(address, n);
        },
    };
}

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
        const slots = readActorSlots(changing(c.memory, new Map([[3, spawn]])));
        expect(slots?.map(s => s.actorId)).toEqual([C.ACTOR_6_GRUBLIN, C.ACTOR_67_SNIPPET]);
    });

    it('reads again over a slot not yet written, and gets it once it is', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [Number.NaN, 0, 0] }]);
        const write = () => writeActor(c, 0, { id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] });
        expect(readActorSlots(changing(c.memory, new Map([[5, write]])))?.[0]).toMatchObject({ x: 1 });
    });

    it('reads again when a realloc moves the array between its reads', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }]);
        const MOVED = 0x80250000;
        /* bk_realloc copies the array and its header to a new block, then the pointer follows */
        const move = () => {
            c.write(MOVED + O['ActorArray.cnt'], 4, 1);
            c.write(MOVED + O['ActorArray.max_cnt'], 4, 1);
            c.write(MOVED + O['ActorArray.data'] + 0x44, 4, C.ACTOR_67_SNIPPET << 14);
            c.write(S.suBaddieActorArray, 4, MOVED);
        };
        expect(readActorSlots(changing(c.memory, new Map([[3, move]])))?.map(s => s.actorId)).toEqual([C.ACTOR_67_SNIPPET]);
    });

    it("reads the last id actor_e defines", () => {
        expect(readActorSlots(withActors([{ id: C.ACTOR_3CB_UNKNOWN, at: [0, 0, 0] }]).memory)).toHaveLength(1);
    });

    it('gives up as unknown, without throwing, when an impossible slot came with a moving array', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [Number.NaN, 0, 0] }], 5);
        const realloc = () => c.write(ARRAY + O['ActorArray.max_cnt'], 4, 6);
        expect(readActorSlots(changing(c.memory, new Map([[4, realloc]])))).toBeNull();
    });

    it('gives the actors up as unknown, not as none, when the array moves under every read', () => {
        const c = withActors([{ id: C.ACTOR_6_GRUBLIN, at: [1, 2, 3] }], 5);
        let capacity = 5;
        const realloc = () => c.write(ARRAY + O['ActorArray.max_cnt'], 4, ++capacity);
        /* each sample's second header read (reads 4, 9, 14) sees a new max_cnt */
        expect(readActorSlots(changing(c.memory, new Map([[4, realloc], [9, realloc], [14, realloc]])))).toBeNull();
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

    it('reads no array outside play: a bad pointer on file select or in a map change does not throw', () => {
        const c = twoActors();
        c.write(S.suBaddieActorArray, 4, 0x1234);
        c.write(S.sGsWorldData + 4, 4, C.MAP_91_FILE_SELECT);
        expect(poll(c.memory)).toMatchObject({ phase: 'menu' });
        expect(poll(c.memory)).not.toHaveProperty('enemies');
        c.write(S.sGsWorldData + 4, 4, C.MAP_2_MM_MUMBOS_MOUNTAIN);
        c.write(S.sGameState + 4, 4, C.GAME_MODE_2_UNKNOWN);
        expect(poll(c.memory)).toMatchObject({ phase: 'loading' });
    });

    it('shows no actors outside play, even when the raw read has some', () => {
        const raw = { gameMode: C.GAME_MODE_3_NORMAL, mapId: C.MAP_91_FILE_SELECT, items: Array.from({ length: 0x2c }, () => 0) };
        const full = { ...raw, noteScores: Array.from({ length: 0xe }, () => 0), jiggies: new Uint8Array(0xd), honeycombs: new Uint8Array(3) };
        const state = bkState(
            { ...full, mumboTokens: new Uint8Array(16), learnedAbilities: 0, position: { x: 0, y: 0, z: 0 }, yawDeg: 0, actors: [slot(C.ACTOR_6_GRUBLIN, 1)] },
            0,
        );
        expect(state).not.toHaveProperty('enemies');
    });

    it('leaves enemies and NPCs out, as unknown, when the array kept moving, and keeps the rest', () => {
        const c = twoActors();
        let capacity = 2;
        const realloc = () => c.write(ARRAY + O['ActorArray.max_cnt'], 4, ++capacity);
        /* readRaw's ten globals come first, so the actor reads start at read 10 */
        const state = poll(changing(c.memory, new Map([[14, realloc], [19, realloc], [24, realloc]])));
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'mm-mumbos-mountain' });
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
    });
});

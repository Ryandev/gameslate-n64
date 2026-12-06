import fs from 'node:fs';
import { GameStateSchema } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { console64 } from '../fake-console.js';
import { actorReader, conkerActors, ENEMIES, LIVE_ACTOR_SLOTS, NPCS, sampleActors, type ConkerActorSlot } from './actors.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { LEVELS } from './levels.js';
import { readOf } from './model-bytes.js';
import { assetTree } from './rom-table.js';
import { conkerSource } from './source.js';

const NONE = 0xff;
/* ACTOR_TYPE_COMMON, the common NPC and object update (structs.h) */
const COMMON = 2;
const slot = (n: number, model: number, more: Partial<ConkerActorSlot> = {}): ConkerActorSlot => ({
    slot: n,
    type: COMMON,
    model,
    playerNumber: NONE,
    spawnRecord: 10 + n,
    attachedTo: 0,
    lifting: 0,
    x: n * 100,
    y: 5,
    z: -n * 100,
    facing: 0,
    ...more,
});

describe("Conker's actor tables", () => {
    it('names 42 enemy and 30 NPC models, each once, in one table, none of them Conker', () => {
        /* a Map keeps one entry per key, so a duplicate inside a table shows as a smaller size */
        expect([ENEMIES.size, NPCS.size]).toEqual([42, 30]);
        const ids = [...ENEMIES.keys(), ...NPCS.keys()];
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.every(id => id > C.MODEL_CONKER && id < C.MODEL_COUNT)).toBe(true);
        expect([...ENEMIES.values(), ...NPCS.values()].every(label => label.length > 0)).toBe(true);
    });

    it.each([
        ['an empty array', [], { enemies: [], npcs: [] }],
        [
            'an enemy and an NPC, keyed by slot and spawn record, facing by their binary angle',
            [slot(3, C.MODEL_TEDIZ, { facing: 0x4000 }), slot(4, C.MODEL_BERRI)],
            {
                enemies: [{ id: 'actor-3-13', label: 'Tediz', x: 300, y: 5, z: -300, headingDeg: 90 }],
                npcs: [{ id: 'actor-4-14', label: 'Berri', x: 400, y: 5, z: -400, headingDeg: 0 }],
            },
        ],
        [
            'an actor the code spawned, with no spawn record',
            [slot(7, C.MODEL_WASP, { spawnRecord: NONE })],
            { enemies: [{ id: 'actor-7-code', label: 'Wasp', x: 700, y: 5, z: -700, headingDeg: 0 }], npcs: [] },
        ],
        [
            'players left out, whatever their model (a multiplayer Tediz, Conker)',
            [slot(0, C.MODEL_CONKER, { playerNumber: 0 }), slot(1, C.MODEL_TEDIZ_VARIANT_2, { playerNumber: 1 })],
            { enemies: [], npcs: [] },
        ],
        [
            "models the tables don't name left out (no model yet, a prop)",
            [slot(2, NONE), slot(5, C.MODEL_COUNT - 1), slot(6, C.MODEL_COW)],
            { enemies: [], npcs: [{ id: 'actor-6-16', label: 'Cow', x: 600, y: 5, z: -600, headingDeg: 0 }] },
        ],
        [
            'a mount on its own, as an enemy (the bull charging in its paddock)',
            [slot(8, C.MODEL_BULL, { type: C.ACTOR_TYPE_MOUNT, lifting: 0 })],
            { enemies: [{ id: 'actor-8-18', label: 'Bull', x: 800, y: 5, z: -800, headingDeg: 0 }], npcs: [] },
        ],
        ['a mount while ridden (actor_seatRider: lifting = rider + 100)', [slot(8, C.MODEL_BULL, { type: C.ACTOR_TYPE_MOUNT, lifting: 100 })], { enemies: [], npcs: [] }],
        [
            'an actor lifting another, which is no mount (a script sets lifting = the other + 100)',
            [slot(8, C.MODEL_BERRI, { lifting: 104 })],
            { enemies: [], npcs: [{ id: 'actor-8-18', label: 'Berri', x: 800, y: 5, z: -800, headingDeg: 0 }] },
        ],
        ['a part a parent holds (collision_createChildObject: attach_char = parent + 1)', [slot(9, C.MODEL_TEDIZ, { attachedTo: 4 })], { enemies: [], npcs: [] }],
    ])('reads %s', (_, slots, expected) => {
        expect(conkerActors(slots)).toEqual(expected);
    });

    it.each([
        ['fading out (actor_fadeOutAndRemove)', C.ACTOR_TYPE_FADING_OUT],
        ['held for a death effect (actor_keepForDeathEffect)', C.ACTOR_TYPE_DEATH_EFFECT],
        ['removed at its animation end', C.ACTOR_TYPE_REMOVE_AT_ANIM_END],
        ['frozen until removal (actor_freezeUntilRemoval)', C.ACTOR_TYPE_FROZEN_UNTIL_REMOVAL],
        ['a half of an enemy cut in two (effect_killAndSplitActor)', C.ACTOR_TYPE_SPIN_DOWN],
        ['gone over an edge (actor_startOverEdge)', C.ACTOR_TYPE_OVER_EDGE],
        ['sinking away', C.ACTOR_TYPE_SINK_AWAY],
    ])('leaves out an actor %s', (_, type) => {
        expect(conkerActors([slot(3, C.MODEL_TEDIZ, { type }), slot(4, C.MODEL_TEDIZ)]).enemies.map(e => e.id)).toEqual(['actor-4-14']);
    });
});

/* ---------- movement_obj in a fake console ---------- */

/** Lays an actor into slot n of movement_obj as the game leaves it after collision_spawnObject. */
function writeActor(
    c: ReturnType<typeof console64>,
    n: number,
    a: { type?: number; model: number; player?: number; record?: number; attach?: number; lifting?: number; x?: number; y?: number; z?: number; facing?: number },
) {
    const at = S.movement_obj + n * SIZES.Actor;
    c.write(at + O['Actor.type'], 4, a.type ?? COMMON);
    c.write(at + O['Actor.character_type'], 1, a.model);
    c.write(at + O['Actor.playernumber'], 1, a.player ?? NONE);
    c.write(at + O['Actor.listpos'], 1, a.record ?? NONE);
    c.write(at + O['Actor.attach_char'], 1, a.attach ?? 0);
    c.write(at + O['Actor.lifting'], 1, a.lifting ?? 0);
    c.writeFloat(at + O['Actor.xpos'], a.x ?? 0);
    c.writeFloat(at + O['Actor.ypos'], a.y ?? 0);
    c.writeFloat(at + O['Actor.zpos'], a.z ?? 0);
    c.write(at + O['Actor.langle'], 2, a.facing ?? 0);
}

/** A memory whose reads are recorded, address and size. */
function spied(memory: GameMemory) {
    const reads: [number, number][] = [];
    return { reads, memory: { ...memory, read: (address: bigint, n: number) => (reads.push([Number(address), n]), memory.read(address, n)) } };
}

/** A memory whose nth read of movement_obj (from 1) gets `patch` applied first: the game writing between samples. */
function writing(c: ReturnType<typeof console64>, patches: ReadonlyMap<number, () => void>): GameMemory {
    let n = 0;
    return {
        ...c.memory,
        read: (address, size) => {
            if (Number(address) === S.movement_obj && size > SIZES.Actor) patches.get(++n)?.();
            return c.memory.read(address, size);
        },
    };
}

const ARRAY_BYTES = C.ACTOR_SLOTS * SIZES.Actor;

describe("Conker's movement_obj", () => {
    it("is the decomp's 26 actors: the linker puts gActorFrameCount, then gCurrentActor, right after it", () => {
        expect(C.ACTOR_SLOTS).toBe(26);
        expect(S.gCurrentActor - S.movement_obj).toBe(ARRAY_BYTES + 4);
        /* actor_alloc's overflow slot is the last one */
        expect(LIVE_ACTOR_SLOTS).toBe(C.ACTOR_SLOTS - 1);
    });

    it('reads the used slots in one read of the whole array, skipping free ones and the overflow slot', () => {
        const c = console64('NFUE.0');
        writeActor(c, 0, { model: C.MODEL_CONKER, player: 0, record: 0 });
        writeActor(c, 4, { model: C.MODEL_ROCKMAN, record: 9, x: -20, y: 30, z: 40, facing: 0x8000 });
        writeActor(c, 24, { model: C.MODEL_ZOMBIE_DARK_SUIT, attach: 1, lifting: 7 });
        /* actor_alloc's overflow slot: a ghost no game loop runs */
        writeActor(c, 25, { model: C.MODEL_ZOMBIE_PURPLE_DRESS, x: NaN });
        /* a freed slot keeps nothing the reader shows: its type is 0 */
        writeActor(c, 6, { type: C.ACTOR_TYPE_NONE, model: C.MODEL_TEDIZ });
        const spy = spied(c.memory);
        const sample = sampleActors(spy.memory);
        expect(spy.reads).toEqual([[S.movement_obj, ARRAY_BYTES]]);
        expect(sample).toEqual({
            kind: 'read',
            slots: [
                { slot: 0, type: COMMON, model: C.MODEL_CONKER, playerNumber: 0, spawnRecord: 0, attachedTo: 0, lifting: 0, x: 0, y: 0, z: 0, facing: 0 },
                { slot: 4, type: COMMON, model: C.MODEL_ROCKMAN, playerNumber: NONE, spawnRecord: 9, attachedTo: 0, lifting: 0, x: -20, y: 30, z: 40, facing: 0x8000 },
                { slot: 24, type: COMMON, model: C.MODEL_ZOMBIE_DARK_SUIT, playerNumber: NONE, spawnRecord: NONE, attachedTo: 1, lifting: 7, x: 0, y: 0, z: 0, facing: 0 },
            ],
        });
    });

    it.each([
        ['a model past gModelDefs', { model: C.MODEL_COUNT }, /slot 3 has model 187, past the 187 of gModelDefs/],
        ['a position that is no number', { model: C.MODEL_TEDIZ, x: NaN }, /slot 3 has no finite position/],
    ])('calls %s impossible', (_, actor, why) => {
        const c = console64('NFUE.0');
        writeActor(c, 3, actor);
        const sample = sampleActors(c.memory);
        expect(sample.kind).toBe('odd');
        expect(sample.kind === 'odd' && sample.why).toMatch(why);
    });

    it('accepts no model as possible: a slot mid-spawn, before collision_setObjectModel', () => {
        const c = console64('NFUE.0');
        writeActor(c, 3, { model: NONE });
        expect(sampleActors(c.memory).kind).toBe('read');
    });

    it('throws when the array does not read', () => {
        const memory: GameMemory = { ...console64('NFUE.0').memory, read: () => null };
        expect(() => sampleActors(memory)).toThrow(/movement_obj \(26 actors\) doesn't read/);
    });

    it('retries a sample caught mid-write and keeps the next one', () => {
        const c = console64('NFUE.0');
        writeActor(c, 3, { model: C.MODEL_TEDIZ, x: NaN });
        const memory = writing(c, new Map([[2, () => c.writeFloat(S.movement_obj + 3 * SIZES.Actor + O['Actor.xpos'], 12)]]));
        expect(actorReader(memory).read()?.map(s => s.x)).toEqual([12]);
    });

    it('leaves the actors unknown, and logs it, when every sample of a poll is impossible', () => {
        const c = console64('NFUE.0');
        writeActor(c, 3, { model: C.MODEL_TEDIZ, x: NaN });
        const lines: string[] = [];
        const spy = spied({ ...c.memory, log: (line: string) => lines.push(line) });
        expect(actorReader(spy.memory).read()).toBeNull();
        expect(spy.reads).toEqual([
            [S.movement_obj, ARRAY_BYTES],
            [S.movement_obj, ARRAY_BYTES],
            [S.movement_obj, ARRAY_BYTES],
        ]);
        expect(lines).toEqual(['actors unknown this poll: slot 3 has no finite position in 3 samples']);
    });

    it('throws after three impossible polls in a row, and a good poll starts the count again', () => {
        const c = console64('NFUE.0');
        const x = S.movement_obj + 3 * SIZES.Actor + O['Actor.xpos'];
        writeActor(c, 3, { model: C.MODEL_TEDIZ, x: NaN });
        const { read } = actorReader(c.memory);
        expect([read(), read()]).toEqual([null, null]);
        c.writeFloat(x, 1);
        expect(read()).toHaveLength(1);
        c.writeFloat(x, NaN);
        expect([read(), read()]).toEqual([null, null]);
        expect(() => read()).toThrow(/slot 3 has no finite position, in 3 polls in a row/);
    });

    it('starts the count again after a poll that reads no actors (a menu, a load)', () => {
        const c = console64('NFUE.0');
        writeActor(c, 3, { model: C.MODEL_TEDIZ, x: NaN });
        const reader = actorReader(c.memory);
        expect([reader.read(), reader.read()]).toEqual([null, null]);
        reader.skip();
        expect([reader.read(), reader.read()]).toEqual([null, null]);
        expect(() => reader.read()).toThrow(/in 3 polls in a row/);
    });
});

/* ---------- the source: actors only in play ---------- */

/** Conker in the windmill, in play, with a Tediz and a wasp the code spawned. */
function windmill() {
    const c = console64('NFUE.0');
    c.write(S.gMatchState + O['MatchState.playerMask'], 2, 1);
    c.write(S.level, 4, C.LEVEL_THE_WINDMILL);
    /* the task bits the HUD reads: allocated at boot (script_reallocTaskDoneBits), no save slot */
    c.write(S.gTaskDoneBits, 4, 0x80300000 | 0);
    c.write(S.gCurrentSaveSlot, 1, -1);
    writeActor(c, 0, { model: C.MODEL_CONKER, player: 0, record: 0, x: 1, y: 2, z: 3 });
    writeActor(c, 5, { model: C.MODEL_TEDIZ, record: 30, x: 50, y: 0, z: 60 });
    writeActor(c, 6, { model: C.MODEL_QUEEN_BEE, record: 31, x: -50, y: 0, z: -60, facing: 0xc000 });
    return c;
}

describe("Conker's actors in the source", () => {
    it('sends the enemies and NPCs with Conker in play, schema-valid, Conker himself as position', () => {
        const state = conkerSource.createSession(windmill().memory)?.poll();
        expect(state).toMatchObject({
            phase: 'in_stage',
            position: { x: 1, y: 2, z: 3 },
            enemies: [{ id: 'actor-5-30', label: 'Tediz', x: 50, y: 0, z: 60 }],
            npcs: [{ id: 'actor-6-31', label: 'Queen Bee', x: -50, y: 0, z: -60, headingDeg: 270 }],
        });
        expect(GameStateSchema.safeParse(state).success).toBe(true);
    });

    it.each([
        ['paused', (c: ReturnType<typeof console64>) => c.write(S.gPaused, 1, 1), 'paused'],
        [
            'a multiplayer map, other players left out',
            (c: ReturnType<typeof console64>) => {
                c.write(S.level, 4, C.LEVEL_WMP_BEACH);
                c.write(S.gIsMultiplayer, 1, 1);
                writeActor(c, 1, { model: C.MODEL_TEDIZ_VARIANT_2, player: 1, record: 1 });
            },
            'in_stage',
        ],
    ])('still sends the actors %s', (_, change, phase) => {
        const c = windmill();
        change(c);
        expect(conkerSource.createSession(c.memory)?.poll()).toMatchObject({
            phase,
            enemies: [{ id: 'actor-5-30', label: 'Tediz' }],
            npcs: [{ id: 'actor-6-31', label: 'Queen Bee' }],
        });
    });

    it('sends empty lists in play with nobody about: none, not unknown', () => {
        const c = console64('NFUE.0');
        c.write(S.gMatchState + O['MatchState.playerMask'], 2, 1);
        c.write(S.level, 4, C.LEVEL_THE_WINDMILL);
        c.write(S.gTaskDoneBits, 4, 0x80300000 | 0);
        c.write(S.gCurrentSaveSlot, 1, -1);
        expect(conkerSource.createSession(c.memory)?.poll()).toMatchObject({ enemies: [], npcs: [] });
    });

    it.each([
        ['before the first match', (c: ReturnType<typeof console64>) => c.write(S.gMatchState + O['MatchState.playerMask'], 2, 0)],
        ['loading', (c: ReturnType<typeof console64>) => c.write(S.gLevelChangeRequest, 1, 3)],
        ['the front end', (c: ReturnType<typeof console64>) => c.write(S.level, 4, C.LEVEL_FRONTEND)],
        ['a menu screen over the level', (c: ReturnType<typeof console64>) => c.write(S.gFrontEndState, 1, 3)],
        ['a cutscene level', (c: ReturnType<typeof console64>) => c.write(S.level, 4, C.LEVEL_GENERIC_CUTSCENES)],
    ])('neither reads nor sends actors in %s', (_, change) => {
        const c = windmill();
        change(c);
        const spy = spied(c.memory);
        const state = conkerSource.createSession(spy.memory)?.poll() ?? null;
        expect(spy.reads.filter(([address]) => address === S.movement_obj)).toEqual([[S.movement_obj, SIZES.Actor]]);
        expect([state?.enemies, state?.npcs]).toEqual([undefined, undefined]);
    });

    it('reads the array once more in play: the player, then the whole array', () => {
        const spy = spied(windmill().memory);
        conkerSource.createSession(spy.memory)?.poll();
        expect(spy.reads.filter(([address]) => address === S.movement_obj)).toEqual([
            [S.movement_obj, SIZES.Actor],
            [S.movement_obj, ARRAY_BYTES],
        ]);
    });

    it('lets a poll in a menu break a run of unknown polls, so only 3 in play in a row throw', () => {
        const c = windmill();
        c.writeFloat(S.movement_obj + 5 * SIZES.Actor + O['Actor.xpos'], NaN);
        const session = conkerSource.createSession({ ...c.memory, log: () => undefined });
        const poll = () => session?.poll();
        poll();
        poll();
        c.write(S.gFrontEndState, 1, 3);
        poll();
        c.write(S.gFrontEndState, 1, 0);
        poll();
        poll();
        expect(() => poll()).toThrow(/in 3 polls in a row/);
    });

    it('leaves the lists out when the actors are unknown, keeping the rest of the poll', () => {
        const c = windmill();
        c.writeFloat(S.movement_obj + 5 * SIZES.Actor + O['Actor.xpos'], NaN);
        const state = conkerSource.createSession({ ...c.memory, log: () => undefined })?.poll();
        expect(state).toMatchObject({ phase: 'in_stage', position: { x: 1, y: 2, z: 3 } });
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
    });
});

/* ---------- the player's ROM: a census of the levels' spawn records ---------- */

/*
 * Against the player's own US ROM, when given: CONKER_ROM=<.z64>. Each level's spawn table, bank
 * 0x0E's file (level_loadSpawnTable: rom_loadPathInto(…, 2, 0xE, levelId)), is SpawnRecords whose
 * `type` is the model collision_setObjectModel gives the actor. Nothing read from it is committed.
 */
const ROM_PATH = process.env.CONKER_ROM;
/* the levels the source reads actors in */
const READ_KINDS = new Set(['play', 'multiplayer', 'test']);
/* read levels the ROM has no spawn table for */
const NO_SPAWN_TABLE = ['animtest', 'hits-test', 'ed-test', 'present-cutscene', 'raptor-nest-flooded'];
/*
 * Table models no spawn record names, as the code makes them from others: the fire imp's model
 * group (gModelAnimGroup2, gCharacterTypeGroups) pairs it with its put-out model, and structs.h's
 * notes on enum CharacterType record that the two Tediz variants show only briefly or as a shadow.
 */
const CODE_ONLY = [C.MODEL_EXTINGUISHED_FIRE_IMP, C.MODEL_TEDIZ_VARIANT_1, C.MODEL_TEDIZ_VARIANT_3];

describe.runIf(ROM_PATH)('a US ROM', () => {
    it("places every table model in a level the source reads, but the code's own; all models in gModelDefs", () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const rom = readRom({ name: 'conker', size: bytes.length, read: (offset, length) => bytes.subarray(offset, offset + length) }).bytes;
        const tree = assetTree(readOf(rom));
        const placed = new Map<number, number>();
        let records = 0;
        const without: string[] = [];
        for (const level of LEVELS) {
            if (!READ_KINDS.has(level.kind)) continue;
            const file = tree.file(C.ROM_BANK_0E, level.id);
            if (!file || file.length === 0) {
                without.push(level.slug);
                continue;
            }
            expect([level.slug, file.length % SIZES.SpawnRecord]).toEqual([level.slug, 0]);
            for (let at = 0; at < file.length; at += SIZES.SpawnRecord) {
                const model = file[at + O['SpawnRecord.type']] ?? NONE;
                expect([level.slug, model < C.MODEL_COUNT || model === NONE]).toEqual([level.slug, true]);
                placed.set(model, (placed.get(model) ?? 0) + 1);
                records++;
            }
        }
        expect(without).toEqual(NO_SPAWN_TABLE);
        const count = (table: ReadonlyMap<number, string>) => [...table.keys()].reduce((n, id) => n + (placed.get(id) ?? 0), 0);
        const unplaced = [...ENEMIES.keys(), ...NPCS.keys()].filter(id => !placed.has(id));
        expect(unplaced.sort((a, b) => a - b)).toEqual([...CODE_ONLY].sort((a, b) => a - b));
        /* the counts on 2026-12-06: a change to a table shows here */
        expect([records, count(ENEMIES), count(NPCS)]).toEqual([927, 459, 129]);
    });
});

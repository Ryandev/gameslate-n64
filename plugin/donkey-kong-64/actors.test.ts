import fs from 'node:fs';
import zlib from 'node:zlib';
import { Bytes, GameStateSchema } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { beforeAll, describe, expect, it } from 'vitest';
import { ACTOR_TABLE_CAPACITY, ACTOR_TYPE_COUNT, ENEMIES, NPCS, dk64Actors, readActorSlots, type Dk64ActorSlot } from './actors.js';
import { CONSTANTS as C, OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { assetReader, gunzipAsset, US_ASSETS } from './asset-table.js';
import { LOADABLE_MAP_COUNT } from './maps.js';
import { SLOT_BUFFER_BYTES } from './save.js';
import { dk64Source, dk64State, type Dk64Raw } from './source.js';
import { console64 } from '../fake-console.js';
import { readRom } from '../rom.js';

const KREMLING = 238;
const KASPLAT_TINY = 244;
const CRANKY = 189;
const DIDDY_TO_FREE = 197;
const PLAYER_DIDDY = 3;
const TNT_BARREL = 26;
/* gMapHubWorldIndex's world for cutscene maps */
const CUTSCENES = 11;

const slot = (actorType: number, instanceId: number, yaw = 0): Dk64ActorSlot => ({ instanceId, actorType, x: instanceId, y: 10, z: -instanceId, yaw });

describe('Donkey Kong 64 actors', () => {
    it('names 54 enemies and 28 NPCs, each type once, in one table, all types the game updates', () => {
        /* a Map keeps one entry per key, so a duplicate inside a table shows as a smaller size */
        expect(ENEMIES.size).toBe(54);
        expect(NPCS.size).toBe(28);
        const ids = [...ENEMIES.keys(), ...NPCS.keys()];
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.every(id => Number.isInteger(id) && id >= 0 && id < ACTOR_TYPE_COUNT)).toBe(true);
        expect([...ENEMIES.values(), ...NPCS.values()].every(label => label.length > 0)).toBe(true);
    });

    it('takes the table capacity from the symbols: gActorTableCount follows 256 words of gActorTable', () => {
        expect(S.gActorTableCount - S.gActorTable).toBe(ACTOR_TABLE_CAPACITY * 4);
    });

    it.each([
        ['an empty table', [], { enemies: [], npcs: [] }],
        [
            'an enemy and an NPC, keyed by instance id, facing by their 12-bit yaw',
            [slot(KREMLING, 7, 1024), slot(CRANKY, 12, 2048)],
            {
                enemies: [{ id: 'actor-7', label: 'Kremling', x: 7, y: 10, z: -7, headingDeg: 90 }],
                npcs: [{ id: 'actor-12', label: 'Cranky', x: 12, y: 10, z: -12, headingDeg: 180 }],
            },
        ],
        [
            "types the tables don't name left out (the player's kong, a TNT barrel)",
            [slot(PLAYER_DIDDY, 1), slot(TNT_BARREL, 2), slot(KASPLAT_TINY, 3), slot(DIDDY_TO_FREE, 4)],
            {
                enemies: [{ id: 'actor-3', label: 'Kasplat (Tiny)', x: 3, y: 10, z: -3, headingDeg: 0 }],
                npcs: [{ id: 'actor-4', label: 'Diddy Kong', x: 4, y: 10, z: -4, headingDeg: 0 }],
            },
        ],
    ])('reads %s', (_, slots, expected) => {
        expect(dk64Actors(slots)).toEqual(expected);
    });
});

/* lays out the table as the game does: sorted pointers to heap actors, and an s16 count after them */
const HEAP = 0x80400000;
const STRIDE = 0x400;
/* the bytes read per actor: instanceId (0x54) through yaw (0xE6) */
const WINDOW = O['Actor.yaw'] + 2 - O['Actor.instanceId'];
type FakeActor = { type: number; id: number; at: [number, number, number]; yaw?: number };
type Console = ReturnType<typeof console64>;
const actorAt = (i: number) => HEAP + i * STRIDE;

function writeActor(c: Console, address: number, a: FakeActor) {
    c.write(address + O['Actor.instanceId'], 4, a.id);
    c.write(address + O['Actor.actorType'], 4, a.type);
    c.writeFloat(address + O['Actor.x'], a.at[0]);
    c.writeFloat(address + O['Actor.y'], a.at[1]);
    c.writeFloat(address + O['Actor.z'], a.at[2]);
    c.write(address + O['Actor.yaw'], 2, a.yaw ?? 0);
}
function writeTable(c: Console, pointers: readonly number[]) {
    pointers.forEach((p, i) => c.write(S.gActorTable + i * 4, 4, p));
    /* actorTableSort counts up to the first -1, which actorTableRemove leaves behind the last */
    c.write(S.gActorTable + pointers.length * 4, 4, -1);
    c.write(S.gActorTableCount, 2, pointers.length);
}
function withActors(actors: readonly FakeActor[], c = console64('NDOE.0')) {
    actors.forEach((a, i) => writeActor(c, actorAt(i), a));
    writeTable(c, actors.map((_, i) => actorAt(i)));
    return c;
}

/* the memory, with a change run before the reads of `watched` it names (its nth read, from 0);
 * each sample reads the count twice, so sample k's are reads 2k and 2k + 1 */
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
const COUNT = S.gActorTableCount;

describe('Donkey Kong 64 actor memory', () => {
    it('reads each actor through its pointer: instance id, type, position and yaw', () => {
        const c = withActors([
            { type: KREMLING, id: 4, at: [1, 2, 3], yaw: 0x123 },
            { type: CRANKY, id: 9, at: [-7.5, 8, 9], yaw: 0xfff },
        ]);
        /* a yaw past a turn, as the player's, wraps to 12 bits */
        c.write(actorAt(1) + O['Actor.yaw'], 2, 0x1fff);
        expect(readActorSlots(c.memory)).toEqual([
            { instanceId: 4, actorType: KREMLING, x: 1, y: 2, z: 3, yaw: 0x123 },
            { instanceId: 9, actorType: CRANKY, x: -7.5, y: 8, z: 9, yaw: 0xfff },
        ]);
    });

    it('reads the count and the used words with the -1 after them, each actor once, then the count and words again', () => {
        const c = withActors([
            { type: KREMLING, id: 1, at: [1, 2, 3] },
            { type: CRANKY, id: 2, at: [4, 5, 6] },
        ]);
        const sizes: number[] = [];
        readActorSlots({ ...c.memory, read: (address, n) => (sizes.push(n), c.memory.read(address, n)) });
        expect(sizes).toEqual([2, 3 * 4, WINDOW, WINDOW, 2, 3 * 4]);
        expect(WINDOW).toBe(0x94);
    });

    it('reads only the count and the -1 from an empty table, and reads no actors', () => {
        const c = withActors([]);
        const sizes: number[] = [];
        expect(readActorSlots({ ...c.memory, read: (address, n) => (sizes.push(n), c.memory.read(address, n)) })).toEqual([]);
        expect(sizes).toEqual([2, 4, 2, 4]);
    });

    it('reads only the counted words and the -1, not a stale pointer past them', () => {
        const c = withActors([{ type: KREMLING, id: 1, at: [1, 2, 3] }]);
        writeActor(c, actorAt(1), { type: CRANKY, id: 2, at: [0, 0, 0] });
        c.write(S.gActorTable + 2 * 4, 4, actorAt(1));
        expect(readActorSlots(c.memory)).toHaveLength(1);
    });

    it('reads again over a count caught in the recount, whose next word is a pointer, not the -1', () => {
        const c = withActors([
            { type: KREMLING, id: 1, at: [1, 2, 3] },
            { type: CRANKY, id: 2, at: [4, 5, 6] },
        ]);
        /* actorTableSort has zeroed gActorTableCount and counted one word back */
        c.write(S.gActorTableCount, 2, 1);
        const counted = () => c.write(S.gActorTableCount, 2, 2);
        expect(readActorSlots(changing(c.memory, COUNT, new Map([[2, counted]])))?.map(s => s.instanceId)).toEqual([1, 2]);
        c.write(S.gActorTableCount, 2, 1);
        expect(() => readActorSlots(c.memory)).toThrow(/word 1 past the count is 0x80400400, not the -1 that ends it/);
    });

    it('reads again when an allocation lands between its reads, and gets the new actor', () => {
        const c = withActors([{ type: KREMLING, id: 1, at: [1, 2, 3] }]);
        /* actorAllocate: the actor is written, then actorTableInsert appends and sorts */
        const spawn = () => {
            writeActor(c, actorAt(1), { type: CRANKY, id: 2, at: [4, 5, 6] });
            writeTable(c, [actorAt(0), actorAt(1)]);
        };
        const slots = readActorSlots(changing(c.memory, COUNT, new Map([[1, spawn]])));
        expect(slots?.map(s => s.actorType)).toEqual([KREMLING, CRANKY]);
    });

    it('reads again when an insert has written its word past the count, and gets the actor once the count follows', () => {
        const c = withActors([{ type: KREMLING, id: 1, at: [1, 2, 3] }]);
        writeActor(c, actorAt(7), { type: CRANKY, id: 2, at: [0, 0, 0] });
        /* actorTableClear's -1 two words in, which ends the table once the new word is in */
        c.write(S.gActorTable + 2 * 4, 4, -1);
        /* actorTableInsert: gActorTable[gActorTableCount++] = actor, the word under the first sample */
        const word = () => c.write(S.gActorTable + 4, 4, actorAt(7));
        const count = () => c.write(S.gActorTableCount, 2, 2);
        expect(readActorSlots(changing(c.memory, COUNT, new Map([[1, word], [3, count]])))?.map(s => s.instanceId)).toEqual([1, 2]);
    });

    it('reads again when a free lands between its reads, and leaves the freed actor out', () => {
        const c = withActors([
            { type: KREMLING, id: 1, at: [1, 2, 3] },
            { type: CRANKY, id: 2, at: [4, 5, 6] },
        ]);
        /* actorTableRemove: -1 over the freed word, then the sort moves it past the count */
        const free = () => writeTable(c, [actorAt(1)]);
        expect(readActorSlots(changing(c.memory, COUNT, new Map([[1, free]])))?.map(s => s.instanceId)).toEqual([2]);
    });

    it('reads again over an actor not yet written, and gets it once it is', () => {
        const c = withActors([{ type: KREMLING, id: 1, at: [Number.NaN, 0, 0] }]);
        const write = () => writeActor(c, actorAt(0), { type: KREMLING, id: 1, at: [1, 2, 3] });
        expect(readActorSlots(changing(c.memory, COUNT, new Map([[2, write]])))?.[0]).toMatchObject({ x: 1 });
    });

    it('reads again over a table caught mid-sort under an unchanged count', () => {
        const c = withActors([
            { type: KREMLING, id: 1, at: [1, 2, 3] },
            { type: CRANKY, id: 2, at: [4, 5, 6] },
        ]);
        /* actorTableSort's insertion step: a word shifted up, its place not yet written */
        c.write(S.gActorTable, 4, actorAt(1));
        const sorted = () => c.write(S.gActorTable, 4, actorAt(0));
        expect(readActorSlots(changing(c.memory, COUNT, new Map([[2, sorted]])))?.map(s => s.instanceId)).toEqual([1, 2]);
    });

    it('gives up as unknown, and logs it, when only one impossible sample followed the last change', () => {
        const c = withActors([{ type: KREMLING, id: 1, at: [Number.NaN, 0, 0] }]);
        /* a second actor lands under the first sample and is freed under the second */
        const grow = () => writeTable(c, [actorAt(0), actorAt(7)]);
        const shrink = () => writeTable(c, [actorAt(0)]);
        writeActor(c, actorAt(7), { type: CRANKY, id: 2, at: [0, 0, 0] });
        const lines: string[] = [];
        const memory = { ...changing(c.memory, COUNT, new Map([[1, grow], [3, shrink]])), log: (line: string) => lines.push(line) };
        expect(readActorSlots(memory)).toBeNull();
        /* the last sample was impossible, not moved: its reason is the one logged */
        expect(lines).toEqual(['actors unknown this poll: the actor table actor 0 has no finite position']);
    });

    it('counts impossible samples only since the last change: odd, changed, odd is unknown, not a throw', () => {
        const c = withActors([{ type: KREMLING, id: 1, at: [Number.NaN, 0, 0] }]);
        writeActor(c, actorAt(7), { type: CRANKY, id: 2, at: [0, 0, 0] });
        /* the second sample's closing read sees a new actor */
        const grow = () => writeTable(c, [actorAt(0), actorAt(7)]);
        expect(readActorSlots(changing(c.memory, COUNT, new Map([[3, grow]])))).toBeNull();
    });

    it('gives the actors up as unknown, not as none, when the table changes under every read, and logs the churn', () => {
        const c = withActors([{ type: KREMLING, id: 1, at: [1, 2, 3] }]);
        const lines: string[] = [];
        writeActor(c, actorAt(7), { type: CRANKY, id: 2, at: [0, 0, 0] });
        const grow = () => writeTable(c, [actorAt(0), actorAt(7)]);
        const shrink = () => writeTable(c, [actorAt(0)]);
        const memory = { ...changing(c.memory, COUNT, new Map([[1, grow], [3, shrink], [5, grow]])), log: (line: string) => lines.push(line) };
        expect(readActorSlots(memory)).toBeNull();
        expect(lines).toEqual(['actors unknown this poll: the actor table changed under 3 samples']);
    });

    it('throws when the samples since the table last changed were all impossible', () => {
        const c = withActors([{ type: KREMLING, id: 1, at: [Number.NaN, 0, 0] }]);
        writeActor(c, actorAt(7), { type: CRANKY, id: 2, at: [Number.NaN, 0, 0] });
        const grow = () => writeTable(c, [actorAt(0), actorAt(7)]);
        expect(() => readActorSlots(changing(c.memory, COUNT, new Map([[1, grow]])))).toThrow(/actor 0 has no finite position/);
    });

    it("reads the last type gActorUpdateFuncs updates, and the first instance id", () => {
        expect(readActorSlots(withActors([{ type: ACTOR_TYPE_COUNT - 1, id: 0, at: [0, 0, 0] }]).memory)).toHaveLength(1);
    });

    it('reads a full table of 256 actors', () => {
        const full = Array.from({ length: ACTOR_TABLE_CAPACITY }, (_, i) => ({ type: KREMLING, id: i, at: [i, 0, 0] as [number, number, number] }));
        expect(readActorSlots(withActors(full).memory)).toHaveLength(ACTOR_TABLE_CAPACITY);
    });

    it.each([
        ['more actors than the table holds', ACTOR_TABLE_CAPACITY + 1, /actor table holds 257 actors, outside 0-256/],
        ['a negative count', -1, /actor table holds -1 actors/],
    ])('refuses %s on every steady read, without reading the table', (_, count, error) => {
        const c = withActors([]);
        c.write(S.gActorTableCount, 2, count);
        const sizes: number[] = [];
        expect(() => readActorSlots({ ...c.memory, read: (address, n) => (sizes.push(n), c.memory.read(address, n)) })).toThrow(error);
        expect(sizes.every(n => n === 2)).toBe(true);
    });

    it.each([
        ['a -1 word inside the count', [0xffffffff], /word 0 is 0xffffffff, outside RDRAM/],
        ['a word below RDRAM', [0x1234], /word 0 is 0x1234, outside RDRAM/],
        ['a word past RDRAM', [0x80800000], /word 0 is 0x80800000, outside RDRAM/],
        ['words out of order', [actorAt(1), actorAt(0)], /word 1 \(0x80400000\) doesn't follow 0x80400400 in order/],
        ['one word twice', [actorAt(0), actorAt(0)], /word 1 \(0x80400000\) doesn't follow 0x80400000/],
    ])('refuses %s on every steady read', (_, pointers, error) => {
        const c = withActors([
            { type: KREMLING, id: 1, at: [1, 2, 3] },
            { type: CRANKY, id: 2, at: [4, 5, 6] },
        ]);
        writeTable(c, pointers);
        expect(() => readActorSlots(c.memory)).toThrow(error);
    });

    it.each([
        ['a position that is not a number', { type: KREMLING, id: 1, at: [0, Number.POSITIVE_INFINITY, 0] }, /actor 0 has no finite position/],
        ['a type past gActorUpdateFuncs', { type: ACTOR_TYPE_COUNT, id: 1, at: [0, 0, 0] }, /actor 0 has type 345, past gActorUpdateFuncs' 345/],
        /* actorType is a u32: a set high half is no type, not the low half's */
        ['a type with its high half set', { type: 0x10000 + KREMLING, id: 1, at: [0, 0, 0] }, /actor 0 has type 65774/],
        ['a negative instance id', { type: KREMLING, id: -1, at: [0, 0, 0] }, /actor 0 has instance id -1, below the first/],
    ] as const)('refuses %s on every steady read', (_, actor, error) => {
        expect(() => readActorSlots(withActors([{ ...actor, at: [...actor.at] }]).memory)).toThrow(error);
    });

    it('refuses two actors sharing an instance id on every steady read', () => {
        const c = withActors([
            { type: KREMLING, id: 5, at: [1, 2, 3] },
            { type: CRANKY, id: 5, at: [4, 5, 6] },
        ]);
        expect(() => readActorSlots(c.memory)).toThrow(/actor 1 shares instance id 5 with an earlier actor/);
    });

    it.each([
        ['the count', S.gActorTableCount, /gActorTableCount doesn't read/],
        ['the table', S.gActorTable, /1-word gActorTable doesn't read/],
        ['an actor', actorAt(0) + O['Actor.instanceId'], /actor at 0x80400000 doesn't read/],
    ])("refuses %s that doesn't read", (_, address, error) => {
        const c = withActors([{ type: KREMLING, id: 1, at: [1, 2, 3] }]);
        const memory = { ...c.memory, read: (a: bigint, n: number) => (a === BigInt(address) ? null : c.memory.read(a, n)) };
        expect(() => readActorSlots(memory)).toThrow(error);
    });
});

/* in play on Jungle Japes, Diddy placed, file 0 in sector 0 */
function inPlay(actors: readonly FakeActor[]) {
    const c = console64('NDOE.0');
    const player = 0x80300000;
    c.write(S.gCurrentMap, 4, C.MAP_JUNGLE_JAPES);
    c.write(S.gMapHubWorldIndex + C.MAP_JUNGLE_JAPES, 1, 0);
    c.write(S.gGameMode, 1, C.GAME_MODE_PLAY);
    c.write(S.gMenuCurrentMode, 1, 6);
    c.write(S.gPlayerCount, 1, 1);
    c.write(S.gPlayerCharacterId, 1, C.CHARACTER_DIDDY);
    c.write(S.gPrimaryPlayerActor, 4, player);
    c.write(S.gModelCountTotal, 2, 1700);
    c.write(S.gEepromSectorSlot, 4, 0x00010203);
    return withActors(actors, c);
}
const poll = (memory: GameMemory) => dk64Source.createSession(memory)?.poll();
const twoActors = () =>
    inPlay([
        { type: KREMLING, id: 3, at: [100, 0, 200] },
        { type: DIDDY_TO_FREE, id: 4, at: [-50, 5, 60], yaw: 2048 },
    ]);

describe('Donkey Kong 64 actors in a poll', () => {
    it('shows them in play and paused, schema-valid', () => {
        const c = twoActors();
        const expected = {
            enemies: [{ id: 'actor-3', label: 'Kremling', x: 100, z: 200 }],
            npcs: [{ id: 'actor-4', label: 'Diddy Kong', x: -50, z: 60, headingDeg: 180 }],
        };
        expect(GameStateSchema.parse(poll(c.memory))).toMatchObject({ phase: 'in_stage', ...expected });
        c.write(S.gGlobalPauseFlags, 4, 2);
        expect(poll(c.memory)).toMatchObject({ phase: 'paused', ...expected });
    });

    it('sends empty lists in play when the table holds no characters', () => {
        expect(poll(inPlay([{ type: TNT_BARREL, id: 1, at: [0, 0, 0] }]).memory)).toMatchObject({ enemies: [], npcs: [] });
    });

    it.each([
        ['the title', { map: C.MAP_STARTUP }, 'title'],
        ['the main menu', { map: C.MAP_MAIN_MENU }, 'menu'],
        ['the attract demo', { menuMode: 3 }, 'menu'],
        ['a cutscene map', { map: C.MAP_INTRO_STORY, world: CUTSCENES }, 'cutscene'],
        ['a camera path', { gameMode: C.GAME_MODE_CAM_PATH }, 'cutscene'],
        ['a map change', { gameMode: C.GAME_MODE_TRANSITION }, 'loading'],
    ])('reads no table on %s, where a bad one does not throw', (_, change, phase) => {
        const c = twoActors();
        c.write(S.gActorTableCount, 2, -5);
        if ('map' in change) c.write(S.gCurrentMap, 4, change.map);
        if ('world' in change && 'map' in change) c.write(S.gMapHubWorldIndex + change.map, 1, change.world);
        if ('menuMode' in change) c.write(S.gMenuCurrentMode, 1, change.menuMode);
        if ('gameMode' in change) c.write(S.gGameMode, 1, change.gameMode);
        const addresses: bigint[] = [];
        const state = poll({ ...c.memory, read: (a, n) => (addresses.push(a), c.memory.read(a, n)) });
        expect(state).toMatchObject({ phase });
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
        expect(addresses).not.toContain(BigInt(S.gActorTableCount));
    });

    it('sends actors only in play, whatever the raw read holds', () => {
        const kremling = [slot(KREMLING, 1)];
        const raw: Dk64Raw = {
            map: C.MAP_JUNGLE_JAPES,
            world: 0,
            gameMode: C.GAME_MODE_PLAY,
            menuMode: 6,
            pauseFlags: 0,
            renderFlags: 0,
            fadeProgress: 0,
            playerCount: 1,
            character: C.CHARACTER_DIDDY,
            inventory: { health: 4, melons: 1, ammo: 0, throwAmmo: 0, abilityEnergy: 0, cameraFilm: 0, bought: { moveLevel: [0, 0, 0, 0, 0], weaponFlags: [0, 0, 0, 0, 0], instrumentFlags: [0, 0, 0, 0, 0], slamLevel: 0, ammoBeltLevel: 0 }, coins: Array.from({ length: 8 }, () => 0), goldenBananas: Array.from({ length: 5 }, () => Array.from({ length: 14 }, () => 0)), coloredBananas: Array.from({ length: 5 }, () => Array.from({ length: 14 }, () => 0)), bananasDelivered: Array.from({ length: 5 }, () => Array.from({ length: 14 }, () => 0)) },
            player: null,
            save: { modelCount: 1700, currentSlot: 0, sectors: [0, 1, 2, 3], buffer: new Bytes(new Uint8Array(SLOT_BUFFER_BYTES)) },
            actors: kremling,
        };
        expect(dk64State(raw, 0)).toMatchObject({ phase: 'in_stage', enemies: [{ label: 'Kremling' }], npcs: [] });
        expect(dk64State({ ...raw, gameMode: C.GAME_MODE_TRANSITION }, 0)).not.toHaveProperty('enemies');
        expect(dk64State({ ...raw, gameMode: C.GAME_MODE_CAM_PATH }, 0)).not.toHaveProperty('npcs');
        expect(dk64State({ ...raw, actors: null }, 0)).not.toHaveProperty('enemies');
    });

    it('leaves enemies and NPCs out, as unknown, when the table kept changing, and keeps the rest', () => {
        const c = twoActors();
        writeActor(c, actorAt(7), { type: CRANKY, id: 9, at: [0, 0, 0] });
        const grow = () => writeTable(c, [actorAt(0), actorAt(1), actorAt(7)]);
        const shrink = () => writeTable(c, [actorAt(0), actorAt(1)]);
        const state = poll(changing(c.memory, COUNT, new Map([[1, grow], [3, shrink], [5, grow]])));
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'jungle-japes', position: { x: 0 } });
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
    });

    it("leaves them out, as unknown, when the map changes under the table's read, and keeps the rest", () => {
        const c = twoActors();
        /* the next map's actorInit has refilled the table by the time it is read */
        const load = () => c.write(S.gCurrentMap, 4, C.MAP_BATTLE_ARENA);
        const state = poll(changing(c.memory, COUNT, new Map([[0, load]])));
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'jungle-japes', position: { x: 0 } });
        expect(state).not.toHaveProperty('enemies');
        expect(state).not.toHaveProperty('npcs');
    });

    it('reads no table before boot loads the first map, where gCurrentMap is still the 0 of BSS', () => {
        const c = console64('NDOE.0');
        /* zeroed memory reads as in play (GAME_MODE_PLAY is 0): only the map stands between the poll and the table */
        c.write(S.gGameMode, 1, C.GAME_MODE_PLAY);
        c.write(S.gActorTableCount, 2, -5);
        const addresses: bigint[] = [];
        expect(poll({ ...c.memory, read: (a, n) => (addresses.push(a), c.memory.read(a, n)) })).toBeNull();
        expect(addresses).not.toContain(BigInt(S.gActorTableCount));
    });

    it('sends them in multiplayer too: the arenas have their own characters to show', () => {
        const c = twoActors();
        c.write(S.gCurrentMap, 4, C.MAP_BATTLE_ARENA);
        c.write(S.gMapHubWorldIndex + C.MAP_BATTLE_ARENA, 1, 10);
        c.write(S.gPlayerCount, 1, 2);
        expect(poll(c.memory)).toMatchObject({
            variant: 'multiplayer',
            enemies: [{ id: 'actor-3', label: 'Kremling' }],
            npcs: [{ id: 'actor-4', label: 'Diddy Kong' }],
        });
    });
});

/* ---------- the player's ROM ---------- */

/*
 * A census of the US ROM's placements (DK64_ROM=<.z64>), against the tables. Nothing read from it
 * is committed. Characters are placed two ways: the spawn nodes of each map (asset table 0x10,
 * which mapLoadLevel hands to spawnNodesInitForMap, read as spawnNodeListInitFromMap reads it),
 * whose entry index names a row of gSpawnEntryTable, which gives the actor type
 * (spawnNodeInitActorFromEntry); and the actor list of each setup (table 9, after the two model
 * lists modelAssetGetSubtables skips), whose records' type is the actor type less 0x10
 * (actorListSpawnNodeInternal). gSpawnEntryTable is .data of the global segment, which
 * bootMainThread copies from global_ROM_START and unpacks at global_VRAM (src/boot/main.c).
 */
const ROM_PATH = process.env.DK64_ROM;
const SPAWN_NODES = 0x10;
const SETUPS = 9;
const UNPACKED_SIZES = 0x1a;
/* modelAssetGetSubtables: the second model list's records are 0x24 bytes */
const SETUP_SECOND_LIST_RECORD = 0x24;
/* actorListSpawnNodeInternal looks a record's type up as actorType + 0x10 */
const RECORD_TYPE_BASE = 0x10;
/* spawnNodeListInitFromMap: after a zone's vertices and entries, its id and floor query mode */
const ZONE_TAIL_BYTES = 4;
/* characters only code spawns, each with the line that does: never placed */
const CODE_SPAWNED: ReadonlyMap<number, string> = new Map([
    [186, 'bonus/2690_minigames.c actorSpawn(0xBA) (Kremling Kosh)'],
    [211, 'global/BB300_enemy_pulse.c actorSpawn(0xD3)'],
    [328, 'bonus/2690_minigames.c actorSpawn(0x148) (Peril Path Panic)'],
    [330, 'bonus/2690_minigames.c actorSpawn(0x14A) (Big Bug Bash)'],
    [331, 'bonus/2690_minigames.c actorSpawn(0x14B) (Searchlight Seek)'],
]);

describe.runIf(ROM_PATH)('a US ROM', () => {
    /* actor type → the maps that place it */
    const placed = new Map<number, Set<number>>();
    const place = (type: number, map: number) => {
        const maps = placed.get(type) ?? new Set<number>();
        maps.add(map);
        placed.set(type, maps);
    };
    beforeAll(() => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const rom = readRom({ name: 'dk64', size: bytes.length, read: (o, n) => bytes.subarray(o, o + n) }).bytes;
        /* decompressGlobal gunzips two members back to back, the code and its data, up to the bss */
        const global = new DataView(new Uint8Array(zlib.gunzipSync(rom.subarray(S.global_ROM_START, S.global_ROM_END))).buffer);
        expect(global.byteLength).toBe(S.global_BSS_START - S.global_VRAM);
        const entryType = (entry: number) => global.getUint16(S.gSpawnEntryTable - S.global_VRAM + entry * SIZES.SpawnEntry + O['SpawnEntry.actorType']);
        const asset = assetReader(rom, US_ASSETS);
        const unpacked = (table: number, map: number) => {
            const stored = asset(table, map);
            const sizes = asset(UNPACKED_SIZES, table);
            if (!stored || !sizes) return null;
            return new DataView(gunzipAsset(stored, new DataView(sizes.buffer, sizes.byteOffset).getUint32(map * 4), `table ${table} map ${map}`).buffer);
        };
        for (let map = 0; map < LOADABLE_MAP_COUNT; map++) {
            const nodes = unpacked(SPAWN_NODES, map);
            if (nodes) {
                let at = 0;
                const s16 = () => ((at += 2), nodes.getInt16(at - 2));
                const zones = s16();
                for (let z = 0; z < zones; z++) {
                    /* s16() moves `at` itself, so its count is taken before `at` is added to */
                    const vertices = s16();
                    at += vertices * SIZES.ZoneVertex;
                    const entries = s16();
                    at += entries * SIZES.ZoneEntry + ZONE_TAIL_BYTES;
                }
                const count = s16();
                for (let n = 0; n < count; n++) {
                    place(entryType(nodes.getUint8(at + O['SpawnNode.baseEntryIndex'])), map);
                    at += SIZES.SpawnNodeRecord + nodes.getUint8(at + O['SpawnNode.pathCount']) * SIZES.SpawnPathStep;
                }
                expect(at, `map ${map}'s spawn nodes`).toBe(nodes.byteLength);
            }
            const setup = unpacked(SETUPS, map);
            if (setup) {
                let at = 4 + setup.getInt32(0) * SIZES.ModelAssetEntry;
                at += 4 + setup.getInt32(at) * SETUP_SECOND_LIST_RECORD;
                const records = setup.getInt32(at);
                for (let r = 0; r < records; r++) place(setup.getInt16(at + 4 + r * SIZES.ActorListRecord + O['ActorListRecord.actorType']) + RECORD_TYPE_BASE, map);
            }
        }
    }, 120_000);

    it('places every character the tables name, but those only code spawns', () => {
        const unplaced = [...ENEMIES.keys(), ...NPCS.keys()].filter(type => !placed.has(type));
        expect(unplaced.sort((a, b) => a - b)).toEqual([...CODE_SPAWNED.keys()].sort((a, b) => a - b));
        /* every placed type is one the game can update */
        expect([...placed.keys()].every(type => type >= 0 && type < ACTOR_TYPE_COUNT)).toBe(true);
    });

    it("places the five kongs to free as the decomp's ACTOR_NPC_* types", () => {
        for (const type of [196, 197, 198, 199, 200]) expect(placed.get(type)?.size, `type ${type}`).toBeGreaterThan(0);
    });

    it('places each boss on its own map, which names it', () => {
        const maps = (type: number) => [...(placed.get(type) ?? [])].sort((a, b) => a - b);
        expect(maps(185)).toEqual([C.MAP_JUNGLE_JAPES_BOSS, C.MAP_CRYSTAL_CAVES_BOSS]);
        expect(ENEMIES.get(185)).toBe('Army Dillo');
        expect(maps(236)).toEqual([C.MAP_FUNGI_FOREST_BOSS, C.MAP_ANGRY_AZTEC_BOSS]);
        expect(ENEMIES.get(236)).toBe('Dogadon');
        expect(maps(216)).toEqual([C.MAP_GLOOMY_GALLEON_BOSS]);
        expect(ENEMIES.get(216)).toBe('Puftoss');
        expect(maps(204)).toEqual([C.MAP_FRANTIC_FACTORY_BOSS]);
        expect(ENEMIES.get(204)).toBe('Mad Jack');
        /* the decomp's ACTOR_DOGADON (294) is K. Rool, in Tiny's round */
        expect(maps(294)).toEqual([C.MAP_KROOL_FIGHT_TINY]);
        for (const [type, map] of [
            [281, C.MAP_KROOL_FIGHT_DONKEY],
            [292, C.MAP_KROOL_FIGHT_DIDDY],
            [293, C.MAP_KROOL_FIGHT_LANKY],
            [294, C.MAP_KROOL_FIGHT_TINY],
            [295, C.MAP_KROOL_FIGHT_CHUNKY],
            [227, C.MAP_KROOL_FIGHT_TINY_SHRUNK],
        ] as const) {
            expect(maps(type), `type ${type}`).toEqual([map]);
            expect(ENEMIES.get(type)).toMatch(/^K\. Rool/);
        }
    });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, ENEMY_ACTOR as EA, ENEMY_LIST as EL, GAME_STATE_MANAGER as GSM, MODEL_NODE as MN, PLAYER_MODEL as PM } from './addresses.js';
import { enemyDots, readEnemies } from './enemies.js';
import { rdramMemory } from '../rdram-memory.js';
import { cvlodSource } from './source.js';
import { console64 } from '../fake-console.js';
import { decodeItype, opName } from '../mips.js';
import { placed } from '../placed.testing.js';

/* made-up places for the fake console's actors and models */
const ACTOR = 0x80320000;
const MODEL = 0x802f0000;
const ACTOR_STRIDE = 0x74;
const MODEL_STRIDE = 0xb8;
const MANAGER = 0x80300000;
const PLAYER = 0x802e0000;
const GAMEPLAY = 3;

/* state words (addresses.ts `ENEMY_LIST`): dormant, alive and active, active only (dead), attacking */
const DORMANT = 0x00;
const ALIVE = 0x03;
const DEAD = 0x02;
const ATTACKING = 0x07;

/* checked types (addresses.ts `ENEMY_TYPES`): the Forest's creatures and the Villa's hounds */
const FOREST_CREATURE = 0x20f0;
const HOUND = 0x20ce;
/* the Tower of Sorcery's crystal and the Forest's giant skeleton (addresses.ts `ENEMY_TYPES`) */
const CRYSTAL = 0x23e;
const GIANT_SKELETON = 0x20e9;
/* the skeleton in Foggy Lake's ship's hold (addresses.ts `ENEMY_TYPES`) */
const SKELETON = 0x20e4;
/* Foggy Lake's boss, drawn at a joint two children below its model (addresses.ts `ENEMY_BODY_JOINTS`) */
const LAKE_BOSS = 0x20d8;
/* made-up places for the boss's two joints */
const JOINT_1 = 0x802f8000;
const JOINT_2 = 0x802f8100;
/* the crystal's state once the player nears it: alive, not active (TAS 93060 to 93180) */
const ALIVE_ONLY = 0x01;
/* the giant skeleton walking or hit: active (and damaged), not alive (TAS 18060 to 18540) */
const ACTIVE_DAMAGED = 0x0a;
/* the skeleton fighting once hit: alive, active and damaged (TAS 3360 to 3400) */
const ALIVE_DAMAGED = 0x0b;
/* an id no checked type has: the save-point interactable's (pins.ts) */
const UNCHECKED_TYPE = 0x27;
/* the ending's entries' state (enemies.ts `readEntry`) */
const ENDING = 0x1000;
/* a state id other than play's: the player select (source.test.ts) */
const PLAYER_SELECT = 8;

interface Entry {
    state: number;
    type: number;
    at?: [number, number, number];
}

/* a console in play on `map`, its enemy list holding `entries` */
function consoleWith(entries: readonly Entry[], map = 0x02) {
    const c = console64('ND4E.0');
    c.write(A.gameStateManager, 4, MANAGER);
    c.write(MANAGER + GSM.state, 4, GAMEPLAY);
    c.write(A.map, 1, map);
    c.write(A.currentMap, 1, map);
    /* the player's model at the origin: the dots need his room */
    c.write(A.playerModel, 4, PLAYER);
    c.write(EL.address + EL.count, 4, entries.length);
    entries.forEach((e, i) => {
        const entry = EL.address + EL.entries + i * EL.entryBytes;
        const actor = ACTOR + i * ACTOR_STRIDE;
        const model = MODEL + i * MODEL_STRIDE;
        c.write(entry + EL.state, 4, e.state);
        c.write(entry + EL.actor, 4, actor);
        c.write(actor + EA.id, 2, e.type);
        c.write(actor + EA.model, 4, model);
        const [x, y, z] = e.at ?? [10 * i, 0, -5 * i];
        c.writeFloat(model + PM.position, x);
        c.writeFloat(model + PM.position + 4, y);
        c.writeFloat(model + PM.position + 8, z);
    });
    return c;
}

const poll = (c: ReturnType<typeof console64>) => cvlodSource.createSession(c.memory)?.poll();

describe("Legacy of Darkness's enemy list", () => {
    it('sends the alive entries of the checked types, where their models stand, in the room', () => {
        const c = consoleWith([
            { state: ALIVE, type: FOREST_CREATURE, at: [83, 90, 21] },
            { state: DORMANT, type: FOREST_CREATURE },
            { state: DEAD, type: FOREST_CREATURE },
            { state: ATTACKING, type: FOREST_CREATURE, at: [-50, 68, -380] },
            { state: ALIVE, type: UNCHECKED_TYPE },
            { state: ALIVE, type: HOUND, at: [7, 0, 9] },
        ]);
        expect(poll(c)?.enemies).toEqual([
            { id: `enemy-0x${ACTOR.toString(16)}`, label: 'Enemy', x: 83, y: 90, z: 21, roomId: 0x02 },
            { id: `enemy-0x${(ACTOR + 3 * ACTOR_STRIDE).toString(16)}`, label: 'Enemy', x: -50, y: 68, z: -380, roomId: 0x02 },
            { id: `enemy-0x${(ACTOR + 5 * ACTOR_STRIDE).toString(16)}`, label: 'Hound', x: 7, y: 0, z: 9, roomId: 0x02 },
        ]);
    });

    it.each([
        ['the crystal near the player', { state: ALIVE_ONLY, type: CRYSTAL }, ['Crystal']],
        ['the crystal before', { state: DORMANT, type: CRYSTAL }, []],
        ['the giant skeleton in a state-3 move', { state: ALIVE, type: GIANT_SKELETON }, ['Giant skeleton']],
        ['the giant skeleton walking', { state: DEAD, type: GIANT_SKELETON }, []],
        ['the giant skeleton hit', { state: ACTIVE_DAMAGED, type: GIANT_SKELETON }, []],
        ['the skeleton fighting, hit', { state: ALIVE_DAMAGED, type: SKELETON }, ['Skeleton']],
        ['the skeleton climbing out of the hold', { state: DEAD, type: SKELETON }, []],
        ['a skeleton still under the floor', { state: DORMANT, type: SKELETON }, []],
    ] as const)('labels %s as the screen showed it, and only with the alive bit', (_, entry, labels) => {
        expect(poll(consoleWith([entry]))?.enemies?.map(e => e.label)).toEqual(labels);
    });

    it("draws Foggy Lake's boss at its body joint, not its model's root, and refuses a broken joint chain", () => {
        const c = consoleWith([{ state: ALIVE, type: LAKE_BOSS, at: [85, -20, -90] }]);
        c.write(MODEL + MN.child, 4, JOINT_1);
        c.write(JOINT_1 + MN.child, 4, JOINT_2);
        c.writeFloat(JOINT_1 + MN.translation, 1);
        c.writeFloat(JOINT_2 + MN.translation, 84);
        c.writeFloat(JOINT_2 + MN.translation + 4, 35);
        c.writeFloat(JOINT_2 + MN.translation + 8, -72);
        expect(poll(c)?.enemies).toEqual([{ id: `enemy-0x${ACTOR.toString(16)}`, label: 'Boss', x: 84, y: 35, z: -72, roomId: 0x02 }]);
        expect(poll(consoleWith([{ state: DEAD, type: LAKE_BOSS }]))?.enemies).toEqual([]);
        c.write(JOINT_1 + MN.child, 4, 0);
        expect(() => poll(c)).toThrow(/enemy joint 0x0 is outside RAM/);
    });

    it('sends an empty list when the room has none, and none while the next room loads', () => {
        expect(poll(consoleWith([]))?.enemies).toEqual([]);
        const c = consoleWith([{ state: ALIVE, type: FOREST_CREATURE }]);
        c.write(A.map, 1, 0x03);
        expect(poll(c)?.enemies).toBeUndefined();
    });

    it("doesn't read the model of an entry it won't show: an unchecked type's, or the ending's, which have none", () => {
        for (const entry of [
            { state: ALIVE, type: UNCHECKED_TYPE },
            { state: ENDING, type: FOREST_CREATURE },
        ]) {
            const c = consoleWith([entry]);
            c.write(ACTOR + EA.model, 4, 0);
            expect(poll(c)?.enemies, JSON.stringify(entry)).toEqual([]);
        }
    });

    it('reads the list in play only: elsewhere it may hold anything', () => {
        const c = consoleWith([{ state: ALIVE, type: FOREST_CREATURE }]);
        c.write(MANAGER + GSM.state, 4, PLAYER_SELECT);
        c.write(EL.address + EL.count, 4, EL.slots + 1);
        expect(poll(c)).not.toHaveProperty('enemies');
    });

    it('sends an actor once when a read lands while the game compacts the list', () => {
        const c = consoleWith([
            { state: ALIVE, type: FOREST_CREATURE, at: [1, 2, 3] },
            { state: ALIVE, type: HOUND },
        ]);
        c.write(EL.address + EL.entries + EL.entryBytes + EL.actor, 4, ACTOR);
        expect(poll(c)?.enemies).toEqual([{ id: `enemy-0x${ACTOR.toString(16)}`, label: 'Enemy', x: 1, y: 2, z: 3, roomId: 0x02 }]);
    });

    it('refuses a count outside the list, an actor or model outside RAM, and a coordinate outside any room', () => {
        const c = consoleWith([{ state: ALIVE, type: FOREST_CREATURE }]);
        c.write(EL.address + EL.count, 4, EL.slots + 1);
        expect(() => poll(c)).toThrow(/outside its 24 slots/);
        c.write(EL.address + EL.count, 4, -1);
        expect(() => poll(c)).toThrow(/outside its 24 slots/);
        c.write(EL.address + EL.count, 4, 1);
        c.write(ACTOR + EA.model, 4, 0);
        expect(() => poll(c)).toThrow(/enemy model 0x0 is outside RAM/);
        c.write(EL.address + EL.entries + EL.actor, 4, 0x00123456);
        expect(() => poll(c)).toThrow(/enemy actor 0x123456 is outside RAM/);
        expect(() => poll(consoleWith([{ state: ALIVE, type: FOREST_CREATURE, at: [40000, 0, 0] }]))).toThrow(/outside any room/);
        expect(() => poll(consoleWith([{ state: ALIVE, type: FOREST_CREATURE, at: [0, Number.NaN, 0] }]))).toThrow(/NaN is outside any room/);
        expect(() => enemyDots([{ actor: ACTOR, type: FOREST_CREATURE, state: ALIVE, position: null }], 2)).toThrow(/without a name or a position/);
    });

    it("polls nothing while an actor or the list can't be read", () => {
        const c = consoleWith([{ state: ALIVE, type: FOREST_CREATURE }]);
        for (const missing of [ACTOR, EL.address, MODEL + PM.position]) {
            const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(missing) ? null : c.memory.read(address, n)) };
            expect(readEnemies(memory), `0x${missing.toString(16)}`).toBeUndefined();
            expect(cvlodSource.createSession(memory)?.poll()).toBeNull();
        }
    });

    it("polls nothing while a joint of Foggy Lake's boss can't be read", () => {
        const c = consoleWith([{ state: ALIVE, type: LAKE_BOSS }]);
        c.write(MODEL + MN.child, 4, JOINT_1);
        c.write(JOINT_1 + MN.child, 4, JOINT_2);
        for (const missing of [MODEL + MN.child, JOINT_1 + MN.child]) {
            const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(missing) ? null : c.memory.read(address, n)) };
            expect(readEnemies(memory), `0x${missing.toString(16)}`).toBeUndefined();
        }
    });
});

/*
 * Gated: CVLOD_SNAPSHOTS=<TAS 10360S's `gameslate drive tas` folder> and CVLOD_ENEMY_SNAPSHOTS=<the
 * same movie's enemy windows, replayed with snapshots every 30 or 60 frames (README, Verification)>.
 */
const SNAPSHOTS = process.env.CVLOD_SNAPSHOTS;
const ENEMY_SNAPSHOTS = process.env.CVLOD_ENEMY_SNAPSHOTS;

const ramIn = (dir: string, frame: string) => new Uint8Array(fs.readFileSync(path.join(dir, frame, 'rdram.bin')));
const word = (ram: Uint8Array, address: number) => new DataView(ram.buffer).getUint32(address & 0x7fffff);

/*
 * The camera (addresses.ts `ENEMY_TYPES`): the view matrix's rows at 0x801CAE38 (f32, row vectors,
 * the camera looking down −z) and the 52° field of view across 240 lines.
 */
const VIEW_MATRIX = 0x801cae38;
const FOCAL_LINES = 120 / Math.tan(((52 / 2) * Math.PI) / 180);

/** Where a world point lands on the 320 × 240 screen, or null behind the camera. */
function project(ram: Uint8Array, x: number, y: number, z: number): [number, number] | null {
    const v = new DataView(ram.buffer);
    const m = (row: number, col: number) => v.getFloat32((VIEW_MATRIX & 0x7fffff) + row * 16 + col * 4);
    const c = [0, 1, 2].map(j => x * m(0, j) + y * m(1, j) + z * m(2, j) + m(3, j));
    const [cx = 0, cy = 0, cz = 0] = c;
    if (cz >= 0) return null;
    return [160 + (FOCAL_LINES * cx) / -cz, 120 - (FOCAL_LINES * cy) / -cz];
}

/*
 * Each type's frames, the screen point (320 × 240) where its creature's feet or base stood on
 * BizHawk's screenshot, read with the projected mark drawn on it (addresses.ts `ENEMY_TYPES`).
 */
const SEEN: ReadonlyArray<readonly [string, string, readonly [number, number]]> = [
    ['007590', 'Enemy', [176, 150]],
    ['007650', 'Enemy', [72, 123]],
    ['007710', 'Enemy', [51, 111]],
    ['007770', 'Enemy', [46, 139]],
    ['031980', 'Hound', [183, 125]],
    ['032040', 'Hound', [52, 129]],
    ['032100', 'Hound', [142, 153]],
    ['035840', 'Enemy', [190, 108]],
    ['035900', 'Enemy', [197, 136]],
    ['036140', 'Enemy', [102, 160]],
    ['071400', 'Laser turret', [162, 134]],
    ['071520', 'Laser turret', [135, 157]],
    ['071580', 'Laser turret', [107, 228]],
    ['086820', 'Enemy', [167, 120]],
    ['086880', 'Enemy', [178, 199]],
    ['086940', 'Enemy', [176, 139]],
    ['092520', 'Statue', [192, 127]],
    ['092580', 'Statue', [169, 217]],
    ['092820', 'Statue', [171, 209]],
    ['045840', 'Knight', [112, 135]],
    ['045870', 'Knight', [90, 148]],
    ['045900', 'Knight', [47, 184]],
    /* the reticle's centre on the crystal */
    ['093060', 'Crystal', [159, 74]],
    ['093090', 'Crystal', [161, 97]],
    ['093120', 'Crystal', [167, 117]],
    ['093135', 'Crystal', [171, 158]],
    /* its right foot, its lower bones as it crawls, its right foot */
    ['018000', 'Giant skeleton', [165, 215]],
    ['019000', 'Giant skeleton', [185, 134]],
    ['019400', 'Giant skeleton', [170, 223]],
    /* the middle of its trunk at the joint's height */
    ['006410', 'Boss', [161, 162]],
    ['006425', 'Boss', [166, 159]],
    ['006470', 'Boss', [168, 162]],
    ['006550', 'Boss', [163, 150]],
    /* its pelvis as it lies across the hold's hatch (the lock-on reticle on it) */
    ['003360', 'Skeleton', [222, 172]],
    ['003370', 'Skeleton', [220, 163]],
    ['003380', 'Skeleton', [215, 160]],
];
/* how far, in screen pixels, a mark may land from where the creature stood */
const MARK_SLACK = 12;

/*
 * The frames of the TAS's snapshots (229 folders, 2026-12-07) that send dots, and the dots' labels:
 * the room's alive enemies, on camera or not (60000, 63000 and 81000 have none on screen).
 */
const TAS_DOTS: ReadonlyArray<readonly [string, readonly string[]]> = [
    ['006410', ['Boss']],
    ['006505', ['Boss']],
    ['007517', Array<string>(4).fill('Enemy')],
    ['018000', ['Giant skeleton']],
    ['022908', Array<string>(2).fill('Dragon')],
    ['022950', Array<string>(2).fill('Dragon')],
    ['023050', Array<string>(2).fill('Dragon')],
    ['023150', Array<string>(2).fill('Dragon')],
    ['023250', Array<string>(2).fill('Dragon')],
    ['023350', Array<string>(2).fill('Dragon')],
    ['023450', Array<string>(2).fill('Dragon')],
    ['035646', ['Enemy']],
    ['036000', Array<string>(2).fill('Enemy')],
    ['046094', Array<string>(2).fill('Knight')],
    ['060000', Array<string>(4).fill('Enemy')],
    ['063000', Array<string>(2).fill('Enemy')],
    ['072000', Array<string>(3).fill('Laser turret')],
    ['081000', Array<string>(2).fill('Knight')],
    ['087000', ['Enemy']],
    ['092452', Array<string>(2).fill('Statue')],
    ['093000', Array<string>(2).fill('Statue')],
];

/* the code that keeps the list, read in the TAS's RAM, checked decoded (op and immediate), never as words */
const ENEMY_LIST_CODE: ReadonlyArray<readonly [number, string, number, string]> = [
    /* decodeItype's immediate is signed: lui 0x8010 reads −0x7FF0 */
    [0x80045648, 'lui', 0x8010 - 0x10000, "EnemyList_init: the list's high half"],
    [0x8004564c, 'addiu', -28384, "EnemyList_init: its low half, 0x800F9120"],
    [0x80045654, 'addiu', 0x308, 'EnemyList_init: the bytes it zeroes'],
    [0x8004567c, 'slti', EL.slots, 'add: no entry past the 24th'],
    [0x8004569c, 'addiu', -28380, 'add: the first entry, 0x800F9124'],
    [0x800456a8, 'lw', EL.actor, "add: each entry's actor"],
    [0x800456c0, 'addiu', EL.entryBytes, "add: the entries' stride"],
];

describe.runIf(SNAPSHOTS)('the enemy list in TAS 10360S', () => {
    it('is kept by the code the recomp names, and every frame reads, with dots only where a checked type lives', () => {
        const dir = SNAPSHOTS ?? '';
        const frames = fs.readdirSync(dir).filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin'))).sort();
        const last = ramIn(dir, frames[frames.length - 1] ?? '');
        for (const [address, op, imm, what] of ENEMY_LIST_CODE) expect([opName(word(last, address)), decodeItype(word(last, address)).imm], what).toEqual([op, imm]);
        const dots = frames
            .map(frame => [frame, (cvlodSource.createSession(rdramMemory(ramIn(dir, frame), 'ND4E.0'))?.poll()?.enemies ?? []).map(e => e.label)] as const)
            .filter(([, labels]) => labels.length > 0);
        expect(dots).toEqual(TAS_DOTS);
    });
});

describe.runIf(ENEMY_SNAPSHOTS)("the TAS's enemy windows", () => {
    it('puts each checked type where BizHawk showed the creature', () => {
        for (const [frame, label, [sx, sy]] of SEEN) {
            const ram = ramIn(ENEMY_SNAPSHOTS ?? '', frame);
            const enemies = cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll()?.enemies ?? [];
            const marks = enemies.filter(e => e.label === label).map(placed).map(e => project(ram, e.x, e.y, e.z));
            const near = marks.filter(m => m !== null && Math.hypot(m[0] - sx, m[1] - sy) <= MARK_SLACK);
            expect(near.length, `${frame} ${label}: ${JSON.stringify(marks)}`).toBe(1);
        }
    });

    /* the hold's skeleton reads 2 while it climbs out of the hatch and as it sinks back (addresses.ts `ENEMY_TYPES`) */
    it.each(['003180', '003350', '003410'])('draws no skeleton at %s, as it rises or sinks', frame => {
        const enemies = cvlodSource.createSession(rdramMemory(ramIn(ENEMY_SNAPSHOTS ?? '', frame), 'ND4E.0'))?.poll()?.enemies ?? [];
        expect(enemies.filter(e => e.label === 'Skeleton')).toEqual([]);
    });
});

import fs from 'node:fs';
import path from 'node:path';
import { guardNotNull } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { rdramMemory } from '../rdram-memory.js';
import { ADDRESSES as A, LEVEL_TOTALS, LOOK_ACTION, MOBJ as M, MOBJINFO, PLAYER as P, SECTOR, STATE } from './addresses.js';
import { d64Source } from './source.js';

/*
 * D64FIGHT-01, D64FIGHT-02: a level in the console's memory with one monster in it, read through
 * the pack's own session. The healths here are made up: the game's are its own table's.
 */

const BODY = 0x80143f60;
const MONSTER = 0x80150000;
const SECTORS = 0x80200000;
const STATES = 0x80210000;
const WAITING = STATES;
const CHASING = STATES + 0x14;
const PAIN = STATES + 0x28;
const CHASE_ACTION = 0x8001146c;
const LIVE_MONSTER = 0x400004;
const COUNTKILL = 0x400000;

const IMP = 9;
const BARON = 12;
const CYBERDEMON = 16;
const MOTHER_DEMON = 19;
/* a different number a kind, so the row read is the monster's own */
const fullOf = (type: number) => 700 + type;

interface Monster {
    type?: number;
    left?: number;
    flags?: number;
    state?: number;
}

function level({ type = IMP, left = 700, flags = LIVE_MONSTER, state = WAITING }: Monster = {}) {
    const c = console64('NDME.0');
    c.write(A.drawerStatus, 4, 1);
    c.write(A.gameMap, 4, 1);
    c.write(A.player + P.mo, 4, BODY | 0);
    c.write(A.player + P.health, 4, 55);
    c.write(A.mobjHead + M.next, 4, BODY | 0);
    c.write(BODY + M.player, 4, A.player | 0);
    c.write(BODY + M.health, 4, 55);
    c.write(BODY + M.next, 4, MONSTER | 0);
    c.write(MONSTER + M.type, 4, type);
    c.write(MONSTER + M.health, 4, left);
    c.write(MONSTER + M.flags, 4, flags);
    c.write(MONSTER + M.state, 4, state | 0);
    c.write(MONSTER + M.next, 4, A.mobjHead | 0);
    c.write(A.sectors, 4, SECTORS | 0);
    c.write(A.numSectors, 4, 1);
    c.write(SECTORS + SECTOR.flags, 4, 0);
    c.write(A.levelTotals + LEVEL_TOTALS.kills, 4, 1);
    for (let t = 0; t < MOBJINFO.monsterRows; t++) c.write(A.mobjInfo + t * MOBJINFO.strideBytes + MOBJINFO.spawnHealth, 4, fullOf(t));
    c.write(WAITING + STATE.action, 4, LOOK_ACTION | 0);
    c.write(CHASING + STATE.action, 4, CHASE_ACTION | 0);
    /* a state with no action of its own */
    c.write(PAIN + STATE.action, 4, 0);
    return c;
}
const fights = (m?: Monster) =>
    d64Source
        .createSession(level(m).memory)
        ?.poll()
        ?.enemies?.map(({ label, health, boss }) => ({ label, health, boss }));

describe("D64FIGHT-01: a monster's health on the Map", () => {
    it.each([
        ['full', fullOf(IMP)],
        ['hurt', 12],
        ['with a sliver left', 1],
    ])('is what it has left and what its kind begins with: %s', (_, left) => {
        expect(fights({ left })).toEqual([{ label: 'Imp', health: { left, full: fullOf(IMP) }, boss: undefined }]);
    });

    it('sends no dead one', () => {
        expect(fights({ left: 0 })).toEqual([]);
        expect(fights({ left: -4 })).toEqual([]);
        expect(fights({ left: 12, flags: COUNTKILL })).toEqual([]);
    });

    it('has no full amount where the table holds none', () => {
        const c = level({ left: 12 });
        c.write(A.mobjInfo + IMP * MOBJINFO.strideBytes + MOBJINFO.spawnHealth, 4, 0);
        expect(d64Source.createSession(c.memory)?.poll()?.enemies?.[0]?.health).toEqual({ left: 12 });
    });
});

describe('D64FIGHT-02: a boss is marked once it is after the player', () => {
    it.each([
        ['Cyberdemon', CYBERDEMON],
        ['Mother Demon', MOTHER_DEMON],
    ])('%s: not while it waits, hurt or not', (label, type) => {
        const health = { left: 700, full: fullOf(type) };
        expect(fights({ type, state: WAITING })).toEqual([{ label, health, boss: undefined }]);
        expect(fights({ type, state: CHASING })).toEqual([{ label, health, boss: true }]);
        expect(fights({ type, state: PAIN })).toEqual([{ label, health, boss: true }]);
        expect(fights({ type, state: CHASING, left: 0 })).toEqual([]);
    });

    it('is no other monster', () => {
        expect(fights({ type: BARON, state: CHASING })).toMatchObject([{ label: 'Baron of Hell', boss: undefined }]);
    });
});

describe('a failed read', () => {
    const blocking = (memory: GameMemory, address: number): GameMemory => ({
        ...memory,
        read: (at, n) => (at === BigInt(address) ? null : memory.read(at, n)),
    });

    it.each([
        ["of the monsters' table", A.mobjInfo],
        ['of the monster', MONSTER],
        ["of a boss's state", CHASING + STATE.action],
    ])('%s gives no sample', (_, address) => {
        const { memory } = level({ type: CYBERDEMON, state: CHASING });
        expect(d64Source.createSession(memory)?.poll()).not.toBeNull();
        expect(d64Source.createSession(blocking(memory, address))?.poll()).toBeNull();
    });
});

/* D64_SNAPSHOTS=<a `gameslate drive` snapshot folder with frames in a level>, as in map.test.ts */
const SNAPSHOTS = process.env.D64_SNAPSHOTS;
describe.runIf(SNAPSHOTS)('against the running game', () => {
    it('reads no monster over what its kind begins with, in every snapshot', () => {
        const dir = SNAPSHOTS ?? '';
        const frames = fs.readdirSync(dir).filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin')));
        let read = 0;
        for (const frame of frames) {
            const state = d64Source.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(dir, frame, 'rdram.bin'))), 'NDME.0'))?.poll();
            for (const { label, health } of state?.enemies ?? []) {
                guardNotNull(health?.full, () => `${label} at ${frame} has no full amount`);
                expect(health.left, `${label} at ${frame}`).toBeLessThanOrEqual(health.full);
                read++;
            }
        }
        expect(read).toBeGreaterThan(0);
    }, 120_000);
});

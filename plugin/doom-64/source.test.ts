import { Bytes, evaluate, getCounterView } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { ADDRESSES as A, LEVEL_TOTALS, MOBJ as M, MOBJ_READ_BYTES, PLAYER as P, SECTOR } from './addresses.js';
import { d64Pack, placeName } from './pack.js';
import { d64Source, d64State, liveMonsters, presentItems, type D64Mobj, type D64Player, type D64Raw } from './source.js';
import { NO_FIGHTS } from './monster-health.js';

const BODY_AT = 0x80143f60;
const FIXED = 65536;
const PLAYER: D64Player = {
    mo: BODY_AT,
    health: 100,
    armor: 0,
    cards: [0, 0, 0, 0, 0, 0],
    artifacts: 0,
    backpack: 0,
    weapons: [0, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    ammo: { bullets: 50, shells: 0, cells: 0, rockets: 0 },
    maxAmmo: { bullets: 200, shells: 50, cells: 300, rockets: 50 },
    kills: 3,
    items: 1,
    secrets: 0,
};
/* the player at (-168.5, -1369.25), 8 units up, facing north (a quarter turn from east) */
const BODY: D64Mobj = {
    address: BODY_AT,
    x: -168.5 * FIXED,
    y: -1369.25 * FIXED,
    z: 8 * FIXED,
    angle: 0x40000000,
    flags: 0x4,
    player: A.player,
    type: 0,
    state: 0,
    health: 100,
};
/* a live Imp, a dead Zombieman, and a thing that isn't a monster */
const IMP: D64Mobj = { address: 0x80150000, x: 100 * FIXED, y: -200 * FIXED, z: 0, angle: 0xc0000000, flags: 0x400004, player: 0, type: 9, state: 0, health: 60 };
const CORPSE: D64Mobj = { ...IMP, address: 0x80150100, type: 7, flags: 0x400000, health: -3 };
const ITEM: D64Mobj = { ...IMP, address: 0x80150200, type: 49, flags: 0x1, health: 1000 };
const TOTALS = { kills: 55, items: 33, secrets: 4 };
/* three sectors: the second a secret still to find, the third lit and scrolling but no secret */
const SECTOR_FLAGS = [0, 0x20, 0x1c00];
const LEVEL: D64Raw = {
    drawerStatus: 1,
    demoPlayback: 0,
    skill: 1,
    map: 1,
    player: PLAYER,
    body: BODY,
    things: [],
    fights: NO_FIGHTS,
    totals: TOTALS,
    sectorFlags: SECTOR_FLAGS,
    itemsSeen: [],
};

describe('Doom 64', () => {
    it('reads a level: its place, skill, status bar, weapons and counts', () => {
        expect(d64State(LEVEL, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'map-01',
            difficulty: 'bring-it-on',
            position: { x: -168.5, y: 8, z: -1369.25, headingDeg: 90 },
            enemies: [],
            inventory: ['weapon_fist', 'weapon_pistol'],
            objectives: {},
            flags: {},
            flagSets: { 'map-01-secret-sectors': [0b10] },
            counters: {
                health: 100,
                armor: 0,
                kills: 3,
                items: 1,
                secrets: 0,
                killsTotal: 55,
                itemsTotal: 33,
                secretsTotal: 4,
                bullets: 50,
                bulletsMax: 200,
                shells: 0,
                shellsMax: 50,
                cells: 0,
                cellsMax: 300,
                rockets: 0,
                rocketsMax: 50,
            },
        });
    });

    it.each([
        ['the title screen (a demo of level 33)', { demoPlayback: 1, map: 33 }, 'title', 'menus'],
        ['an attract demo', { demoPlayback: 1, map: 9 }, 'title', 'menus'],
        ['the menus', { drawerStatus: 0 }, 'menu', 'menus'],
        ['the story text between episodes', { drawerStatus: 2 }, 'cutscene', 'story'],
        ['the finale', { drawerStatus: 3 }, 'cutscene', 'story'],
    ])('reads %s', (_, change, phase, locationId) => {
        const state = d64State({ ...LEVEL, ...change }, 0);
        expect(state).toMatchObject({ phase, locationId, flags: {} });
        /* players[0] isn't read there: the inventory is left out (not tracked), not empty */
        expect(state).not.toHaveProperty('inventory');
        expect(state.counters).toEqual({});
        expect(state).not.toHaveProperty('flagSets');
    });

    it('puts the monsters still alive on the map, and nothing else', () => {
        expect(d64State({ ...LEVEL, things: [BODY, IMP, CORPSE, ITEM] }, 0).enemies).toEqual([
            { id: 'mobj-80150000', label: 'Imp', x: 100, y: 0, z: -200, headingDeg: 270, health: { left: 60 } },
        ]);
        /* in a level, none alive is an empty list, not an unknown */
        expect(d64State({ ...LEVEL, things: [BODY, CORPSE, ITEM] }, 0).enemies).toEqual([]);
        expect(d64State({ ...LEVEL, drawerStatus: 0 }, 0)).not.toHaveProperty('enemies');
    });

    it.each([
        ['alive', IMP],
        ['dead', CORPSE],
    ])('refuses a counted kill (%s) of a type it has no monster for', (_, m) => {
        expect(() => liveMonsters([{ ...m, type: 3 }], NO_FIGHTS)).toThrow(/counts as a kill but its type 3/);
    });

    it.each([
        ['without MF_SHOOTABLE (P_KillMobj clears it)', { flags: 0x400000 }],
        ['without MF_COUNTKILL', { flags: 0x4 }],
        ['at 0 health', { health: 0 }],
        ['of a type that is no monster, not counted as a kill', { type: 3, flags: 0x4 }],
    ])('leaves off a thing %s', (_, change) => {
        expect(liveMonsters([{ ...IMP, ...change }], NO_FIGHTS)).toEqual([]);
    });

    it.each([
        ['no body', { body: null }, /without the player's body/],
        ['a body that is another player\'s', { body: { ...BODY, player: 0 } }, /not the player's body/],
        ['a body that is not a player', { body: { ...BODY, type: 9 } }, /type 9/],
    ])('refuses a level with %s', (_, change, message) => {
        expect(() => d64State({ ...LEVEL, ...change }, 0)).toThrow(message);
    });

    it('lists the keys, artifacts and backpack held', () => {
        const player = {
            ...PLAYER,
            cards: [1, 0, 0, 0, 0, 1],
            artifacts: 0b101,
            backpack: 1,
            maxAmmo: { bullets: 400, shells: 100, cells: 600, rockets: 100 },
        };
        expect(d64State({ ...LEVEL, player }, 0).inventory).toEqual([
            'weapon_fist',
            'weapon_pistol',
            'key_blue_card',
            'key_red_skull',
            'artifact_1',
            'artifact_3',
            'backpack',
        ]);
    });

    /* HACKED-01: the game tests these as C truth (p_inter.c, p_spec.c, st_main.c), so a hacked non-zero is held */
    it.each([
        ['a backpack of 2', { backpack: 2 }, 'backpack'],
        ['a key of 2', { cards: [2, 0, 0, 0, 0, 0] }, 'key_blue_card'],
        ['a key of -1', { cards: [0, 0, 0, 0, 0, -1] }, 'key_red_skull'],
        ['a weapon of 7', { weapons: [0, 1, 1, 0, 0, 0, 0, 0, 0, 7] }, 'weapon_unmaker'],
    ])('HACKED-01: holds %s, as the game reads it', (_, change, item) => {
        const state = d64State({ ...LEVEL, player: { ...PLAYER, ...change } }, 0);
        expect(state.phase).toBe('in_stage');
        expect(state.inventory).toContain(item);
    });

    it('refuses a key or weapon it read short', () => {
        expect(() => d64State({ ...LEVEL, player: { ...PLAYER, cards: [0, 0, 0, 0, 0] } }, 0)).toThrow(/key red_skull was not read/);
        expect(() => d64State({ ...LEVEL, player: { ...PLAYER, weapons: [0, 1, 1] } }, 0)).toThrow(/weapon .* was not read/);
    });

    /* HACKED-01, decided 2026-12-17: a hacked save's values are shown as the game holds them (fail-loud.md) */
    it.each([
        ['health past 200', { health: 999 }, { health: 999 }],
        ['negative health', { health: -1 }, { health: -1 }],
        ['armor past 200', { armor: 500 }, { armor: 500 }],
        ['negative armor', { armor: -1 }, { armor: -1 }],
        ['ammo past its max', { ammo: { ...PLAYER.ammo, bullets: 9999 } }, { bullets: 9999, bulletsMax: 200 }],
        ['negative ammo', { ammo: { ...PLAYER.ammo, rockets: -1 } }, { rockets: -1 }],
        ['a max that is neither base nor doubled', { maxAmmo: { ...PLAYER.maxAmmo, cells: 999 } }, { cellsMax: 999 }],
        ['a doubled max without the backpack', { maxAmmo: { bullets: 400, shells: 100, cells: 600, rockets: 100 } }, { bulletsMax: 400 }],
        ['negative kills', { kills: -1 }, { kills: -1 }],
        ['more kills than the level holds', { kills: 900 }, { kills: 900, killsTotal: 55 }],
        ['more items than the level holds', { items: 34 }, { items: 34, itemsTotal: 33 }],
        ['more secrets than the level holds', { secrets: 5 }, { secrets: 5, secretsTotal: 4 }],
    ])('shows a hacked save with %s as the game holds it', (_, change, counters) => {
        const state = d64State({ ...LEVEL, player: { ...PLAYER, ...change } }, 0);
        expect(state).not.toBeNull();
        expect(state.phase).toBe('in_stage');
        expect(state.counters).toMatchObject(counters);
    });

    it('leaves an artifact bit past the three out of the inventory and keeps the rest of the state', () => {
        const state = d64State({ ...LEVEL, player: { ...PLAYER, artifacts: 0b1001 } }, 0);
        expect(state.phase).toBe('in_stage');
        expect(state.inventory).toEqual(['weapon_fist', 'weapon_pistol', 'artifact_1']);
    });

    it('takes a count equal to its total', () => {
        const player = { ...PLAYER, kills: 55, items: 33, secrets: 4 };
        expect(d64State({ ...LEVEL, player }, 0).counters).toMatchObject({ kills: 55, items: 33, secrets: 4 });
    });

    it('refuses a level without its totals', () => {
        expect(() => d64State({ ...LEVEL, totals: null }, 0)).toThrow(/without its totals/);
    });

    it.each([
        ['kills', 3, 55, '5%'],
        ['items', 1, 33, '3%'],
        ['secrets', 4, 4, '100%'],
    ])('shows %s as a share of the total', (id, value, total, text) => {
        const counter = d64Pack.catalogue.counters.find(c => c.id === id);
        if (!counter) throw new Error(`no ${id} counter`);
        const player = { ...PLAYER, [id]: value };
        expect(getCounterView(counter, d64State({ ...LEVEL, player, totals: { ...TOTALS, [id]: total } }, 0))?.text).toBe(text);
    });

    it('leaves a share of a zero total unknown (the sdk shows it as —)', () => {
        const counter = d64Pack.catalogue.counters.find(c => c.id === 'secrets');
        if (!counter) throw new Error('no secrets counter');
        expect(getCounterView(counter, d64State({ ...LEVEL, totals: { ...TOTALS, secrets: 0 } }, 0))).toBeNull();
    });

    it.each([
        ['a secret sector', [0x20], [0b1]],
        ['a found secret (the game cleared MS_SECRET)', [0], [0]],
        ['other sector flags only', [0x1fdf], [0]],
        ['the ninth sector a secret', [0, 0, 0, 0, 0, 0, 0, 0, 0x20], [0, 0b1]],
    ])('streams each sector\'s secret flag: %s', (_, sectorFlags, bits) => {
        expect(d64State({ ...LEVEL, sectorFlags }, 0).flagSets).toEqual({ 'map-01-secret-sectors': bits });
    });

    /* a box of shells placed at (100, -200), and the same lying where a monster dropped it */
    const SHELLS: D64Mobj = { ...IMP, address: 0x80150300, type: 77, flags: 0x1, health: 1000 };
    it.each([
        ['a placed pickup', [SHELLS], ['map-01-item-100--200-77']],
        ['a pickup a monster dropped (MF_DROPPED)', [{ ...SHELLS, flags: 0x20001 }], []],
        ['a monster or a key', [IMP, { ...SHELLS, type: 51 }], []],
        ['a pickup at a fraction of a unit (whole units, toward 0)', [{ ...SHELLS, x: 100.5 * FIXED, y: -200.75 * FIXED }], ['map-01-item-100--200-77']],
    ])('finds %s lying in the level', (_, things, flags) => {
        expect(presentItems(things, 'map-01')).toEqual(flags);
    });

    it.each([
        ['seen and still there', ['map-01-item-100--200-77'], [SHELLS], { 'map-01-item-100--200-77': true }],
        ['seen and gone', ['map-01-item-100--200-77'], [], { 'map-01-item-100--200-77': false }],
        ['never seen', [], [], {}],
    ])('flags a pickup %s', (_, itemsSeen, things, flags) => {
        expect(d64State({ ...LEVEL, things, itemsSeen }, 0).flags).toEqual(flags);
    });

    it.each([
        ['level 0', { map: 0 }, /gamemap 0/],
        ['level 33 outside a demo', { map: 33 }, /gamemap 33/],
        ['a DrawerStatus the game never sets', { drawerStatus: 4 }, /DrawerStatus 4/],
        ['a demoplayback that is not a boolean', { demoPlayback: 2 }, /demoplayback is 2/],
    ])('refuses %s', (_, change, message) => {
        expect(() => d64State({ ...LEVEL, ...change }, 0)).toThrow(message);
    });

    /* a body and a ring holding it and one Imp, with different values in every field */
    function writeLevelThings(c: ReturnType<typeof console64>, imp = 0x80150000) {
        c.write(A.player + P.mo, 4, BODY_AT);
        const thing = (at: number, m: Omit<D64Mobj, 'address'>, next: number) => {
            c.write(at + M.x, 4, m.x);
            c.write(at + M.y, 4, m.y);
            c.write(at + M.z, 4, m.z);
            c.write(at + M.angle, 4, m.angle | 0);
            c.write(at + M.flags, 4, m.flags);
            c.write(at + M.player, 4, m.player | 0);
            c.write(at + M.type, 4, m.type);
            c.write(at + M.health, 4, m.health);
            c.write(at + M.next, 4, next | 0);
        };
        c.write(A.mobjHead + M.next, 4, BODY_AT | 0);
        thing(BODY_AT, BODY, imp);
        thing(imp, IMP, A.mobjHead);
        writeSectors(c, SECTOR_FLAGS);
        c.write(A.levelTotals + LEVEL_TOTALS.kills, 4, TOTALS.kills);
        c.write(A.levelTotals + LEVEL_TOTALS.items, 4, TOTALS.items);
        c.write(A.levelTotals + LEVEL_TOTALS.secrets, 4, TOTALS.secrets);
    }

    const SECTORS_AT = 0x80200000;
    function writeSectors(c: ReturnType<typeof console64>, flags: readonly number[], at = SECTORS_AT) {
        c.write(A.sectors, 4, at | 0);
        c.write(A.numSectors, 4, flags.length);
        flags.forEach((f, i) => c.write(at + i * SECTOR.strideBytes + SECTOR.flags, 4, f));
    }

    it('polls NDME.0 memory at the addresses', () => {
        const c = console64('NDME.0');
        writeLevelThings(c);
        c.write(A.drawerStatus, 4, 1);
        c.write(A.gameSkill, 4, 3);
        c.write(A.gameMap, 4, 32);
        const at = (offset: number) => A.player + offset;
        c.write(at(P.health), 4, 57);
        c.write(at(P.armorPoints), 4, 120);
        c.write(at(P.cards) + 4 * 2, 4, 1);
        c.write(at(P.artifacts), 4, 0b010);
        c.write(at(P.weaponOwned) + 4 * 8, 4, 1);
        [12, 34, 56, 7].forEach((n, i) => c.write(at(P.ammo) + 4 * i, 4, n));
        [200, 50, 300, 50].forEach((n, i) => c.write(at(P.maxAmmo) + 4 * i, 4, n));
        c.write(at(P.killCount), 4, 40);
        c.write(at(P.itemCount), 4, 9);
        c.write(at(P.secretCount), 4, 2);
        expect(d64Source.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'map-32',
            difficulty: 'watch-me-die',
            inventory: ['weapon_bfg_9000', 'key_red_card', 'artifact_2'],
            counters: { health: 57, armor: 120, bullets: 12, shells: 34, cells: 56, rockets: 7, kills: 40, items: 9, secrets: 2, killsTotal: 55, itemsTotal: 33, secretsTotal: 4 },
            flagSets: { 'map-32-secret-sectors': [0b10] },
            position: { x: -168.5, y: 8, z: -1369.25, headingDeg: 90 },
            enemies: [{ id: 'mobj-80150000', label: 'Imp', x: 100, y: 0, z: -200, headingDeg: 270 }],
        });
    });

    /* a level in memory: the ring holds the body, an Imp and a box of shells */
    function levelWithShells() {
        const c = console64('NDME.0');
        writeLevelThings(c);
        const shells = 0x80150300;
        c.write(0x80150000 + M.next, 4, shells | 0);
        c.write(shells + M.x, 4, 100 * FIXED);
        c.write(shells + M.y, 4, -200 * FIXED);
        c.write(shells + M.flags, 4, 0x1);
        c.write(shells + M.type, 4, 77);
        c.write(shells + M.next, 4, A.mobjHead | 0);
        c.write(A.drawerStatus, 4, 1);
        c.write(A.gameMap, 4, 1);
        c.write(A.player + P.health, 4, 100);
        [200, 50, 300, 50].forEach((n, i) => c.write(A.player + P.maxAmmo + 4 * i, 4, n));
        return c;
    }

    const SHELLS_FLAG = 'map-01-item-100--200-77';
    /* a session that has seen the shells, then sees them picked up (P_RemoveMobj unlinks them) */
    function shellsTaken() {
        const c = levelWithShells();
        const session = d64Source.createSession(c.memory);
        expect(session?.poll()?.flags).toEqual({ [SHELLS_FLAG]: true });
        c.write(0x80150000 + M.next, 4, A.mobjHead | 0);
        expect(session?.poll()?.flags).toEqual({ [SHELLS_FLAG]: false });
        return { c, session };
    }

    it('flags a pickup taken once the session has seen it, through the pause menu', () => {
        const { session } = shellsTaken();
        /* paused, DrawerStatus stays 1 and end_time is unchanged: the same instance */
        expect(session?.poll()?.flags).toEqual({ [SHELLS_FLAG]: false });
    });

    it.each([
        ['a death\'s reload (end_time changes, seen only in a level)', (c: ReturnType<typeof console64>) => c.write(A.endTime, 4, 0x310)],
        ['the next level', (c: ReturnType<typeof console64>) => c.write(A.gameMap, 4, 2)],
    ])('starts a new list of pickups seen on %s: a pickup not seen there is unknown', (_, change) => {
        const { c, session } = shellsTaken();
        change(c);
        expect(session?.poll()?.flags).toEqual({});
    });

    it('starts a new list after any poll outside a level, the same level and end_time again included', () => {
        const { c, session } = shellsTaken();
        c.write(A.drawerStatus, 4, 0);
        expect(session?.poll()?.flags).toEqual({});
        c.write(A.drawerStatus, 4, 1);
        expect(session?.poll()?.flags).toEqual({});
    });

    it('starts a new list after a poll that could not read memory', () => {
        const c = levelWithShells();
        let readable = true;
        const session = d64Source.createSession({ ...c.memory, read: (a, n) => (readable ? c.memory.read(a, n) : null) });
        expect(session?.poll()?.flags).toEqual({ [SHELLS_FLAG]: true });
        readable = false;
        expect(session?.poll()).toBeNull();
        readable = true;
        c.write(0x80150000 + M.next, 4, A.mobjHead | 0);
        expect(session?.poll()?.flags).toEqual({});
    });

    it.each([
        ['no sectors', A.numSectors, 0, /numsectors 0 is outside/],
        ['more sectors than any level holds', A.numSectors, 4097, /numsectors 4097 is outside/],
        ['sectors outside RAM', A.sectors, 0x00200000, /sectors 0x200000 \(3\) is outside RAM/],
        ['sectors that run past the end of RAM', A.sectors, 0x807fff00, /sectors 0x807fff00 \(3\) is outside RAM/],
    ])('refuses a level with %s', (_, address, value, message) => {
        const c = levelWithShells();
        c.write(address, 4, value);
        expect(() => d64Source.createSession(c.memory)?.poll()).toThrow(message);
    });

    it('polls nothing while the sectors cannot be read', () => {
        const { memory } = levelWithShells();
        const session = d64Source.createSession({ ...memory, read: (at, n) => (at === BigInt(SECTORS_AT) ? null : memory.read(at, n)) });
        expect(session?.poll()).toBeNull();
    });

    it("polls nothing for a read that reads a count over its total once (a load tearing it), and shows it from the second poll running: the game's own count", () => {
        const c = levelWithShells();
        c.write(A.player + P.killCount, 4, 56);
        const session = d64Source.createSession(c.memory);
        expect(session?.poll()).toBeNull();
        expect(session?.poll()?.counters).toMatchObject({ kills: 56, killsTotal: 55 });
        expect(session?.poll()?.counters).toMatchObject({ kills: 56, killsTotal: 55 });
    });

    it('polls again after one read over its total once the counts are back within it', () => {
        const c = levelWithShells();
        c.write(A.player + P.itemCount, 4, 34);
        const session = d64Source.createSession(c.memory);
        expect(session?.poll()).toBeNull();
        c.write(A.player + P.itemCount, 4, 33);
        expect(session?.poll()?.counters).toMatchObject({ items: 33 });
        c.write(A.player + P.itemCount, 4, 34);
        expect(session?.poll()).toBeNull();
    });

    it.each([
        ['the level ends (DrawerStatus)', A.drawerStatus, 0],
        ['the level reloads (end_time)', A.endTime, 0x44],
    ])('polls nothing when %s while it is read', (_, address, value) => {
        const c = levelWithShells();
        /* the change lands as the ring is walked, between the first reads and the last */
        const memory: GameMemory = {
            ...c.memory,
            read: (at, n) => {
                if (at === BigInt(A.mobjHead)) c.write(address, 4, value);
                return c.memory.read(at, n);
            },
        };
        expect(d64Source.createSession(memory)?.poll()).toBeNull();
    });

    it.each(Object.entries(LEVEL_TOTALS))('refuses a negative level total (%s)', (_, offset) => {
        const c = levelWithShells();
        c.write(A.levelTotals + offset, 4, -1);
        expect(() => d64Source.createSession(c.memory)?.poll()).toThrow(/a level total is negative/);
    });

    it('refuses a ring that leaves RAM', () => {
        const c = console64('NDME.0');
        writeLevelThings(c);
        /* the body's next points below KSEG0: the core reads null there, as the fake does */
        c.write(BODY_AT + M.next, 4, 0x00150000);
        c.write(A.drawerStatus, 4, 1);
        c.write(A.gameMap, 4, 1);
        c.write(A.player + P.health, 4, 100);
        [200, 50, 300, 50].forEach((n, i) => c.write(A.player + P.maxAmmo + 4 * i, 4, n));
        expect(() => d64Source.createSession(c.memory)?.poll()).toThrow(/mobjhead ring 0x150000 is outside RAM/);
    });

    /* memory whose `at` thing reads its next as `brokenNext` on the first `walks` walks of the ring
     * (each walk starts by reading mobjhead) */
    function breakLink(memory: GameMemory, at: number, brokenNext: number, walks: number): GameMemory {
        let heads = 0;
        return {
            ...memory,
            read: (address, n) => {
                const b = memory.read(address, n);
                if (address === BigInt(A.mobjHead)) heads++;
                if (!b || address !== BigInt(at) || n !== MOBJ_READ_BYTES || heads > walks) return b;
                const copy = new Uint8Array(n);
                for (let i = 0; i < n; i++) copy[i] = b.readUInt8(i);
                new DataView(copy.buffer).setUint32(M.next, brokenNext >>> 0);
                return new Bytes(copy);
            },
        };
    }

    /* a level ring: body -> Imp -> a second Imp -> head */
    function threeThingRing() {
        const c = console64('NDME.0');
        writeLevelThings(c);
        const second = 0x80150400;
        c.write(0x80150000 + M.next, 4, second | 0);
        c.write(second + M.flags, 4, IMP.flags);
        c.write(second + M.type, 4, IMP.type);
        c.write(second + M.health, 4, IMP.health);
        c.write(second + M.next, 4, A.mobjHead | 0);
        c.write(A.drawerStatus, 4, 1);
        c.write(A.gameMap, 4, 1);
        c.write(A.player + P.health, 4, 100);
        [200, 50, 300, 50].forEach((n, i) => c.write(A.player + P.maxAmmo + 4 * i, 4, n));
        return c;
    }

    it.each([
        ['out of RAM', 0x00150000],
        ['round a loop', 0x80150000],
    ])('walks the ring again when a link breaks mid-walk (%s), as a thing freed while the game runs leaves it', (_, brokenNext) => {
        const { memory } = threeThingRing();
        const state = d64Source.createSession(breakLink(memory, 0x80150000, brokenNext, 1))?.poll();
        expect(state?.enemies?.map(e => e.id)).toEqual(['mobj-80150000', 'mobj-80150400']);
    });

    it('refuses a ring whose link is broken on the second walk too', () => {
        const { memory } = threeThingRing();
        expect(() => d64Source.createSession(breakLink(memory, 0x80150000, 0x00150000, 2))?.poll()).toThrow(
            /0x150000 is outside RAM, on two walks running/,
        );
    });

    it('refuses a ring that never comes back to its head', () => {
        const c = console64('NDME.0');
        writeLevelThings(c);
        c.write(0x80150000 + M.next, 4, 0x80150000 | 0);
        c.write(A.drawerStatus, 4, 1);
        c.write(A.gameMap, 4, 1);
        expect(() => d64Source.createSession(c.memory)?.poll()).toThrow(/runs past 4096 things/);
    });

    it('reads neither the body nor the ring outside a level', () => {
        const c = console64('NDME.0');
        /* a freed body's stale pointer, as the menus after Quit Game keep it */
        c.write(A.player + P.mo, 4, 0x00063158);
        expect(d64Source.createSession(c.memory)?.poll()).toMatchObject({ phase: 'menu', position: null });
    });

    it('polls the title screen as a demo of level 33', () => {
        const c = console64('NDME.0');
        c.write(A.demoPlayback, 4, 1);
        c.write(A.drawerStatus, 4, 1);
        c.write(A.gameMap, 4, 33);
        expect(d64Source.createSession(c.memory)?.poll()).toMatchObject({ phase: 'title', locationId: 'menus' });
    });

    it('polls nothing while memory cannot be read', () => {
        const memory = { ...console64('NDME.0').memory, read: () => null };
        expect(d64Source.createSession(memory)?.poll()).toBeNull();
    });

    it.each(Object.entries(A))('polls nothing in a level while %s cannot be read', (_, address) => {
        const { memory } = levelWithShells();
        const partial = { ...memory, read: (at: bigint, n: number) => (at === BigInt(address) ? null : memory.read(at, n)) };
        expect(d64Source.createSession(partial)?.poll()).toBeNull();
    });

    it.each([
        [25, 'met'],
        [1, 'met'],
        [26, 'unmet'],
        [0, 'unmet'],
    ])('offers the low-health chip at %s: %s', (health, expected) => {
        const chip = d64Pack.catalogue.chips.find(c => c.id === 'low-health');
        if (!chip?.when) throw new Error('the pack has a low-health chip');
        expect(evaluate(chip.when, d64State({ ...LEVEL, player: { ...PLAYER, health } }, 0))).toBe(expected);
    });

    it('offers the secrets chip in a level and not in the menus', () => {
        const chip = d64Pack.catalogue.chips.find(c => c.id === 'secrets');
        if (!chip?.when) throw new Error('the pack has a secrets chip');
        expect(evaluate(chip.when, d64State(LEVEL, 0))).toBe('met');
        expect(evaluate(chip.when, d64State({ ...LEVEL, drawerStatus: 0 }, 0))).not.toBe('met');
    });

    it('names places, and refuses one it does not know', () => {
        expect(placeName('map-01')).toBe('Staging Area (MAP01)');
        expect(placeName('map-32')).toBe('Hectic (MAP32)');
        expect(placeName('menus')).toBe('Menus');
        expect(() => placeName('map-33')).toThrow(/not a Doom 64 place/);
    });

    /* a key past the game's tables is held raw for that field alone (HACKED-02) */
    it('HACKED-02: holds a gameskill past the four raw, named by number, and keeps the level', () => {
        const state = d64State({ ...LEVEL, skill: 4 }, 0);
        expect(state.difficulty).toBe('skill-4');
        expect(state.counters).toMatchObject({ health: 100, kills: 3 });
        expect(d64Pack.describeState?.(state)?.[0]).toBe('Staging Area (MAP01) on skill #4');
    });

    it('describes a level and the menus for the AI', () => {
        const player = { ...PLAYER, cards: [0, 1, 0, 0, 0, 0] };
        expect(d64Pack.describeState?.(d64State({ ...LEVEL, player }, 0))).toEqual([
            'Staging Area (MAP01) on Bring it on!',
            'health 100, armor 0; 50 bullets, 0 shells, 0 cells, 0 rockets',
            'this level: 3 of 55 kills, 1 of 33 items, 0 of 4 secrets found',
            'keys: Yellow keycard',
        ]);
        expect(d64Pack.describeState?.(d64State({ ...LEVEL, drawerStatus: 0 }, 0))).toEqual(['Menus']);
        expect(d64Pack.describeState?.(d64State({ ...LEVEL, drawerStatus: 2 }, 0))).toEqual(['The story text']);
        expect(d64Pack.describeState?.(d64State(LEVEL, 0))?.at(-1)).toBe('no keys');
        /* an inventory not read says nothing about keys, rather than "no keys" */
        const { inventory: _, ...unread } = d64State(LEVEL, 0);
        expect(d64Pack.describeState?.(unread)).toEqual([
            'Staging Area (MAP01) on Bring it on!',
            'health 100, armor 0; 50 bullets, 0 shells, 0 cells, 0 rockets',
            'this level: 3 of 55 kills, 1 of 33 items, 0 of 4 secrets found',
        ]);
    });

    it('refuses to describe a level without its status bar', () => {
        const state = d64State(LEVEL, 0);
        const { bullets: _, ...counters } = state.counters ?? {};
        expect(() => d64Pack.describeState?.({ ...state, counters })).toThrow(/bullets counter/);
    });
});

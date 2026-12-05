import { Bytes, evaluate } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { ADDRESSES as A, MOBJ as M, MOBJ_READ_BYTES, PLAYER as P } from './addresses.js';
import { d64Pack, placeName } from './pack.js';
import { d64Source, d64State, liveMonsters, type D64Mobj, type D64Player, type D64Raw } from './source.js';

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
    health: 100,
};
/* a live Imp, a dead Zombieman, and a thing that isn't a monster */
const IMP: D64Mobj = { address: 0x80150000, x: 100 * FIXED, y: -200 * FIXED, z: 0, angle: 0xc0000000, flags: 0x400004, player: 0, type: 9, health: 60 };
const CORPSE: D64Mobj = { ...IMP, address: 0x80150100, type: 7, flags: 0x400000, health: -3 };
const ITEM: D64Mobj = { ...IMP, address: 0x80150200, type: 49, flags: 0x1, health: 1000 };
const LEVEL: D64Raw = { drawerStatus: 1, demoPlayback: 0, skill: 1, map: 1, player: PLAYER, body: BODY, things: [] };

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
            counters: {
                health: 100,
                armor: 0,
                kills: 3,
                items: 1,
                secrets: 0,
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
        expect(state).toMatchObject({ phase, locationId, inventory: [] });
        expect(state.counters).toEqual({});
    });

    it('puts the monsters still alive on the map, and nothing else', () => {
        expect(d64State({ ...LEVEL, things: [BODY, IMP, CORPSE, ITEM] }, 0).enemies).toEqual([
            { id: 'mobj-80150000', label: 'Imp', x: 100, y: 0, z: -200, headingDeg: 270 },
        ]);
        /* in a level, none alive is an empty list, not an unknown */
        expect(d64State({ ...LEVEL, things: [BODY, CORPSE, ITEM] }, 0).enemies).toEqual([]);
        expect(d64State({ ...LEVEL, drawerStatus: 0 }, 0)).not.toHaveProperty('enemies');
    });

    it.each([
        ['alive', IMP],
        ['dead', CORPSE],
    ])('refuses a counted kill (%s) of a type it has no monster for', (_, m) => {
        expect(() => liveMonsters([{ ...m, type: 3 }])).toThrow(/counts as a kill but its type 3/);
    });

    it.each([
        ['without MF_SHOOTABLE (P_KillMobj clears it)', { flags: 0x400000 }],
        ['without MF_COUNTKILL', { flags: 0x4 }],
        ['at 0 health', { health: 0 }],
        ['of a type that is no monster, not counted as a kill', { type: 3, flags: 0x4 }],
    ])('leaves off a thing %s', (_, change) => {
        expect(liveMonsters([{ ...IMP, ...change }])).toEqual([]);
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

    it.each([
        ['health past 200', { health: 201 }, /health 201/],
        ['negative health', { health: -1 }, /health -1/],
        ['armor past 200', { armor: 201 }, /armor 201/],
        ['negative armor', { armor: -1 }, /armor -1/],
        ['ammo past its max', { ammo: { ...PLAYER.ammo, bullets: 201 } }, /bullets 201/],
        ['negative ammo', { ammo: { ...PLAYER.ammo, rockets: -1 } }, /rockets -1/],
        ['a max that is neither base nor doubled', { maxAmmo: { ...PLAYER.maxAmmo, cells: 400 } }, /max cells 400/],
        [
            'a doubled max without the backpack',
            { maxAmmo: { bullets: 400, shells: 100, cells: 600, rockets: 100 } },
            /max bullets 400/,
        ],
        ['a backpack that is not a boolean', { backpack: 2 }, /the backpack is 2/],
        ['a key that is not a boolean', { cards: [2, 0, 0, 0, 0, 0] }, /key blue_card is 2/],
        ['a weapon that is not a boolean', { weapons: [0, 1, 1, 0, 0, 0, 0, 0, 0, 7] }, /weapon unmaker is 7/],
        ['an artifact bit past the three', { artifacts: 0b1000 }, /artifact bits 8/],
        ['negative artifact bits', { artifacts: -1 }, /artifact bits -1/],
        ['negative kills', { kills: -1 }, /negative/],
        ['negative items', { items: -1 }, /negative/],
        ['negative secrets', { secrets: -1 }, /negative/],
    ])('refuses %s', (_, change, message) => {
        expect(() => d64State({ ...LEVEL, player: { ...PLAYER, ...change } }, 0)).toThrow(message);
    });

    it.each([
        ['level 0', { map: 0 }, /gamemap 0/],
        ['level 33 outside a demo', { map: 33 }, /gamemap 33/],
        ['Nightmare (not in the original)', { skill: 4 }, /gameskill 4/],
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
            counters: { health: 57, armor: 120, bullets: 12, shells: 34, cells: 56, rockets: 7, kills: 40, items: 9, secrets: 2 },
            position: { x: -168.5, y: 8, z: -1369.25, headingDeg: 90 },
            enemies: [{ id: 'mobj-80150000', label: 'Imp', x: 100, y: 0, z: -200, headingDeg: 270 }],
        });
    });

    it('refuses a ring that leaves RAM', () => {
        const c = console64('NDME.0');
        writeLevelThings(c, 0x00150000);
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

    it.each(Object.entries(A))('polls nothing while %s cannot be read', (_, address) => {
        const { memory } = console64('NDME.0');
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

    it('describes a level and the menus for the AI', () => {
        const player = { ...PLAYER, cards: [0, 1, 0, 0, 0, 0] };
        expect(d64Pack.describeState?.(d64State({ ...LEVEL, player }, 0))).toEqual([
            'Staging Area (MAP01) on Bring it on!',
            'health 100, armor 0; 50 bullets, 0 shells, 0 cells, 0 rockets',
            'this level: 3 kills, 1 items, 0 secrets found',
            'keys: Yellow keycard',
        ]);
        expect(d64Pack.describeState?.(d64State({ ...LEVEL, drawerStatus: 0 }, 0))).toEqual(['Menus']);
        expect(d64Pack.describeState?.(d64State({ ...LEVEL, drawerStatus: 2 }, 0))).toEqual(['The story text']);
        expect(d64Pack.describeState?.(d64State(LEVEL, 0))?.at(-1)).toBe('no keys');
    });

    it('refuses to describe a level without its status bar', () => {
        const state = d64State(LEVEL, 0);
        const { bullets: _, ...counters } = state.counters ?? {};
        expect(() => d64Pack.describeState?.({ ...state, counters })).toThrow(/bullets counter/);
    });
});

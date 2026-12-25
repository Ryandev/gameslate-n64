import fs from 'node:fs';
import path from 'node:path';
import { evaluate, type Condition, type GameState } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { ADDRESSES } from './addresses.js';
import { COUNTED_ITEMS } from './checklists.js';
import { readLevel, type Level, type Thing } from './level.js';
import { levelLandmarks } from './map.js';
import { itemHereFlag, PICKUPS } from './pickups.js';
import { KEY_THINGS, pickupPin, secretPins } from './pins.js';
import { romOrder, toBigEndian } from '../rom.js';
import { MAPS } from './places.js';
import { rdramMemory } from '../rdram-memory.js';
import { d64Source, d64State, SKILLS, type D64Mobj, type D64Raw } from './source.js';
import { mapWad, romWad, type Wad } from './wad.js';
import { NO_FIGHTS } from './monster-health.js';

const thing = (type: number, options: number, tid = 0): Thing => ({ x: 10, y: -20, z: 0, angle: 0, type, options, tid });

const UNTRACKED = 'An action in the level can remove it, so whether it was picked up is not tracked.';

describe('a pickup\'s pin', () => {
    const shells = { id: 'item-4', label: 'Box of shells', category: 'ammo', world: [10, 0, -20], kind: 'poi', spoilerFree: true };
    const collectedBy = { not: { flag: 'map-03-item-10--20-77' } };
    it.each([
        ['on every skill, with no tid: tracked', thing(2049, 7), { ...shells, collectedBy }],
        ['with a tid (a line can fade it out): not tracked, and says so', thing(2049, 7, 12), { ...shells, context: UNTRACKED }],
        [
            'waiting to spawn, on Watch me die! only',
            thing(2049, 0x24, 12),
            {
                ...shells,
                hiddenWhen: { not: { any: [{ difficulty: 'watch-me-die' }] } },
                context: `On Watch me die! only. Appears when something in the level spawns it. ${UNTRACKED}`,
            },
        ],
        [
            'counted as a secret (MTF_SECRET)',
            thing(2049, 0x107),
            { ...shells, spoilerFree: false, collectedBy, context: 'Picking it up counts as a secret.' },
        ],
        ['on no skill', thing(2049, 0), undefined],
        ['a thing that is no pickup (an Imp)', thing(3001, 7), undefined],
        ['a key (keyPin pins those)', thing(5, 7), undefined],
    ])('%s', (_, t, expected) => {
        expect(pickupPin(t, 4, 'map-03')).toEqual(expected);
    });

    it.each([
        [2006, 'BFG 9000', 'weapons'],
        [84, 'Unmaker', 'weapons'],
        [2013, 'Soulsphere', 'powerups'],
        [2012, 'Medikit', 'health'],
        [2019, 'Mega armor', 'armor'],
        [2007, 'Clip', 'ammo_small'],
        [2014, 'Health bonus', 'bonuses'],
    ])('names doomednum %s %s, in %s', (type, label, category) => {
        expect(pickupPin(thing(type, 7), 0, 'map-01')).toMatchObject({ label, category });
    });
});

/* two sectors: 0 a plain room, 1 a secret square (0..64) split into two leafs, the larger east */
function secretLevel(tag: number, flagCopyTags: number[]): Level {
    return {
        name: 'MAP05',
        vertices: [
            { x: 0, y: 0 },
            { x: 16, y: 0 },
            { x: 64, y: 0 },
            { x: 64, y: 64 },
            { x: 16, y: 64 },
            { x: 0, y: 64 },
        ],
        lines: [],
        sideSectors: [],
        sectors: [
            { floor: 0, ceiling: 128, special: 0, tag: 0, flags: 0 },
            { floor: 0, ceiling: 128, special: 0, tag, flags: 0x20 | 0x200 },
        ],
        leafs: [
            { vertices: [0, 1, 4, 5], sector: 1 },
            { vertices: [1, 2, 3, 4], sector: 1 },
        ],
        things: [],
        macros: [],
        flagCopyTags,
    };
}

describe('a secret area\'s pin', () => {
    const pin = { id: 'secret-1', label: 'Secret area', world: [40, 0, 32], kind: 'poi', category: 'secrets' };
    it.each([
        ['tracked by its sector\'s MS_SECRET', 7, [], { ...pin, collectedBy: { not: { bit: { set: 'map-05-secret-sectors', index: 0, mask: 0b10 } } } }],
        ['tracked when the level copies flags onto other tags only', 7, [3, 8], { ...pin, collectedBy: { not: { bit: { set: 'map-05-secret-sectors', index: 0, mask: 0b10 } } } }],
        ['not tracked when the level can copy flags onto its tag', 7, [3, 7], { ...pin, context: 'An action in the level can change this sector, so finding it is not tracked.' }],
    ])('is %s, in its largest subsector', (_, tag, copies, expected) => {
        expect(secretPins(secretLevel(tag, copies), 'map-05')).toEqual([expected]);
    });

    it('is no pin for a level without secret sectors', () => {
        const level = secretLevel(0, []);
        expect(secretPins({ ...level, sectors: level.sectors.map(s => ({ ...s, flags: 0 })) }, 'map-05')).toEqual([]);
    });

    it('refuses a secret sector with no subsector', () => {
        expect(() => secretPins({ ...secretLevel(0, []), leafs: [] }, 'map-05')).toThrow(/secret sector 1 has no subsector/);
    });

    it('is the same pin with its leafs wound clockwise', () => {
        const level = secretLevel(7, []);
        const leafs = level.leafs.map(l => ({ ...l, vertices: [...l.vertices].reverse() }));
        expect(secretPins({ ...level, leafs }, 'map-05')).toEqual(secretPins(level, 'map-05'));
    });

    it('stands at the vertex mean of a leaf with no area (collinear)', () => {
        const level = secretLevel(7, []);
        expect(secretPins({ ...level, leafs: [{ vertices: [0, 1, 2], sector: 1 }] }, 'map-05')[0]?.world).toEqual([27, 0, 0]);
    });

    it('refuses a secret sector\'s leaf with no outline rather than pin it at (0, 0)', () => {
        const level = secretLevel(7, []);
        expect(() => secretPins({ ...level, leafs: [{ vertices: [], sector: 1 }] }, 'map-05')).toThrow(/no outline/);
    });

    it('keys a sector past the eighth by its byte and bit', () => {
        const level = secretLevel(0, []);
        const plain = { floor: 0, ceiling: 128, special: 0, tag: 0, flags: 0 };
        const sectors = [...Array.from({ length: 9 }, () => plain), { ...plain, flags: 0x20 }];
        const leafs = [{ vertices: [1, 2, 3, 4], sector: 9 }];
        expect(secretPins({ ...level, sectors, leafs }, 'map-05')[0]?.collectedBy).toEqual({ not: { bit: { set: 'map-05-secret-sectors', index: 1, mask: 0b10 } } });
    });
});

/* the pins' conditions against what the source streams */
describe('a pin\'s status from the live state', () => {
    const body: D64Mobj = { address: 0x80143f60, x: 0, y: 0, z: 0, angle: 0, flags: 0x4, player: ADDRESSES.player, type: 0, state: 0, health: 100 };
    const shells: D64Mobj = { address: 0x80150000, x: 10 * 65536, y: -20 * 65536, z: 0, angle: 0, flags: 0x1, player: 0, type: 77, state: 0, health: 1000 };
    const raw: D64Raw = {
        drawerStatus: 1,
        demoPlayback: 0,
        skill: 0,
        map: 3,
        player: {
            mo: body.address,
            health: 100,
            armor: 0,
            cards: [0, 0, 0, 0, 0, 0],
            artifacts: 0,
            backpack: 0,
            weapons: [0, 1, 1, 0, 0, 0, 0, 0, 0, 0],
            ammo: { bullets: 50, shells: 0, cells: 0, rockets: 0 },
            maxAmmo: { bullets: 200, shells: 50, cells: 300, rockets: 50 },
            kills: 0,
            items: 0,
            secrets: 0,
        },
        body,
        things: [],
        fights: NO_FIGHTS,
        totals: { kills: 0, items: 0, secrets: 1 },
        sectorFlags: [0, 0x20],
        itemsSeen: [],
    };
    const shellsPin = pickupPin(thing(2049, 7), 0, 'map-03')?.collectedBy;
    const secretPin = secretPins(secretLevel(0, []), 'map-03')[0]?.collectedBy;
    const status = (condition: Condition | undefined, change: Partial<D64Raw>) => {
        if (!condition) throw new Error('no collectedBy');
        return evaluate(condition, d64State({ ...raw, ...change }, 0));
    };
    const seen = ['map-03-item-10--20-77'];

    it.each([
        ['lying there', { things: [shells], itemsSeen: seen }, 'unmet'],
        ['gone after it was seen', { things: [], itemsSeen: seen }, 'met'],
        ['never seen', { things: [], itemsSeen: [] }, 'unknown'],
        ['in the menus', { drawerStatus: 0, itemsSeen: seen }, 'unknown'],
        ['in another level', { map: 4, things: [], itemsSeen: ['map-04-item-10--20-77'] }, 'unknown'],
    ])('a pickup %s: %s', (_, change, expected) => {
        expect(status(shellsPin, change)).toBe(expected);
    });

    it.each([
        ['still to find', { sectorFlags: [0, 0x20] }, 'unmet'],
        ['found (the game cleared MS_SECRET)', { sectorFlags: [0, 0], player: { ...raw.player, secrets: 1 } }, 'met'],
        ['in the menus', { drawerStatus: 0 }, 'unknown'],
        ['in another level', { map: 4, sectorFlags: [0, 0] }, 'unknown'],
    ])('a secret area %s: %s', (_, change, expected) => {
        expect(status(secretPin, change)).toBe(expected);
    });
});

/*
 * Against the player's own ROM and the replay's snapshots, when given (D64_ROM, D64_SNAPSHOTS, as
 * map.test.ts). Nothing from either is committed.
 */
const ROM_PATH = process.env.D64_ROM;
const SNAPSHOTS = process.env.D64_SNAPSHOTS;
/* doomednums the game counts (`doominfo.c`): MF_COUNTKILL monsters (its MF_COUNTITEM pickups are COUNTED_ITEMS) */
const COUNT_KILL = new Set([3008, 3009, 3010, 3002, 58, 67, 3004, 9, 3001, 3007, 3005, 3003, 69, 3006, 68, 16, 3014, 71, 3013]);
const SKILL_BIT = [1, 1, 2, 4];
const MTF_SPAWN = 0x20;
const MTF_SECRET = 0x100;

/* what a level's totals start at on a skill, and what its things waiting to spawn can add */
function levelTotals(level: Level, skill: number) {
    const placed = level.things.filter(t => t.options & (SKILL_BIT[skill] ?? 0));
    const count = (things: Thing[]) => ({
        kills: things.filter(t => COUNT_KILL.has(t.type)).length,
        items: things.filter(t => COUNTED_ITEMS.has(t.type)).length,
        secrets: things.filter(t => t.options & MTF_SECRET).length,
    });
    const now = count(placed.filter(t => !(t.options & MTF_SPAWN)));
    const later = count(placed.filter(t => t.options & MTF_SPAWN));
    const sectors = level.sectors.filter(x => x.flags & 0x20).length;
    return { now: { ...now, secrets: now.secrets + sectors }, later };
}

/*
 * mobjinfo[] (DOOM64-RE `doominfo.c`, 0x80051238): NUMMOBJTYPES rows of 24 ints (mobjinfo_t),
 * doomednum first and flags at +0x54. The boot code copies the ROM from 0x1000 to the entry point
 * (the header's word at 8), so a RAM address is ROM offset + entry - 0x1000.
 */
const MOBJINFO = { address: 0x80051238, rows: 131, rowBytes: 0x60, flags: 0x54 } as const;
const MF_SPECIAL = 0x1;
/* MT_FAKEITEM: touchable but no pickup (an invisible trigger) */
const FAKE_ITEM = 89;

function readMobjinfo(rom: Uint8Array): Array<{ doomednum: number; flags: number }> {
    const v = new DataView(rom.buffer, rom.byteOffset, rom.byteLength);
    const base = MOBJINFO.address - v.getUint32(8) + 0x1000;
    return Array.from({ length: MOBJINFO.rows }, (_, i) => ({
        doomednum: v.getInt32(base + i * MOBJINFO.rowBytes),
        flags: v.getInt32(base + i * MOBJINFO.rowBytes + MOBJINFO.flags),
    }));
}

describe.runIf(ROM_PATH)('the pins of a Doom 64 US 1.0 ROM', () => {
    let wad: Wad | undefined;
    let mobjinfo: Array<{ doomednum: number; flags: number }> = [];
    beforeAll(() => {
        const file = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const order = romOrder(file.subarray(0, 4));
        if (!order) throw new Error('not an N64 ROM');
        const rom = toBigEndian(file, order);
        wad = romWad(rom, 'NDME.0');
        mobjinfo = readMobjinfo(rom);
    });

    it('names each pickup by its mobjinfo row: the row\'s doomednum is the table\'s', () => {
        expect(mobjinfo[0]?.doomednum).toBe(-1);
        for (const [doomednum, p] of PICKUPS) expect(mobjinfo[p.mobjType]?.doomednum, `${p.pin.label}`).toBe(doomednum);
    });

    it('has every thing the player can pick up (MF_SPECIAL) as a pickup or a key', () => {
        const specials = mobjinfo.filter(m => m.flags & MF_SPECIAL && m.doomednum !== FAKE_ITEM).map(m => m.doomednum);
        expect(specials.length).toBeGreaterThan(30);
        expect(specials.filter(d => !PICKUPS.has(d) && !KEY_THINGS.has(d))).toEqual([]);
    });
    const levelOf = (map: number) => {
        if (!wad) throw new Error('no ROM');
        return readLevel(mapWad(wad, map), `MAP${String(map).padStart(2, '0')}`);
    };

    it('tracks every secret area: no action of any level rewrites a secret sector\'s flags', () => {
        const untracked = MAPS.flatMap((_, i) => secretPins(levelOf(i + 1), `map-${i + 1}`).filter(p => !p.collectedBy).map(p => `MAP${i + 1} ${p.id}`));
        expect(untracked).toEqual([]);
    });

    it('pins a pickup for every pickup thing placed on some skill', () => {
        for (const [i] of MAPS.entries()) {
            const level = levelOf(i + 1);
            const pins = levelLandmarks(level, `map-${i + 1}`).filter(p => p.id.startsWith('item-'));
            /* by the ROM's own flags, not the table the pins come from */
            const special = new Set(mobjinfo.filter(m => m.flags & MF_SPECIAL && m.doomednum !== FAKE_ITEM).map(m => m.doomednum));
            const placed = level.things.filter(t => t.options & 7 && special.has(t.type) && !KEY_THINGS.has(t.type));
            expect(pins.length, `MAP${i + 1}`).toBe(placed.length);
        }
    });

    it.runIf(SNAPSHOTS)('reads the totals the level holds, and its pickups and secret areas where it placed them', () => {
        const dir = SNAPSHOTS ?? '';
        const checked: string[] = [];
        const frames = fs.readdirSync(dir).filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin'))).sort();
        /* the pickups each skill's frames saw lying, and the tracked pins each skill shows */
        const lying = new Map<string, Set<string>>();
        const tracked = new Map<string, Set<string>>();
        for (const frame of frames) {
            /* each frame alone: its flags are exactly the pickups lying in it */
            const memory = rdramMemory(new Uint8Array(fs.readFileSync(path.join(dir, frame, 'rdram.bin'))), 'NDME.0');
            const state: GameState | null | undefined = d64Source.createSession(memory)?.poll();
            if (!state?.position || !state.difficulty) continue;
            const map = Number(state.locationId.slice('map-'.length));
            const level = levelOf(map);
            const skill = SKILLS.findIndex(s => s === state.difficulty);
            const { now, later } = levelTotals(level, skill);
            for (const name of ['kills', 'items', 'secrets'] as const) {
                const total = state.counters?.[`${name}Total`];
                expect(total, `${frame} ${name}`).toBeGreaterThanOrEqual(now[name]);
                expect(total, `${frame} ${name}`).toBeLessThanOrEqual(now[name] + later[name]);
            }
            const pins = levelLandmarks(level, state.locationId).filter(p => p.collectedBy && (!p.hiddenWhen || evaluate(p.hiddenWhen, state) !== 'met'));
            const flagOf = (p: (typeof pins)[number]) => JSON.stringify(p.collectedBy);
            const items = pins.filter(p => p.id.startsWith('item-'));
            const itemFlags = new Set(items.map(flagOf));
            /* every pickup lying in the ring is one the level placed on this skill, by place and mobj type
             * (with a tid or not) */
            const placedHere = new Set(
                level.things.flatMap(t => {
                    const p = PICKUPS.get(t.type);
                    return p && t.options & (SKILL_BIT[skill] ?? 0) ? [itemHereFlag(state.locationId, t.x, t.y, p.mobjType)] : [];
                }),
            );
            expect(Object.keys(state.flags).filter(f => !placedHere.has(f)), frame).toEqual([]);
            const here = Object.keys(state.flags).map(flag => JSON.stringify({ not: { flag } }));
            const key = `${state.locationId} ${state.difficulty}`;
            for (const f of here) (lying.get(key) ?? lying.set(key, new Set()).get(key))?.add(f);
            tracked.set(key, itemFlags);
            const secrets = pins.filter(p => p.id.startsWith('secret-'));
            const found = secrets.filter(p => p.collectedBy && evaluate(p.collectedBy, state) === 'met').length;
            expect(found, frame).toBeLessThanOrEqual(state.counters?.secrets ?? 0);
            expect(secrets.every(p => p.collectedBy && evaluate(p.collectedBy, state) !== 'unknown'), frame).toBe(true);
            checked.push(`${frame} (${key}: ${here.filter(f => itemFlags.has(f)).length} of ${items.length} tracked pickups lying, ${found} of ${secrets.length} secret areas found)`);
        }
        /* and every tracked pickup pin was seen lying in some frame of its skill */
        for (const [key, flags] of tracked) expect([...flags].filter(f => !lying.get(key)?.has(f)), key).toEqual([]);
        console.log(`pins against the replay: ${checked.join(', ')}`);
        expect(checked.length).toBeGreaterThan(0);
    });
});

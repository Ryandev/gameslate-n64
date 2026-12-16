import fs from 'node:fs';
import path from 'node:path';
import { Bytes, createEvaluationContext, layoutSlotViews, type GameState } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { ALIEN_WEAPONS, CARRIED_GRID_SLOTS, CARRIED_ITEMS, CARRIED_NAMES, carriedItemIn, readCarried } from './carried.js';
import { bodyHarvestPack } from './pack.js';
import { readRom } from '../rom.js';
import { bodyHarvestSource, FUEL_GAUGE_FULL } from './source.js';

const romFile = (bytes: Uint8Array) => ({ name: 'bh.z64', size: bytes.length, read: (offset: number, length: number) => bytes.subarray(offset, offset + length) });
const slots = (...ids: number[]) => new Bytes(Uint8Array.from(ids));

describe("Body Harvest's carried list", () => {
    it.each([
        ['an empty list', slots(0, 0, 0, 0, 0, 0, 0), []],
        ['one item', slots(2, 0, 0, 0, 0, 0, 0), [2]],
        ['a full list, in order', slots(1, 3, 5, 7, 9, 10, 17), [1, 3, 5, 7, 9, 10, 17]],
        /* the seventh slot is read, the byte after it isn't */
        ['an item in the last slot only', slots(0, 0, 0, 0, 0, 0, 12, 4), [12]],
        ['the highest id the game gives', slots(17, 0, 0, 0, 0, 0, 0), [17]],
    ])('reads %s', (_what, bytes, ids) => {
        expect(readCarried(bytes)).toEqual(ids);
    });

    it('refuses an id past the last the game gives, as the read is wrong', () => {
        expect(() => readCarried(slots(2, 18, 0, 0, 0, 0, 0))).toThrow(/weaponSlots\[1\] is 18/);
        expect(() => readCarried(slots(0, 0, 0, 0, 0, 0, 0xff))).toThrow(/weaponSlots\[6\] is 255/);
    });

    it.each([
        ['carried_1', 'Fuel refill'],
        ['carried_2', 'Pistol'],
        ['carried_3', 'Shotgun'],
        ['carried_4', 'Rifle'],
        ['carried_5', 'Machine Gun'],
        ['carried_6', 'Rocket Launcher'],
        ['carried_7', 'TNT'],
        ['carried_8', 'Sun Shield'],
        ['carried_9', 'Grenades'],
        /* the level's own, by the level's name; the Comet's has none on the page */
        ['carried_10_greece', 'Tri-Spinner'],
        ['carried_10_java', 'Starburst'],
        ['carried_10_america', 'Lightning Gun'],
        ['carried_10_siberia', 'Disruptor'],
        ['carried_10', 'Alien weapon'],
        ['carried_11', 'Vehicle Weapon 1'],
        ['carried_12', 'Vehicle Weapon 2'],
        /* past the items page's pointer table: no name */
        ['carried_13', 'Weapon 13'],
        ['carried_17', 'Weapon 17'],
    ])('names %s as the items page does, else by number', (id, label) => {
        expect(CARRIED_ITEMS.find(i => i.id === id)?.label).toBe(label);
    });

    it('lists every item once, in order: id 10 as each level\'s own, then the Comet\'s', () => {
        const plain = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `carried_${from + i}`);
        expect(CARRIED_ITEMS.map(i => i.id)).toEqual([
            ...plain(1, 9),
            'carried_10_greece',
            'carried_10_java',
            'carried_10_america',
            'carried_10_siberia',
            'carried_10',
            ...plain(11, 17),
        ]);
    });

    it.each([
        [10, 'greece', 'carried_10_greece'],
        [10, 'java', 'carried_10_java'],
        [10, 'america', 'carried_10_america'],
        [10, 'siberia', 'carried_10_siberia'],
        /* the items page names none on the Comet */
        [10, 'comet', 'carried_10'],
        [2, 'greece', 'carried_2'],
        [11, 'siberia', 'carried_11'],
        /* other ids are the same item anywhere */
        [2, 'frontend', 'carried_2'],
    ])('streams id %i in %s as %s', (id, place, item) => {
        expect(carriedItemIn(id, place)).toBe(item);
    });

    it("refuses the level's own weapon off a level: the list is read in a level only", () => {
        expect(() => carriedItemIn(10, 'frontend')).toThrow(/id 10\) read in frontend, not a level/);
    });

    /* the cells the grid draws in a place, as the panel computes them */
    const cellsIn = (locationId: string) => {
        const grid = bodyHarvestPack.catalogue.inventoryLayouts.find(l => l.kind === 'slotGrid');
        if (grid?.kind !== 'slotGrid') throw new Error('no slot grid');
        const state: GameState = { provenance: { source: 'ram', asOf: 0 }, position: null, objectives: {}, flags: {}, phase: 'in_stage', locationId };
        return layoutSlotViews(grid, state, createEvaluationContext(bodyHarvestPack.catalogue, state));
    };
    const plainCells = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17].map(id => `carried_${id}`);

    it.each([
        ['greece', 'carried_10_greece'],
        ['java', 'carried_10_java'],
        ['america', 'carried_10_america'],
        ['siberia', 'carried_10_siberia'],
        ['comet', 'carried_10'],
    ])("draws id 10's cell in %s as %s, and no other level's", (level, item) => {
        const cells = cellsIn(level);
        expect(cells.map(c => c.id)).toEqual([...plainCells.slice(0, 9), item, ...plainCells.slice(9)]);
        expect(cells.every(c => c.applies === 'yes')).toBe(true);
    });

    it("draws no id-10 cell at the frontend, which is no level", () => {
        expect(cellsIn('frontend').map(c => c.id)).toEqual(plainCells);
    });

    it('lays every item out in the slot grid, each once', () => {
        expect(CARRIED_GRID_SLOTS.map(slot => (typeof slot === 'string' ? slot : 'id' in slot ? slot.id : slot.chain))).toEqual(CARRIED_ITEMS.map(i => i.id));
    });
});

/*
 * Against a TAS replay's snapshots, when given: BH_SNAPSHOTS=<a `gameslate drive tas` folder of
 * WMJ's level-1 movie>. Nothing from it is committed. The README's Verification has what each
 * snapshot's screen showed; this pins that the pack reads only what the HUD showed there.
 */
const SNAPSHOTS = process.env.BH_SNAPSHOTS;

function rdramMemory(bytes: Uint8Array): GameMemory {
    const at = (guest: number) => guest & 0x1fffffff;
    return {
        buildId: 'NBHE.0',
        commandLine: [],
        moduleBase: 0n,
        read: (address, n) => {
            const i = at(Number(address));
            return i + n <= bytes.length ? new Bytes(bytes.slice(i, i + n)) : null;
        },
        isValidRange: (address, n) => at(Number(address)) + n <= bytes.length,
        resolveSymbol: () => null,
        refreshMappings: () => {},
    };
}

describe.runIf(SNAPSHOTS)("the replay's carried list and fuel", () => {
    const states = (): GameState[] =>
        fs
            .readdirSync(SNAPSHOTS ?? '')
            .filter(frame => fs.existsSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')))
            .sort()
            .flatMap(frame => bodyHarvestSource.createSession(rdramMemory(new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')))))?.poll() ?? []);

    it('carries the pistol, then a vehicle\'s weapon, and nothing the HUD never showed', () => {
        const all = states();
        /* the frontend's list isn't read: left out there, and read everywhere else */
        expect(all.every(s => (s.locationId === 'frontend') === (s.inventory === undefined))).toBe(true);
        const lists = all.flatMap(s => (s.inventory ? [s.inventory.join()] : []));
        /* in a level Adam always carries something (the pistol from loading Greece, frame 899): an empty list there is a misread */
        expect(lists.every(l => ['carried_2', 'carried_11'].includes(l))).toBe(true);
        expect(lists).toContain('carried_2');
        expect(lists).toContain('carried_11');
        /* the pistol until Adam boards a vehicle with its own weapon, and that from then on */
        const first11 = lists.indexOf('carried_11');
        expect(lists.slice(first11).every(l => l === 'carried_11')).toBe(true);
        expect(lists.slice(0, first11).filter(l => l !== '').every(l => l === 'carried_2')).toBe(true);
    });

    it('reads fuel in vehicles only, on the gauge, burning as he drives', () => {
        const fuels: number[] = [];
        for (const s of states()) {
            const c = s.counters ?? {};
            expect(c.fuel !== undefined, JSON.stringify(c)).toBe(c.onFoot === 0);
            if (c.fuel !== undefined) fuels.push(c.fuel);
        }
        /* no gauge on the replay's screens is empty or past full, and it moves */
        expect(fuels.every(f => f > 0 && f <= FUEL_GAUGE_FULL)).toBe(true);
        expect(new Set(fuels).size).toBeGreaterThan(1);
    });
});

/*
 * Against the player's own ROM, when given (BH_ROM=<US .z64>; nothing from it is committed): each
 * committed name is the one the items page shows for its id. The page (bodyharvest-decomp's
 * 40720.c, the frontend overlay, which it builds byte for byte) takes ids 2 to 9 from entries 49 to
 * 56 of the English string table, id 10 from 57 to 60 by level (Greece to Siberia; none on the
 * Comet), 1, 11 and 12 from a pointer each (English first), and 13 and up from a six-entry pointer
 * table indexed by id, which they run past.
 */
const ROM_PATH = process.env.BH_ROM;
/* the frontend overlay: ROM 0x40720 at RAM 0x80070270 (bh.us.yaml) */
const FRONTEND_ROM = 0x40720;
const FRONTEND_RAM = 0x80070270;
/* D_800918A0_61D50, the English strings, and D_800920A0_62550, each entry's u16 offset into them */
const STRINGS_ROM = 0x61d50;
const STRING_OFFSETS_ROM = 0x62550;
const FIRST_WEAPON_ENTRY = 49;
const FIRST_ALIEN_WEAPON_ENTRY = 57;
/* D_800947D8_64C88, D_800947E4_64C94 and D_800947F0_64CA0: three pointers each, one per language */
const FUEL_NAMES_ROM = 0x64c88;
const VEHICLE_WEAPON_1_NAMES_ROM = 0x64c94;
const VEHICLE_WEAPON_2_NAMES_ROM = 0x64ca0;
/* D_800947C0_64C70: six words, indexed by id for 13 and up */
const BY_ID_ROM = 0x64c70;

describe.runIf(ROM_PATH)("a Body Harvest US ROM's items page", () => {
    const rom = () => readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
    const text = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, bytes.indexOf(0, at)));
    const entry = (r: ReturnType<typeof rom>, n: number) => text(r.bytes, STRINGS_ROM + r.view.getUint16(STRING_OFFSETS_ROM + n * 2));
    const pointed = (r: ReturnType<typeof rom>, at: number) => text(r.bytes, r.view.getUint32(at) - FRONTEND_RAM + FRONTEND_ROM);

    it('names ids 2 to 9, 11 and 12 as the page does', () => {
        const r = rom();
        for (let id = 2; id <= 9; id++) expect(entry(r, FIRST_WEAPON_ENTRY + id - 2), `id ${id}`).toBe(CARRIED_NAMES.get(id));
        expect(pointed(r, VEHICLE_WEAPON_1_NAMES_ROM)).toBe(CARRIED_NAMES.get(11));
        expect(pointed(r, VEHICLE_WEAPON_2_NAMES_ROM)).toBe(CARRIED_NAMES.get(12));
        /* the page says "Fuel"; the label adds what it is for */
        expect(CARRIED_NAMES.get(1)).toContain(pointed(r, FUEL_NAMES_ROM));
    });

    it('names id 10 by the level, Greece to Siberia', () => {
        const r = rom();
        const levels = ['greece', 'java', 'america', 'siberia'] as const;
        levels.forEach((place, i) => expect(entry(r, FIRST_ALIEN_WEAPON_ENTRY + i), place).toBe(ALIEN_WEAPONS[place]));
        expect(Object.keys(ALIEN_WEAPONS)).toEqual(levels);
    });

    it("has no names for 13 and up: the six-word table they index runs into other languages' strings", () => {
        const r = rom();
        /* the table holds six words: 13 and up are past it */
        const name = (id: number) => pointed(r, BY_ID_ROM + id * 4);
        const english = new Set(CARRIED_NAMES.values());
        /* 13 and 14 read as "<one word> 2", id 12's name in another language: not English, and not the same word */
        for (const id of [13, 14]) {
            expect(name(id), `id ${id}`).toMatch(/^\S+ 2$/);
            expect(english.has(name(id)), `id ${id}`).toBe(false);
        }
        expect(name(13)).not.toBe(name(14));
        for (let id = 13; id <= 17; id++) expect(CARRIED_NAMES.has(id), `id ${id}`).toBe(false);
    });
});

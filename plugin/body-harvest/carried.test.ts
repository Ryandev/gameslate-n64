import fs from 'node:fs';
import path from 'node:path';
import { Bytes, type GameState } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import { describe, expect, it } from 'vitest';
import { CARRIED_ITEMS, readCarried } from './carried.js';
import { bodyHarvestPack } from './pack.js';
import { bodyHarvestSource, FUEL_GAUGE_FULL } from './source.js';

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
        ['carried_3', 'Weapon 3'],
        ['carried_10', 'Weapon 10'],
        ['carried_11', "Vehicle's first weapon"],
        ['carried_12', "Vehicle's second weapon"],
        ['carried_13', 'Weapon 13'],
        ['carried_17', 'Weapon 17'],
    ])('names %s by what the game does with it or the HUD showed, else by number', (id, label) => {
        expect(CARRIED_ITEMS.map(i => i.id)).toEqual(Array.from({ length: 17 }, (_, i) => `carried_${i + 1}`));
        expect(CARRIED_ITEMS.find(i => i.id === id)?.label).toBe(label);
    });

    it('lays every item out in the slot grid', () => {
        const grid = bodyHarvestPack.catalogue.inventoryLayouts.find(l => l.kind === 'slotGrid');
        expect(grid?.kind === 'slotGrid' ? grid.slots : []).toEqual(CARRIED_ITEMS.map(i => i.id));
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

import { describe, expect, it } from 'vitest';
import { boughtItems, MOVE_ITEMS, type Dk64Bought } from './moves.js';
import { dk64Pack } from './pack.js';

const NOTHING: Dk64Bought = { moveLevel: [0, 0, 0, 0, 0], weaponFlags: [0, 0, 0, 0, 0], instrumentFlags: [0, 0, 0, 0, 0], slamLevel: 0, ammoBeltLevel: 0 };
const KONG_IDS = ['dk', 'diddy', 'lanky', 'tiny', 'chunky'];
/* a byte for one kong, by index, and 0 for the others */
const only = (kong: number, value: number) => KONG_IDS.map((_, k) => (k === kong ? value : 0));
const labels = (bought: Partial<Dk64Bought>) => boughtItems({ ...NOTHING, ...bought }).map(id => MOVE_ITEMS.find(i => i.id === id)?.label);

describe('DK64-06: what the kongs have bought (moves.ts)', () => {
    it.each([
        ['Donkey Kong', 0, ['Baboon Blast', 'Strong Kong', 'Gorilla Grab']],
        ['Diddy Kong', 1, ['Chimpy Charge', 'Rocketbarrel Boost', 'Simian Spring']],
        ['Lanky Kong', 2, ['OrangStand', 'Baboon Balloon', 'OrangStand Sprint']],
        ['Tiny Kong', 3, ['Mini-Monkey', 'Pony Tail Twirl', 'Monkeyport']],
        ['Chunky Kong', 4, ['Hunky Chunky', 'Primate Punch', 'Gorilla Gone']],
    ])("names %s's potions in the order Cranky sells them", (kong, k, potions) => {
        const named = potions.map(p => `${kong}: ${p}`);
        for (const level of [0, 1, 2, 3]) expect(labels({ moveLevel: only(k, level) })).toEqual(named.slice(0, level));
    });

    it.each([
        [0, ['Donkey Kong: Coconut Shooter'], ['Donkey Kong: Bongo Blast']],
        [1, ['Diddy Kong: Peanut Popguns'], ['Diddy Kong: Guitar Gazump']],
        [2, ['Lanky Kong: Grape Shooter'], ['Lanky Kong: Trombone Tremor']],
        [3, ['Tiny Kong: Feather Bow'], ['Tiny Kong: Saxophone Slam']],
        [4, ['Chunky Kong: Pineapple Launcher'], ['Chunky Kong: Triangle Trample']],
    ])("gives kong %i's shooter and instrument from bit 0 of their own flags", (k, shooter, instrument) => {
        expect(labels({ weaponFlags: only(k, 1) })).toEqual(shooter);
        expect(labels({ instrumentFlags: only(k, 1) })).toEqual(instrument);
    });

    it.each<[string, Partial<Dk64Bought>, string[]]>([
        ['the first slam', { slamLevel: 1 }, ['Simian Slam']],
        ['every slam', { slamLevel: 3 }, ['Simian Slam', 'Super Simian Slam', 'Super Duper Simian Slam']],
        ['homing ammo', { weaponFlags: [2, 2, 2, 2, 2] }, ['Homing ammo']],
        ['the sniper scope', { weaponFlags: [4, 4, 4, 4, 4] }, ['Sniper scope']],
        ['one ammo belt', { ammoBeltLevel: 1 }, ['Ammo belt 1']],
        ['both ammo belts', { ammoBeltLevel: 2 }, ['Ammo belt 1', 'Ammo belt 2']],
        ['the first music upgrade', { instrumentFlags: [2, 2, 2, 2, 2] }, ['Music upgrade 1']],
        ['the third melon', { instrumentFlags: [4, 4, 4, 4, 4] }, ['Third melon']],
        ['the second music upgrade', { instrumentFlags: [8, 8, 8, 8, 8] }, ['Music upgrade 2']],
    ])('gives every kong %s once', (_, bought, expected) => {
        expect(labels(bought)).toEqual(expected);
    });

    it('draws each in a grid, a kong a column, and holds a caged kong\'s back until they are free', () => {
        const slotsOf = (id: string) => dk64Pack.catalogue.inventoryLayouts.flatMap(l => (l.kind === 'slotGrid' && l.id === id ? l.slots.filter(s => typeof s === 'string') : []));
        expect([...slotsOf('moves'), ...slotsOf('upgrades')]).toEqual(MOVE_ITEMS.map(i => i.id));
        const moves = slotsOf('moves');
        expect(moves).toHaveLength(25);
        moves.forEach((id, i) => expect(id.endsWith(`-${KONG_IDS[i % 5]}`)).toBe(true));
        const gated = MOVE_ITEMS.filter(i => i.revealWhen).map(i => i.id);
        expect(gated).toEqual(moves.filter(id => !id.endsWith('-dk')));
        const everything: Dk64Bought = { moveLevel: [3, 3, 3, 3, 3], weaponFlags: [7, 7, 7, 7, 7], instrumentFlags: [15, 15, 15, 15, 15], slamLevel: 3, ammoBeltLevel: 2 };
        expect(boughtItems(everything)).toEqual(MOVE_ITEMS.map(i => i.id));
    });
});

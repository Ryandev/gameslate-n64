import { describe, expect, it } from 'vitest';
import { raNote } from '../plugin/leads.js';
import { MK64_FIELDS, mk64Source, mk64State, recordAt } from '../plugin/mario-kart-64.js';
import { mk64Pack } from '../plugin/mk64-pack.js';
import { SF64_LEADS, sf64Source, sf64State } from '../plugin/star-fox-64.js';
import { console64 } from './console.js';

/*
 * The address translation, pinned where it can be checked: Mario Kart 64's decompilation builds
 * the US ROM byte-identical, so where an RA note and a decomp symbol describe the same variable,
 * the translated note must land on it (README: RetroAchievements).
 */
describe('RA notes, translated, land on the decompilation\'s variables', () => {
    it.each([
        ['laps (s32)', raNote(0x164390, 4), MK64_FIELDS.laps.guest],
        ['currentRank (s16 in Player)', raNote(0x0f6996, 2), MK64_FIELDS.rank.guest],
        ['gCharacterSelections[0] (s8)', raNote(0x0e86ab, 1), 0x800e86a8],
        ['gCupSelection (s8)', raNote(0x18ee0a, 1), 0x8018ee09],
    ])('%s', (_, note, guest) => {
        expect(note.guest).toBe(guest);
    });
});

const MK64_RACING = {
    gameState: 4,
    raceState: 3,
    mode: 0,
    cc: 2,
    course: 13,
    rank: 0,
    laps: 2,
    item: 0,
    driver: 0,
    raceTimeCs: 0,
};
/* gSaveData in the US ROM */
const MK64_SAVE = 0x8018eb90;

describe('Mario Kart 64', () => {
    it.each([
        ['racing', MK64_RACING, { phase: 'in_stage', locationId: 'rainbow_road', difficulty: '150cc', variant: 'grand_prix', counters: { place: 1, lap: 3 } }],
        ['the countdown', { ...MK64_RACING, raceState: 2 }, { phase: 'loading' }],
        ['a menu', { ...MK64_RACING, gameState: 1 }, { phase: 'menu', locationId: 'menus', counters: {} }],
        ['the ending', { ...MK64_RACING, gameState: 5 }, { phase: 'cutscene' }],
        ['a lap count past the finish', { ...MK64_RACING, laps: 3 }, { counters: { lap: 3 } }],
        /* live, 2026-11-30: -1 before the start line is first crossed, the HUD reads LAP 1/3 */
        ['before the start line', { ...MK64_RACING, laps: -1 }, { counters: { lap: 1 } }],
    ])('%s', (_, raw, expected) => {
        expect(mk64State(raw, null, 0)).toMatchObject(expected);
    });

    it('lists the driver and the held item while racing, and nothing in the menus', () => {
        const racing = mk64State({ ...MK64_RACING, driver: 7, item: 5 }, null, 0);
        expect(racing.inventory).toEqual(['driver_bowser', 'item_red_shell']);
        expect(mk64State({ ...MK64_RACING, gameState: 1, item: 5 }, null, 0).inventory).toEqual([]);
        expect(mk64State(MK64_RACING, null, 0).inventory).toEqual(['driver_mario']);
    });

    it('counts race time and the laps run so far in seconds', () => {
        const state = mk64State({ ...MK64_RACING, raceTimeCs: 9876, lapCs: [4321, 5555, 0] }, null, 0);
        expect(state.counters).toMatchObject({ raceTime: 98.76, lap1Time: 43.21, lap2Time: 55.55 });
        expect(state.counters).not.toHaveProperty('lap3Time');
    });

    it('turns each cup\'s dibit into trophy flags, a better trophy setting the lesser ones', () => {
        /* 150cc: mushroom none, flower bronze, star silver, special gold */
        const state = mk64State({ ...MK64_RACING, gpPoints: [0, 0, 0b11_10_01_00, 0] }, null, 0);
        expect(state.flags).toMatchObject({
            gp_150cc_mushroom_bronze: false,
            gp_150cc_flower_bronze: true,
            gp_150cc_flower_silver: false,
            gp_150cc_star_silver: true,
            gp_150cc_star_gold: false,
            gp_150cc_special_bronze: true,
            gp_150cc_special_gold: true,
            gp_50cc_special_bronze: false,
        });
        expect(state.counters).toMatchObject({ trophies: 3, goldTrophies: 1 });
    });

    it.each([
        ['a record', [0x40, 0x1f, 0x00], 8000],
        ['the empty record (100 minutes)', [0xc0, 0x27, 0x09], null],
        ['a record with flag bits above its 20', [0x40, 0x1f, 0xf0], 8000],
    ])('reads %s from 3 little-endian bytes', (_, bytes, expected) => {
        const save = { readUInt8: (at: number) => bytes[at] ?? 0 };
        expect(recordAt(save, 0)).toBe(expected);
    });

    it('reads the save: records by course and trophies by class', () => {
        const c = console64('NKTE.0');
        /* Luigi Raceway is the Mushroom Cup's first race: record slot 0 */
        [0x40, 0x1f, 0x00].forEach((b, i) => c.write(MK64_SAVE + i, 1, b));
        /* Moo Moo Farm, the second, has none */
        [0xc0, 0x27, 0x09].forEach((b, i) => c.write(MK64_SAVE + 0x18 + i, 1, b));
        c.write(MK64_SAVE + 0x180 + 1, 1, 0b11);
        const state = mk64Source.createSession(c.memory)?.poll();
        expect(state?.counters).toMatchObject({ record_luigi_raceway: 80, trophies: 1, goldTrophies: 1 });
        expect(state?.counters).not.toHaveProperty('record_moo_moo_farm');
        expect(state?.flags).toMatchObject({ gp_100cc_mushroom_gold: true });
    });

    it('opens the Extra cups only with 150cc gold in every cup', () => {
        const extra = mk64Pack.catalogue.missions.find(m => m.id === 'gp_extra_star');
        expect(extra?.availableWhen).toEqual({
            all: ['mushroom', 'flower', 'star', 'special'].map(cup => ({ flag: `gp_150cc_${cup}_gold` })),
        });
        expect(mk64Pack.catalogue.missions.find(m => m.id === 'gp_150cc_star')?.availableWhen).toBeUndefined();
    });

    it("reads Player 1's position while racing", () => {
        const c = console64('NKTE.0');
        c.write(MK64_FIELDS.gameState.guest, 4, 4);
        c.write(MK64_FIELDS.raceState.guest, 4, 3);
        c.writeFloat(0x800f6990 + 0x14, -12.5);
        c.writeFloat(0x800f6990 + 0x1c, 40);
        expect(mk64Source.createSession(c.memory)?.poll()?.position).toMatchObject({ x: -12.5, z: 40 });
    });
});

const SF64_FLYING = {
    gameState: 7,
    level: 0,
    lives: 3,
    hits: 42,
    bombs: 2,
    goldRings: 1,
    laser: 1,
    falco: 255,
    slippy: 100,
    peppy: -1,
};

describe('Star Fox 64', () => {
    it.each([
        ['flying Corneria', SF64_FLYING, { phase: 'in_stage', locationId: 'corneria', counters: { lives: 3, hits: 42, falco: 255, slippy: 100 } }],
        ['the map', { ...SF64_FLYING, gameState: 4 }, { phase: 'menu', locationId: 'map' }],
        ['the title', { ...SF64_FLYING, gameState: 2 }, { phase: 'title' }],
        ['an unknown level id', { ...SF64_FLYING, level: 42 }, { locationId: 'level_42' }],
    ])('%s', (_, raw, expected) => {
        expect(sf64State(raw, 0)).toMatchObject(expected);
    });

    it('leaves a wingman who is down untracked, not at 0', () => {
        expect(sf64State(SF64_FLYING, 0).counters).not.toHaveProperty('peppy');
    });

    it('reads the leads big-endian at their translated addresses', () => {
        const c = console64('NFXE.0');
        c.write(SF64_LEADS.gameState.guest, 4, 7);
        c.write(SF64_LEADS.level.guest, 4, 16);
        c.write(SF64_LEADS.lives.guest, 2, 4);
        c.write(SF64_LEADS.goldRings.guest, 1, 2);
        expect(sf64Source.createSession(c.memory)?.poll()).toMatchObject({
            locationId: 'katina',
            counters: { lives: 4, goldRings: 2 },
        });
    });
});

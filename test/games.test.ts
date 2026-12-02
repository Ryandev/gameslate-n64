import { describe, expect, it } from 'vitest';
import { raNote } from '../plugin/leads.js';
import { MK64_FIELDS, mk64Source, mk64State, recordAt } from '../plugin/mario-kart-64/source.js';
import { mk64Pack } from '../plugin/mario-kart-64/pack.js';
import { evaluate } from '@gameslate/sdk';
import { EXPERT_UNLOCKED, sf64Pack } from '../plugin/star-fox-64/pack.js';
import { SF64_LEADS, sf64Source, sf64State } from '../plugin/star-fox-64/source.js';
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
    mirror: 0,
    yaw: 0,
};
/* gSaveData in the US ROM */
const MK64_SAVE = 0x8018eb90;

describe('Mario Kart 64', () => {
    it.each([
        ['racing', MK64_RACING, { phase: 'in_stage', locationId: 'rainbow-road', difficulty: '150cc', variant: 'grand_prix', counters: { place: 1, lap: 3 } }],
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
        expect(state?.counters).toMatchObject({ 'record_luigi-raceway': 80, trophies: 1, goldTrophies: 1 });
        expect(state?.counters).not.toHaveProperty('record_moo-moo-farm');
        expect(state?.flags).toMatchObject({ gp_100cc_mushroom_gold: true });
    });

    it('lists the Extra (mirror) cups from the start, with their unlock rule', () => {
        /* 2026-12-01: mirror mode (Extra) is listed from the start, its unlock rule in the detail */
        const extra = mk64Pack.catalogue.missions.find(m => m.id === 'gp_extra_star');
        expect(extra?.availableWhen).toBeUndefined();
        expect(extra?.section).toBe('Extra (Mirror) Grand Prix');
        expect(extra?.detail).toMatch(/Mirror mode: unlocks with a gold trophy in every 150cc cup/);
        expect(mk64Pack.catalogue.missions.find(m => m.id === 'gp_150cc_star')?.detail).not.toMatch(/Mirror/);
    });

    it.each([
        ['a normal course', 0, { x: -12.5, z: 40, headingDeg: 90 }],
        /* Extra's courses are the normal ones with x negated: the map is drawn unmirrored */
        ['a mirrored (Extra) course', 1, { x: 12.5, z: 40, headingDeg: -90 }],
    ])('reports the kart on %s', (_, mirror, expected) => {
        const state = mk64State({ ...MK64_RACING, mirror, yaw: 0x4000 }, [-12.5, 3, 40], 0);
        expect(state.position).toMatchObject(expected);
    });

    it.each([
        ['a normal course', 0, { x: 30, z: -5, headingDeg: 180 }],
        ['a mirrored (Extra) course', 1, { x: -30, z: -5, headingDeg: -180 }],
    ])('puts the rival karts on %s on the map, named by driver', (_, mirror, expected) => {
        const rivals = [
            { slot: 1, driver: 7, human: false, ghost: false, pos: [30, 2, -5] as [number, number, number], yaw: 0x8000 },
            { slot: 2, driver: 1, human: true, ghost: false, pos: [30, 2, -5] as [number, number, number], yaw: 0x8000 },
        ];
        const state = mk64State({ ...MK64_RACING, mirror, rivals }, null, 0);
        expect(state.enemies).toEqual([
            { id: 'kart-1', label: 'Bowser', y: 2, ...expected },
            { id: 'kart-2', label: 'Luigi (P3)', y: 2, ...expected },
        ]);
        expect(mk64State({ ...MK64_RACING, gameState: 1, rivals }, null, 0).enemies).toBeUndefined();
    });

    it('reads the karts that exist in gPlayers[1..7], with their driver and type', () => {
        const c = console64('NKTE.0');
        c.write(MK64_FIELDS.gameState.guest, 4, 4);
        c.write(MK64_FIELDS.raceState.guest, 4, 3);
        const kart = (slot: number) => 0x800f6990 + slot * 0xdd8;
        c.write(kart(2), 2, 0x8000 | 0x1000);
        c.write(kart(2) + 0x254, 2, 5);
        c.writeFloat(kart(2) + 0x14, 100);
        c.writeFloat(kart(2) + 0x1c, -20);
        c.write(kart(2) + 0x2e, 2, 0x4000);
        /* slot 3 has a driver but no PLAYER_EXISTS bit: an empty slot */
        c.write(kart(3) + 0x254, 2, 6);
        /* slot 4: a Time Trials ghost (EXISTS | HUMAN | INVISIBLE_OR_BOMB), not a second player */
        c.write(kart(4), 2, 0x8000 | 0x4000 | 0x0100);
        c.write(kart(4) + 0x254, 2, 0);
        expect(mk64Source.createSession(c.memory)?.poll()?.enemies).toEqual([
            { id: 'kart-2', label: 'Wario', x: 100, y: 0, z: -20, headingDeg: 90 },
            { id: 'kart-4', label: 'Mario (ghost)', x: 0, y: 0, z: 0, headingDeg: 0 },
        ]);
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
    expert: 0,
    missionNumber: 0,
};
/* US 1.0 addresses: rev1 symbols less 0xA190 */
const SF64_SAVE = 0x8016e6e0;
const SF64_PLAYER = 0x8016e0f0;
const SF64_MISSION_MEDALS = 0x8016da20;
/* save slots (sf64-data SAVE_SLOTS) */
const SLOT = { meteo: 0, corneria: 9, venomBolse: 14 } as const;

describe('Star Fox 64', () => {
    it.each([
        ['flying Corneria', SF64_FLYING, { phase: 'in_stage', locationId: 'corneria', counters: { lives: 3, hits: 42, falco: 255, slippy: 100 } }],
        ['the map', { ...SF64_FLYING, gameState: 4 }, { phase: 'menu', locationId: 'map' }],
        ['the title', { ...SF64_FLYING, gameState: 2 }, { phase: 'title' }],
        ['an unknown level id', { ...SF64_FLYING, level: 42 }, { locationId: 'level-42' }],
    ])('%s', (_, raw, expected) => {
        expect(sf64State(raw, 0)).toMatchObject(expected);
    });

    it('leaves a wingman who is down untracked, not at 0', () => {
        expect(sf64State(SF64_FLYING, 0).counters).not.toHaveProperty('peppy');
    });

    it('reads the save: clears, medals and expert by planet', () => {
        /* Corneria cleared with a medal on normal, cleared on expert; Meteo only played */
        const planets = Array<number>(16).fill(0);
        planets[SLOT.corneria] = 0x01 | 0x02 | 0x04 | 0x08;
        planets[SLOT.meteo] = 0x04;
        const state = sf64State({ ...SF64_FLYING, planets }, 0);
        expect(state.flags).toMatchObject({
            sf_corneria_normalClear: true,
            sf_corneria_normalMedal: true,
            sf_corneria_expertClear: true,
            sf_corneria_expertMedal: false,
            sf_meteo_played: true,
            sf_meteo_normalClear: false,
        });
        expect(state.counters).toMatchObject({ medals: 1, expertMedals: 0 });
    });

    it.each([
        ['every medal but Venom from Bolse', SLOT.venomBolse, 'met'],
        ['every medal but Corneria', SLOT.corneria, 'unmet'],
    ])('opens Expert with %s', (_, missing, expected) => {
        const planets = Array<number>(16).fill(0x02);
        planets[missing] = 0;
        expect(evaluate(EXPERT_UNLOCKED, sf64State({ ...SF64_FLYING, planets }, 0))).toBe(expected);
    });

    it('reports expert mode as the difficulty', () => {
        expect(sf64State({ ...SF64_FLYING, expert: 1 }, 0).difficulty).toBe('expert');
        expect(sf64State(SF64_FLYING, 0).difficulty).toBe('normal');
    });

    it.each([
        ['without gold rings', 2, 255],
        ['with three gold rings', 3, 383],
    ])("gives Fox's shield its maximum %s", (_, goldRings, max) => {
        const state = sf64State({ ...SF64_FLYING, goldRings, shields: 200 }, 0);
        expect(state.counters).toMatchObject({ shields: 200, shieldMax: max });
    });

    it("counts the run's stage and medals on the map, and not on the title", () => {
        const run = { ...SF64_FLYING, gameState: 4, missionNumber: 2, runMedals: [1, 0, 1, 0, 0, 0, 0] };
        /* the third medal belongs to a stage not yet flown (left from an earlier run) */
        expect(sf64State(run, 0).counters).toMatchObject({ stage: 3, runMedals: 1 });
        expect(sf64State({ ...run, gameState: 2 }, 0).counters).not.toHaveProperty('stage');
    });

    it.each([
        ['on pace', { hits: 150, falco: 10, slippy: 10, peppy: 10 }, 'met'],
        ['short of hits', { hits: 149, falco: 10, slippy: 10, peppy: 10 }, 'unmet'],
        ['with Peppy down', { hits: 200, falco: 10, slippy: 10, peppy: -1 }, 'unknown'],
    ])("tracks Corneria's medal while flying it: %s", (_, raw, expected) => {
        const mission = sf64Pack.catalogue.missions.find(m => m.id === 'medal_run_corneria');
        const state = sf64State({ ...SF64_FLYING, ...raw }, 0);
        expect(mission && evaluate(mission.done, state)).toBe(expected);
        expect(mission?.availableWhen && evaluate(mission.availableWhen, state)).toBe('met');
    });

    it("reads the save, the run's medals and Fox's shield through gPlayer", () => {
        const c = console64('NFXE.0');
        c.write(SF64_LEADS.gameState.guest, 4, 7);
        c.write(SF64_SAVE + SLOT.corneria, 1, 0x03);
        c.write(SF64_LEADS.missionNumber.guest, 4, 1);
        c.write(SF64_MISSION_MEDALS, 4, 1);
        c.write(SF64_PLAYER, 4, 0x80200000);
        c.write(0x80200000 + 0x264, 4, 180);
        expect(sf64Source.createSession(c.memory)?.poll()).toMatchObject({
            flags: { sf_corneria_normalMedal: true },
            counters: { shields: 180, stage: 2, runMedals: 1, medals: 1 },
        });
    });

    /* TAS replay, 2026-12-01: at each stage start gPlayer points into RAM but not yet at Fox, and
     * the shield read 1122722366 (a float's bits); a shield is 0..383 */
    it('leaves the shield out while gPlayer points at something that is not yet Fox', () => {
        const c = console64('NFXE.0');
        c.write(SF64_LEADS.gameState.guest, 4, 7);
        c.write(SF64_PLAYER, 4, 0x80200000);
        c.write(0x80200000 + 0x264, 4, 1122722366);
        expect(sf64Source.createSession(c.memory)?.poll()?.counters).not.toHaveProperty('shields');
    });

    it('leaves the shield out while gPlayer points nowhere', () => {
        const c = console64('NFXE.0');
        c.write(SF64_LEADS.gameState.guest, 4, 7);
        expect(sf64Source.createSession(c.memory)?.poll()?.counters).not.toHaveProperty('shields');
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

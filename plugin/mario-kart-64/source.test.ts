import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { MK64_FIELDS, mk64Source, mk64State, recordAt } from './source.js';
import { mk64Pack } from './pack.js';
import { console64 } from '../fake-console.js';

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

    /* HACKED-02: a key past its table is streamed raw and named by its number, the rest kept (decided 2026-12-17) */
    it.each([
        ['a driver past the eight', { driver: 8, item: 5 }, ['driver-8', 'item_red_shell'], ['driving as driver #8', 'holding red shell']],
        ['a negative driver (s8)', { driver: -1, item: 5 }, ['driver--1', 'item_red_shell'], ['driving as driver #-1', 'holding red shell']],
        ['an item past the table', { driver: 7, item: 16 }, ['driver_bowser', 'item-16'], ['driving as bowser', 'holding item #16']],
        ['a negative item (s16)', { driver: 7, item: -1 }, ['driver_bowser', 'item--1'], ['driving as bowser', 'holding item #-1']],
    ])('HACKED-02: shows %s raw while racing, the rest of the state kept', (_, change, inventory, facts) => {
        const state = mk64State({ ...MK64_RACING, ...change }, null, 0);
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'rainbow-road', counters: { place: 1, lap: 3 } });
        expect(state.inventory).toEqual(inventory);
        expect(mk64Pack.describeState?.(state)).toEqual(expect.arrayContaining(facts));
        /* the menus don't read them, so junk there doesn't matter */
        expect(mk64State({ ...MK64_RACING, ...change, gameState: 1 }, null, 0)).not.toHaveProperty('inventory');
    });

    it('HACKED-02: holds a class past the four raw, named by number, and a rival past the drivers by number', () => {
        const rivals = [{ slot: 1, driver: 9, human: false, ghost: false, pos: [30, 2, -5] as [number, number, number], yaw: 0 }];
        const state = mk64State({ ...MK64_RACING, cc: 4, rivals }, null, 0);
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'rainbow-road', difficulty: 'class-4', counters: { place: 1, lap: 3 } });
        expect(state.enemies?.map(e => e.label)).toEqual(['driver #9']);
        expect(mk64Pack.describeState?.(state)?.[0]).toBe('racing rainbow-road (grand_prix, class #4)');
    });

    it('names the driver and held item for the AI only from an inventory that was read', () => {
        const racing = mk64State({ ...MK64_RACING, driver: 7, item: 5 }, null, 0);
        const facts = mk64Pack.describeState?.(racing) ?? [];
        expect(facts).toEqual(expect.arrayContaining(['driving as bowser', 'holding red shell']));
        const { inventory: _, ...unread } = racing;
        expect(mk64Pack.describeState?.(unread)).toEqual(facts.filter(f => f !== 'holding red shell' && f !== 'driving as bowser'));
    });

    it('lists the driver and the held item while racing, and nothing in the menus', () => {
        const racing = mk64State({ ...MK64_RACING, driver: 7, item: 5 }, null, 0);
        expect(racing.inventory).toEqual(['driver_bowser', 'item_red_shell']);
        /* the menus don't read the driver: left out (not tracked), not empty */
        expect(mk64State({ ...MK64_RACING, gameState: 1, item: 5 }, null, 0)).not.toHaveProperty('inventory');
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
        ['gp_trophies', 'trophies'],
        ['gold_trophies', 'goldTrophies'],
    ])('%s ticks the rows its counter %s counts, and only those (design rule 12)', (setId, counterId) => {
        const set = mk64Pack.catalogue.collectibles.find(s => s.id === setId);
        expect(set?.counter).toBe(counterId);
        expect(set?.entries).toHaveLength(16);
        /* 50cc: mushroom gold; 150cc: flower bronze, star silver, special gold; Extra: star bronze */
        const state = mk64State({ ...MK64_RACING, gpPoints: [0b11, 0, 0b11_10_01_00, 0b01_0000] }, null, 0);
        const ticked = (set?.entries ?? []).filter(e => e.collectedBy && evaluate(e.collectedBy, state) === 'met');
        expect(ticked).toHaveLength(state.counters?.[counterId] ?? -1);
        const names = ticked.map(e => `${e.locationName}: ${e.name}`);
        expect(names).toEqual(
            setId === 'gold_trophies'
                ? ['50cc Grand Prix: Mushroom Cup', '150cc Grand Prix: Special Cup']
                : [
                      '50cc Grand Prix: Mushroom Cup',
                      '150cc Grand Prix: Flower Cup',
                      '150cc Grand Prix: Star Cup',
                      '150cc Grand Prix: Special Cup',
                      'Extra (Mirror) Grand Prix: Star Cup',
                  ],
        );
    });

    it('leaves the trophy rows not tracked until the save is read', () => {
        const state = mk64State(MK64_RACING, null, 0);
        const rows = mk64Pack.catalogue.collectibles.flatMap(s => s.entries ?? []);
        expect(rows.map(e => e.collectedBy && evaluate(e.collectedBy, state))).toEqual(rows.map(() => 'unknown'));
    });

    it('says what opens the Extra cups on their rows, and on no other', () => {
        const rows = mk64Pack.catalogue.collectibles.flatMap(s => s.entries ?? []);
        expect(rows.filter(e => e.needs).map(e => e.id)).toEqual(rows.filter(e => e.id.includes('_extra_')).map(e => e.id));
        expect(rows.find(e => e.id === 'gold_extra_flower')?.needs).toEqual([['A gold trophy in every 150cc cup']]);
        expect(rows.find(e => e.id === 'bronze_50cc_mushroom')?.where).toBe('Its races: Luigi Raceway, Moo Moo Farm, Koopa Troopa Beach, Kalimari Desert.');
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
        /* 2026-12-01: mirror mode (Extra) is listed from the start, its unlock rule said with it:
         * since 2026-12-12 once, as its section's note (SECTIONS-01), not on each cup */
        const extra = mk64Pack.catalogue.missions.find(m => m.id === 'gp_extra_star');
        expect(extra?.availableWhen).toBeUndefined();
        expect(extra?.section).toBe('Extra (Mirror) Grand Prix');
        const notes = mk64Pack.catalogue.missionSections ?? [];
        expect(notes.find(s => s.section === extra?.section)?.note).toMatch(
            /Mirror mode: unlocks with a gold trophy in every 150cc cup/,
        );
        expect(notes.filter(s => /Mirror/.test(s.note ?? '')).map(s => s.section)).toEqual(['Extra (Mirror) Grand Prix']);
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

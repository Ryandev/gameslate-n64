import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, MAP_KIND, MAP_RECORD } from './addresses.js';
import { bhPack } from './pack.js';
import { PLACES } from './places.js';
import { bhSource, bhState, type BhRaw } from './source.js';
import { console64 } from '../fake-console.js';

/* TAS 8700S, frame 5000: the bar at 4 of 4, the HUD's bombs 3, fire 2, 26 gems, score 03500, on
 * map 2 (planet 1, area 1, stage 1) at (5054, 360, -82) facing 229.1 */
const RAW: BhRaw = {
    health: 4,
    healthMax: 4,
    bombs: 2,
    fire: 1,
    gems: 26,
    scoreTenths: 350,
    map: { index: 2, planet: 1, area: 1, stage: 1, kind: MAP_KIND.stage },
    fade: 0,
    player: { x: 5054, y: 360, z: -82, yaw: 229.1 },
};

/* a record's place in the synthetic console's static data */
const RECORD_AT = 0x80120000;

describe('Bomberman Hero', () => {
    it('reads the HUD (bombs and fire one more than stored, the score in tens), the map and the player', () => {
        expect(bhState(RAW, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'map-02',
            position: { x: 5054, y: 360, z: -82, headingDeg: 229.1 },
            inventory: [],
            objectives: {},
            flags: {},
            counters: { health: 4, healthMax: 4, bombs: 3, fire: 2, gems: 26, score: 3500, planet: 1, area: 1, stage: 1 },
        });
    });

    it.each([
        ['a bonus stage', { kind: MAP_KIND.bonus }, 0, 'in_stage'],
        ['a boss stage', { kind: MAP_KIND.boss }, 0, 'in_stage'],
        ['an event map', { kind: MAP_KIND.event }, 0, 'cutscene'],
        ['a results screen', {}, 3, 'loading'],
        ['a loading fade', {}, 2, 'loading'],
        ['a planet screen', { kind: MAP_KIND.event }, 3, 'loading'],
    ])('reads %s as %s, with a position only in play', (_, map, fade, phase) => {
        const state = bhState({ ...RAW, map: { ...RAW.map, ...map }, fade }, 0);
        expect(state.phase).toBe(phase);
        expect(state.position === null).toBe(phase !== 'in_stage');
        expect(state.locationId).toBe('map-02');
    });

    it('refuses a map with no record, a kind never seen, and a map index past the tables', () => {
        expect(() => bhState({ ...RAW, map: { ...RAW.map, planet: 0 } }, 0)).toThrow(/no record/);
        expect(() => bhState({ ...RAW, map: { ...RAW.map, kind: 3 } }, 0)).toThrow(/kind 3/);
        /* map 0x6E's kind, which the replay never showed: play or a scene isn't known */
        expect(() => bhState({ ...RAW, map: { ...RAW.map, index: 0x6e, kind: 5 } }, 0)).toThrow(/kind 5, not one the replay showed/);
        expect(() => bhState({ ...RAW, map: { ...RAW.map, index: 0xc0 } }, 0)).toThrow(/no map 192/);
    });

    it('refuses a position off every map and a facing outside 0 to 360, in play only', () => {
        expect(() => bhState({ ...RAW, player: { ...RAW.player, x: 40000 } }, 0)).toThrow(/off every map/);
        expect(() => bhState({ ...RAW, player: { ...RAW.player, z: Number.NaN } }, 0)).toThrow(/off every map/);
        expect(() => bhState({ ...RAW, player: { ...RAW.player, yaw: -1 } }, 0)).toThrow(/0 to 360/);
        expect(() => bhState({ ...RAW, player: { ...RAW.player, yaw: Number.NaN } }, 0)).toThrow(/0 to 360/);
        expect(bhState({ ...RAW, player: { ...RAW.player, yaw: 360 } }, 0).position?.headingDeg).toBe(0);
        /* frame 17500's results screen: the object reads 0, 30, 0, and nothing is placed */
        expect(bhState({ ...RAW, fade: 3, player: { x: 0, y: 30, z: 0, yaw: Number.NaN } }, 0).position).toBeNull();
    });

    it('refuses health past the bar, and bombs or fire past one digit', () => {
        expect(() => bhState({ ...RAW, health: 5 }, 0)).toThrow(/isn't a health bar/);
        /* the bar starts at 4 and only grows: 0 of 0 is cleared memory, not a HUD */
        expect(() => bhState({ ...RAW, health: 0, healthMax: 0 }, 0)).toThrow(/isn't a health bar/);
        expect(() => bhState({ ...RAW, health: 3, healthMax: 3 }, 0)).toThrow(/isn't a health bar/);
        expect(() => bhState({ ...RAW, bombs: 9 }, 0)).toThrow(/past the HUD's 9/);
        expect(() => bhState({ ...RAW, fire: 9 }, 0)).toThrow(/past the HUD's 9/);
        expect(bhState({ ...RAW, bombs: 8, fire: 8 }, 0).counters).toMatchObject({ bombs: 9, fire: 9 });
    });

    it("refuses a score past the HUD's five digits", () => {
        expect(bhState({ ...RAW, scoreTenths: 9999 }, 0).counters?.score).toBe(99990);
        expect(() => bhState({ ...RAW, scoreTenths: 10000 }, 0)).toThrow(/five digits/);
    });

    /* TAS 8700S, frame 15000: 4 of 4, bombs 4 and fire 3 on the HUD, 57 gems, score 01350, on map
     * 6 (planet 1, area 1, stage 3) at (390, 240, -2406) facing 340 */
    function frame15000() {
        const c = console64('NBDE.0');
        c.write(A.health, 1, 4);
        c.write(A.healthMax, 1, 4);
        c.write(A.bombs, 1, 3);
        c.write(A.fire, 1, 2);
        c.write(A.gems, 1, 57);
        c.write(A.scoreTenths, 2, 135);
        c.write(A.mapIndex, 4, 6);
        c.write(A.mapRecords + 4 * 6, 4, RECORD_AT);
        c.write(RECORD_AT + MAP_RECORD.planet, 1, 1);
        c.write(RECORD_AT + MAP_RECORD.area, 1, 1);
        c.write(RECORD_AT + MAP_RECORD.stage, 1, 3);
        c.write(RECORD_AT + MAP_RECORD.kind, 1, MAP_KIND.stage);
        c.writeFloat(A.playerPosition, 390);
        c.writeFloat(A.playerPosition + 4, 240);
        c.writeFloat(A.playerPosition + 8, -2406);
        c.writeFloat(A.playerYaw, 340);
        return c;
    }

    it('polls NBDE.0 memory at the TAS-found addresses', () => {
        const state = bhSource.createSession(frame15000().memory)?.poll();
        expect(state?.counters).toEqual({ health: 4, healthMax: 4, bombs: 4, fire: 3, gems: 57, score: 1350, planet: 1, area: 1, stage: 3 });
        expect([state?.phase, state?.locationId, state?.position]).toEqual(['in_stage', 'map-06', { x: 390, y: 240, z: -2406, headingDeg: 340 }]);
        const fading = frame15000();
        fading.write(A.fade, 1, 3);
        expect(bhSource.createSession(fading.memory)?.poll()?.phase).toBe('loading');
    });

    it("refuses a map index past the tables and a record pointer outside the game's data", () => {
        const past = frame15000();
        past.write(A.mapIndex, 4, 0xc0);
        expect(() => bhSource.createSession(past.memory)?.poll()).toThrow(/past its 192 maps/);
        const wild = frame15000();
        wild.write(A.mapRecords + 4 * 6, 4, 0x80300000);
        expect(() => bhSource.createSession(wild.memory)?.poll()).toThrow(/outside the game's data/);
    });

    it('refuses cleared memory rather than reading it as play', () => {
        expect(() => bhSource.createSession(console64('NBDE.0').memory)?.poll()).toThrow(/outside the game's data/);
    });

    it('polls nothing while memory cannot be read', () => {
        const memory = { ...console64('NBDE.0').memory, read: () => null };
        expect(bhSource.createSession(memory)?.poll()).toBeNull();
    });

    it.each([
        ["the map's record pointer", A.mapRecords + 4 * 6],
        ['the record', RECORD_AT],
    ])("polls nothing while %s can't be read", (_, address) => {
        const { memory } = frame15000();
        const partial = { ...memory, read: (at: bigint, n: number) => (at === BigInt(address) ? null : memory.read(at, n)) };
        expect(bhSource.createSession(memory)?.poll()).not.toBeNull();
        expect(bhSource.createSession(partial)?.poll()).toBeNull();
    });

    it('names a location for every map index the source reports', () => {
        expect(Object.keys(PLACES)).toHaveLength(0xc0);
        expect(PLACES['map-6e']).toBe('Map 6E');
    });

    it.each([
        [0, 'unmet'],
        [1, 'met'],
        [2, 'unmet'],
    ])('offers the last-segment chip at health %s: %s', (health, expected) => {
        const chip = bhPack.catalogue.chips.find(c => c.id === 'last-segment');
        if (!chip?.when) throw new Error('the pack has a last-segment chip');
        expect(evaluate(chip.when, bhState({ ...RAW, health }, 0))).toBe(expected);
    });

    it('describes where the player is and the HUD for the AI', () => {
        expect(bhPack.describeState?.(bhState(RAW, 0))).toEqual(['on planet 1, area 1, stage 1', 'health 4/4, 3 bombs, fire 2, 26 gems, score 3500']);
        expect(bhPack.describeState?.(bhState({ ...RAW, map: { ...RAW.map, kind: MAP_KIND.event } }, 0))[0]).toBe('watching a scene (planet 1, area 1, stage 1)');
        expect(bhPack.describeState?.(bhState({ ...RAW, fade: 2 }, 0))[0]).toBe('between screens (planet 1, area 1, stage 1)');
    });
});

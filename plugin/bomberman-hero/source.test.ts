import { evaluate } from '@gameslate/sdk';
import { describe, expect, it, vi } from 'vitest';
import { ADDRESSES as A, MAP_KIND, MAP_RECORD, OBJECT, OBJECT_TYPE, SAVE_SLOT } from './addresses.js';
import { GOLD_BOMB_SET, GOLD_BOMBS_SET, TREASURE_SET, TREASURES_PLACED, TREASURES_SET } from './collectibles.js';
import { bhPack } from './pack.js';
import { PLACES } from './places.js';
import { bhSource, bhState, type BhRaw } from './source.js';
import { STAGE_MISSIONS, STAGE_STATES, STAGE_TABLE_BYTES, STAGES, STAGES_CLEARED, stageIndex, stageResult } from './stages.js';
import { console64 } from '../fake-console.js';

/* a stage table with the given slots set */
function stageTable(set: Record<number, number> = {}): number[] {
    return Array.from({ length: STAGE_TABLE_BYTES }, (_, i) => set[i] ?? 0);
}

/* TAS 8700S, frame 5000: the bar at 4 of 4, the HUD's bombs 3, fire 2, 26 gems, score 03500, on
 * map 2 (planet 1, area 1, stage 1) at (5054, 360, -82) facing 229.1; the stage table opens 1/1/1 */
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
    stages: stageTable({ 0: 6 }),
    slot: 0,
    goldBombs: [0, 0, 0],
    treasures: [0, 0, 0],
    treasureMode: 0,
    objects: [],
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
            enemies: [],
            objectives: {},
            flags: { [TREASURES_PLACED]: false },
            flagSets: { [STAGES_CLEARED]: stageTable(), [STAGE_STATES]: RAW.stages, [GOLD_BOMBS_SET]: [0, 0, 0] },
            counters: { health: 4, healthMax: 4, bombs: 3, fire: 2, gems: 26, score: 3500, planet: 1, area: 1, stage: 1, stagesCleared: 0, clearPoints: 0, goldBombs: 0 },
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

    /* HACKED-01, decided 2026-12-17: a hacked save's values are shown as the game holds them (fail-loud.md) */
    it('shows a hacked health bar, bombs and fire as the game holds them, past the bar of 8 and one digit', () => {
        expect(bhState({ ...RAW, health: 8, healthMax: 8 }, 0).counters).toMatchObject({ health: 8, healthMax: 8 });
        const hacked = bhState({ ...RAW, health: 12, healthMax: 3, bombs: 40, fire: 98 }, 0);
        expect(hacked).not.toBeNull();
        expect(hacked.phase).toBe('in_stage');
        expect(hacked.counters).toMatchObject({ health: 12, healthMax: 3, bombs: 41, fire: 99 });
        expect(bhState({ ...RAW, health: 30, healthMax: 30 }, 0).counters).toMatchObject({ health: 30, healthMax: 30 });
    });

    it('reads a bar of 0 as the start-up screens, with nothing but the phase', () => {
        /* frame 400 of a replay from power-on: the licence screen on map 0, every HUD byte 0 */
        const startUp = { ...RAW, health: 0, healthMax: 0, bombs: 0, fire: 0, gems: 0, scoreTenths: 0, map: { ...RAW.map, index: 0 }, player: { x: 0, y: 0, z: 0, yaw: 0 }, stages: stageTable() };
        expect(bhState(startUp, 0)).toEqual({ phase: 'title', provenance: { source: 'ram', asOf: 0 }, locationId: 'title', position: null, objectives: {}, flags: {} });
        expect(bhPack.describeState?.(bhState(startUp, 0))).toEqual(['at the start-up screens, before a game is started']);
        expect(PLACES.title).toBe('Start-up screens');
    });

    /* frames 200, 400 and 600 of the power-on replay read 0 in each of these: one set with a bar of 0 is a hacked game in play */
    it.each([
        ['health', { health: 1 }, { health: 1 }],
        ['bombs', { bombs: 2 }, { bombs: 3 }],
        ['fire', { fire: 1 }, { fire: 2 }],
        ['gems', { gems: 26 }, { gems: 26 }],
        ['the score', { scoreTenths: 350 }, { score: 3500 }],
    ])('HACKED-01: reads %s set with a bar of 0 as play, the bar as held', (_, hud, counters) => {
        const zeroed = { ...RAW, health: 0, healthMax: 0, bombs: 0, fire: 0, gems: 0, scoreTenths: 0 };
        const state = bhState({ ...zeroed, ...hud }, 0);
        expect(state.phase).toBe(bhState(RAW, 0).phase);
        expect(state.locationId).toBe(bhState(RAW, 0).locationId);
        expect(state.counters).toMatchObject({ ...counters, healthMax: 0 });
    });

    it("polls a bar of 0 as the start-up screens without reading the map, whose index and pointer aren't set yet", () => {
        /* cleared memory: bar, health, map index and record pointer all 0, as before any game is set up */
        const c = console64('NBDE.0');
        expect(bhSource.createSession(c.memory)?.poll()).toMatchObject({ phase: 'title', locationId: 'title', position: null });
        c.write(A.mapIndex, 4, 0xffff);
        const read = vi.fn(c.memory.read);
        expect(bhSource.createSession({ ...c.memory, read })?.poll()).toMatchObject({ phase: 'title', locationId: 'title' });
        expect(read.mock.calls.map(([at]) => at)).not.toContain(BigInt(A.mapIndex));
        expect(read.mock.calls.map(([at]) => at)).not.toContain(BigInt(A.stageTable));
    });

    describe('the enemies', () => {
        /* made-up objects: two of enemy types, a gem, a gold bomb and a type the table leaves out (0x187) */
        const OBJECTS: BhRaw['objects'] = [
            { slot: 14, type: 0x7f, x: 5100, y: 300, z: -90 },
            { slot: 20, type: 0x25, x: 5000, y: 360, z: -60 },
            { slot: 31, type: 0x136, x: -200.5, y: 30, z: 1500.25 },
            { slot: 40, type: OBJECT_TYPE.goldBomb, x: 0, y: 0, z: 0 },
            { slot: 77, type: 0x187, x: 10, y: 20, z: 30 },
        ];

        it('sends the live objects of the enemy types, in the map frame, in play', () => {
            expect(bhState({ ...RAW, objects: OBJECTS }, 0).enemies).toEqual([
                { id: 'object-14', label: 'Enemy', x: 5100, y: 300, z: -90 },
                { id: 'object-31', label: 'Enemy', x: -200.5, y: 30, z: 1500.25 },
            ]);
        });

        it.each([
            ['under a fade', { fade: 3 }],
            ['in a scene', { map: { ...RAW.map, kind: MAP_KIND.event } }],
            ['on a boss map', { map: { ...RAW.map, kind: MAP_KIND.boss } }],
        ])('sends no enemies %s', (_, change) => {
            expect(bhState({ ...RAW, objects: OBJECTS, ...change }, 0).enemies).toBeUndefined();
        });

        it('shares no type with the pickups, treasures or gold bombs', () => {
            const others = new Set<number>([...Object.values(OBJECT_TYPE.pickups), ...OBJECT_TYPE.treasures, OBJECT_TYPE.goldBomb]);
            expect(OBJECT_TYPE.enemies.filter(t => others.has(t))).toEqual([]);
        });

        it('refuses an enemy off every map, and reads the others whatever their place', () => {
            expect(() => bhState({ ...RAW, objects: [{ slot: 15, type: 0x8b, x: Number.NaN, y: 0, z: 0 }] }, 0)).toThrow(/slot 15 .* off every map/);
            expect(() => bhState({ ...RAW, objects: [{ slot: 15, type: 0x8b, x: 0, y: 40000, z: 0 }] }, 0)).toThrow(/off every map/);
            expect(bhState({ ...RAW, objects: [{ slot: 15, type: 0x187, x: Number.NaN, y: 0, z: 0 }] }, 0).enemies).toEqual([]);
        });

        it('polls the placed slots, live ones only', () => {
            const c = frame15000();
            const slot = (n: number) => A.playerPosition + n * OBJECT.stride;
            const place = (n: number, type: number, live: number, [x, y, z]: [number, number, number]) => {
                c.write(slot(n) + OBJECT.type, 2, type);
                c.write(slot(n) + OBJECT.live, 2, live);
                c.writeFloat(slot(n), x);
                c.writeFloat(slot(n) + 4, y);
                c.writeFloat(slot(n) + 8, z);
            };
            place(OBJECT.firstPlaced, 0x89, 1, [400, 240, -2300]);
            place(30, 0x13a, -1, [100, 0, 50]);
            /* a dead slot keeps its last type and place */
            place(31, 0x8c, 0, [1, 2, 3]);
            place(OBJECT.slots - 1, 0xbc, 2, [-7, 8, -9]);
            /* the slot before the placed ones is not read */
            place(OBJECT.firstPlaced - 1, 0x8b, 1, [5, 5, 5]);
            expect(bhSource.createSession(c.memory)?.poll()?.enemies).toEqual([
                { id: 'object-14', label: 'Enemy', x: 400, y: 240, z: -2300 },
                { id: 'object-30', label: 'Enemy', x: 100, y: 0, z: 50 },
                { id: 'object-77', label: 'Enemy', x: -7, y: 8, z: -9 },
            ]);
        });
    });

    it("shows a hacked score on a stage map past Score_Update's 9999 tenths, and a negative one, as read", () => {
        expect(bhState({ ...RAW, scoreTenths: 9999 }, 0).counters?.score).toBe(99990);
        expect(bhState({ ...RAW, scoreTenths: 20000 }, 0).counters?.score).toBe(200000);
        expect(bhState({ ...RAW, scoreTenths: -1 }, 0).counters?.score).toBe(-10);
    });

    /* frames 62500 (a boss map, the HUD at 08590) and 175000 (a bonus map, 09850): gScore is a timer counting down from 1000 there */
    it.each([
        ['a boss map', MAP_KIND.boss],
        ['a bonus map', MAP_KIND.bonus],
    ])('sends no score on %s, where the number is a timer, whatever it reads', (_, kind) => {
        const state = bhState({ ...RAW, map: { ...RAW.map, kind }, scoreTenths: 18000 }, 0);
        expect(state.counters).not.toHaveProperty('score');
        expect(state.counters).toMatchObject({ health: 4, gems: 26 });
        expect(bhPack.describeState?.(state)?.[1]).toBe('health 4/4, 3 bombs, fire 2, 26 gems');
    });

    it('shows hacked gems past the 199 normal play holds (the pickup code takes 200 off at 200)', () => {
        expect(bhState({ ...RAW, gems: 199 }, 0).counters?.gems).toBe(199);
        expect(bhState({ ...RAW, gems: 250 }, 0).counters?.gems).toBe(250);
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
        /* 1/1/1 and 1/1/2 cleared at 5 points, 1/1/3 and 1/1/4 open; the high nibble the game masks off */
        [0x5, 0x5, 0x6, 0x6].forEach((v, i) => c.write(A.stageTable + i, 1, v));
        c.write(A.stageTable + 1, 1, 0x35);
        /* made-up save bits: gold bombs 0, 1 and 9, treasure set 2's bit 0 */
        c.write(A.saveArea + SAVE_SLOT.goldBombs, 1, 0x03);
        c.write(A.saveArea + SAVE_SLOT.goldBombs + 1, 1, 0x02);
        c.write(A.saveArea + SAVE_SLOT.treasures + 2, 1, 0x01);
        return c;
    }

    it('polls NBDE.0 memory at the TAS-found addresses', () => {
        const state = bhSource.createSession(frame15000().memory)?.poll();
        expect(state?.counters).toEqual({ health: 4, healthMax: 4, bombs: 4, fire: 3, gems: 57, score: 1350, planet: 1, area: 1, stage: 3, stagesCleared: 2, clearPoints: 10, goldBombs: 3 });
        /* treasures aren't placed (the byte is 0): their set and count aren't streamed, though the slot holds a bit */
        expect([state?.flagSets?.[GOLD_BOMBS_SET], state?.flagSets?.[TREASURES_SET], state?.flags]).toEqual([[3, 2, 0], undefined, { [TREASURES_PLACED]: false }]);
        expect(state?.flagSets?.[STAGES_CLEARED]).toEqual(stageTable({ 0: 1, 1: 1 }));
        expect([state?.phase, state?.locationId, state?.position]).toEqual(['in_stage', 'map-06', { x: 390, y: 240, z: -2406, headingDeg: 340 }]);
        const fading = frame15000();
        fading.write(A.fade, 1, 3);
        expect(bhSource.createSession(fading.memory)?.poll()?.phase).toBe('loading');
    });

    it('HACKED-01: polls a bar of 0 with the HUD set as play, reading the map, the bar as held', () => {
        const c = frame15000();
        c.write(A.healthMax, 1, 0);
        const state = bhSource.createSession(c.memory)?.poll();
        expect([state?.phase, state?.locationId]).toEqual(['in_stage', 'map-06']);
        expect(state?.counters).toMatchObject({ healthMax: 0, bombs: 4 });
    });

    it('reads the score signed, as the game keeps it (s16), and shows a negative one as read', () => {
        const c = frame15000();
        c.write(A.scoreTenths, 2, 0xffff);
        expect(bhSource.createSession(c.memory)?.poll()?.counters?.score).toBe(-10);
    });

    it("refuses a map index past the tables and a record pointer outside the game's data", () => {
        const past = frame15000();
        past.write(A.mapIndex, 4, 0xc0);
        expect(() => bhSource.createSession(past.memory)?.poll()).toThrow(/past its 192 maps/);
        const wild = frame15000();
        wild.write(A.mapRecords + 4 * 6, 4, 0x80300000);
        expect(() => bhSource.createSession(wild.memory)?.poll()).toThrow(/outside the game's data/);
    });

    it('refuses a set bar over cleared memory rather than reading it as play', () => {
        const c = console64('NBDE.0');
        c.write(A.health, 1, 4);
        c.write(A.healthMax, 1, 4);
        expect(() => bhSource.createSession(c.memory)?.poll()).toThrow(/outside the game's data/);
    });

    it('polls nothing while memory cannot be read', () => {
        const memory = { ...console64('NBDE.0').memory, read: () => null };
        expect(bhSource.createSession(memory)?.poll()).toBeNull();
    });

    it.each([
        ["the map's record pointer", A.mapRecords + 4 * 6],
        ['the record', RECORD_AT],
        ['the stage table', A.stageTable],
        ['the save slot', A.saveSlot],
        ["the slot's gold bombs and treasures", A.saveArea + SAVE_SLOT.goldBombs],
        ['the treasure byte', A.treasureMode],
        ['the placed objects', A.playerPosition + OBJECT.firstPlaced * OBJECT.stride],
    ])("polls nothing while %s can't be read", (_, address) => {
        const { memory } = frame15000();
        const partial = { ...memory, read: (at: bigint, n: number) => (at === BigInt(address) ? null : memory.read(at, n)) };
        expect(bhSource.createSession(memory)?.poll()).not.toBeNull();
        expect(bhSource.createSession(partial)?.poll()).toBeNull();
    });

    describe('the gold bombs and treasures', () => {
        it('reads slot 3 at its own place in the save area', () => {
            const c = frame15000();
            c.write(A.saveSlot, 1, 3);
            c.write(A.saveArea + 3 * SAVE_SLOT.stride + SAVE_SLOT.goldBombs + 2, 1, 0x80);
            const state = bhSource.createSession(c.memory)?.poll();
            expect([state?.flagSets?.[GOLD_BOMBS_SET], state?.counters?.goldBombs]).toEqual([[0, 0, 0x80], 1]);
        });

        it('polls the treasures while the treasure byte is set', () => {
            const c = frame15000();
            c.write(A.treasureMode, 1, 2);
            const state = bhSource.createSession(c.memory)?.poll();
            expect([state?.flags?.[TREASURES_PLACED], state?.flagSets?.[TREASURES_SET], state?.counters?.treasures]).toEqual([true, [0, 0, 1], 1]);
        });

        it.each([1, 2, 4, -1])('refuses save slot %s, which the code never stores', slot => {
            const c = frame15000();
            c.write(A.saveSlot, 1, slot & 0xff);
            expect(() => bhSource.createSession(c.memory)?.poll()).toThrow(/the save slot reads/);
            expect(() => bhState({ ...RAW, slot }, 0)).toThrow(/the save slot reads/);
        });

        it.each<[number, boolean]>([
            [0, false],
            [1, true],
            [4, true],
        ])('reads the treasure byte %s as treasures placed: %s, and refuses past 4', (mode, placed) => {
            const state = bhState({ ...RAW, treasureMode: mode, treasures: [0, 4, 0] }, 0);
            expect(state.flags[TREASURES_PLACED]).toBe(placed);
            /* not placed: the set and the count are absent, so the checklist and Progress read not tracked */
            expect([state.flagSets?.[TREASURES_SET], state.counters?.treasures]).toEqual(placed ? [[0, 4, 0], 1] : [undefined, undefined]);
            expect(() => bhState({ ...RAW, treasureMode: 5 }, 0)).toThrow(/the treasure byte reads 5/);
            expect(() => bhState({ ...RAW, treasureMode: -1 }, 0)).toThrow(/the treasure byte reads -1/);
        });

        it.each<[string, number[], number]>([
            ['none', [0, 0, 0], 0],
            ['bit 0', [1, 0, 0], 1],
            ['bit 23', [0, 0, 0x80], 1],
            ['all 24', [0xff, 0xff, 0xff], 24],
            /* the replay at 242500: 21 bits, 0 to 20 */
            ['bits 0 to 20', [0xff, 0xff, 0x1f], 21],
        ])('counts %s set as %s', (_, goldBombs, count) => {
            expect(bhState({ ...RAW, goldBombs }, 0).counters?.goldBombs).toBe(count);
            expect(bhState({ ...RAW, treasures: goldBombs, treasureMode: 1 }, 0).counters?.treasures).toBe(count);
        });

        it('refuses a save set of the wrong length', () => {
            expect(() => bhState({ ...RAW, goldBombs: [0, 0] }, 0)).toThrow(/2 bytes, not 3/);
        });

        it.each<[string, number[], string, string]>([
            ['gold bomb 1 (bit 0)', [1, 0, 0], 'gold-bomb-01', 'gold-bomb-02'],
            ['gold bomb 10 (bit 9)', [0, 2, 0], 'gold-bomb-10', 'gold-bomb-09'],
            ['gold bomb 24 (bit 23)', [0, 0, 0x80], 'gold-bomb-24', 'gold-bomb-23'],
        ])('marks %s collected and its neighbour not', (_, goldBombs, taken, other) => {
            const state = bhState({ ...RAW, goldBombs }, 0);
            const entry = (id: string) => GOLD_BOMB_SET.entries?.find(e => e.id === id)?.collectedBy;
            const [a, b] = [entry(taken), entry(other)];
            if (!a || !b) throw new Error('both entries have a condition');
            expect([evaluate(a, state), evaluate(b, state)]).toEqual(['met', 'unmet']);
        });

        it.each<[string, number[], string]>([
            ['set 1, bit 0', [1, 0, 0], 'treasure-1-1'],
            ['set 2, bit 7', [0, 0x80, 0], 'treasure-2-8'],
            ['set 3, bit 3', [0, 0, 8], 'treasure-3-4'],
        ])('marks treasure %s collected, and only it', (_, treasures, id) => {
            const state = bhState({ ...RAW, treasures, treasureMode: 1 }, 0);
            const met = (TREASURE_SET.entries ?? []).filter(e => e.collectedBy && evaluate(e.collectedBy, state) === 'met').map(e => e.id);
            expect(met).toEqual([id]);
        });
    });

    it('names a location for every map index the source reports', () => {
        expect(Object.keys(PLACES)).toHaveLength(0xc0 + 1);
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

    describe('the stage table', () => {
        it.each<[number, string]>([
            [0, 'locked'],
            [6, 'open'],
            [1, 'cleared'],
            [3, 'cleared'],
            [5, 'cleared'],
        ])('reads %s as %s', (nibble, result) => {
            expect(stageResult(nibble)).toBe(result);
        });

        it.each([7, 8, 15])('refuses %s, a value the game never writes', nibble => {
            expect(() => stageResult(nibble)).toThrow(/not locked \(0\), open \(6\) or cleared/);
            /* in any slot, a listed stage's or not (slot 5 is planet 1, area 1's sixth, which it doesn't have) */
            expect(() => bhState({ ...RAW, stages: stageTable({ 5: nibble }) }, 0)).toThrow(/a stage reads/);
        });

        it("refuses a table missing a listed stage's byte rather than counting it as 0 points", () => {
            const holed = stageTable({ 0: 5 });
            delete holed[0];
            expect(() => bhState({ ...RAW, stages: holed }, 0)).toThrow(/the stage table has no byte 0/);
        });

        it('places a stage at (planet - 1) × 21 + (area - 1) × 7 + (stage - 1), and refuses one past the table', () => {
            expect([stageIndex({ planet: 1, area: 1, stage: 1 }), stageIndex({ planet: 1, area: 2, stage: 7 }), stageIndex({ planet: 2, area: 1, stage: 5 }), stageIndex({ planet: 6, area: 3, stage: 7 })]).toEqual([
                0, 13, 25, 125,
            ]);
            expect(() => stageIndex({ planet: 7, area: 1, stage: 1 })).toThrow(/no slot/);
            expect(() => stageIndex({ planet: 1, area: 4, stage: 1 })).toThrow(/no slot/);
            expect(() => stageIndex({ planet: 1, area: 1, stage: 0 })).toThrow(/no slot/);
            expect(STAGES).toHaveLength(72);
        });

        /* frame 127500: planet 2's 15 stages all at 5, the planet screen's clear-point total of 75 */
        const PLANET_2 = STAGES.filter(s => s.planet === 2);
        const planet2Cleared = stageTable(Object.fromEntries(PLANET_2.map(s => [stageIndex(s), 5])));

        it('counts the stages cleared and their clear points, and marks each cleared stage for its mission', () => {
            const state = bhState({ ...RAW, stages: planet2Cleared }, 0);
            expect(state.counters).toMatchObject({ stagesCleared: 15, clearPoints: 75 });
            const done = STAGE_MISSIONS.filter(m => evaluate(m.done, state) === 'met').map(m => m.id);
            expect(done).toEqual(PLANET_2.map(s => `stage-2-${s.area}-${s.stage}`));
            expect(STAGE_MISSIONS.find(m => m.id === 'stage-2-2-6')).toMatchObject({ title: 'Stage 6', section: 'Planet 2, area 2' });
        });

        it.each<[string, number, string]>([
            ['locked', 0, 'unmet'],
            ['open', 6, 'unmet'],
            /* the replay's 1/1/2 at 10000, before its results: the game counts it cleared */
            ['cleared at 1 point', 1, 'met'],
            ['cleared at 5 points', 5, 'met'],
        ])('reads stage 1/1/2 %s as %s', (_, nibble, status) => {
            const state = bhState({ ...RAW, stages: stageTable({ 0: 5, 1: nibble }) }, 0);
            const mission = STAGE_MISSIONS.find(m => m.id === 'stage-1-1-2');
            if (!mission) throw new Error('stage 1/1/2 has a mission');
            expect(evaluate(mission.done, state)).toBe(status);
            expect(state.counters?.clearPoints).toBe(5 + (status === 'met' ? nibble : 0));
        });

        it('leaves an unlisted slot out of the counts, and refuses a table of the wrong length', () => {
            /* planet 5's area 2 is a placeholder in the game's area table (stages.ts) */
            const state = bhState({ ...RAW, stages: stageTable({ [stageIndex({ planet: 5, area: 2, stage: 1 })]: 5 }) }, 0);
            expect(state.counters).toMatchObject({ stagesCleared: 0, clearPoints: 0 });
            expect(() => bhState({ ...RAW, stages: RAW.stages.slice(1) }, 0)).toThrow(/125 bytes, not 126/);
        });
    });

    it('describes where the player is, the HUD and the stages cleared for the AI', () => {
        expect(bhPack.describeState?.(bhState(RAW, 0))).toEqual([
            'on planet 1, area 1, stage 1',
            'health 4/4, 3 bombs, fire 2, 26 gems, score 3500',
            '0 of 72 stages cleared, 0 clear points of 360, 0 of 24 gold bombs',
        ]);
        expect(bhPack.describeState?.(bhState({ ...RAW, map: { ...RAW.map, kind: MAP_KIND.event } }, 0))[0]).toBe('watching a scene (planet 1, area 1, stage 1)');
        expect(bhPack.describeState?.(bhState({ ...RAW, fade: 2 }, 0))[0]).toBe('between screens (planet 1, area 1, stage 1)');
    });
});

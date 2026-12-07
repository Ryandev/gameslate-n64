import fs from 'node:fs';
import { evaluate, type Condition, type GameState, type MapLandmark } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import { US_ASSETS } from './asset-table.js';
import { NO_REWARDS } from './fake-overlays.js';
import { CAULDRON_MISSIONS, getRouteMission, LAIR_ROUTE_MISSIONS } from './lair-missions.js';
import { LAIR_ROUTE_ACTORS, lairPin } from './lair-pins.js';
import { mapReader } from './map-reader.js';
import type { CubeGrid } from './map-models.js';
import { BK_LOCATIONS } from './maps.js';
import { bkPack } from './pack.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { collectiblePins } from './pins.js';
import { cauldronFlag, lairRouteFlag } from './progress.js';
import type { BkPlacedActor } from './setup.js';

const actor = (actorId: number, selector = 50): BkPlacedActor => ({ actorId, selector, x: 1, y: 2, z: 3, cell: [0, 0, 0] });
const LAIR_MAP = C.MAP_6F_GL_FP_LOBBY;
const pinOf = (a: BkPlacedActor) => {
    const pin = lairPin(LAIR_MAP, a);
    if (!pin) throw new Error(`no pin for actor ${a.actorId}`);
    return pin;
};
const state = (flags: GameState['flags']): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'gl-fp-lobby',
    position: null,
    objectives: {},
    flags,
});
const routeFlags = (on: readonly string[]) => Object.fromEntries(LAIR_ROUTE_MISSIONS.map(m => [m.id, on.includes(m.id)]));
const missionDone = (id: string) => {
    const m = bkPack.catalogue.missions.find(x => x.id === id);
    if (!m) throw new Error(`no mission ${id}`);
    return m.done;
};

describe('Banjo-Kazooie lair pins', () => {
    /* one row per switch the save records: the route(s) its cutscene or its grate and pipes set */
    it.each([
        [C.ACTOR_214_RAISE_GRATE_TO_BGS_PUZZLE_SWITCH, 'switch-bgs-puzzle-grate', 'grate-bgs-puzzle'],
        [C.ACTOR_219_RAISE_PIPE_TO_BRENTILDA_SWITCH, 'switch-cc-pipe-3', 'cc-pipe-3'],
        [C.ACTOR_221_LEVEL_1_WATER_SWITCH, 'switch-water-1', 'water-level-1'],
        [C.ACTOR_222_LEVEL_2_WATER_SWITCH, 'switch-water-2', 'water-level-2'],
        [C.ACTOR_23C_CCW_PUZZLE_SWITCH, 'switch-ccw-podium', 'ccw-podium'],
        [C.ACTOR_248_SHOCK_JUMP_PAD_SWITCH, 'switch-shock-jump-pad', 'shock-jump-pad'],
    ])('pins switch actor %i as %s, done by the mission for %s', (actorId, key, route) => {
        const pin = pinOf(actor(actorId));
        expect(pin).toMatchObject({ key, world: [1, 2, 3], kind: 'poi', category: PIN_CATEGORIES.lairSwitches });
        expect(pin.collectedBy).toBe(missionDone(lairRouteFlag(route)));
        expect(pin.context).toContain(getRouteMission(route).title);
    });

    /* one row per barrier, a brick wall and a floor cobweb by selector (1, or any other) */
    it.each([
        [C.ACTOR_220_GRATE_TO_RBB_PUZZLE, 50, 'grate-rbb-puzzle'],
        [C.ACTOR_21E_GRATE_TO_LEVEL_3_WATER_SWITCH, 50, 'grate-water-switch-3'],
        [C.ACTOR_21F_GRATE_BETWEEN_MMM_AND_RBB_PUZZLES, 50, 'grate-mmm-puzzle'],
        [C.ACTOR_20D_BREAKABLE_BRICK_WALL, 1, 'wall-wading-boots'],
        [C.ACTOR_20D_BREAKABLE_BRICK_WALL, 2, 'wall-shock-jump-pad'],
        [C.ACTOR_20D_BREAKABLE_BRICK_WALL, 0, 'wall-shock-jump-pad'],
        [C.ACTOR_230_BREAKABLE_FLOOR_COBWEB, 1, 'cobweb-flight-pad'],
        [C.ACTOR_230_BREAKABLE_FLOOR_COBWEB, 2, 'cobweb-green-cauldron'],
        [C.ACTOR_231_BREAKABLE_WALL_COBWEB, 50, 'cobweb-wall-cauldron'],
        [C.ACTOR_224_ICE_BALL_TO_CHEATO, 50, 'ice-ball-cheato'],
        [C.ACTOR_1E1_IRON_GATE_NO_LOCK, 50, 'crypt-gate'],
        [C.ACTOR_23E_GL_WOODEN_COFFIN_NO_LID, 50, 'crypt-coffin'],
    ])('pins barrier actor %i with selector %i, done by the mission for %s', (actorId, selector, route) => {
        const pin = pinOf(actor(actorId, selector));
        expect(pin).toMatchObject({ key: route, category: PIN_CATEGORIES.lairBarriers });
        expect(pin.collectedBy).toBe(missionDone(lairRouteFlag(route)));
    });

    describe("the pipe switch, which raises Clanker's Cavern's lobby pipes 1 and 2", () => {
        const pin = pinOf(actor(C.ACTOR_217_RAISE_PIPE_TO_CC_ENTRANCE_SWITCH));
        it('is done by both pipes\' missions', () => {
            expect(pin.collectedBy).toEqual({ all: [missionDone('lair_cc-pipe-1'), missionDone('lair_cc-pipe-2')] });
            expect(pin.key).toBe('switch-cc-pipes');
        });
        it("names both pipes' missions on its card", () => {
            expect(pin.context).toContain(getRouteMission('cc-pipe-1').title);
            expect(pin.context).toContain(getRouteMission('cc-pipe-2').title);
        });
        it.each([
            [['lair_cc-pipe-1', 'lair_cc-pipe-2'], 'met'],
            [['lair_cc-pipe-1'], 'unmet'],
            [['lair_cc-pipe-2', 'lair_cc-pipe-3'], 'unmet'],
        ] as const)('reads %j raised as %s', (on, expected) => {
            const collected: Condition | undefined = pin.collectedBy;
            if (!collected) throw new Error('no collectedBy');
            expect(evaluate(collected, state(routeFlags(on)))).toBe(expected);
        });
    });

    /* the save isn't streamed on the title, file select or in the demos: unknown there, not undone */
    it.each([
        ['met with its bit', routeFlags(['lair_grate-rbb-puzzle']), 'met'],
        ['unmet with another', routeFlags(['lair_grate-mmm-puzzle']), 'unmet'],
        ['unknown with the save unread', {}, 'unknown'],
    ] as const)('reads a barrier %s', (_, flags, expected) => {
        const collected = pinOf(actor(C.ACTOR_220_GRATE_TO_RBB_PUZZLE)).collectedBy;
        if (!collected) throw new Error('no collectedBy');
        expect(evaluate(collected, state(flags))).toBe(expected);
    });

    /* one row per placed selector: FILEPROG_49 + selector - 1, the pair mission's step */
    it.each([
        [1, 'pair-1', 0, 1],
        [2, 'pair-1', 1, 1],
        [3, 'pair-2', 0, 2],
        [4, 'pair-2', 1, 2],
        [5, 'pair-3', 0, 3],
        [6, 'pair-3', 1, 3],
        [9, 'pair-4', 0, 4],
        [10, 'pair-4', 1, 4],
    ])("pins the warp cauldron with selector %i as %s's step at index %i, by that step", (selector, pair, which, number) => {
        const pin = pinOf(actor(C.ACTOR_23B_WARP_CAULDRON, selector));
        const mission = CAULDRON_MISSIONS.find(m => m.id === `cauldrons_${pair}`);
        expect(pin).toMatchObject({ key: `cauldron-${selector}`, label: `Warp cauldron (pair ${number})`, category: PIN_CATEGORIES.warpCauldrons });
        expect(pin.collectedBy).toBe(mission?.steps?.[which]?.done);
        expect(pin.collectedBy).toEqual({ flag: cauldronFlag(pair, which) });
    });

    it.each([0, 7, 8, 11])('refuses a warp cauldron with selector %i, which wakes no pair', selector => {
        expect(() => lairPin(LAIR_MAP, actor(C.ACTOR_23B_WARP_CAULDRON, selector))).toThrow(/is no warp cauldron's/);
    });

    /* the save never keeps these: no state, and the pin says why */
    it.each([
        [C.ACTOR_223_LEVEL_3_WATER_SWITCH, 'switch-water-3', /drains/],
        [C.ACTOR_246_FLIGHT_PAD_SWITCH, 'switch-flight-pad', /timed run/],
    ])('pins switch actor %i as %s with no state, saying why', (actorId, key, why) => {
        const pin = pinOf(actor(actorId));
        expect(pin).toMatchObject({ key, category: PIN_CATEGORIES.lairSwitches });
        expect(pin.collectedBy).toBeUndefined();
        expect(pin.context).toMatch(/^Not tracked: /);
        expect(pin.context).toMatch(why);
    });

    /* without the ROM: every route mission is some actor's pin, the brick wall and the floor cobweb at both selectors */
    it('gives every lair route mission a pin from the actor table', () => {
        const conditions = LAIR_ROUTE_ACTORS.flatMap(id => [1, 2].flatMap(selector => pinOf(actor(id, selector)).collectedBy ?? []));
        const reached = (done: Condition) => conditions.some(c => c === done || ('all' in c && c.all.includes(done)));
        expect(LAIR_ROUTE_MISSIONS.filter(m => !reached(m.done)).map(m => m.id)).toEqual([]);
    });

    it('refuses a lair actor outside the lair, and passes over any other actor', () => {
        expect(() => lairPin(C.MAP_2_MM_MUMBOS_MOUNTAIN, actor(C.ACTOR_220_GRATE_TO_RBB_PUZZLE))).toThrow(/outside the lair/);
        expect(() => lairPin(C.MAP_2_MM_MUMBOS_MOUNTAIN, actor(C.ACTOR_23B_WARP_CAULDRON, 1))).toThrow(/outside the lair/);
        expect(lairPin(LAIR_MAP, actor(C.ACTOR_203_NOTE_DOOR))).toBeNull();
        expect(lairPin(C.MAP_2_MM_MUMBOS_MOUNTAIN, actor(C.ACTOR_6_GRUBLIN))).toBeNull();
    });

    it("joins the map's pins, refused outside the cube grid like the collectibles", () => {
        const grid: CubeGrid = { min: [0, 0, 0], max: [0, 0, 0] };
        const setup = (a: BkPlacedActor) => ({ actors: [a], flags: [], boundaries: [], sprites: [] });
        expect(collectiblePins(LAIR_MAP, setup(actor(C.ACTOR_23B_WARP_CAULDRON, 2)), grid, NO_REWARDS).map(p => p.id)).toEqual(['cauldron-2']);
        expect(() => collectiblePins(LAIR_MAP, setup({ ...actor(C.ACTOR_224_ICE_BALL_TO_CHEATO), cell: [0, 1, 0] }), grid, NO_REWARDS)).toThrow(/outside the cube grid/);
    });
});

/*
 * Against the player's own US 1.0 ROM, when given (BK_ROM): every lair pin the setup files place,
 * by place. The counts are the US 1.0 ROM's (2026-12-07); the positions stay in the ROM.
 */
const ROM_PATH = process.env.BK_ROM;

describe.runIf(ROM_PATH)('a US 1.0 ROM', () => {
    const pins: Array<{ slug: string; pin: MapLandmark }> = [];
    beforeAll(() => {
        const rom = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const read = mapReader(readRom({ name: 'bk', size: rom.length, read: (o: number, n: number) => rom.subarray(o, o + n) }).bytes, US_ASSETS);
        const categories: readonly string[] = [PIN_CATEGORIES.lairSwitches, PIN_CATEGORIES.lairBarriers, PIN_CATEGORIES.warpCauldrons];
        for (const place of BK_LOCATIONS) for (const pin of read(place.mapId).collectibles) if (pin.category && categories.includes(pin.category)) pins.push({ slug: place.slug, pin });
    }, 120_000);

    const where = (category: string) =>
        pins
            .filter(p => p.pin.category === category)
            .map(p => `${p.slug} ${p.pin.id}`)
            .sort();

    it('pins 9 switches, two of them untracked', () => {
        expect(where(PIN_CATEGORIES.lairSwitches)).toEqual([
            'gl-640-note-door switch-water-3',
            'gl-cc-lobby switch-bgs-puzzle-grate',
            'gl-cc-lobby switch-cc-pipe-3',
            'gl-cc-lobby switch-cc-pipes',
            'gl-ccw-lobby switch-ccw-podium',
            'gl-crypt switch-water-1',
            'gl-fp-lobby switch-flight-pad',
            'gl-gv-lobby switch-shock-jump-pad',
            'gl-rbb-lobby switch-water-2',
        ]);
        expect(pins.filter(p => p.pin.category === PIN_CATEGORIES.lairSwitches && !p.pin.collectedBy).map(p => p.pin.id).sort()).toEqual(['switch-flight-pad', 'switch-water-3']);
    });

    it('pins 11 grates and barriers, each once', () => {
        expect(where(PIN_CATEGORIES.lairBarriers)).toEqual([
            'gl-640-note-door grate-water-switch-3',
            'gl-bgs-lobby ice-ball-cheato',
            'gl-crypt crypt-coffin',
            'gl-fp-lobby cobweb-flight-pad',
            'gl-fp-lobby cobweb-green-cauldron',
            'gl-fp-lobby cobweb-wall-cauldron',
            'gl-gv-lobby wall-shock-jump-pad',
            'gl-gv-lobby wall-wading-boots',
            'gl-mmm-lobby crypt-gate',
            'gl-rbb-and-mmm-puzzle grate-mmm-puzzle',
            'gl-rbb-and-mmm-puzzle grate-rbb-puzzle',
        ]);
    });

    it('pins 8 warp cauldrons, each step of the four pairs once', () => {
        const cauldrons = pins.filter(p => p.pin.category === PIN_CATEGORIES.warpCauldrons);
        expect(cauldrons).toHaveLength(8);
        const steps = CAULDRON_MISSIONS.flatMap(m => m.steps ?? []).map(s => s.done);
        expect(steps.map(done => cauldrons.filter(c => c.pin.collectedBy === done).length)).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    });

    it('gives every lair route mission a pin', () => {
        const conditions = pins.flatMap(p => (p.pin.collectedBy ? [p.pin.collectedBy] : []));
        const reached = (done: Condition) => conditions.some(c => c === done || ('all' in c && c.all.includes(done)));
        expect(LAIR_ROUTE_MISSIONS.filter(m => !reached(m.done)).map(m => m.id)).toEqual([]);
    });
});

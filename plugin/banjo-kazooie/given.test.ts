import { evaluate, type GameState, type MapLandmark } from '@gameslate/sdk';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import { assetReader, US_ASSETS } from './asset-table.js';
import { HONEYCOMBS, JIGGIES } from './collectibles.js';
import { fakeOverlays } from './fake-overlays.js';
import { GIVEN, getGivenNode, mudHutNumber, UNPINNED, type BkGiven, type BkNodeWhere } from './given.js';
import type { CubeGrid } from './map-models.js';
import { placeByMapId } from './maps.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { collectiblePins } from './pins.js';
import { readSetup, SETUP_ASSET_BASE, type BkFlagNode, type BkPlacedActor } from './setup.js';

const actor = (actorId: number, x: number, y: number, z: number, selector = 0): BkPlacedActor => ({ actorId, selector, x, y, z, cell: [0, 0, 0] });
const flag = (n: number, x: number, z: number, radius: number): BkFlagNode => ({ flag: n, x, y: 0, z, radius, cell: [0, 0, 0] });
const GRID: CubeGrid = { min: [0, 0, 0], max: [0, 0, 0] };
/* hand-made overlay data: the addresses and values are made up, none the game's */
const AT = 0x80001000;
/* made-up instructions: addiu $15, $5, imm and lui $1, imm (an f32's high half) */
const addiu = (imm: number) => ((0x09 << 26) | (5 << 21) | (15 << 16) | (imm & 0xffff)) >>> 0;
const lui = (imm: number) => ((0x0f << 26) | (1 << 16) | imm) >>> 0;
const F32_2 = 0x4000;
const F32_3 = 0x4040;
const OVERLAYS = fakeOverlays({
    f32: { [`CC:${AT}`]: 1, [`CC:${AT + 4}`]: 2, [`CC:${AT + 8}`]: 3, [`GV:${AT}`]: -4, [`GV:${AT + 4}`]: -5, [`GV:${AT + 8}`]: -6 },
    f64: { [`BGS:${AT}`]: 9.5 },
    u8: { [`CC:${AT - 1}`]: C.JIGGY_9_MM_CHIMPY },
    code: { [`MM:${AT}`]: addiu(7), [`MM:${AT + 4}`]: addiu(-2), [`MM:${AT + 8}`]: lui(F32_3), [`MM:${AT + 12}`]: addiu(F32_3) },
});
const pinsOf = (mapId: number, actors: BkPlacedActor[], table: readonly BkGiven[], flags: BkFlagNode[] = []) =>
    collectiblePins(mapId, { actors, flags, boundaries: [], sprites: [] }, GRID, { table, overlays: OVERLAYS });
const only = (pins: MapLandmark[]) => {
    const [pin, ...rest] = pins;
    if (!pin || rest.length > 0) throw new Error(`${pins.length} pins, not one`);
    return pin;
};
const state = (flags: Record<string, boolean>, phase: GameState['phase'] = 'in_stage'): GameState => ({
    phase,
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'mm-mumbos-mountain',
    position: null,
    objectives: {},
    flags,
});

/* hand-made givers: the ids are the game's, the places and positions made up */
const MAP = C.MAP_2_MM_MUMBOS_MOUNTAIN;
const MARKER = 0x123;
const byCode: BkGiven = { kind: 'jiggy', id: C.JIGGY_9_MM_CHIMPY, mapId: MAP, where: { code: { overlay: 'CC', axes: [AT, AT + 4, AT + 8] } }, how: 'Given here.', source: 'test' };
const byNode: BkGiven = { kind: 'jiggy', id: C.JIGGY_A_MM_CONGA, mapId: MAP, where: { node: MARKER, dy: { overlay: 'MM', at: AT, as: 'addiu' } }, how: 'Given above.', source: 'test' };
const honeyByNode: BkGiven = { kind: 'honeycomb', id: C.HONEYCOMB_B_GV_CACTUS, mapId: MAP, where: { node: MARKER, dy: null }, how: 'Its switch.', source: 'test' };
const honeyByCode: BkGiven = { kind: 'honeycomb', id: C.HONEYCOMB_C_GV_GOBI_3, mapId: MAP, where: { code: { overlay: 'GV', axes: [AT, AT + 4, AT + 8] } }, how: 'Gobi.', source: 'test' };
const elsewhere: BkGiven = { ...byCode, mapId: C.MAP_C_MM_TICKERS_TOWER };
/* made-up mud hut heights, kept off the game's own (checked against the ROM below) */
const HUT_Y = { zero: 700, four: 2300, five: 2800, pastFive: 3200 };
// prettier-ignore
const HUT_NUMBERS: Array<[number, number]> = [[601, 0], [1029, 0], [1030, 1], [2749, 4], [2750, 5], [HUT_Y.five, 5], [3179, 5], [3180, 6]];

describe('Banjo-Kazooie rewards handed out', () => {
    it.each([
        ["a jiggy at the code's position, read from the overlay", byCode, [], { id: 'jiggy-mm-chimpy', label: 'Jiggy: Chimpy', world: [1, 2, 3], category: PIN_CATEGORIES.jiggies, collectedBy: { flag: 'jiggy_mm-chimpy' } }],
        ["a jiggy at its node, raised by the code's height", byNode, [actor(MARKER, 10, 20, 30)], { id: 'jiggy-mm-conga', world: [10, 27, 30], collectedBy: { flag: 'jiggy_mm-conga' } }],
        ['a honeycomb piece at its node', honeyByNode, [actor(MARKER, 7, 8, 9)], { id: 'honeycomb-gv-cactus', label: 'Empty honeycomb piece: Cactus', world: [7, 8, 9], category: PIN_CATEGORIES.honeycombs, context: "Gobi's Valley's Cactus honeycomb piece. Its switch.", collectedBy: { flag: 'honeycomb_gv-cactus' } }],
        ["a honeycomb piece at the code's position", honeyByCode, [], { id: 'honeycomb-gv-gobi-3', world: [-4, -5, -6], context: "Gobi's Valley's Gobi 3 honeycomb piece. Gobi.", collectedBy: { flag: 'honeycomb_gv-gobi-3' } }],
    ] as const)('pins %s, collected by its save flag', (_, given, actors, expected) => {
        expect(only(pinsOf(MAP, [...actors], [given]))).toMatchObject(expected);
    });

    it('says who gives it after the name a placed one has', () => {
        expect(only(pinsOf(MAP, [], [byCode])).context).toBe("Mumbo's Mountain's Chimpy jiggy. Given here.");
    });

    it("pins a reward only in its own map's pins", () => {
        expect(pinsOf(MAP, [], [elsewhere])).toEqual([]);
    });

    /* the same flag the placed pin of that jiggy reads (pins.ts), so the two can't disagree */
    it('is collected by the very condition a placed pin of the same jiggy has', () => {
        const placed = only(pinsOf(MAP, [actor(C.ACTOR_46_JIGGY, 0, 0, 0)], [], [flag(C.JIGGY_9_MM_CHIMPY - 1, 0, 0, 50)]));
        const given = only(pinsOf(MAP, [], [byCode]));
        expect(given.collectedBy).toEqual(placed.collectedBy);
    });

    it.each([
        ['collected', { 'jiggy_mm-chimpy': true }, 'met'],
        ['not collected', { 'jiggy_mm-chimpy': false }, 'unmet'],
        ['unread (off the save)', {}, 'unknown'],
    ] as const)('reads %s as %s', (_, flags, expected) => {
        const pin = only(pinsOf(MAP, [], [byCode]));
        if (!pin.collectedBy) throw new Error('no collectedBy');
        expect(evaluate(pin.collectedBy, state(flags))).toBe(expected);
    });

    it('numbers the rewards after the placed pins, so those keep their ids and order', () => {
        const pins = pinsOf(MAP, [actor(C.ACTOR_2D_MUMBO_TOKEN, 0, 0, 0), actor(MARKER, 1, 1, 1)], [byNode, byCode], [flag(9 + 199, 0, 0, 50)]);
        expect(pins.map(p => p.id)).toEqual(['token-9', 'jiggy-mm-conga', 'jiggy-mm-chimpy']);
    });

    it.each([
        ['no node of its actor', [], /0 nodes of actor 0x123 in map 2, not one/],
        ['two nodes of its actor', [actor(MARKER, 0, 0, 0), actor(MARKER, 5, 0, 0)], /2 nodes of actor 0x123/],
    ] as const)('refuses a reward with %s', (_, actors, error) => {
        expect(() => pinsOf(MAP, [...actors], [byNode])).toThrow(error);
    });

    it('refuses a reward the map also places: one jiggy, one pin', () => {
        expect(() => pinsOf(MAP, [actor(C.ACTOR_46_JIGGY, 0, 0, 0)], [byCode], [flag(C.JIGGY_9_MM_CHIMPY - 1, 0, 0, 50)])).toThrow(/Jiggy: Chimpy is both placed in map 2 and handed out there/);
    });

    it('takes the one node its pick passes', () => {
        const picky: BkGiven = { ...byNode, where: { node: MARKER, dy: null, pick: a => a.selector === 5 } };
        expect(only(pinsOf(MAP, [actor(MARKER, 1, 0, 0, 4), actor(MARKER, 2, 0, 0, 5), actor(MARKER, 3, 0, 0, 1)], [picky])).world).toEqual([2, 0, 0]);
        expect(() => pinsOf(MAP, [actor(MARKER, 1, 0, 0, 4)], [picky])).toThrow(/0 nodes/);
    });

    it.each([
        ['an addiu immediate', { overlay: 'MM', at: AT, as: 'addiu' }, 27],
        ['a negative addiu immediate', { overlay: 'MM', at: AT + 4, as: 'addiu' }, 18],
        ["a lui's f32", { overlay: 'MM', at: AT + 8, as: 'lui-f32' }, 23],
        ['a .rodata f64', { overlay: 'BGS', at: AT, as: 'f64' }, 29.5],
    ] as const)("raises a node pin by the code's height read from %s", (_, dy, y) => {
        expect(only(pinsOf(MAP, [actor(MARKER, 10, 20, 30)], [{ ...byNode, where: { node: MARKER, dy } }])).world).toEqual([10, y, 30]);
    });

    it.each([
        ['an addiu that is a lui', { overlay: 'MM', at: AT + 8, as: 'addiu' }, /the height's instruction has opcode 15, not addiu/],
        ['a lui that is an addiu', { overlay: 'MM', at: AT + 12, as: 'lui-f32' }, /the height's instruction isn't a lui/],
    ] as const)('refuses a height from %s', (_, dy, error) => {
        expect(() => pinsOf(MAP, [actor(MARKER, 10, 20, 30)], [{ ...byNode, where: { node: MARKER, dy } }])).toThrow(error);
    });

    /* a cell outside the grid shares the spare cube, so its node may not be the one the game finds (pins.ts) */
    it("refuses a giver's node outside the cube grid", () => {
        expect(() => pinsOf(MAP, [{ ...actor(MARKER, 0, 0, 0), cell: [0, 1, 0] }], [byNode])).toThrow(/the giver of jiggy 10 in cell 0,1,0 is outside the cube grid/);
    });

    it("reads a 'zero' axis as the zero register's 0, not from the overlay", () => {
        const g: BkGiven = { ...byCode, where: { code: { overlay: 'CC', axes: [AT, AT + 4, 'zero'] } } };
        expect(only(pinsOf(MAP, [], [g])).world).toEqual([1, 2, 0]);
    });

    it('reads the position of a record that names its jiggy only when it names this one', () => {
        const named: BkGiven = { ...byCode, where: { code: { overlay: 'CC', axes: [AT, AT + 4, AT + 8], jiggyIdAt: AT - 1 } } };
        expect(only(pinsOf(MAP, [], [named])).world).toEqual([1, 2, 3]);
        expect(() => pinsOf(MAP, [], [{ ...named, id: C.JIGGY_A_MM_CONGA }])).toThrow(/jiggy 10: its record in the CC overlay names jiggy 9/);
    });
});

describe("the game's givers", () => {
    const find = (kind: BkGiven['kind'], id: number) => {
        const g = GIVEN.find(x => x.kind === kind && x.id === id);
        if (!g) throw new Error(`no giver of ${kind} ${id}`);
        return g;
    };

    it('gives each reward once, never one it leaves unpinned, each a jiggy or piece of the game in a known place', () => {
        const keys = GIVEN.map(g => `${g.kind}:${g.id}`);
        expect(new Set(keys).size).toBe(keys.length);
        const unpinned = UNPINNED.map(u => `${u.kind}:${u.id}`);
        expect(new Set(unpinned).size).toBe(unpinned.length);
        expect(keys.filter(k => unpinned.includes(k))).toEqual([]);
        for (const g of [...GIVEN, ...UNPINNED]) expect((g.kind === 'jiggy' ? JIGGIES : HONEYCOMBS).some(c => c.id === g.id)).toBe(true);
        for (const g of GIVEN) expect([g.id, placeByMapId(g.mapId)?.slug]).toEqual([g.id, expect.any(String)]);
    });

    /* the hut number chMudHut_update gives by height: (y - 600) / 430, truncated */
    it.each(HUT_NUMBERS)('numbers a mud hut at y %i as hut %i', (y, n) => {
        expect(mudHutNumber(y)).toBe(n);
    });

    const nodeOf = (g: BkGiven): BkNodeWhere => {
        if ('code' in g.where) throw new Error(`${g.kind} ${g.id} isn't given at a node`);
        return g.where;
    };

    /* each giver at its own x, so the test sees which one is taken */
    it.each([
        ['the fifth Croctus', C.JIGGY_22_CROCTUS, actor(C.ACTOR_1FA_CROCTUS, 5, 0, 0, 5), [actor(C.ACTOR_1FA_CROCTUS, 4, 0, 0, 4), actor(C.ACTOR_1FA_CROCTUS, 1, 0, 0, 1)]],
        ['a mud hut numbered 5', C.JIGGY_23_BGS_HUTS, actor(C.ACTOR_C_MUD_HUT, 5, HUT_Y.five, 0), [actor(C.ACTOR_C_MUD_HUT, 4, HUT_Y.four, 0), actor(C.ACTOR_C_MUD_HUT, 0, HUT_Y.zero, 0)]],
        /* chMudHut_update spawns the jiggy from any hut numbered 5 or more */
        ['a mud hut numbered past 5', C.JIGGY_23_BGS_HUTS, actor(C.ACTOR_C_MUD_HUT, 6, HUT_Y.pastFive, 0), [actor(C.ACTOR_C_MUD_HUT, 4, HUT_Y.four, 0)]],
    ])('pins the Bubblegloop Swamp jiggy of %s, and not one of the others', (_, id, giver, others) => {
        const g = find('jiggy', id);
        expect(getGivenNode(g, nodeOf(g), [...others, giver]).x).toBe(giver.x);
        expect(() => getGivenNode(g, nodeOf(g), others)).toThrow(/0 nodes/);
    });

    it("hands out Mumbo's Mountain's three through the real table, at their givers", () => {
        /* made-up instructions where the real table reads each giver's height */
        const heightAt = (id: number, word: number): [string, number] => {
            const dy = nodeOf(find('jiggy', id)).dy;
            if (!dy) throw new Error(`jiggy ${id} adds no height`);
            return [`${dy.overlay}:${dy.at}`, word];
        };
        const code = Object.fromEntries([heightAt(C.JIGGY_4_MM_JUJU, addiu(7)), heightAt(C.JIGGY_9_MM_CHIMPY, lui(F32_2)), heightAt(C.JIGGY_A_MM_CONGA, lui(F32_3))]);
        const pins = collectiblePins(MAP, { actors: [actor(C.ACTOR_11_JUJU_CTRL, 1, 2, 3), actor(C.ACTOR_F_CHIMPY, 4, 5, 6), actor(C.ACTOR_8_CONGA, 7, 8, 9)], flags: [], boundaries: [], sprites: [] }, GRID, { table: GIVEN, overlays: fakeOverlays({ code }) });
        expect(pins.map(p => [p.id, p.world])).toEqual([
            ['jiggy-mm-juju', [1, 9, 3]],
            ['jiggy-mm-chimpy', [4, 7, 6]],
            ['jiggy-mm-conga', [7, 11, 9]],
        ]);
    });
});

/* Against the player's own US 1.0 ROM, when given (BK_ROM): the heights read stay in the ROM. */
describe.runIf(process.env.BK_ROM)('a US 1.0 ROM', () => {
    it("makes up mud hut heights none of Bubblegloop Swamp's huts stands at", () => {
        const raw = new Uint8Array(fs.readFileSync(process.env.BK_ROM ?? ''));
        const rom = readRom({ name: 'bk', size: raw.length, read: (o: number, n: number) => raw.subarray(o, o + n) }).bytes;
        const huts = readSetup(assetReader(rom, US_ASSETS)(SETUP_ASSET_BASE + C.MAP_D_BGS_BUBBLEGLOOP_SWAMP)).actors.filter(a => a.actorId === C.ACTOR_C_MUD_HUT);
        expect(huts.length).toBeGreaterThan(0);
        const madeUp = [...Object.values(HUT_Y), ...HUT_NUMBERS.map(([y]) => y)];
        expect(madeUp.filter(y => huts.some(h => h.y === y))).toEqual([]);
    });
});

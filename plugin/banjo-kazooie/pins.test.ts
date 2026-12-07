import fs from 'node:fs';
import { evaluate, worldToMapPoint, type GameState, type MapLandmark } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C } from './addresses.js';
import { US_ASSETS } from './asset-table.js';
import { bkExtractor } from './assets.js';
import { HONEYCOMBS, honeycombFlag, JIGGIES, jiggyFlag, MUMBO_TOKEN_SET } from './collectibles.js';
import { NO_REWARDS } from './fake-overlays.js';
import { GIVEN, UNPINNED } from './given.js';
import type { BkLocation } from './map.js';
import { mapReader } from './map-reader.js';
import type { CubeGrid } from './map-models.js';
import { BK_LOCATIONS, getLevel, placeByMapId } from './maps.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { collectiblePins } from './pins.js';
import type { BkFlagNode, BkPlacedActor, BkSetup } from './setup.js';

const actor = (actorId: number, x: number, y: number, z: number): BkPlacedActor => ({ actorId, selector: 0, x, y, z, cell: [0, 0, 0] });
const flag = (n: number, x: number, z: number, radius: number): BkFlagNode => ({ flag: n, x, y: 0, z, radius, cell: [0, 0, 0] });
const setup = (parts: Partial<Pick<BkSetup, 'actors' | 'flags' | 'boundaries' | 'sprites'>>) => ({ actors: [], flags: [], boundaries: [], sprites: [], ...parts });
const GRID: CubeGrid = { min: [0, 0, 0], max: [0, 0, 0] };
/* the placed pins alone: the rewards the code hands out are tested with their own table below */
const pinsOf = (mapId: number, s: ReturnType<typeof setup>) => collectiblePins(mapId, s, GRID, NO_REWARDS);
const only = (pins: MapLandmark[]) => {
    const [pin, ...rest] = pins;
    if (!pin || rest.length > 0) throw new Error(`${pins.length} pins, not one`);
    return pin;
};
const state = (parts: Partial<GameState>): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'mm-mumbos-mountain',
    position: null,
    objectives: {},
    flags: {},
    ...parts,
});

describe('Banjo-Kazooie collectible pins', () => {
    it("pins a jiggy as the one its flag node names (flag + 1), collected by that jiggy's save flag", () => {
        const pin = only(pinsOf(C.MAP_C_MM_TICKERS_TOWER, setup({ actors: [actor(C.ACTOR_46_JIGGY, 10, 20, 30)], flags: [flag(C.JIGGY_02_MM_TICKERS_TOWER - 1, 0, 0, 50)] })));
        expect(pin).toEqual({
            id: 'jiggy-mm-tickers-tower',
            label: "Jiggy: Ticker's Tower",
            world: [10, 20, 30],
            kind: 'poi',
            category: PIN_CATEGORIES.jiggies,
            context: "Mumbo's Mountain's Ticker's Tower jiggy.",
            collectedBy: { flag: 'jiggy_mm-tickers-tower' },
        });
    });

    it("pins an empty honeycomb piece as its flag node names it (flag - 0x63), collected by the piece's save flag", () => {
        const pin = only(pinsOf(C.MAP_1_SM_SPIRAL_MOUNTAIN, setup({ actors: [actor(C.ACTOR_47_EMPTY_HONEYCOMB, 0, 0, 0)], flags: [flag(C.HONEYCOMB_13_SM_STUMP + 0x63, 0, 0, 50)] })));
        expect(pin).toMatchObject({ id: 'honeycomb-sm-stump', label: 'Empty honeycomb piece: Stump', category: PIN_CATEGORIES.honeycombs, collectedBy: { flag: 'honeycomb_sm-stump' } });
    });

    it.each([
        [2500, 'honeycomb-mm-hill'],
        [2501, 'honeycomb-mm-juju'],
    ])("tells Mumbo's Mountain's honeycomb pieces apart by height, whatever flag node they stand in: y %i is %s", (y, id) => {
        const pins = pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ actors: [actor(C.ACTOR_47_EMPTY_HONEYCOMB, 0, y, 0)], flags: [flag(C.HONEYCOMB_13_SM_STUMP + 0x63, 0, 0, 50)] }));
        expect(only(pins).id).toBe(id);
    });

    /* byte (id - 1) / 8, bit id & 7: token 8 is byte 0's bit 0 */
    it.each([
        [1, 0, 0x02],
        [8, 0, 0x01],
        [9, 1, 0x02],
        [C.MUMBOTOKEN_LAST, 14, 0x08],
    ])('pins Mumbo token %i (flag - 199) to its save bit, byte %i mask %i', (id, index, mask) => {
        const pin = only(pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ actors: [actor(C.ACTOR_2D_MUMBO_TOKEN, 0, 0, 0)], flags: [flag(id + 199, 0, 0, 50)] })));
        expect(pin).toMatchObject({ id: `token-${id}`, label: 'Mumbo token', category: PIN_CATEGORIES.mumboTokens, collectedBy: { bit: { set: MUMBO_TOKEN_SET, index, mask } } });
    });

    it('takes the flag node filed first when a collectible stands in two', () => {
        /* both in one cube: the game files them last to first */
        const pins = pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ actors: [actor(C.ACTOR_2D_MUMBO_TOKEN, 0, 0, 0)], flags: [flag(5 + 199, 10, 0, 50), flag(6 + 199, -10, 0, 50)] }));
        expect(only(pins).id).toBe('token-6');
    });

    it('numbers a collectible placed twice', () => {
        const pins = pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ actors: [actor(C.ACTOR_2D_MUMBO_TOKEN, 0, 0, 0), actor(C.ACTOR_2D_MUMBO_TOKEN, 5, 0, 0)], flags: [flag(9 + 199, 0, 0, 50)] }));
        expect(pins.map(p => p.id)).toEqual(['token-9', 'token-9-2']);
    });

    it.each([
        ['a jiggy in no flag node', C.ACTOR_46_JIGGY, [], /jiggy at \(0, 0, 0\) stands in no flag node/],
        ['a jiggy past the 100th', C.ACTOR_46_JIGGY, [flag(100, 0, 0, 50)], /jiggy 101 is not one of the game's/],
        ['a honeycomb piece past the 24th', C.ACTOR_47_EMPTY_HONEYCOMB, [flag(25 + 0x63, 0, 0, 50)], /honeycomb piece 25 is not one of the game's/],
        ['a Mumbo token of id 0', C.ACTOR_2D_MUMBO_TOKEN, [flag(199, 0, 0, 50)], /Mumbo token 0 is not one of the game's/],
        ['a Mumbo token past the last', C.ACTOR_2D_MUMBO_TOKEN, [flag(C.MUMBOTOKEN_LAST + 1 + 199, 0, 0, 50)], /Mumbo token 116 is not one of the game's/],
    ])('refuses %s', (_, actorId, flags: BkFlagNode[], error) => {
        expect(() => pinsOf(C.MAP_1_SM_SPIRAL_MOUNTAIN, setup({ actors: [actor(actorId, 0, 0, 0)], flags }))).toThrow(error);
    });

    describe('a Jinjo', () => {
        const pin = only(pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ actors: [actor(C.ACTOR_60_JINJO_BLUE, 1, 2, 3)] })));
        const collected = pin.collectedBy;
        if (!collected) throw new Error('no collectedBy');

        it('is pinned by its colour', () => {
            expect(pin).toMatchObject({ id: 'jinjo-blue', label: 'Blue Jinjo', world: [1, 2, 3], category: PIN_CATEGORIES.jinjos });
        });

        it.each([
            ['freed, in its world', 'mm-mumbos-mountain', { jinjo_blue: 1 }, 'met'],
            ["freed, in another of its world's places", 'mm-tickers-tower', { jinjo_blue: 1 }, 'met'],
            ['not freed, in its world', 'mm-mumbos-mountain', { jinjo_blue: 0, jinjo_green: 1 }, 'unmet'],
            ["another world's blue Jinjo freed", 'ttc-treasure-trove-cove', { jinjo_blue: 1 }, 'unmet'],
            ['in its world, with the Jinjos unread', 'mm-mumbos-mountain', {}, 'unknown'],
            ['in the lair, with a blue Jinjo counted', 'gl-mm-lobby', { jinjo_blue: 1 }, 'unmet'],
        ])('reads %s as %s', (_, locationId, counters, expected) => {
            expect(evaluate(collected, state({ locationId, counters }))).toBe(expected);
        });

        /* source.ts streams no Jinjo counters off the places, and names no place there */
        it.each([
            ['on the menus', 'menus', 'menu'],
            ['in a cutscene', 'cutscene', 'cutscene'],
            ['loading a map', 'menus', 'loading'],
        ] as const)('reads %s as unknown, not missing', (_, locationId, phase) => {
            expect(evaluate(collected, state({ locationId, phase }))).toBe('unknown');
        });
    });

    it('pins the note sprites, with no collected state, and no other sprite', () => {
        const note = C.ASSET_6D6_SPRITE_MUSIC_NOTE - C.SPRITE_ASSET_OFFSET;
        const pins = pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ sprites: [{ spriteId: note, position: [1, 2, 3], cell: [0, 0, 0] }, { spriteId: note + 1, position: [4, 5, 6], cell: [0, 0, 0] }, { spriteId: note, position: [7, 8, 9], cell: [0, 0, 0] }] }));
        expect(pins.map(p => [p.id, p.world, p.category, p.collectedBy])).toEqual([
            ['note', [1, 2, 3], PIN_CATEGORIES.notes, undefined],
            ['note-2', [7, 8, 9], PIN_CATEGORIES.notes, undefined],
        ]);
    });

    it('refuses a collectible in a cell outside the cube grid, and passes over any other actor there', () => {
        const outside = { ...actor(C.ACTOR_46_JIGGY, 0, 0, 0), cell: [1, 0, 0] as const };
        expect(() => pinsOf(C.MAP_C_MM_TICKERS_TOWER, setup({ actors: [outside], flags: [flag(1, 0, 0, 50)] }))).toThrow(/Jiggy: .* in cell 1,0,0 is outside the cube grid/);
        const note = C.ASSET_6D6_SPRITE_MUSIC_NOTE - C.SPRITE_ASSET_OFFSET;
        expect(() => pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ sprites: [{ spriteId: note, position: [0, 0, 0], cell: [0, -1, 0] }] }))).toThrow(/a note in cell 0,-1,0/);
        expect(pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ actors: [{ ...actor(C.ACTOR_6_GRUBLIN, 0, 0, 0), cell: [0, 0, 1] }] }))).toEqual([]);
    });

    it('passes over every other actor', () => {
        expect(pinsOf(C.MAP_2_MM_MUMBOS_MOUNTAIN, setup({ actors: [actor(C.ACTOR_6_GRUBLIN, 0, 0, 0)], flags: [flag(1, 0, 0, 50)] }))).toEqual([]);
    });
});

/*
 * Against the player's own US 1.0 ROM, when given (BK_ROM): every collectible every place's setup
 * file holds, and the id the game gives each. The counts and ids are the US 1.0 ROM's
 * (2026-12-07); the positions stay in the ROM.
 */
const ROM_PATH = process.env.BK_ROM;

/* the jiggies the setup files place; the other 54 are handed out by an event (a boss, a race, a puzzle) */
// prettier-ignore
const PLACED_JIGGIES = [2, 3, 6, 7, 12, 13, 14, 15, 16, 18, 19, 24, 25, 26, 29, 30, 43, 47, 51, 55, 56, 58, 63, 65, 66, 67, 72, 75, 76, 78, 79, 80, 82, 85, 86, 87, 88, 89, 90, 92, 93, 94, 95, 97, 98, 100];
/* the jiggies handed out and pinned (given.ts), by world: the lair's are its witch switches' */
// prettier-ignore
const GIVEN_JIGGIES_BY_WORLD = { "Mumbo's Mountain": 3, 'Treasure Trove Cove': 1, "Clanker's Cavern": 4, 'Bubblegloop Swamp': 8, 'Freezeezy Peak': 6, "Gruntilda's Lair": 5, "Gobi's Valley": 5, 'Click Clock Wood': 2, 'Rusty Bucket Bay': 2, 'Mad Monster Mansion': 1 };
/* the honeycomb pieces an event hands out: Gobi's Valley's cactus and Gobi's third, the boathouse's, and Spiral Mountain's Colliwobble and quarries pieces */
const UNPLACED_HONEYCOMBS: readonly number[] = [C.HONEYCOMB_B_GV_CACTUS, C.HONEYCOMB_C_GV_GOBI_3, C.HONEYCOMB_F_RBB_BOAT_HOUSE, C.HONEYCOMB_17_SM_COLLIWOBBLE, C.HONEYCOMB_18_SM_QUARRIES];

/* the census's placed ones (checked against the ROM below), the handed-out ones and the unpinned ones: every jiggy and piece, each once */
it.each([
    ['jiggy', PLACED_JIGGIES, JIGGIES],
    ['honeycomb', HONEYCOMBS.map(h => h.id).filter(id => !UNPLACED_HONEYCOMBS.includes(id)), HONEYCOMBS],
] as const)('accounts for every %s once: placed, handed out and pinned, or unpinned with why', (kind, placed, all) => {
    const given = GIVEN.filter(g => g.kind === kind).map(g => g.id);
    const unpinned = UNPINNED.filter(u => u.kind === kind).map(u => u.id);
    const covered = [...placed, ...given, ...unpinned].sort((a, b) => a - b);
    expect(covered).toEqual(all.map(c => c.id).sort((a, b) => a - b));
});

describe.runIf(ROM_PATH)('a US 1.0 ROM', () => {
    const pins = new Map<string, MapLandmark[]>();
    const located = new Map<string, NonNullable<BkLocation['map']>>();
    beforeAll(() => {
        const rom = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const file = { name: 'bk', size: rom.length, read: (o: number, n: number) => rom.subarray(o, o + n) };
        const read = mapReader(readRom(file).bytes, US_ASSETS);
        const extractor = bkExtractor();
        for (const place of BK_LOCATIONS) {
            pins.set(place.slug, read(place.mapId).collectibles);
            const location = extractor.buildAsset(place.slug, [file]).find(o => o.kind === 'location');
            if (location?.kind === 'location' && location.location.map) located.set(place.slug, location.location.map);
        }
    }, 120_000);

    const inCategory = (category: string) => [...pins].flatMap(([slug, ps]) => ps.filter(p => p.category === category).map(p => ({ slug, pin: p })));

    const flagOf = (p: MapLandmark) => (p.collectedBy && 'flag' in p.collectedBy ? p.collectedBy.flag : undefined);
    const jiggyPins = () => inCategory(PIN_CATEGORIES.jiggies).map(j => ({ ...j, id: JIGGIES.find(x => jiggyFlag(x.slug) === flagOf(j.pin))?.id ?? 0 }));
    const honeycombPins = () => inCategory(PIN_CATEGORIES.honeycombs).map(h => ({ ...h, id: HONEYCOMBS.find(x => honeycombFlag(x.slug) === flagOf(h.pin))?.id ?? 0 }));
    const givenIds = (kind: 'jiggy' | 'honeycomb') => GIVEN.filter(g => g.kind === kind).map(g => g.id);

    it('pins 54 placed jiggies, the 46 the setup files place, the same one in each season of Click Clock Wood', () => {
        const jiggies = jiggyPins().filter(j => !givenIds('jiggy').includes(j.id));
        expect(jiggies).toHaveLength(54);
        expect([...new Set(jiggies.map(j => j.id))].sort((a, b) => a - b)).toEqual(PLACED_JIGGIES);
        const twice = jiggies.filter(j => jiggies.filter(k => k.id === j.id).length > 1);
        expect(new Set(twice.map(j => j.slug.split('-')[0]))).toEqual(new Set(['ccw']));
    });

    it('pins 19 placed empty honeycomb pieces, each once', () => {
        const pieces = honeycombPins().filter(h => !givenIds('honeycomb').includes(h.id));
        expect(pieces).toHaveLength(19);
        expect(new Set(pieces.map(p => p.pin.id)).size).toBe(19);
        expect(HONEYCOMBS.filter(h => !pieces.some(p => p.pin.id === `honeycomb-${h.slug}`)).map(h => h.id)).toEqual(UNPLACED_HONEYCOMBS);
    });

    /*
     * The rewards handed out (given.ts): each pinned once, in the map its giver's code runs in. Its
     * position comes from the ROM (a node, or the overlay's data), so a giver whose marker the
     * census can't find once, or a record naming another jiggy, throws while the map is read.
     */
    it("pins each reward once, in its giver's map", () => {
        for (const [kind, pinsOfKind] of [
            ['jiggy', jiggyPins()],
            ['honeycomb', honeycombPins()],
        ] as const) {
            for (const g of GIVEN.filter(x => x.kind === kind)) {
                const pinned = pinsOfKind.filter(p => p.id === g.id);
                expect([kind, g.id, pinned.map(p => p.slug)]).toEqual([kind, g.id, [placeByMapId(g.mapId)?.slug]]);
            }
        }
    });

    it('pins 37 handed-out jiggies and 3 pieces, by world', () => {
        const byWorld = (ids: readonly number[], pins: ReadonlyArray<{ id: number; slug: string }>) => {
            const counts: Record<string, number> = {};
            for (const p of pins.filter(x => ids.includes(x.id))) {
                const place = BK_LOCATIONS.find(l => l.slug === p.slug);
                if (!place) throw new Error(`${p.slug}: no place`);
                const world = getLevel(place.level).name;
                counts[world] = (counts[world] ?? 0) + 1;
            }
            return counts;
        };
        expect(byWorld(givenIds('jiggy'), jiggyPins())).toEqual(GIVEN_JIGGIES_BY_WORLD);
        expect(byWorld(givenIds('honeycomb'), honeycombPins())).toEqual({ "Gobi's Valley": 2, 'Rusty Bucket Bay': 1 });
    });

    /*
     * 116 tokens on 115 bits: the cellar's barrel and Loggo share token 61, as the decomp's name for
     * it says; and in Click Clock Wood's spring the token in front of the Eyrie stands inside the
     * thorn field's flag node too, which is filed first, so it is token 94 like the thorn field's
     * and no token is 93.
     */
    it('pins 116 Mumbo tokens on 114 of the save bits', () => {
        const tokens = inCategory(PIN_CATEGORIES.mumboTokens);
        expect(tokens).toHaveLength(116);
        const ids = tokens.map(t => Number(t.pin.id.split('-')[1]));
        const slugsOf = (id: number) => tokens.filter((_, i) => ids[i] === id).map(t => t.slug);
        const all = Array.from({ length: C.MUMBOTOKEN_LAST }, (_, i) => i + 1);
        expect(all.filter(id => !ids.includes(id))).toEqual([C.MUMBOTOKEN_5D_CCW_SPRING_FRONT_OF_EYRIE]);
        expect(slugsOf(C.MUMBOTOKEN_3D_MMM_INSIDE_LOGGO_AND_INSIDE_BARREL_IN_CELLAR).sort()).toEqual(['mmm-cellar', 'mmm-inside-loggo']);
        expect(slugsOf(C.MUMBOTOKEN_5E_CCW_SPRING_THORN_FIELD_FRONT_OF_MUMBOS_SKULL)).toEqual(['ccw-spring', 'ccw-spring']);
        expect(all.filter(id => ids.filter(x => x === id).length > 1)).toEqual([C.MUMBOTOKEN_3D_MMM_INSIDE_LOGGO_AND_INSIDE_BARREL_IN_CELLAR, C.MUMBOTOKEN_5E_CCW_SPRING_THORN_FIELD_FRONT_OF_MUMBOS_SKULL]);
    });

    it("pins 44 Jinjos and 890 notes, the rest of the worlds' 900 coming out of huts", () => {
        expect(inCategory(PIN_CATEGORIES.jinjos)).toHaveLength(44);
        expect(inCategory(PIN_CATEGORIES.notes)).toHaveLength(890);
    });

    it('puts every collectible pin on its drawing, with ids unique in each place', () => {
        for (const [slug, ps] of pins) {
            const map = located.get(slug);
            const layer = map?.layers[0];
            if (!map || !layer) throw new Error(`${slug}: no map`);
            expect([slug, new Set(layer.landmarks.map(l => l.id)).size]).toEqual([slug, layer.landmarks.length]);
            for (const p of ps) {
                expect(layer.landmarks).toContainEqual(p);
                const at = worldToMapPoint(layer, { x: p.world[0], y: p.world[1], z: p.world[2], headingDeg: 0 });
                expect([slug, p.id, at.u > 0 && at.u < map.viewBox[0] && at.v > 0 && at.v < map.viewBox[1]]).toEqual([slug, p.id, true]);
            }
        }
    });
});

import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { collectiblePins, collectibleWorld, kongOfValue, type MapPlacements } from './collectibles.js';
import type { GlobalTables } from './global-data.js';
import type { Placement } from './objects.js';
import type { ActorRecord, SpawnNodeRef } from './setup.js';

/* hand-made tables: a few maps of a few worlds, the rows that name their collectibles' flags */
const JAPES = 0x07;
const AZTEC = 0x26;
const HELM = 0x11;
const LOBBY = 0xa9;
const BONUS_MAP = 0x65;
const BARREL_ONLY_MAP = 0xba;
const OTHER_BARREL_ONLY_MAP = 0xbc;
const ARENA = 0x99;
const SHOP = 0x05;
const KASPLAT_TINY_ENTRY = 1;
const OTHER_ENTRY = 2;

const mapWorld = Array.from({ length: 221 }, () => 0);
mapWorld[AZTEC] = 1;
mapWorld[HELM] = 8;
mapWorld[BONUS_MAP] = 9;
mapWorld[BARREL_ONLY_MAP] = 9;
mapWorld[ARENA] = 10;
mapWorld[SHOP] = 13;

const TABLES: GlobalTables = {
    mapObjectFlags: [
        { map: JAPES, id: 3, flag: 0x41, value: C.MAP_OBJ_DIDDY_ONLY },
        { map: AZTEC, id: 4, flag: 0x70, value: C.MAP_OBJ_DONKEY_ONLY },
        { map: HELM, id: 5, flag: 0x248, value: C.MAP_OBJ_CHUNKY_ONLY },
    ],
    spawnFlags: [
        { map: JAPES, id: 12, flag: 0x24d, value: 0 },
        { map: JAPES, id: 13, flag: 0x30, value: 0 },
    ],
    rewardDrops: [{ flag: 0x60, value: C.MAP_OBJ_LANKY_ONLY }],
    mapWorld,
    lobbies: [LOBBY, 0xad, 0xaf, 0xae, 0xb2, 0xc2, 0xc1, 0xaa, 0xaa],
    bossMaps: [],
    hooks: [],
    spawnEntryType: entry => (entry === KASPLAT_TINY_ENTRY ? C.ACTOR_KONG_ITEM_ENEMY_TINY : 0),
};

const model = (modelType: number, mapObjectId = 0, x = 0): Placement => ({ modelType, mapObjectId, position: [x, 1, 2], rotation: [0, 0, 0], scale: 1 });
const actor = (actorType: number, flagIndex = 0, x = 0): ActorRecord => ({ actorType, id: 0, position: [x, 3, 4], customData: [0, 0, flagIndex, 0, 0, 0, 0, 0] });
const node = (entryIndex: number, id: number): SpawnNodeRef => ({ entryIndex, id, position: [5, 6, 7] });
const mapOf = (map: number, parts: Partial<MapPlacements> = {}): MapPlacements => ({ map, placements: [], actors: [], spawnNodes: [], scripts: [], pathRewards: new Map(), ...parts });

/* out of order: the bits count by map id */
const MAPS: MapPlacements[] = [
    mapOf(AZTEC, {
        placements: [model(C.COLLECTABLE_BANANA_DK), model(C.COLLECTABLE_BANANA_DK), model(C.COLLECTABLE_GOLDEN_BANANA_ALT, 4)],
        actors: [actor(C.ACTOR_DONKEY_BANANA_BALLOON)],
    }),
    mapOf(JAPES, {
        placements: [
            model(C.COLLECTABLE_GOLDEN_BANANA, 3),
            /* no gMapObjectFlags row: a script gives it its flag */
            model(C.COLLECTABLE_GOLDEN_BANANA, 99),
            model(C.COLLECTABLE_BANANA_DIDDY),
            model(C.COLLECTABLE_COIN_CHUNKY),
            model(C.COLLECTABLE_BANANA_BUNCH_LANKY),
        ],
        actors: [actor(C.ACTOR_TINY_BANANA_BALLOON), actor(C.ACTOR_BONUS_BARREL, 1), actor(C.ACTOR_BONUS_BARREL, 0), actor(C.ACTOR_MOUND)],
        spawnNodes: [node(KASPLAT_TINY_ENTRY, 1), node(OTHER_ENTRY, 12), node(OTHER_ENTRY, 13)],
    }),
    mapOf(LOBBY, { placements: [model(C.COLLECTABLE_BANANA_DK)], spawnNodes: [node(KASPLAT_TINY_ENTRY, 2)] }),
    mapOf(BARREL_ONLY_MAP, { actors: [actor(C.ACTOR_BONUS_BARREL, 1)] }),
    mapOf(OTHER_BARREL_ONLY_MAP, { actors: [actor(C.ACTOR_BONUS_BARREL, 1)] }),
    mapOf(ARENA, { spawnNodes: [node(KASPLAT_TINY_ENTRY, 1)] }),
    mapOf(BONUS_MAP, { spawnNodes: [node(KASPLAT_TINY_ENTRY, 1)] }),
    mapOf(HELM, { placements: [model(C.COLLECTABLE_BANANA_MEDAL, 5)] }),
];

const file = (index: number, mask: number) => ({ bit: { set: 'file', index, mask } });

describe('the collectibles (collectibles.ts)', () => {
    const pins = collectiblePins(TABLES, MAPS);
    const ids = (map: number) => (pins.get(map) ?? []).map(p => p.id);
    const find = (map: number, id: string) => (pins.get(map) ?? []).find(p => p.id === id);

    it("pins a placed golden banana and medal by their gMapObjectFlags row, with that kong, and skips one with none", () => {
        expect(find(JAPES, 'gb-41')).toEqual({
            id: 'gb-41',
            label: 'Golden banana (Diddy Kong)',
            category: 'golden-bananas',
            context: "Diddy Kong's golden banana: only Diddy Kong can take it.",
            world: [0, 1, 2],
            kind: 'poi',
            /* flag 0x41: bit 1 of byte 8 */
            collectedBy: file(8, 0x02),
        });
        expect(ids(JAPES).filter(id => id.startsWith('gb-'))).toEqual(['gb-41', 'gb-60']);
        /* the other golden banana model takes its row the same way */
        expect(find(AZTEC, 'gb-70')).toMatchObject({ label: 'Golden banana (Donkey Kong)', category: 'golden-bananas', collectedBy: file(0x0e, 0x01) });
        expect(find(HELM, 'medal-248')).toMatchObject({ label: 'Banana medal (Chunky Kong)', category: 'medals', collectedBy: file(0x49, 0x01) });
    });

    it('numbers the coloured bananas, bunches and coins across worlds, then maps, then setup order, the lobbies counting as DK Isles', () => {
        /* world 0 (Japes) holds three, from 0x320; world 1 (Aztec) the next two; DK Isles' lobby after every level */
        expect(ids(JAPES).filter(id => /^(banana|bunch|coin)-/.test(id))).toEqual(['banana-320', 'coin-321', 'bunch-322']);
        expect(ids(AZTEC).filter(id => id.startsWith('banana-'))).toEqual(['banana-323', 'banana-324']);
        expect(ids(LOBBY).filter(id => id.startsWith('banana-'))).toEqual(['banana-325']);
        /* read as bits of big-endian words: bit 0x320 is the low bit of word 25's last byte */
        expect(find(JAPES, 'banana-320')?.collectedBy).toEqual(file(103, 0x01));
        expect(find(JAPES, 'coin-321')).toMatchObject({ label: 'Coin (Chunky Kong)', category: 'coins', collectedBy: file(103, 0x02) });
        expect(find(JAPES, 'bunch-322')).toMatchObject({ label: 'Banana bunch (Lanky Kong)', category: 'bananas' });
        expect(find(AZTEC, 'banana-324')?.collectedBy).toEqual(file(103, 0x10));
    });

    it("pins a bonus barrel's golden banana by its reward row, but not on the maps whose barrel gives none", () => {
        expect(find(JAPES, 'gb-60')).toMatchObject({ label: 'Bonus barrel: golden banana (Lanky Kong)', world: [0, 3, 4], collectedBy: file(0x0c, 0x01) });
        expect(ids(BARREL_ONLY_MAP)).toEqual([]);
        expect(ids(OTHER_BARREL_ONLY_MAP)).toEqual([]);
    });

    it('numbers the balloons and dirt piles from 0x26B across the maps, in list order', () => {
        expect(ids(JAPES).filter(id => /^(balloon|rainbow)-/.test(id))).toEqual(['balloon-26b', 'rainbow-26c']);
        expect(ids(AZTEC).filter(id => id.startsWith('balloon-'))).toEqual(['balloon-26d']);
        expect(find(JAPES, 'balloon-26b')).toMatchObject({ label: 'Banana balloon (Tiny Kong)', collectedBy: file(0x4d, 0x08) });
    });

    it("pins a Kasplat's blueprint by world and kong, a lobby's as DK Isles', none in a bonus stage or arena, and the fairies by their spawn flag", () => {
        /* 0x1D5 + world 0 × 5 + Tiny (3) */
        expect(find(JAPES, 'bp-1d8')).toMatchObject({ label: "Kasplat: Tiny Kong's blueprint", category: 'blueprints', world: [5, 6, 7], collectedBy: file(0x3b, 0x01) });
        expect(ids(BONUS_MAP)).toEqual([]);
        expect(ids(ARENA)).toEqual([]);
        /* a lobby's Kasplat carries DK Isles' blueprint, row 7: 0x1D5 + 7 × 5 + Tiny (3) */
        expect(ids(LOBBY).filter(id => id.startsWith('bp-'))).toEqual(['bp-1fb']);
        /* node 13's flag isn't a fairy's */
        expect(ids(JAPES).filter(id => id.startsWith('fairy-'))).toEqual(['fairy-24d']);
        expect(find(JAPES, 'fairy-24d')).toMatchObject({ category: 'fairies', collectedBy: file(0x49, 0x20) });
    });

    it('refuses what the game could not count: a counted model in a bonus stage, a Kasplat past the grid, an unknown kong or reward', () => {
        expect(() => collectiblePins(TABLES, [mapOf(BONUS_MAP, { placements: [model(C.COLLECTABLE_BANANA_DK)] })])).toThrow(/counted models in world 9/);
        expect(() => collectiblePins(TABLES, [mapOf(SHOP, { placements: [model(C.COLLECTABLE_COIN_DK)] })])).toThrow(/counted models in world 13/);
        expect(() => collectiblePins(TABLES, [mapOf(HELM, { placements: [model(C.COLLECTABLE_BANANA_DK)] })])).toThrow(/counted models in world 8/);
        expect(() => collectiblePins(TABLES, [mapOf(HELM, { spawnNodes: [node(KASPLAT_TINY_ENTRY, 1)] })])).toThrow(/Kasplat is in world 8/);
        expect(() => collectiblePins({ ...TABLES, rewardDrops: [] }, [mapOf(JAPES, { actors: [actor(C.ACTOR_BONUS_BARREL, 1)] })])).toThrow(/past gRewardDropFlags/);
        expect(() => kongOfValue(7, 'test')).toThrow(/kong value 7/);
        expect(() => kongOfValue(1, 'test')).toThrow(/kong value 1/);
        expect(kongOfValue(C.MAP_OBJ_DONKEY_ONLY, 'test')).toBe(0);
        expect(() => collectibleWorld(TABLES, 221)).toThrow(/map 221 has no world/);
    });
});

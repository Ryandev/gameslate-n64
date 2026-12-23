import fs from 'node:fs';
import { evaluate, type GameState, type MapLandmark } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { readRom } from '../rom.js';
import { CONSTANTS as C, OFFSETS as O, SIZES } from './addresses.js';
import { MAPPED_PLACES } from './assets.js';
import { EMPTY_LEVEL, NO_THINGS, objectMapBytes, placeOf } from './fixtures/bytes.js';
import { groundDrops } from './fixtures/ground.js';
import { levelReader, type DkrLevel } from './level.js';
import { readLevelThings, type LevelThings } from './level-things.js';
import { readMapEntries, readTajBalloons, type DkrObjectHeader } from './object-map.js';
import { dkrPack } from './pack.js';
import { PIN_CATEGORIES } from './pin-categories.js';
import { pinsOf } from './pins.js';
import { DKR_ARENAS, DKR_RACES, DOOR_WORLDS, placeByMapId, WORLD_IDS } from './tracks.js';

/* ---------- what the object maps hold (level-things.ts) ---------- */

/* object ids of our own, but for the one the reader names */
const BEHAVIOURS: Readonly<Record<number, number>> = {
    1: C.BHV_EXIT,
    2: C.BHV_DOOR,
    [C.ASSET_OBJECT_ID_LEVELDOOR]: C.BHV_DOOR,
    4: C.BHV_WORLD_KEY,
    5: C.BHV_SILVER_COIN,
    6: C.BHV_SILVER_COIN_2,
    7: C.BHV_BANANA,
    8: C.BHV_TELEPORT,
    9: C.BHV_TROPHY_CABINET,
    10: C.BHV_PARK_WARDEN,
    11: C.BHV_GOLDEN_BALLOON,
};
const headerOf = (id: number): DkrObjectHeader => ({ behaviour: BEHAVIOURS[id] ?? -1, scale: 1, modelType: 0, modelIds: [] });

/** An entry's bytes past its position, with these fields set. */
function extra(struct: 'Exit' | 'Door' | 'WorldKey' | 'Teleport' | 'GoldenBalloon', fields: Record<string, number>): number[] {
    const name = `struct LevelObjectEntry_${struct}` as const;
    const bytes: number[] = Array.from({ length: SIZES[name] - 8 }, () => 0);
    const offsets: Record<string, number> = O;
    for (const [field, value] of Object.entries(fields)) bytes[(offsets[`${name}.${field}`] ?? NaN) - 8] = value & 0xff;
    return bytes;
}
type Entry = Parameters<typeof objectMapBytes>[0][number];
const thingsIn = (entries: Entry[]) => readLevelThings(readMapEntries(objectMapBytes(entries)), headerOf);

const exitTo = (destinationMapId: number, xyz: [number, number, number], bossFlag = -1): Entry => ({ id: 1, xyz, extra: extra('Exit', { destinationMapId, bossFlag }) });

describe("what a level's object maps hold (level-things.ts)", () => {
    it('reads keys, coins of both adventures, bananas, the teleport, the cabinet and Taj by behaviour', () => {
        const things = thingsIn([
            { id: 4, xyz: [1, 2, 3], extra: extra('WorldKey', { keyID: 0x23 }) },
            { id: 5, xyz: [4, 5, 6] },
            { id: 6, xyz: [7, 8, 9] },
            { id: 7, xyz: [10, 11, 12] },
            { id: 8, xyz: [13, 14, 15], extra: extra('Teleport', { levelID: 21 }) },
            { id: 9, xyz: [16, 17, 18] },
            { id: 10, xyz: [19, 20, 21] },
            { id: 99, xyz: [0, 0, 0] },
        ]);
        expect(things).toEqual({
            /* the low four bits, as obj_init_worldkey keeps */
            keys: [{ x: 1, y: 2, z: 3, keyId: 3 }],
            silverCoins: [{ x: 4, y: 5, z: 6 }],
            silverCoinsTwo: [{ x: 7, y: 8, z: 9 }],
            bananas: [{ x: 10, y: 11, z: 12 }],
            exits: [],
            teleports: [{ x: 13, y: 14, z: 15, destination: 21 }],
            trophyCabinets: [{ x: 16, y: 17, z: 18 }],
            taj: [{ x: 19, y: 20, z: 21 }],
        } satisfies LevelThings);
    });

    it("gives an exit the nearest door's counts, never a door to another track nor one out of reach", () => {
        const door = (id: number, x: number, fields: Record<string, number>): Entry => ({ id, xyz: [x, 0, 0], extra: extra('Door', fields) });
        const { exits } = thingsIn([
            exitTo(5, [0, 0, 0]),
            /* nearer, but level 6's */
            door(C.ASSET_OBJECT_ID_LEVELDOOR, 50, { levelID: 6, balloonCount: 9 }),
            door(C.ASSET_OBJECT_ID_LEVELDOOR, 200, { levelID: 5, balloonCount: 2, localBalloons: 1, balloonCountOverride: 6 }),
            door(2, 400, { balloonCount: 7 }),
            exitTo(8, [5000, 0, 0]),
            exitTo(9, [1100, 0, 0]),
        ]);
        expect(exits).toEqual([
            { x: 0, y: 0, z: 0, destination: 5, door: { x: 200, y: 0, z: 0, levelId: 5, balloons: 2, ofThisWorld: true, balloonsLater: 6 } },
            { x: 5000, y: 0, z: 0, destination: 8 },
            /* a door that is no track's: its level byte means nothing, so it isn't read */
            { x: 1100, y: 0, z: 0, destination: 9, door: { x: 400, y: 0, z: 0, balloons: 7, ofThisWorld: false, balloonsLater: 0 } },
        ]);
    });

    it("tells a boss's two exits apart, leaves out one that names no level, and refuses what it can't read", () => {
        const { exits } = thingsIn([exitTo(3, [0, 0, 0], 0), exitTo(3, [0, 0, 0], 1), exitTo(-1, [0, 0, 0])]);
        expect(exits.map(e => [e.destination, e.boss])).toEqual([
            [3, 'first'],
            [3, 'rematch'],
        ]);
        expect(() => thingsIn([exitTo(3, [0, 0, 0], 4)])).toThrow(/has boss flag 4/);
        expect(() => thingsIn([{ id: 1, xyz: [0, 0, 0] }])).toThrow(/Exit at \d+ is 8 bytes long/);
    });

    it("keeps Taj's balloons, with their challenge, apart from the ones lying about", () => {
        const balloon = (balloonID: number, challengeID: number): Entry => ({ id: 11, xyz: [balloonID, 0, 0], extra: extra('GoldenBalloon', { balloonID, challengeID }) });
        expect(readTajBalloons(readMapEntries(objectMapBytes([balloon(4, 2), balloon(1, 0), balloon(3, 1)])), headerOf)).toEqual([
            { id: 3, challenge: 1, x: 3, y: 0, z: 0 },
            { id: 4, challenge: 2, x: 4, y: 0, z: 0 },
        ]);
    });
});

/* ---------- the pins (pins.ts) ---------- */

const levelWith = (things: Partial<LevelThings>, more: Partial<DkrLevel> = {}): DkrLevel => ({ ...EMPTY_LEVEL, ...more, things: { ...NO_THINGS, ...things } });
const SPOT = { x: 1, y: 2, z: 3 };
const save = (flags: Record<string, boolean>, counters: Record<string, number> = {}): GameState => ({
    phase: 'in_stage',
    locationId: 'central-area',
    position: null,
    provenance: { source: 'ram', asOf: 0 },
    inventory: [],
    objectives: {},
    flags,
    counters,
});
/** How a pin reads on a save: gone, picked up, still there, or not tracked. */
function reads(pin: MapLandmark | undefined, state: GameState): string {
    if (!pin) return 'no pin';
    if (pin.hiddenWhen && evaluate(pin.hiddenWhen, state) === 'met') return 'hidden';
    return pin.collectedBy ? evaluate(pin.collectedBy, state) : 'no tick';
}
const pinOf = (pins: readonly MapLandmark[], id: string) => pins.find(p => p.id === id);

describe("a place's pins (pins.ts)", () => {
    it("DKRREF-07: pins a world's key until its own bit is set, and none in Tracks mode", () => {
        const pins = pinsOf(levelWith({ keys: [{ ...SPOT, keyId: WORLD_IDS.sherbet }] }), placeOf('crescent-island'));
        expect(pins.map(p => [p.id, p.label, p.world, p.category])).toEqual([['key-sherbet', 'World key', [1, 2, 3], PIN_CATEGORIES.keys]]);
        const key = pins[0];
        expect(reads(key, save({ tracksMode: false, key_sherbet: false, key_dino: true }))).toBe('unmet');
        expect(reads(key, save({ tracksMode: false, key_sherbet: true }))).toBe('met');
        expect(reads(key, save({ tracksMode: true }))).toBe('hidden');
        expect(reads(key, save({ tracksMode: false }))).toBe('unknown');
        expect(() => pinsOf(levelWith({ keys: [{ ...SPOT, keyId: 9 }] }), placeOf('crescent-island'))).toThrow(/no world with key 9/);
    });

    it('DKRREF-08: shows the silver coins of the adventure being played, all ticked by the won challenge', () => {
        const pins = pinsOf(levelWith({ silverCoins: [SPOT], silverCoinsTwo: [SPOT] }), placeOf('ancient-lake'));
        const on = (state: GameState) => ['silver-1', 'silver-two-1'].map(id => reads(pinOf(pins, id), state));
        expect(on(save({ tracksMode: false, adventureTwo: false, 'silver_ancient-lake': false }))).toEqual(['unmet', 'hidden']);
        expect(on(save({ tracksMode: false, adventureTwo: true, 'silver_ancient-lake': true }))).toEqual(['hidden', 'met']);
        expect(on(save({ tracksMode: true }))).toEqual(['hidden', 'hidden']);
    });

    it("DKRREF-09: names a track's door by the track, says what opens it, and ticks it on the win and the coins", () => {
        const door = { ...SPOT, balloons: 1, ofThisWorld: false, balloonsLater: 6 };
        const [pin] = pinsOf(levelWith({ exits: [{ ...SPOT, destination: placeOf('ancient-lake').mapId, door }] }), placeOf('dino-domain'));
        expect([pin?.id, pin?.label, pin?.kind, pin?.category]).toEqual(['to-ancient-lake', 'Ancient Lake', 'exit', PIN_CATEGORIES.races]);
        expect(pin?.context).toBe(
            'The door opens at 1 golden balloon. Win the race for a golden balloon, then win it again with all eight silver coins for another. The silver coin race opens at 6 golden balloons.',
        );
        expect(reads(pin, save({ 'win_ancient-lake': true, 'silver_ancient-lake': false }))).toBe('unmet');
        expect(reads(pin, save({ 'win_ancient-lake': true, 'silver_ancient-lake': true }))).toBe('met');
    });

    it("DKRREF-10: marks T.T.'s arena and the boss by the amulet piece each gives, the boss once and unnamed", () => {
        const arena = DKR_ARENAS.find(a => a.world === 'dino');
        const pins = pinsOf(
            levelWith({
                exits: [
                    { ...SPOT, destination: arena?.mapId ?? -1 },
                    { ...SPOT, destination: placeOf('tricky-1').mapId, boss: 'first', door: { ...SPOT, balloons: 4, ofThisWorld: true, balloonsLater: 8 } },
                    { ...SPOT, destination: placeOf('tricky-2').mapId, boss: 'rematch' },
                ],
            }),
            placeOf('dino-domain'),
        );
        expect(pins.map(p => p.label)).toEqual(["T.T.'s challenge", 'Boss race']);
        expect(pins[1]?.context).toBe("The door opens at 4 of this world's golden balloons. Race the boss again at 8 of this world's golden balloons for a piece of the Wizpig amulet.");
        expect(reads(pins[1], save({ boss_dino: true, rematch_dino: false }))).toBe('unmet');
        expect(reads(pins[1], save({ boss_dino: true, rematch_dino: true }))).toBe('met');
    });

    it('DKRREF-11: pins the ways between places, and Future Fun Land only once the lighthouse has flown', () => {
        const centre = pinsOf(
            levelWith({ exits: [{ ...SPOT, destination: placeOf('dino-domain').mapId }], teleports: [{ ...SPOT, destination: placeOf('future-fun-land').mapId }] }),
            placeOf('central-area'),
        );
        expect(centre.map(p => [p.id, p.label])).toEqual([
            ['to-dino-domain', 'Dino Domain'],
            ['to-future-fun-land', 'Future Fun Land'],
        ]);
        expect(reads(centre[1], save({ rocketFlown: false }))).toBe('hidden');
        expect(reads(centre[1], save({ rocketFlown: true }))).toBe('no tick');
        /* a way with no door is dropped only beside its twin that has one */
        const door = { ...SPOT, balloons: 0, ofThisWorld: false, balloonsLater: 0 };
        const back = { destination: placeOf('central-area').mapId };
        const twin = pinsOf(levelWith({ exits: [{ x: 9, y: 9, z: 9, ...back }, { ...SPOT, ...back, door }] }), placeOf('sherbet-island'));
        expect(twin.map(p => [p.id, p.world])).toEqual([['to-central-area', [1, 2, 3]]]);
        expect(() => pinsOf(levelWith({ exits: [{ ...SPOT, destination: 200 }] }), placeOf('dino-domain'))).toThrow(/no level 200/);
    });

    it("DKRREF-12: ticks a trophy race on gold, not on a lesser place", () => {
        const [pin] = pinsOf(levelWith({ trophyCabinets: [SPOT] }), placeOf('dragon-forest'));
        expect([pin?.id, pin?.label]).toEqual(['trophy-race-1', 'Trophy race']);
        expect(reads(pin, save({}, { trophy_dragon: 2 }))).toBe('unmet');
        expect(reads(pin, save({}, { trophy_dragon: 3 }))).toBe('met');
    });

    it("DKRREF-06: shows Taj's balloon once his challenge is won, until its own bit is set", () => {
        const pins = pinsOf(levelWith({ taj: [SPOT] }, { tajBalloons: [{ id: 0, challenge: 1, ...SPOT }] }), placeOf('central-area'));
        const pin = pinOf(pins, 'balloon-0');
        expect(pin?.label).toBe('Golden Balloon from Taj');
        expect(reads(pin, save({ taj_car: false, balloon_0: false }))).toBe('hidden');
        expect(reads(pin, save({ taj_car: true, balloon_0: false }))).toBe('unmet');
        expect(reads(pin, save({ taj_car: true, balloon_0: true }))).toBe('met');
        expect(pinOf(pins, 'taj-1')?.kind).toBe('npc');
    });

    it('DKRREF-13: pins bananas in a category of their own that starts switched off', () => {
        const pins = pinsOf(levelWith({ bananas: [SPOT, SPOT] }), placeOf('ancient-lake'));
        expect(pins.map(p => [p.id, p.category])).toEqual([
            ['banana-1', PIN_CATEGORIES.bananas],
            ['banana-2', PIN_CATEGORIES.bananas],
        ]);
        expect(dkrPack.catalogue.pinCategories?.filter(c => !c.shownByDefault).map(c => c.id)).toEqual([PIN_CATEGORIES.bananas]);
    });
});

/* ---------- the player's ROM ---------- */

/*
 * Against the player's own US 1.1 ROM, when given: DKR_ROM=<.z64>. Every position is read from it
 * here; the numbers written below are the game's rules (a set of coins is eight).
 */
const ROM_PATH = process.env.DKR_ROM;
const COINS_A_SET = 8;

describe.runIf(ROM_PATH)('the pins of a US 1.1 ROM', () => {
    const levels = new Map<string, DkrLevel>();
    const pinsIn = (slug: string) => pinsOf(levels.get(slug) ?? EMPTY_LEVEL, placeOf(slug));
    beforeAll(() => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const read = levelReader(readRom({ name: 'dkr', size: bytes.length, read: (offset, length) => bytes.subarray(offset, offset + length) }).bytes);
        for (const p of MAPPED_PLACES) levels.set(p.slug, read(p.mapId));
    });

    it('stands every pin but the starts (map.test.ts) over a drawn floor or water, each id once a place', () => {
        const adrift: string[] = [];
        let found = 0;
        for (const { slug } of MAPPED_PLACES) {
            const level = levels.get(slug) ?? EMPTY_LEVEL;
            const surfaces = [...level.surfaces, ...level.objects.flatMap(o => o.surfaces)];
            const pins = pinsIn(slug);
            expect([slug, new Set(pins.map(p => p.id)).size]).toEqual([slug, pins.length]);
            for (const p of pins.filter(p => p.kind !== 'entry')) {
                found++;
                const [x, y, z] = p.world;
                if (groundDrops(surfaces, { x, y, z }).length === 0) adrift.push(`${slug} ${p.id}`);
            }
        }
        expect(adrift).toEqual([]);
        expect(found).toBeGreaterThan(DKR_RACES.length * COINS_A_SET * 2);
    });

    it('holds eight silver coins an adventure on each of the 20 tracks and nowhere else', () => {
        const sets = MAPPED_PLACES.map(p => ({ slug: p.slug, things: levels.get(p.slug)?.things ?? NO_THINGS })).filter(l => l.things.silverCoins.length + l.things.silverCoinsTwo.length > 0);
        expect(sets.map(l => l.slug).sort()).toEqual(DKR_RACES.map(r => r.slug).sort());
        for (const l of sets) expect([l.slug, l.things.silverCoins.length, l.things.silverCoinsTwo.length]).toEqual([l.slug, COINS_A_SET, COINS_A_SET]);
    });

    it("holds each world's key once, on one of that world's own tracks", () => {
        const keys = MAPPED_PLACES.flatMap(p => pinsIn(p.slug).filter(l => l.category === PIN_CATEGORIES.keys).map(l => [l.id, p.world]));
        expect(keys.sort()).toEqual(DOOR_WORLDS.map(w => [`key-${w}`, w]).sort());
    });

    it("leads from each hub to every track and arena of its world, and from Central Area to every world", () => {
        const waysOf = (slug: string) => pinsIn(slug).filter(p => p.id.startsWith('to-')).map(p => p.id);
        for (const hub of MAPPED_PLACES.filter(p => p.kind === 'hub' && p.world !== 'central')) {
            const own = [...DKR_RACES, ...DKR_ARENAS].filter(p => p.world === hub.world).map(p => `to-${p.slug}`);
            expect([hub.slug, own.filter(id => !waysOf(hub.slug).includes(id))]).toEqual([hub.slug, []]);
        }
        const worlds = MAPPED_PLACES.filter(p => p.kind === 'hub' && p.world !== 'central').map(p => `to-${p.slug}`);
        expect(worlds.filter(id => !waysOf('central-area').includes(id))).toEqual([]);
    });

    it('has a boss race and a trophy race in each door world, and every way leading to a level that exists', () => {
        for (const world of DOOR_WORLDS) {
            const hub = MAPPED_PLACES.find(p => p.kind === 'hub' && p.world === world);
            const ids = pinsIn(hub?.slug ?? '').map(p => p.id);
            expect([world, ids.includes('boss-race'), ids.includes('trophy-race-1')]).toEqual([world, true, true]);
        }
        for (const [, l] of levels) for (const e of l.things.exits) expect(placeByMapId(e.destination)).toBeDefined();
    });
});

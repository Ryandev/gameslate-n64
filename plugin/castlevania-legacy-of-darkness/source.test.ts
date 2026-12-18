import fs from 'node:fs';
import path from 'node:path';
import { evaluate, getActiveChips } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, GAME_STATE_MANAGER as GSM, PLAYER_MODEL as PM } from './addresses.js';
import { ITEM_READ_BYTES, ITEM_READ_START, ITEMS, SUB_WEAPON_NAMES } from './items.js';
import { cvlodPack, placeName, STATUS_NAMES } from './pack.js';
import { SCENES } from './places.js';
import { rdramMemory } from '../rdram-memory.js';
import { type CvlodRaw, cvlodSource, cvlodState, locationOf, STATUS_GOOD_BITS, STATUS_POISON, STATUS_VAMP } from './source.js';
import { console64 } from '../fake-console.js';

const NO_ITEMS: Record<string, number> = Object.fromEntries(ITEMS.map(item => [item.id, 0]));
const NO_ITEM_COUNTS = Object.fromEntries(ITEMS.map(item => [`${item.id}-count`, 0]));
/* the save's id for Cornell, whom TAS 10360S plays (addresses.ts `character`) */
const CORNELL = 2;
/* the counters every stage sends besides health and jewels, at raw()'s defaults */
const BASE = { character: CORNELL, gold: 0, subWeapon: 0, hour: 8, minute: 0, status: 0, ...NO_ITEM_COUNTS };

/* the save's event flags, none set, and its flags' low byte on Normal (addresses.ts `saveFlags`) */
const NO_EVENT_FLAGS: readonly number[] = new Array<number>(A.eventFlagBytes).fill(0);
const NORMAL = 0x20;
/* the flag sets every stage sends at raw()'s defaults */
const BASE_FLAG_SETS = { 'event-flags': [...NO_EVENT_FLAGS], 'save-flags': [NORMAL] };

/* a poll's raw values in a room, with no player model unless given */
const raw = (over: Partial<CvlodRaw>): CvlodRaw => ({
    gameState: GAMEPLAY,
    map: 0x00,
    currentMap: over.map ?? 0x00,
    health: 10000,
    jewels: 0,
    gold: 0,
    subWeapon: 0,
    powerUp: 0,
    hour: 8,
    minute: 0,
    character: CORNELL,
    status: 0,
    items: NO_ITEMS,
    eventFlags: NO_EVENT_FLAGS,
    saveFlags: NORMAL,
    player: null,
    enemies: [],
    ...over,
});

/* the game's state ids (addresses.ts `GAME_STATE_MANAGER`) */
const GAMEPLAY = 3;
const OPENING = 5;
const DEMO = 7;
const PLAYER_SELECT = 8;
const CREDITS = 10;

/* a made-up place for the state manager in the fake console */
const MANAGER = 0x80300000;

/* a fake console whose state manager holds `state` */
function consoleIn(state: number) {
    const c = console64('ND4E.0');
    c.write(A.gameStateManager, 4, MANAGER);
    c.write(MANAGER + GSM.state, 4, state);
    return c;
}

/* TAS 10360S, frame 42000: The Outer Wall, the player model's position and yaw */
const OUTER_WALL = { x: 1133.4423828125, y: 359.1529541015625, z: 810.96435546875, yaw: 0xb873 };

describe('Castlevania: Legacy of Darkness', () => {
    /* TAS 10360S, frame 28518: Castle Wall's left tower, the bar at 44%, 53 jewels on the HUD */
    it('reads the stage, health and jewels', () => {
        expect(cvlodState(raw({ map: 0x01, health: 4445, jewels: 53 }), 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'castle-wall',
            position: null,
            objectives: {},
            flags: {},
            counters: { health: 4445, jewels: 53, ...BASE },
            inventory: [],
            flagSets: BASE_FLAG_SETS,
        });
    });

    /* TAS 10360S: the counts the watch caught on Castle Wall and after (addresses.ts `items`) */
    it.each([
        /* 23638: the first Sun card */
        [{ 'sun-card': 1 }, ['sun-card'], 'carrying Sun card ×1'],
        /* 24467: both cards twice, and the Winch Lever */
        [{ 'sun-card': 2, 'moon-card': 2, 'winch-lever': 1 }, ['sun-card', 'moon-card', 'winch-lever'], 'carrying Sun card ×2, Moon card ×2, Winch Lever ×1'],
        /* 48034: a Sun card left, the Roast beef, and Art Tower Key 2 */
        [{ 'roast-beef': 1, 'sun-card': 1, 'art-tower-key-2': 1 }, ['roast-beef', 'sun-card', 'art-tower-key-2'], 'carrying Roast beef ×1, Sun card ×1, Art Tower Key 2 ×1'],
        /* poked (2026-12-08): the item panel's Special1 ×01, Special2 ×02, Roast chicken ×04, Healing kit ×05, Purifying ×06 */
        [
            { 'special-1': 1, 'special-2': 2, 'roast-chicken': 4, 'healing-kit': 5, purifying: 6 },
            ['special-1', 'special-2', 'roast-chicken', 'healing-kit', 'purifying'],
            'carrying Special1 ×1, Special2 ×2, Roast chicken ×4, Healing kit ×5, Purifying ×6',
        ],
        /* poked: Clocktower Key A ×40, the key the TAS's text box never named */
        [{ 'clocktower-key-a': 40 }, ['clocktower-key-a'], 'carrying Clocktower Key A ×40'],
        [{}, [], 'carrying none of the items GameSlate reads'],
    ])('reads the items %o as carried %o', (held, inventory, fact) => {
        const items: Record<string, number> = { ...NO_ITEMS, ...held };
        const state = cvlodState(raw({ map: 0x02, items }), 0);
        expect(state.inventory).toEqual(inventory);
        expect(state.counters).toMatchObject(Object.fromEntries(ITEMS.map(item => [`${item.id}-count`, items[item.id]])));
        expect(cvlodPack.describeState?.(state)?.[5]).toBe(fact);
    });

    it('refuses an item row with no count read', () => {
        const { 'clocktower-key-b': _, ...missing } = NO_ITEMS;
        expect(() => cvlodState(raw({ items: missing }), 0)).toThrow(/no count read for clocktower-key-b/);
    });

    it('files the keys apart from the items', () => {
        expect(cvlodPack.catalogue.items.filter(item => item.category === 'key').map(item => item.label)).toEqual([
            'Archives key',
            'Left Tower Key',
            'Storeroom Key',
            'Garden Key',
            'Copper Key',
            'Chamber Key',
            'Execution Key',
            'Deck Key',
            'Rose Garden key',
            'Thorn Key',
            'Clocktower Key C',
            'Clocktower Key D',
            'Art Tower Key 1',
            'Art Tower Key 2',
            'Control Room Key',
            'Wall Key',
            'Clocktower Key E',
            'Clocktower Key A',
            'Clocktower Key B',
        ]);
    });

    /*
     * The pause menu's clock: 11:08 at 28012, 01:26 at 46094, 06:20 at 47274; the HUD clock face's
     * sun or moon at its edges, poked (2026-12-08): 05:59 moon, 06:00 sun, 17:59 sun, 18:00 moon.
     */
    it.each([
        [11, 8, 'time of day 11:08 (day)'],
        [1, 26, 'time of day 01:26 (night)'],
        [6, 20, 'time of day 06:20 (day)'],
        [5, 59, 'time of day 05:59 (night)'],
        [6, 0, 'time of day 06:00 (day)'],
        [17, 59, 'time of day 17:59 (day)'],
        [18, 0, 'time of day 18:00 (night)'],
    ])('reads the clock %s:%s', (hour, minute, fact) => {
        const state = cvlodState(raw({ map: 0x02, hour, minute }), 0);
        expect(state.counters).toMatchObject({ hour, minute });
        expect(cvlodPack.describeState?.(state)?.[4]).toBe(fact);
    });

    it("skips a story scene's unused bytes, and the power-up digit with no sub-weapon", () => {
        expect(cvlodState(raw({ map: 0x2d, hour: 0xffff, minute: 0xffff, subWeapon: 0xffff, powerUp: 0xff, health: 0xffff }), 0)).toEqual(
            expect.objectContaining({ phase: 'cutscene', counters: { character: CORNELL } }),
        );
        /* an empty box draws no digit (the poke runs' empty box before 1300) */
        expect(cvlodState(raw({ subWeapon: 0, powerUp: 3 }), 0).counters).not.toHaveProperty('powerUp');
    });

    /* frame 23 of both runs: no state manager yet, and every stage byte 0 (Forest of Silence) */
    it('reads boot, before the game has a state, as loading, not play', () => {
        const boot = cvlodState(raw({ gameState: null, map: 0, health: 0, hour: 0, minute: 0 }), 0);
        expect(boot).toMatchObject({ phase: 'loading', locationId: 'menus', position: null, counters: {} });
        expect(boot).not.toHaveProperty('inventory');
    });

    /*
     * The attract run's opening (state 5): the skeletons on map 0x2B with a model walking (made-up
     * positions here), and the other characters' stages and Castle Keep with frozen models, one
     * of them below the floor. The stage bytes and the title byte say play there.
     */
    it.each([0x2b, 0x09, 0x0c, 0x14, 0x15])('reads the opening on map %s as a cutscene, with no position or vitals', map => {
        const state = cvlodState(raw({ gameState: OPENING, map, player: { x: 12, y: -3, z: 40, yaw: 0x1000 } }), 0);
        expect(state).toMatchObject({ phase: 'cutscene', locationId: 'scene', position: null, counters: {} });
        expect(cvlodPack.describeState?.(state)).toEqual(['A story scene']);
    });

    /* attract 26400: the demo's state is set while map 0 (Forest of Silence) loads into Foggy Lake */
    it('reads the attract demo as the title, not play, even as its map loads', () => {
        expect(cvlodState(raw({ gameState: DEMO, map: 0x00, currentMap: 0x2c }), 0)).toMatchObject({ phase: 'title', locationId: 'menus', position: null, counters: {} });
        expect(cvlodState(raw({ gameState: DEMO, map: 0x12, player: OUTER_WALL }), 0)).toMatchObject({ phase: 'title', position: null });
    });

    /* attract 26390 and each map change inside the opening; TAS 149089 (the end card) */
    it.each([
        [-DEMO, 'menus'],
        [-GAMEPLAY, 'menus'],
        /* the opening's map changes stay in the story scene rather than flick to the menus */
        [-OPENING, 'scene'],
        [-CREDITS, 'scene'],
    ])('reads a pending change to state %s as loading at %s', (pending, locationId) => {
        expect(cvlodState(raw({ gameState: pending, map: 0x00, player: OUTER_WALL }), 0)).toMatchObject({ phase: 'loading', locationId, position: null, counters: {} });
    });

    it.each([
        [1, 'title'],
        [4, 'title'],
        [6, 'title'],
        [PLAYER_SELECT, 'title'],
        [9, 'menu'],
        [CREDITS, 'cutscene'],
        [11, 'menu'],
        [12, 'title'],
    ])('reads state %s as %s', (gameState, phase) => {
        expect(cvlodState(raw({ gameState, map: 0x02 }), 0).phase).toBe(phase);
    });

    it.each([0, 2, 13, -2, -13])('refuses state %s, which the game does not name', gameState => {
        expect(() => cvlodState(raw({ gameState }), 0)).toThrow(/not one the game names/);
    });

    /* hand-made stage states missing what the source always sends: describeState refuses them */
    it.each([
        ['the clock', 'hour', /the game's clock/],
        ['a held item\'s count', 'sun-card-count', /Sun card is carried without a count/],
        ['the power-up digit', 'powerUp', /a sub-weapon has a power-up digit/],
        ['the sub-weapon', 'subWeapon', /a stage has a sub-weapon box/],
        ['the character', 'character', /a stage has its character read/],
        ['the gold', 'gold', /a stage has health, jewels and gold/],
        ['the status', 'status', /a stage has its status read/],
    ])('refuses to describe a stage without %s', (_what, drop, error) => {
        const state = cvlodState(raw({ map: 0x02, subWeapon: 4, items: { ...NO_ITEMS, 'sun-card': 1 } }), 0);
        const counters = Object.fromEntries(Object.entries(state.counters ?? {}).filter(([id]) => id !== drop));
        expect(() => cvlodPack.describeState?.({ ...state, counters })).toThrow(error);
    });

    it('describes a character past the four by its number (a hacked save), on a stage or in a scene', () => {
        for (const map of [0x03, 0x2c]) {
            const state = cvlodState(raw({ map }), 0);
            expect(cvlodPack.describeState?.({ ...state, counters: { ...state.counters, character: 4 } })).toContain('playing as character #4');
        }
    });

    it("polls nothing while the character can't be read", () => {
        const c = consoleIn(GAMEPLAY);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(A.character) ? null : c.memory.read(address, n)) };
        expect(cvlodSource.createSession(c.memory)?.poll()).not.toBeNull();
        expect(cvlodSource.createSession(memory)?.poll()).toBeNull();
    });

    it.each([
        ['event flags', A.eventFlags],
        ['flags', A.saveFlags],
        ['gold', A.gold],
        ['status', A.status],
    ])("polls nothing while the save's %s can't be read", (_, unreadable) => {
        const c = consoleIn(GAMEPLAY);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(unreadable) ? null : c.memory.read(address, n)) };
        expect(cvlodSource.createSession(c.memory)?.poll()).not.toBeNull();
        expect(cvlodSource.createSession(memory)?.poll()).toBeNull();
    });

    it('refuses to describe a stage whose items were not read', () => {
        const { inventory: _, ...state } = cvlodState(raw({ map: 0x02 }), 0);
        expect(() => cvlodPack.describeState?.(state)).toThrow(/items read/);
    });

    /* HACKED-01, decided 2026-12-17: a hacked save's values are shown as the game holds them (fail-loud.md) */
    it('shows a clock past 23:59 as the game holds it', () => {
        const state = cvlodState(raw({ hour: 24, minute: 75 }), 0);
        expect(state).not.toBeNull();
        expect(state.phase).toBe('in_stage');
        expect(state.counters).toMatchObject({ hour: 24, minute: 75 });
    });

    it('pins the item read to the named rows: first to last, in one read', () => {
        expect([ITEM_READ_START.toString(16), ITEM_READ_BYTES]).toEqual(['801cab47', 0x2a]);
    });

    /* the byte each item was named from (addresses.ts `items`); +0x09 to +0x0C the panel never listed */
    it.each([
        ['special-1', 0x00],
        ['special-2', 0x01],
        ['special-3', 0x02],
        ['roast-chicken', 0x03],
        ['roast-beef', 0x04],
        ['healing-kit', 0x05],
        ['purifying', 0x06],
        ['cure-ampoule', 0x07],
        ['powerup', 0x08],
        ['the-contract', 0x0d],
        ['magical-nitro', 0x0e],
        ['mandragora', 0x0f],
        ['sun-card', 0x10],
        ['moon-card', 0x11],
        ['winch-lever', 0x12],
        ['oldreys-diary', 0x13],
        ['crest-half-a', 0x14],
        ['crest-half-b', 0x15],
        ['rose-brooch', 0x16],
        ['archives-key', 0x17],
        ['left-tower-key', 0x18],
        ['storeroom-key', 0x19],
        ['garden-key', 0x1a],
        ['copper-key', 0x1b],
        ['chamber-key', 0x1c],
        ['execution-key', 0x1d],
        ['deck-key', 0x1e],
        ['rose-garden-key', 0x1f],
        ['thorn-key', 0x20],
        ['clocktower-key-c', 0x21],
        ['clocktower-key-d', 0x22],
        ['art-tower-key-1', 0x23],
        ['art-tower-key-2', 0x24],
        ['control-room-key', 0x25],
        ['wall-key', 0x26],
        ['clocktower-key-e', 0x27],
        ['clocktower-key-a', 0x28],
        ['clocktower-key-b', 0x29],
    ])('reads %s from item byte +%i', (id, index) => {
        expect(ITEMS.find(item => item.id === id)?.address).toBe(A.items + index);
    });

    /* the order drives the Items slots and the "carrying …" fact: by byte */
    it('lists the items in the order of their bytes', () => {
        expect(ITEMS.map(item => item.address - A.items)).toEqual([
            0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18,
            0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x29,
        ]);
    });

    it('reads no byte the item panel never listed', () => {
        const indices = ITEMS.map(item => item.address - A.items);
        expect(indices).toHaveLength(38);
        for (const unlisted of [0x09, 0x0a, 0x0b, 0x0c]) expect(indices).not.toContain(unlisted);
    });

    /*
     * TAS 10360S: an empty box to 6000; the axe with 1 (7277), 2 (15000), 3 (34796) in its corner.
     * Poked (2026-12-08), each digit read once the TAS's red jewel pickup redrew the box: the knife
     * with 2, holy water and the cross with 3.
     */
    it.each([
        [0, 0, { subWeapon: 0 }, 'no sub-weapon'],
        [1, 0, { subWeapon: 1, powerUp: 1 }, 'sub-weapon: Knife, power-up 1 of 3'],
        [1, 1, { subWeapon: 1, powerUp: 2 }, 'sub-weapon: Knife, power-up 2 of 3'],
        [2, 2, { subWeapon: 2, powerUp: 3 }, 'sub-weapon: Holy water, power-up 3 of 3'],
        [3, 2, { subWeapon: 3, powerUp: 3 }, 'sub-weapon: Cross, power-up 3 of 3'],
        [4, 0, { subWeapon: 4, powerUp: 1 }, 'sub-weapon: Axe, power-up 1 of 3'],
        [4, 1, { subWeapon: 4, powerUp: 2 }, 'sub-weapon: Axe, power-up 2 of 3'],
        [4, 2, { subWeapon: 4, powerUp: 3 }, 'sub-weapon: Axe, power-up 3 of 3'],
    ])('reads sub-weapon %s at power-up %s as the HUD shows it', (subWeapon, powerUp, counters, fact) => {
        const state = cvlodState(raw({ map: 0x02, subWeapon, powerUp }), 0);
        expect(state.counters).toEqual({ health: 10000, jewels: 0, ...BASE, ...counters });
        expect(cvlodPack.describeState?.(state)?.[3]).toBe(fact);
    });

    it('names every sub-weapon id the box drew', () => {
        const counter = cvlodPack.catalogue.counters.find(c => c.id === 'subWeapon');
        expect(counter?.display).toEqual({ '0': 'None', '1': 'Knife', '2': 'Holy water', '3': 'Cross', '4': 'Axe' });
    });

    /* the live run (2026-12-07): the HUD's 0 at the start, 500 at 20:51:07, 1000 at the end */
    it.each([0, 500, 1000])('reads %s gold as the HUD showed it, and tells the AI', gold => {
        const state = cvlodState(raw({ map: 0x10, health: 9000, jewels: 21, gold }), 0);
        expect(state.counters).toMatchObject({ gold });
        expect(cvlodPack.describeState?.(state)?.[2]).toBe(`health 90%, 21 red jewels, ${gold} gold`);
    });

    it("shows gold past the HUD's five digits (a hacked save) as the game holds it; a story scene sends none", () => {
        const state = cvlodState(raw({ gold: 100000 }), 0);
        expect(state.phase).toBe('in_stage');
        expect(state.counters).toMatchObject({ gold: 100000 });
        expect(cvlodState(raw({ gold: 99999 }), 0).counters).toMatchObject({ gold: 99999 });
        expect(cvlodState(raw({ map: 0x2d, gold: 0xffffffff }), 0).counters).toEqual({ character: CORNELL });
    });

    /* the live run (2026-12-07): the Deck Key from 20:57:43 to the door at 21:01:37 */
    it('reads the Deck Key as a key carried', () => {
        const state = cvlodState(raw({ map: 0x10, items: { ...NO_ITEMS, 'deck-key': 1 } }), 0);
        expect(state.inventory).toEqual(['deck-key']);
        expect(state.counters).toMatchObject({ 'deck-key-count': 1 });
        expect(cvlodPack.describeState?.(state)?.[5]).toBe('carrying Deck Key ×1');
    });

    it("shows a power-up past the box's 3 as the game holds it, and a sub-weapon past the fourth raw, named by its number", () => {
        expect(cvlodState(raw({ subWeapon: 4, powerUp: 3 }), 0).counters).toMatchObject({ subWeapon: 4, powerUp: 4 });
        expect(cvlodState(raw({ subWeapon: 1, powerUp: 0xff }), 0).counters).toMatchObject({ subWeapon: 1, powerUp: 0x100 });
        const past = cvlodState(raw({ subWeapon: 5, powerUp: 0 }), 0);
        expect(past.phase).toBe('in_stage');
        expect(past.counters).toMatchObject({ subWeapon: 5, powerUp: 1 });
        expect(cvlodPack.describeState?.(past)).toContain('sub-weapon: sub-weapon #5, power-up 1 of 3');
    });

    it.each([
        [0x00, 'forest-of-silence', 'Forest of Silence'],
        [0x10, 'foggy-lake', 'Foggy Lake'],
        [0x2a, 'the-outer-wall', 'The Outer Wall'],
        [0x2e, 'castle-keep-final-battle', 'Castle Keep (final battle)'],
        /* another character's stage the run never visited, named by its title card's row (places.ts) */
        [0x09, 'castle-center', 'Castle Center'],
        /* another character's, named by the stage its zones join (places.ts) */
        [0x0a, 'castle-center', 'Castle Center'],
        /* zones join it to stages of two names: not named */
        [0x13, 'area-0x13', 'An area not named yet (map 0x13)'],
        /* crossed for one dark frame, with no card */
        [0x19, 'area-0x19', 'An area not named yet (map 0x19)'],
        [0x2c, 'scene', 'A story scene'],
        [0x2d, 'scene', 'A story scene'],
    ])('names map %s as %s', (map, id, name) => {
        expect(locationOf(map)).toBe(id);
        expect(placeName(id)).toBe(name);
    });

    /* TAS 10360S, frame 674: the player select */
    it('reads the player select as the title, without vitals', () => {
        const state = cvlodState(raw({ gameState: PLAYER_SELECT, map: 0x00, health: 10000, jewels: 0 }), 0);
        expect(state).toMatchObject({ phase: 'title', locationId: 'menus' });
        expect(state.counters).toEqual({});
        /* no item list is read: left out (not tracked), not "holds nothing" */
        expect(state).not.toHaveProperty('inventory');
        expect(cvlodPack.describeState?.(state)).toEqual(['Menus']);
    });

    it('reads the opening and ending scenes as cutscenes, with the character but no vitals', () => {
        const state = cvlodState(raw({ map: 0x2d, health: 10000, jewels: 0 }), 0);
        expect(state).toMatchObject({ phase: 'cutscene', locationId: 'scene' });
        expect(state.counters).toEqual({ character: CORNELL });
        expect(state).not.toHaveProperty('inventory');
        expect(cvlodPack.describeState?.(state)).toEqual(['A story scene', 'playing as Cornell']);
    });

    it('refuses a map id past the last stage, and shows health over a full bar (a hacked save)', () => {
        expect(() => locationOf(0x2f)).toThrow(/past the last stage/);
        expect(cvlodState(raw({ map: 0x00, health: 10001, jewels: 0 }), 0).counters).toMatchObject({ health: 10001 });
        expect(() => placeName('dracula-castle')).toThrow(/not a Legacy of Darkness place/);
    });

    it('polls ND4E.0 memory at the TAS-found addresses', () => {
        const c = consoleIn(GAMEPLAY);
        c.write(A.map, 1, 0x23);
        c.write(A.health, 2, 6667);
        c.write(A.jewels, 1, 59);
        /* past 0xFFFF, so a read of the word's low half alone would fail */
        c.write(A.gold, 4, 70000);
        c.write(A.items + 0x1e, 1, 1);
        c.write(A.currentMap, 1, 0x23);
        c.write(A.subWeapon, 2, 4);
        c.write(A.powerUp, 1, 2);
        c.write(A.hour, 2, 11);
        c.write(A.minute, 2, 8);
        c.write(A.items + 0x10, 1, 2);
        c.write(A.items + 0x11, 1, 1);
        c.write(A.items + 0x29, 1, 1);
        c.write(A.character, 2, 1);
        c.write(A.status, 1, 0x18);
        expect(cvlodSource.createSession(c.memory)?.poll()).toMatchObject({
            locationId: 'tower-of-ruins',
            position: null,
            counters: { character: 1, health: 6667, jewels: 59, gold: 70000, subWeapon: 4, powerUp: 3, hour: 11, minute: 8, status: 0x08, 'sun-card-count': 2, 'moon-card-count': 1, 'deck-key-count': 1, 'clocktower-key-b-count': 1 },
            inventory: ['sun-card', 'moon-card', 'deck-key', 'clocktower-key-b'],
        });
    });

    /* TAS 10360S, frame 33000: Villa (0x03), the model at 0x802F0A38 */
    it("polls the player's model through its pointer", () => {
        const c = consoleIn(GAMEPLAY);
        const model = 0x802f0a38;
        c.write(A.map, 1, 0x03);
        c.write(A.currentMap, 1, 0x03);
        c.write(A.playerModel, 4, model);
        c.writeFloat(model + PM.position, 35.90137481689453);
        c.writeFloat(model + PM.position + 4, -33.4000358581543);
        c.writeFloat(model + PM.position + 8, 336.9378967285156);
        c.write(model + PM.yaw, 2, 0x7e6d);
        const position = cvlodSource.createSession(c.memory)?.poll()?.position;
        expect(position).toMatchObject({ x: 35.90137481689453, y: -33.4000358581543, z: 336.9378967285156, roomId: 0x03 });
        expect(position?.headingDeg).toBeCloseTo((0x7e6d / 65536) * 360, 9);
    });

    it('refuses a player model pointer outside RAM, below it or with the model past its end', () => {
        const c = consoleIn(GAMEPLAY);
        c.write(A.playerModel, 4, 0x00123456);
        expect(() => cvlodSource.createSession(c.memory)?.poll()).toThrow(/outside RAM/);
        c.write(A.playerModel, 4, 0x807ffff0);
        expect(() => cvlodSource.createSession(c.memory)?.poll()).toThrow(/outside RAM/);
    });

    it("polls nothing while the player's model can't be read", () => {
        const c = consoleIn(GAMEPLAY);
        const model = 0x802f0a38;
        c.write(A.playerModel, 4, model);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(model) ? null : c.memory.read(address, n)) };
        expect(cvlodSource.createSession(memory)?.poll()).toBeNull();
    });

    /* TAS 10360S: the title holds 0, then heap pointers (0x802EEA08 at frame 309), with no player */
    it("reads the title and the opening without the player's model", () => {
        for (const state of [PLAYER_SELECT, OPENING, -GAMEPLAY]) {
            const c = consoleIn(state);
            c.write(A.playerModel, 4, 0x00123456);
            expect(cvlodSource.createSession(c.memory)?.poll()?.position).toBeNull();
        }
    });

    it('polls the state through the manager: boot without one, the opening, the demo', () => {
        expect(cvlodSource.createSession(console64('ND4E.0').memory)?.poll()).toMatchObject({ phase: 'loading' });
        expect(cvlodSource.createSession(consoleIn(OPENING).memory)?.poll()).toMatchObject({ phase: 'cutscene' });
        expect(cvlodSource.createSession(consoleIn(DEMO).memory)?.poll()).toMatchObject({ phase: 'title' });
        expect(cvlodSource.createSession(consoleIn(-OPENING).memory)?.poll()).toMatchObject({ phase: 'loading' });
    });

    it("polls nothing while the game's state can't be read", () => {
        const c = consoleIn(GAMEPLAY);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(MANAGER + GSM.state) ? null : c.memory.read(address, n)) };
        expect(cvlodSource.createSession(memory)?.poll()).toBeNull();
    });

    it('refuses a state manager pointer outside RAM', () => {
        const c = console64('ND4E.0');
        c.write(A.gameStateManager, 4, 0x00123456);
        expect(() => cvlodSource.createSession(c.memory)?.poll()).toThrow(/manager 0x123456 is outside RAM/);
        /* its state field past RAM's end */
        c.write(A.gameStateManager, 4, 0x807ffffc);
        expect(() => cvlodSource.createSession(c.memory)?.poll()).toThrow(/manager 0x807ffffc is outside RAM/);
    });

    it("polls nothing while the state manager's pointer can't be read", () => {
        const c = consoleIn(GAMEPLAY);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(A.gameStateManager) ? null : c.memory.read(address, n)) };
        expect(cvlodSource.createSession(memory)?.poll()).toBeNull();
    });

    it("reads the player's position and facing in the room he is in", () => {
        expect(cvlodState(raw({ map: 0x2a, health: 6667, jewels: 59, player: OUTER_WALL }), 0).position).toEqual({
            x: 1133.4423828125,
            y: 359.1529541015625,
            z: 810.96435546875,
            headingDeg: (0xb873 / 65536) * 360,
            roomId: 0x2a,
        });
    });

    /*
     * Frame 33000's trail: five entries back he was at (48.804, -32.243, 337.428); now he is at
     * (35.901, -33.400, 336.938), with yaw 0x7E6D. He faces (cos θ, −sin θ) in x and z.
     */
    it('heads where the trail shows him walking', () => {
        const position = cvlodState(raw({ map: 0x03, player: { x: 35.90137481689453, y: -33.4, z: 336.9378967285156, yaw: 0x7e6d } }), 0).position;
        if (!position) throw new Error('a position in the Villa');
        const theta = (position.headingDeg * Math.PI) / 180;
        const [dx, dz] = [35.90137481689453 - 48.80416488647461, 336.9378967285156 - 337.4281921386719];
        const walked = Math.hypot(dx, dz);
        expect(Math.cos(theta)).toBeCloseTo(dx / walked, 2);
        expect(-Math.sin(theta)).toBeCloseTo(dz / walked, 2);
    });

    /* frame 3045: the map byte is already Foggy Lake's next room (0x11) while 0x10 is drawn */
    it('has no position while the next room loads', () => {
        const player = { x: -267.4999084472656, y: 100.0009994506836, z: 68, yaw: 0x8005 };
        const state = cvlodState(raw({ map: 0x11, currentMap: 0x10, jewels: 5, player }), 0);
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'foggy-lake', position: null, counters: { health: 10000, jewels: 5 } });
        expect(cvlodState(raw({ map: 0x10, currentMap: 0x10, jewels: 5, player }), 0).position).toMatchObject({ x: -267.4999084472656, roomId: 0x10 });
    });

    it('has no position without a player model, in a story scene, on the title or in the opening', () => {
        expect(cvlodState(raw({ map: 0x2a }), 0).position).toBeNull();
        expect(cvlodState(raw({ map: 0x2d, player: OUTER_WALL }), 0).position).toBeNull();
        expect(cvlodState(raw({ gameState: PLAYER_SELECT, map: 0x2a, player: OUTER_WALL }), 0).position).toBeNull();
        expect(cvlodState(raw({ gameState: OPENING, map: 0x2a, player: OUTER_WALL }), 0).position).toBeNull();
    });

    it('refuses a coordinate outside any room, and a current map past the last stage', () => {
        expect(() => cvlodState(raw({ map: 0x2a, player: { ...OUTER_WALL, y: Number.NaN } }), 0)).toThrow(/outside any room/);
        expect(() => cvlodState(raw({ map: 0x2a, player: { ...OUTER_WALL, z: -40000 } }), 0)).toThrow(/outside any room/);
        expect(() => cvlodState(raw({ map: 0x2a, currentMap: 0x2f, player: OUTER_WALL }), 0)).toThrow(/past the last stage/);
    });

    it.each([
        [3333, true],
        [3334, false],
        [10000, false],
    ])('offers the healing chip at health %s: %s', (health, shown) => {
        const chip = cvlodPack.catalogue.chips.find(c => c.id === 'low-health');
        if (!chip?.when) throw new Error('the pack has a low-health chip');
        expect(evaluate(chip.when, cvlodState(raw({ map: 0x03, health, jewels: 0 }), 0))).toBe(shown ? 'met' : 'unmet');
    });

    /* the save runs of 2026-12-07: the player select's pick, read once play starts (addresses.ts `character`) */
    it.each([
        [0, 'Reinhardt'],
        [1, 'Carrie'],
        [CORNELL, 'Cornell'],
        [3, 'Henry'],
    ])('reads character %s in play as %s, on a stage and in its intro scene', (character, name) => {
        const stage = cvlodState(raw({ map: 0x03, character }), 0);
        expect(stage.counters).toMatchObject({ character });
        expect(cvlodPack.describeState?.(stage)?.[1]).toBe(`playing as ${name}`);
        /* picks 1-3's intros ran in play on the scene map 0x2C */
        const intro = cvlodState(raw({ map: 0x2c, character }), 0);
        expect(intro).toMatchObject({ phase: 'cutscene', locationId: 'scene', counters: { character } });
        expect(cvlodPack.describeState?.(intro)).toEqual(['A story scene', `playing as ${name}`]);
    });

    it.each([4, 0xffff])('sends character %s raw in play, on a stage or in a scene, and keeps the rest of the state', character => {
        const stage = cvlodState(raw({ map: 0x03, character }), 0);
        expect(stage.phase).toBe('in_stage');
        expect(stage.counters).toMatchObject({ character, health: expect.any(Number) });
        expect(cvlodState(raw({ map: 0x2c, character }), 0).counters).toEqual({ character });
        expect(cvlodPack.describeState?.(stage)?.[1]).toBe(`playing as character #${character}`);
    });

    /*
     * Outside play the byte isn't the character: the file select holds the loaded file's (3 at
     * frame 2640 of the save runs) and the attract demo 0 while Cornell plays. Not read, not checked.
     */
    it.each([PLAYER_SELECT, DEMO, OPENING, -GAMEPLAY, 6])('sends no character in state %s, whatever the byte holds', gameState => {
        for (const character of [3, 0, 0xffff]) {
            const state = cvlodState(raw({ gameState, map: 0x00, character }), 0);
            expect(state.counters).not.toHaveProperty('character');
            expect(cvlodPack.describeState?.(state)).toHaveLength(1);
        }
    });

    it('names each character the runs showed in the Vitals panel', () => {
        expect(cvlodPack.catalogue.counters.find(c => c.id === 'character')?.display).toEqual({ '0': 'Reinhardt', '1': 'Carrie', '2': 'Cornell', '3': 'Henry' });
        expect(cvlodPack.catalogue.inventoryLayouts.find(l => l.id === 'vitals')).toMatchObject({ counters: ['character', 'health', 'status', 'jewels', 'gold', 'subWeapon', 'powerUp'] });
    });

    it('describes a stage for the AI', () => {
        const state = cvlodState(raw({ map: 0x03, health: 6667, jewels: 77 }), 0);
        expect(cvlodPack.describeState?.(state)).toEqual([
            'Villa',
            'playing as Cornell',
            'health 67%, 77 red jewels, 0 gold',
            'no sub-weapon',
            'time of day 08:00 (day)',
            'carrying none of the items GameSlate reads',
            'status: good',
        ]);
    });

    /*
     * The status byte (addresses.ts `status`), one row per branch: the bits the HUD named in the
     * poke runs, both at once (its combined word), and each bit it showed as good, held alone.
     */
    it.each([
        [0x00, 0, 'Good', []],
        [0x08, 8, 'Poisoned', ['poisoned']],
        [0x04, 4, 'Vampire bite', ['vampire-bite']],
        [0x0c, 12, 'Vampire bite and poisoned', ['poisoned', 'vampire-bite']],
        [0x01, 0, 'Good', []],
        [0x02, 0, 'Good', []],
        [0x10, 0, 'Good', []],
        [0x20, 0, 'Good', []],
        [0x40, 0, 'Good', []],
        [0x80, 0, 'Good', []],
        [0x18, 8, 'Poisoned', ['poisoned']],
    ])('reads the status byte %d (decimal) as %d, the Status line %s, its chips %o', (byte, status, label, chips) => {
        const state = cvlodState(raw({ map: 0x10, status: byte }), 0);
        expect(state.counters?.status).toBe(status);
        expect(STATUS_NAMES[String(status)]).toBe(label);
        expect(cvlodPack.describeState?.(state)?.at(-1)).toBe(`status: ${label.toLowerCase()}`);
        expect(getActiveChips(cvlodPack.catalogue, state, { location: 'Foggy Lake' }).map(c => c.id)).toEqual(chips);
    });

    /* a bit outside both sets would reach the Status line unmasked and throw there: none is left */
    it('drops only the bits a poke run showed as good, and has checked every bit of the byte', () => {
        expect(STATUS_GOOD_BITS & (STATUS_POISON | STATUS_VAMP)).toBe(0);
        expect(STATUS_GOOD_BITS | STATUS_POISON | STATUS_VAMP).toBe(0xff);
    });

    it('sends no status in a story scene, and refuses to describe one the pack does not name', () => {
        expect(cvlodState(raw({ map: 0x2d, status: 0x08 }), 0).counters).not.toHaveProperty('status');
        const state = cvlodState(raw({ map: 0x10 }), 0);
        expect(() => cvlodPack.describeState?.({ ...state, counters: { ...state.counters, status: 16 } })).toThrow(/status 16 is not one the pack names/);
    });
});

/*
 * Against the snapshots, when given (nothing from them is committed): CVLOD_SNAPSHOTS=<the
 * `gameslate drive tas` folder of TASVideos 10360S>, CVLOD_ATTRACT_SNAPSHOTS=<the folder of the
 * attract run: the ROM left at its title with no input, 2026-12-07, frames 23 to 40000>.
 */
const TAS = process.env.CVLOD_SNAPSHOTS;
const ATTRACT = process.env.CVLOD_ATTRACT_SNAPSHOTS;

/* the title byte the reader read until 2026-12-07 (0x2C on the title), kept to pin the TAS's old play frames */
const OLD_TITLE_BYTE = 0x800c616b;
const OLD_TITLE = 0x2c;
/* the manager's object id and its parent pointer (the recomp's object header, a lead) */
const MANAGER_ID = 1;
const OBJECT_PARENT = 0x14;

function snapshots(dir: string): [frame: string, ram: Uint8Array][] {
    return fs
        .readdirSync(dir)
        .filter(f => fs.existsSync(path.join(dir, f, 'rdram.bin')))
        .sort()
        .map(f => [f, new Uint8Array(fs.readFileSync(path.join(dir, f, 'rdram.bin')))]);
}

/* every snapshot's state manager is the game's: object id 1 with no parent, or none at boot */
function expectManagers(all: [string, Uint8Array][]): void {
    for (const [frame, ram] of all) {
        const v = new DataView(ram.buffer);
        const pointer = v.getUint32(A.gameStateManager & 0x1fffffff);
        if (pointer === 0) continue;
        expect([v.getInt16(pointer & 0x1fffffff), v.getUint32((pointer & 0x1fffffff) + OBJECT_PARENT)], frame).toEqual([MANAGER_ID, 0]);
    }
}

/* what `gameslate drive tas --poke-file` leaves in a poked run's folder */
const POKES_FILE = 'pokes.json';

/* the folders' sizes (2026-12-07): an empty or partial folder fails rather than passes on nothing */
const TAS_SNAPSHOTS = 229;
/* of them, the frames the title byte and the stage read as play */
const TAS_OLD_PLAY = 211;
const ATTRACT_SNAPSHOTS = 175;

/* the state id a snapshot's manager holds, or null at boot */
function stateIn(ram: Uint8Array): number | null {
    const v = new DataView(ram.buffer);
    const pointer = v.getUint32(A.gameStateManager & 0x1fffffff);
    return pointer === 0 ? null : v.getInt32((pointer & 0x1fffffff) + GSM.state);
}

const phases = (all: [string, Uint8Array][]) => all.map(([frame, ram]) => [frame, cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll()?.phase] as const);

describe.runIf(TAS)('TAS 10360S, against its snapshots', () => {
    /* boot, before the manager (23), and the end card, a change pending (149089): play only by the old bytes */
    const NOT_PLAY = new Map([
        ['000023', 'loading'],
        ['149089', 'loading'],
    ]);

    it('reads every frame the title byte and the stage read as play as play still, bar boot and the end card', () => {
        /* a poked run's folder sits beside the movie's: its frames are no evidence of the movie */
        expect(fs.existsSync(path.join(TAS ?? '', POKES_FILE))).toBe(false);
        const all = snapshots(TAS ?? '');
        expect(all).toHaveLength(TAS_SNAPSHOTS);
        expectManagers(all);
        const read = new Map(phases(all));
        const oldPlay = all.filter(([, ram]) => ram[OLD_TITLE_BYTE & 0x1fffffff] !== OLD_TITLE && !SCENES.has(ram[A.map & 0x1fffffff] ?? 0)).map(([frame]) => frame);
        expect(oldPlay).toHaveLength(TAS_OLD_PLAY);
        expect(oldPlay).toEqual(expect.arrayContaining([...NOT_PLAY.keys()]));
        for (const frame of oldPlay) expect(read.get(frame), frame).toBe(NOT_PLAY.get(frame) ?? 'in_stage');
        /* Cornell (addresses.ts `character`) in every frame of play */
        const played = all.map(([frame, ram]) => [frame, cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll()] as const).filter(([, s]) => s?.phase === 'in_stage');
        expect(played.length).toBeGreaterThan(0);
        for (const [frame, state] of played) expect(state?.counters?.character, frame).toBe(CORNELL);
        /* the run never picks gold up: the HUD showed 0 in every play frame (addresses.ts `gold`) */
        for (const [frame, state] of played) expect(state?.counters?.gold, frame).toBe(0);
        /* the HUD's status read good in every play frame, 0x10 in the byte from 14926 to 19624 included (addresses.ts `status`) */
        for (const [frame, state] of played) expect(state?.counters?.status, frame).toBe(0);
        expect([...read].filter(([, phase]) => phase === 'in_stage').map(([frame]) => frame)).toEqual(oldPlay.filter(frame => !NOT_PLAY.has(frame)));
    });
});

describe.runIf(ATTRACT)('the attract run, against its snapshots', () => {
    it('reads no frame of the boot, the opening or the demo as play', () => {
        const all = snapshots(ATTRACT ?? '');
        expect(all).toHaveLength(ATTRACT_SNAPSHOTS);
        expectManagers(all);
        const read = phases(all);
        expect(read.filter(([, phase]) => phase === undefined)).toEqual([]);
        expect(read.filter(([, phase]) => phase === 'in_stage')).toEqual([]);
        /* one frame of each state the run showed, from its screenshot */
        const ram = new Map(all);
        const at = new Map(read);
        const STATES_SEEN: [frame: string, state: number | null, phase: string][] = [
            ['000023', null, 'loading'] /* boot: no manager */,
            ['000300', 4, 'title'] /* the Controller Pak warning */,
            ['001200', 1, 'title'] /* the KCEK logo */,
            ['001500', 12, 'title'] /* the Expansion Pak screen */,
            ['002400', OPENING, 'cutscene'] /* the forest chase */,
            ['005016', -OPENING, 'loading'] /* a map change inside the opening */,
            ['027600', DEMO, 'title'] /* the demo: Cornell on Foggy Lake, the HUD up */,
            ['029100', 1, 'title'] /* the Konami logo */,
        ];
        expect(STATES_SEEN.map(([frame]) => [frame, stateIn(ram.get(frame) ?? new Uint8Array()), at.get(frame)])).toEqual(STATES_SEEN);
        /* the misreads the title byte gave, each from the screen */
        expect(
            [
                '000023' /* boot: no manager */,
                '013471' /* the skeletons on map 0x2B */,
                '015000',
                '017400',
                '026390' /* the demo pending */,
                '026400' /* map 0 loading into Foggy Lake */,
                '027600' /* the demo: Cornell on Foggy Lake, the HUD up */,
                '032400' /* the opening on map 0x09 */,
                '033373' /* 0x0A */,
                '036300' /* Castle Keep 0x14 */,
                '037800' /* Castle Keep 0x15, below the floor */,
                '040000',
            ].map(frame => [frame, at.get(frame)]),
        ).toEqual([
            ['000023', 'loading'],
            ['013471', 'cutscene'],
            ['015000', 'cutscene'],
            ['017400', 'cutscene'],
            ['026390', 'loading'],
            ['026400', 'title'],
            ['027600', 'title'],
            ['032400', 'cutscene'],
            ['033373', 'cutscene'],
            ['036300', 'cutscene'],
            ['037800', 'cutscene'],
            ['040000', 'cutscene'],
        ]);
    });
});

/*
 * The four save runs of 2026-12-07 (nothing from them is committed): CVLOD_PICK_SNAPSHOTS=<the
 * `gameslate drive attract` folders, split by the path delimiter, in pick order>. Each loads a save
 * shared on GameFAQs (22810), takes Normal, and at the player select (Cornell, Reinhardt, Carrie,
 * Henry, the cursor on Cornell) pushes the stick right 0 to 3 times and presses A: Cornell,
 * Reinhardt, Carrie, Henry (verify/castlevania-legacy-of-darkness-load-save.steps). Snapshots
 * every 120 frames to 7200.
 */
const PICKS = process.env.CVLOD_PICK_SNAPSHOTS;
const PICK_SNAPSHOTS = 60;
/* the save's ids for the characters picked, run by run */
const PICKED = [CORNELL, 0, 1, 3];

describe.runIf(PICKS)('the save runs, against their snapshots', () => {
    const runs = (PICKS ?? '').split(path.delimiter);

    it('reads the character picked in every frame of play, and none before', () => {
        expect(runs).toHaveLength(PICKED.length);
        runs.forEach((dir, pick) => {
            const all = snapshots(dir);
            expect(all, dir).toHaveLength(PICK_SNAPSHOTS);
            expectManagers(all);
            const polled = all.map(([frame, ram]) => [frame, stateIn(ram), cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll()] as const);
            const inPlay = polled.filter(([, state]) => state === GAMEPLAY);
            expect(inPlay.length, dir).toBeGreaterThan(0);
            for (const [frame, , state] of inPlay) expect(state?.counters?.character, `${pick}: ${frame}`).toBe(PICKED[pick]);
            for (const [frame, gameState, state] of polled.filter(([, s]) => s !== GAMEPLAY))
                expect([gameState, state?.counters?.character], `${pick}: ${frame}`).toEqual([gameState, undefined]);
        });
    });

    it('reads the title screen (6) and the menus before play (8) as the title, and the intros', () => {
        const at = runs.map(dir => new Map(snapshots(dir).map(([frame, ram]) => [frame, [stateIn(ram), cvlodSource.createSession(rdramMemory(ram, 'ND4E.0'))?.poll()] as const])));
        /* one frame of each, from BizHawk's screenshot (the same in every run up to the pick) */
        const SCREENS_SEEN: [frame: string, state: number][] = [
            ['002040', 6] /* the title screen and its menu */,
            ['002280', 8] /* the save-data menu */,
        ];
        for (const run of at)
            expect(SCREENS_SEEN.map(([frame]) => [frame, run.get(frame)?.[0], run.get(frame)?.[1]?.phase])).toEqual(SCREENS_SEEN.map(([frame, state]) => [frame, state, 'title']));
        /* Reinhardt's, Carrie's and Henry's intros (7200: the name on screen) run in play on the scene map */
        for (const run of at.slice(1)) expect(run.get('007200')?.[1]).toMatchObject({ phase: 'cutscene', locationId: 'scene' });
        /*
         * Cornell's run: in play from 3480, the camera passes through maps 0x09 to 0x0C (Castle
         * Center) with no HUD and the model still: a scene the game runs in play, which reads as
         * play (README, Limitations).
         */
        const cornell = [...(at[0] ?? new Map())].filter(([, [state]]) => state === GAMEPLAY).map(([, [, polled]]) => polled?.locationId);
        expect(new Set(cornell)).toEqual(new Set(['castle-center']));
    });
});

/*
 * The poke runs of 2026-12-08 (nothing from them is committed): CVLOD_POKE_SNAPSHOTS=<the three
 * folders of TAS 10360S replayed in BizHawk 2.9.1 by `gameslate drive tas --poke-file`, on Foggy
 * Lake, split by the path delimiter, in run order>. Each held the status byte (addresses.ts
 * `status`) about 250 frames a value. These frames are poked on purpose: each is what the HUD's
 * status showed on BizHawk's screenshot for the byte set.
 */
const POKED = process.env.CVLOD_POKE_SNAPSHOTS;

/* per run, in order: its snapshot count, and frames with the byte and what the screen showed */
const POKE_RUNS: { snapshots: number; seen: [frame: string, byte: number, phase: string, status: string | undefined][] }[] = [
    {
        /* 0x10 from 1700, 0x08 from 1950, 0x20 from 2200, 0x04 from 2450, 0 from 2700 */
        snapshots: 22,
        seen: [
            ['001820', 0x10, 'in_stage', 'Good'],
            ['001980', 0x08, 'in_stage', 'Poisoned'] /* health draining */,
            ['002100', 0x08, 'in_stage', 'Poisoned'],
            ['002320', 0x20, 'in_stage', 'Good'],
            ['002480', 0x04, 'in_stage', 'Vampire bite'],
            ['002570', 0x04, 'in_stage', 'Vampire bite'],
            ['002730', 0x00, 'in_stage', 'Good'],
        ],
    },
    {
        /* 0x01 from 1700, 0x02 from 1950, 0x40 from 2200, 0x80 from 2450 (health to 0, game over), 0x0C from 2700 */
        snapshots: 26,
        seen: [
            ['001820', 0x01, 'in_stage', 'Good'],
            ['002070', 0x02, 'in_stage', 'Good'],
            ['002320', 0x40, 'in_stage', 'Good'],
            ['002480', 0x80, 'in_stage', 'Good'] /* the bar empty, the player falling */,
            ['002570', 0x80, 'in_stage', 'Good'],
            ['002730', 0x0c, 'menu', undefined] /* game over (state 11), its menu on screen */,
        ],
    },
    {
        /* 0x0C from 1700, 0 from 1950 */
        snapshots: 12,
        seen: [
            ['001850', 0x0c, 'in_stage', 'Vampire bite and poisoned'] /* the HUD's combined word, health draining */,
            ['001900', 0x0c, 'in_stage', 'Vampire bite and poisoned'],
            ['001950', 0x0c, 'in_stage', 'Vampire bite and poisoned'],
            ['002050', 0x00, 'in_stage', 'Good'],
        ],
    },
];

describe.runIf(POKED)('the status poke runs, against their snapshots', () => {
    it('reads the status the HUD showed for each poked byte', () => {
        const runs = (POKED ?? '').split(path.delimiter);
        expect(runs).toHaveLength(POKE_RUNS.length);
        POKE_RUNS.forEach(({ snapshots: count, seen }, run) => {
            const dir = runs[run] ?? '';
            expect(fs.existsSync(path.join(dir, POKES_FILE)), dir).toBe(true);
            const all = snapshots(dir);
            expect(all, dir).toHaveLength(count);
            const ram = new Map(all);
            expect(
                seen.map(([frame]) => {
                    const state = cvlodSource.createSession(rdramMemory(ram.get(frame) ?? new Uint8Array(), 'ND4E.0'))?.poll();
                    const status = state?.counters?.status;
                    return [frame, ram.get(frame)?.[A.status & 0x1fffffff], state?.phase, status === undefined ? undefined : STATUS_NAMES[String(status)]];
                }),
                dir,
            ).toEqual(seen);
        });
    });
});

/*
 * The HUD poke runs of 2026-12-08 (nothing from them is committed): CVLOD_HUD_POKE_SNAPSHOTS=<the
 * four folders of TAS 10360S replayed in BizHawk 2.9.1 by `gameslate drive tas --poke-file`, on
 * Foggy Lake, split by the path delimiter, in this order: `verify/castlevania-legacy-of-darkness-hud.pokes`,
 * `-redraw.pokes`, `-redraw-knife.pokes`, `-redraw-holy-water.pokes`>. These frames are poked on
 * purpose: each row is what BizHawk's screenshot showed in the sub-weapon box and on the clock
 * face. The box's digit is checked only after the TAS's red jewel pickup (by 1480), the event
 * that redraws it: a poked power-up byte alone left the digit as it was (the first run's axe read
 * 1 with the byte at 1), so that run's digits prove nothing and aren't rows.
 */
const HUD_POKED = process.env.CVLOD_HUD_POKE_SNAPSHOTS;

/* per run: its snapshot count, and frames with the sub-weapon's name, the box's digit (null: not redrawn) and the clock fact */
const HUD_POKE_RUNS: { snapshots: number; seen: [frame: string, subWeapon: string, digit: number | null, clock: string][] }[] = [
    {
        /* the sub-weapon held 2, 3, 1 then 4 from 1700, 2090, 2480 and 2870; the clock 06:00, 12:00, 18:00 and 03:30 from 1700, 2000, 2300 and 2600 */
        snapshots: 48,
        seen: [
            ['001500', 'None', null, 'time of day 00:06 (night)'] /* unpoked: the moon, the minute hand near 1 */,
            ['001860', 'Holy water', null, 'time of day 06:01 (day)'] /* the bottle; the sun, hour hand at 6, minute hand up; 06:01 though the minute is held at 0: the hold is rewritten once a frame, after the snapshot, so the game's own tick shows between rewrites */,
            ['002050', 'Holy water', null, 'time of day 12:00 (day)'] /* both hands up */,
            ['002180', 'Cross', null, 'time of day 12:00 (day)'],
            ['002340', 'Cross', null, 'time of day 18:00 (night)'] /* the moon, hour hand at 6 */,
            ['002570', 'Knife', null, 'time of day 18:00 (night)'],
            ['002640', 'Knife', null, 'time of day 03:30 (night)'] /* hour hand at 3, minute hand down */,
            ['002960', 'Axe', null, 'time of day 03:30 (night)'],
        ],
    },
    {
        /* the cross with the byte at 2 from 1300; the clock 05:58 at 1700 and 17:58 at 2000, then left to run */
        snapshots: 32,
        seen: [
            ['001450', 'Cross', null, 'time of day 00:05 (night)'] /* no digit drawn before the pickup */,
            ['001480', 'Cross', 3, 'time of day 00:06 (night)'] /* jewels 0 to 5: the digit drawn */,
            ['001600', 'Cross', 3, 'time of day 00:08 (night)'],
            ['001730', 'Cross', 3, 'time of day 05:59 (night)'],
            ['001775', 'Cross', 3, 'time of day 06:00 (day)'] /* the sun (at 1750, 06:00, the moon still: the icon lags) */,
            ['002030', 'Cross', 3, 'time of day 17:59 (day)'],
            ['002075', 'Cross', 3, 'time of day 18:00 (night)'] /* the moon (at 2050 the sun still) */,
        ],
    },
    {
        /* the knife with the byte at 1 from 1300 */
        snapshots: 9,
        seen: [
            ['001480', 'Knife', 2, 'time of day 00:06 (night)'],
            ['001600', 'Knife', 2, 'time of day 00:08 (night)'],
        ],
    },
    {
        /* holy water with the byte at 2 from 1300 */
        snapshots: 9,
        seen: [
            ['001480', 'Holy water', 3, 'time of day 00:06 (night)'],
            ['001600', 'Holy water', 3, 'time of day 00:08 (night)'],
        ],
    },
];

describe.runIf(HUD_POKED)('the HUD poke runs, against their snapshots', () => {
    it('reads the sub-weapon, its digit and the clock as the HUD drew them', () => {
        const runs = (HUD_POKED ?? '').split(path.delimiter);
        expect(runs).toHaveLength(HUD_POKE_RUNS.length);
        HUD_POKE_RUNS.forEach(({ snapshots: count, seen }, run) => {
            const dir = runs[run] ?? '';
            expect(fs.existsSync(path.join(dir, POKES_FILE)), dir).toBe(true);
            const all = snapshots(dir);
            expect(all, dir).toHaveLength(count);
            const ram = new Map(all);
            expect(
                seen.map(([frame, , digit]) => {
                    const state = cvlodSource.createSession(rdramMemory(ram.get(frame) ?? new Uint8Array(), 'ND4E.0'))?.poll();
                    const subWeapon = state?.counters?.subWeapon;
                    const read = state?.counters?.powerUp ?? null;
                    const facts = state === undefined || state === null ? [] : (cvlodPack.describeState?.(state) ?? []);
                    return [frame, subWeapon === undefined ? undefined : SUB_WEAPON_NAMES[String(subWeapon)], digit === null ? null : read, facts[4]];
                }),
                dir,
            ).toEqual(seen);
        });
    });
});

/*
 * The item poke runs of 2026-12-08 (nothing from them is committed): CVLOD_ITEM_POKE_SNAPSHOTS=<the
 * three folders of TAS 10360S replayed in BizHawk 2.9.1 by `gameslate drive tas --poke-file`, resumed
 * at 9000 on Forest of Silence with the recipe in each file's header from 9020, split by the path
 * delimiter, in this order: `verify/castlevania-legacy-of-darkness-items.pokes`, `-items-all.pokes`, `-items-older.pokes`>.
 * These frames are poked on purpose: each row is the item panel's five rows on BizHawk's screenshot,
 * the name (as the panel writes it) and its ×N.
 */
const ITEM_POKED = process.env.CVLOD_ITEM_POKE_SNAPSHOTS;

/* per run: its snapshot count, whether the panel was scrolled to its end, and the rows seen at frames */
const ITEM_POKE_RUNS: { snapshots: number; scrolled: boolean; seen: [frame: string, rows: [label: string, count: number][]][] }[] = [
    {
        snapshots: 21,
        scrolled: false,
        seen: [
            [
                '009264',
                [
                    ['Roast chicken', 4],
                    ['Healing kit', 5],
                    ['Purifying', 6],
                    ['Special1', 1],
                    ['Special2', 2],
                ],
            ],
        ],
    },
    {
        snapshots: 99,
        scrolled: true,
        seen: [
            [
                '009268',
                [
                    ['Cure ampoule', 7],
                    ['PowerUp', 8],
                    ['Special3', 2],
                    ['The contract', 13],
                    ['Magical Nitro', 14],
                ],
            ],
            [
                '009574',
                [
                    ['Mandragora', 15],
                    ['Oldreys Diary', 19],
                    ['Crest Half A', 20],
                    ['Crest Half B', 21],
                    ['Rose Brooch', 22],
                ],
            ],
            [
                '009744',
                [
                    ['Archives key', 23],
                    ['Left Tower Key', 24],
                    ['Storeroom Key', 25],
                    ['Garden Key', 26],
                    ['Copper Key', 27],
                ],
            ],
            [
                '009914',
                [
                    ['Chamber Key', 28],
                    ['Execution Key', 29],
                    ['Rose Garden key', 31],
                    ['Thorn Key', 32],
                    ['Clocktower Key C', 33],
                ],
            ],
            [
                '010016',
                [
                    ['Thorn Key', 32],
                    ['Clocktower Key C', 33],
                    ['Art Tower Key 1', 35],
                    ['Wall Key', 38],
                    ['Clocktower Key A', 40],
                ],
            ],
        ],
    },
    {
        snapshots: 45,
        scrolled: true,
        seen: [
            [
                '009268',
                [
                    ['Roast beef', 4],
                    ['Sun card', 16],
                    ['Moon card', 17],
                    ['Winch Lever', 18],
                    ['Deck Key', 30],
                ],
            ],
            [
                '009574',
                [
                    ['Clocktower Key D', 34],
                    ['Art Tower Key 2', 36],
                    ['Control Room Key', 37],
                    ['Clocktower Key E', 39],
                    ['Clocktower Key B', 41],
                ],
            ],
        ],
    },
];

describe.runIf(ITEM_POKED)('the item poke runs, against their snapshots', () => {
    it('reads each count the item panel listed under its name, and no item it left out', () => {
        const runs = (ITEM_POKED ?? '').split(path.delimiter);
        expect(runs).toHaveLength(ITEM_POKE_RUNS.length);
        ITEM_POKE_RUNS.forEach(({ snapshots: count, scrolled, seen }, run) => {
            const dir = runs[run] ?? '';
            expect(fs.existsSync(path.join(dir, POKES_FILE)), dir).toBe(true);
            const all = snapshots(dir);
            expect(all, dir).toHaveLength(count);
            const ram = new Map(all);
            const states = seen.map(([frame]) => cvlodSource.createSession(rdramMemory(ram.get(frame) ?? new Uint8Array(), 'ND4E.0'))?.poll());
            expect(
                seen.map(([frame, rows], i) => [
                    frame,
                    rows.map(([label]) => {
                        const item = ITEMS.find(row => row.label === label);
                        return [label, item === undefined ? undefined : states[i]?.counters?.[`${item.id}-count`]];
                    }),
                ]),
                dir,
            ).toEqual(seen);
            /* scrolled to the end, the panel listed every item the pack reads as carried */
            if (scrolled) {
                const listed = new Set(seen.flatMap(([, rows]) => rows.map(([label]) => label)));
                const carried = (states.at(-1)?.inventory ?? []).map(id => ITEMS.find(row => row.id === id)?.label);
                expect(carried.sort(), dir).toEqual([...listed].sort());
            }
        });
    });
});

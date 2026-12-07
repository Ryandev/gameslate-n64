import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, PLAYER_MODEL as PM } from './addresses.js';
import { ITEM_READ_BYTES, ITEM_READ_START, ITEMS } from './items.js';
import { cvlodPack, placeName } from './pack.js';
import { type CvlodRaw, cvlodSource, cvlodState, locationOf } from './source.js';
import { console64 } from '../fake-console.js';

const NO_ITEMS: Record<string, number> = Object.fromEntries(ITEMS.map(item => [item.id, 0]));
const NO_ITEM_COUNTS = Object.fromEntries(ITEMS.map(item => [`${item.id}-count`, 0]));
/* the counters every stage sends besides health and jewels, at raw()'s defaults */
const BASE = { subWeapon: 0, hour: 8, minute: 0, ...NO_ITEM_COUNTS };

/* a poll's raw values in a room, with no player model unless given */
const raw = (over: Partial<CvlodRaw>): CvlodRaw => ({
    titleScene: 0,
    map: 0x00,
    currentMap: over.map ?? 0x00,
    health: 10000,
    jewels: 0,
    subWeapon: 0,
    powerUp: 0,
    hour: 8,
    minute: 0,
    items: NO_ITEMS,
    player: null,
    ...over,
});

/* TAS 10360S, frame 42000: The Outer Wall, the player model's position and yaw */
const OUTER_WALL = { x: 1133.4423828125, y: 359.1529541015625, z: 810.96435546875, yaw: 0xb873 };

describe('Castlevania: Legacy of Darkness', () => {
    /* TAS 10360S, frame 28518: Castle Wall's left tower, the bar at 44%, 53 jewels on the HUD */
    it('reads the stage, health and jewels', () => {
        expect(cvlodState(raw({ titleScene: 0, map: 0x01, health: 4445, jewels: 53 }), 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'castle-wall',
            position: null,
            objectives: {},
            flags: {},
            counters: { health: 4445, jewels: 53, ...BASE },
            inventory: [],
        });
    });

    /* TAS 10360S: the counts the watch caught on Castle Wall and after (addresses.ts `items`) */
    it.each([
        /* 23638: the first Sun card */
        [{ 'sun-card': 1 }, ['sun-card'], 'carrying Sun card ×1'],
        /* 24467: both cards twice, and the Winch lever */
        [{ 'sun-card': 2, 'moon-card': 2, 'winch-lever': 1 }, ['sun-card', 'moon-card', 'winch-lever'], 'carrying Sun card ×2, Moon card ×2, Winch lever ×1'],
        /* 48034: a Sun card left, the Roast beef, and Art Tower Key 2 */
        [{ 'roast-beef': 1, 'sun-card': 1, 'art-tower-key-2': 1 }, ['roast-beef', 'sun-card', 'art-tower-key-2'], 'carrying Roast beef ×1, Sun card ×1, Art Tower Key 2 ×1'],
        [{}, [], 'carrying none of the items GameSlate reads'],
    ])('reads the items %o as carried %o', (held, inventory, fact) => {
        const items: Record<string, number> = { ...NO_ITEMS, ...held };
        const state = cvlodState(raw({ map: 0x02, items }), 0);
        expect(state.inventory).toEqual(inventory);
        expect(state.counters).toMatchObject(Object.fromEntries(ITEMS.map(item => [`${item.id}-count`, items[item.id]])));
        expect(cvlodPack.describeState?.(state)?.[4]).toBe(fact);
    });

    it('refuses an item row with no count read', () => {
        const { 'clocktower-key-b': _, ...missing } = NO_ITEMS;
        expect(() => cvlodState(raw({ items: missing }), 0)).toThrow(/no count read for clocktower-key-b/);
    });

    it('files the keys apart from the items', () => {
        expect(cvlodPack.catalogue.items.filter(item => item.category === 'key').map(item => item.label)).toEqual([
            'Clocktower Key D',
            'Art Tower Key 2',
            'Control Room Key',
            'Clocktower Key E',
            'Clocktower Key B',
        ]);
    });

    /* the pause menu's clock: 11:08 at 28012, 01:26 at 46094, 06:20 at 47274 */
    it.each([
        [11, 8, 'time of day 11:08'],
        [1, 26, 'time of day 01:26'],
        [6, 20, 'time of day 06:20'],
    ])('reads the clock %s:%s', (hour, minute, fact) => {
        const state = cvlodState(raw({ map: 0x02, hour, minute }), 0);
        expect(state.counters).toMatchObject({ hour, minute });
        expect(cvlodPack.describeState?.(state)?.[3]).toBe(fact);
    });

    it("skips a story scene's unused bytes, and the power-up digit with no sub-weapon", () => {
        expect(cvlodState(raw({ map: 0x2d, hour: 0xffff, minute: 0xffff, subWeapon: 0xffff, powerUp: 0xff, health: 0xffff }), 0)).toMatchObject({
            phase: 'cutscene',
            counters: {},
        });
        expect(cvlodState(raw({ subWeapon: 0, powerUp: 3 }), 0).counters).not.toHaveProperty('powerUp');
    });

    /* TAS 10360S, frame 23 (before the title byte is set at 26): every byte reads 0 */
    it('reads the boot frames before the title as play with nothing held', () => {
        const boot = raw({ map: 0, health: 0, hour: 0, minute: 0 });
        expect(cvlodState(boot, 0)).toMatchObject({ phase: 'in_stage', locationId: 'forest-of-silence', inventory: [], counters: { health: 0, subWeapon: 0, hour: 0, minute: 0 } });
    });

    /* hand-made stage states missing what the source always sends: describeState refuses them */
    it.each([
        ['the clock', 'hour', /the game's clock/],
        ['a held item\'s count', 'sun-card-count', /Sun card is carried without a count/],
        ['the power-up digit', 'powerUp', /a sub-weapon has a power-up digit/],
        ['the sub-weapon', 'subWeapon', /a stage has a sub-weapon box/],
    ])('refuses to describe a stage without %s', (_what, drop, error) => {
        const state = cvlodState(raw({ map: 0x02, subWeapon: 4, items: { ...NO_ITEMS, 'sun-card': 1 } }), 0);
        const counters = Object.fromEntries(Object.entries(state.counters ?? {}).filter(([id]) => id !== drop));
        expect(() => cvlodPack.describeState?.({ ...state, counters })).toThrow(error);
    });

    it('refuses to describe a stage whose items were not read', () => {
        const { inventory: _, ...state } = cvlodState(raw({ map: 0x02 }), 0);
        expect(() => cvlodPack.describeState?.(state)).toThrow(/items read/);
    });

    it('refuses a clock past 23:59', () => {
        expect(() => cvlodState(raw({ hour: 24 }), 0)).toThrow(/no time of day/);
        expect(() => cvlodState(raw({ minute: 60 }), 0)).toThrow(/no time of day/);
    });

    it('pins the item read to the TAS-named rows: first to last, in one read', () => {
        expect([ITEM_READ_START.toString(16), ITEM_READ_BYTES]).toEqual(['801cab4b', 0x26]);
    });

    it('pins each item to the byte the TAS named it from', () => {
        expect(ITEMS.map(item => [item.id, item.address.toString(16)])).toEqual([
            ['roast-beef', '801cab4b'],
            ['sun-card', '801cab57'],
            ['moon-card', '801cab58'],
            ['winch-lever', '801cab59'],
            ['clocktower-key-d', '801cab69'],
            ['art-tower-key-2', '801cab6b'],
            ['control-room-key', '801cab6c'],
            ['clocktower-key-e', '801cab6e'],
            ['clocktower-key-b', '801cab70'],
        ]);
    });

    /* TAS 10360S: an empty box to 6000; the axe with 1 (7277), 2 (15000), 3 (34796) in its corner */
    it.each([
        [0, 0, { subWeapon: 0 }, 'no sub-weapon'],
        [4, 0, { subWeapon: 4, powerUp: 1 }, 'sub-weapon: Axe, power-up 1 of 3'],
        [4, 1, { subWeapon: 4, powerUp: 2 }, 'sub-weapon: Axe, power-up 2 of 3'],
        [4, 2, { subWeapon: 4, powerUp: 3 }, 'sub-weapon: Axe, power-up 3 of 3'],
        /* one the run never held: its id, not a guessed name */
        [2, 0, { subWeapon: 2, powerUp: 1 }, 'sub-weapon: sub-weapon 2 (not named yet), power-up 1 of 3'],
    ])('reads sub-weapon %s at power-up %s as the HUD shows it', (subWeapon, powerUp, counters, fact) => {
        const state = cvlodState(raw({ map: 0x02, subWeapon, powerUp }), 0);
        expect(state.counters).toEqual({ health: 10000, jewels: 0, ...BASE, ...counters });
        expect(cvlodPack.describeState?.(state)?.[2]).toBe(fact);
    });

    it('names only the sub-weapons the run showed', () => {
        const counter = cvlodPack.catalogue.counters.find(c => c.id === 'subWeapon');
        expect(counter?.display).toEqual({ '0': 'None', '4': 'Axe' });
    });

    it('refuses a sub-weapon past the fourth and a power-up past the box\'s 3', () => {
        expect(() => cvlodState(raw({ subWeapon: 5 }), 0)).toThrow(/past the last/);
        expect(() => cvlodState(raw({ subWeapon: 4, powerUp: 3 }), 0)).toThrow(/past the box/);
    });

    it.each([
        [0x00, 'forest-of-silence', 'Forest of Silence'],
        [0x10, 'foggy-lake', 'Foggy Lake'],
        [0x2a, 'the-outer-wall', 'The Outer Wall'],
        [0x2e, 'castle-keep-final-battle', 'Castle Keep (final battle)'],
        /* another character's stage the run never visited */
        [0x09, 'area-0x09', 'An area not named yet (map 0x09)'],
        /* crossed for one dark frame, with no card */
        [0x19, 'area-0x19', 'An area not named yet (map 0x19)'],
        [0x2c, 'scene', 'A story scene'],
        [0x2d, 'scene', 'A story scene'],
    ])('names map %s as %s', (map, id, name) => {
        expect(locationOf(map)).toBe(id);
        expect(placeName(id)).toBe(name);
    });

    /* TAS 10360S: 0x2C from frame 26 (boot) to 1035 (player select), 0 from 1064 (Foggy Lake) on */
    it('reads the logo, title and player select as the title, without vitals', () => {
        const state = cvlodState(raw({ titleScene: 0x2c, map: 0x00, health: 10000, jewels: 0 }), 0);
        expect(state).toMatchObject({ phase: 'title', locationId: 'menus' });
        expect(state.counters).toEqual({});
        /* no item list is read: left out (not tracked), not "holds nothing" */
        expect(state).not.toHaveProperty('inventory');
        expect(cvlodPack.describeState?.(state)).toEqual(['Menus']);
    });

    it('reads the opening and ending scenes as cutscenes, without vitals', () => {
        const state = cvlodState(raw({ titleScene: 0, map: 0x2d, health: 10000, jewels: 0 }), 0);
        expect(state).toMatchObject({ phase: 'cutscene', locationId: 'scene' });
        expect(state.counters).toEqual({});
        expect(state).not.toHaveProperty('inventory');
        expect(cvlodPack.describeState?.(state)).toEqual(['A story scene']);
    });

    it('refuses a map id past the last stage, and health over a full bar', () => {
        expect(() => locationOf(0x2f)).toThrow(/past the last stage/);
        expect(() => cvlodState(raw({ titleScene: 0, map: 0x00, health: 10001, jewels: 0 }), 0)).toThrow(/over 10000/);
        expect(() => placeName('dracula-castle')).toThrow(/not a Legacy of Darkness place/);
    });

    it('polls ND4E.0 memory at the TAS-found addresses', () => {
        const c = console64('ND4E.0');
        c.write(A.map, 1, 0x23);
        c.write(A.health, 2, 6667);
        c.write(A.jewels, 1, 59);
        c.write(A.currentMap, 1, 0x23);
        c.write(A.subWeapon, 2, 4);
        c.write(A.powerUp, 1, 2);
        c.write(A.hour, 2, 11);
        c.write(A.minute, 2, 8);
        c.write(A.items + 0x10, 1, 2);
        c.write(A.items + 0x11, 1, 1);
        c.write(A.items + 0x29, 1, 1);
        expect(cvlodSource.createSession(c.memory)?.poll()).toMatchObject({
            locationId: 'tower-of-ruins',
            position: null,
            counters: { health: 6667, jewels: 59, subWeapon: 4, powerUp: 3, hour: 11, minute: 8, 'sun-card-count': 2, 'moon-card-count': 1, 'clocktower-key-b-count': 1 },
            inventory: ['sun-card', 'moon-card', 'clocktower-key-b'],
        });
    });

    /* TAS 10360S, frame 33000: Villa (0x03), the model at 0x802F0A38 */
    it("polls the player's model through its pointer", () => {
        const c = console64('ND4E.0');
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
        const c = console64('ND4E.0');
        c.write(A.playerModel, 4, 0x00123456);
        expect(() => cvlodSource.createSession(c.memory)?.poll()).toThrow(/outside RAM/);
        c.write(A.playerModel, 4, 0x807ffff0);
        expect(() => cvlodSource.createSession(c.memory)?.poll()).toThrow(/outside RAM/);
    });

    it("polls nothing while the player's model can't be read", () => {
        const c = console64('ND4E.0');
        const model = 0x802f0a38;
        c.write(A.playerModel, 4, model);
        const memory = { ...c.memory, read: (address: bigint, n: number) => (address === BigInt(model) ? null : c.memory.read(address, n)) };
        expect(cvlodSource.createSession(memory)?.poll()).toBeNull();
    });

    /* TAS 10360S: the title (0x2C) holds 0, then heap pointers (0x802EEA08 at frame 309), with no player */
    it("reads the title without the player's model", () => {
        const c = console64('ND4E.0');
        c.write(A.titleScene, 1, 0x2c);
        c.write(A.playerModel, 4, 0x00123456);
        expect(cvlodSource.createSession(c.memory)?.poll()).toMatchObject({ phase: 'title', position: null });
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

    it('has no position without a player model, in a story scene or on the title', () => {
        expect(cvlodState(raw({ map: 0x2a }), 0).position).toBeNull();
        expect(cvlodState(raw({ map: 0x2d, player: OUTER_WALL }), 0).position).toBeNull();
        expect(cvlodState(raw({ titleScene: 0x2c, map: 0x2a, player: OUTER_WALL }), 0).position).toBeNull();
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
        expect(evaluate(chip.when, cvlodState(raw({ titleScene: 0, map: 0x03, health, jewels: 0 }), 0))).toBe(shown ? 'met' : 'unmet');
    });

    it('describes a stage for the AI', () => {
        const state = cvlodState(raw({ titleScene: 0, map: 0x03, health: 6667, jewels: 77 }), 0);
        expect(cvlodPack.describeState?.(state)).toEqual([
            'Villa',
            'health 67%, 77 red jewels',
            'no sub-weapon',
            'time of day 08:00',
            'carrying none of the items GameSlate reads',
        ]);
    });
});

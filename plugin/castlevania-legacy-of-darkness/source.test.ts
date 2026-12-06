import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, PLAYER_MODEL as PM } from './addresses.js';
import { cvlodPack, placeName } from './pack.js';
import { type CvlodRaw, cvlodSource, cvlodState, locationOf } from './source.js';
import { console64 } from '../fake-console.js';

/* a poll's raw values in a room, with no player model unless given */
const raw = (over: Partial<CvlodRaw>): CvlodRaw => ({
    titleScene: 0,
    map: 0x00,
    currentMap: over.map ?? 0x00,
    health: 10000,
    jewels: 0,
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
            counters: { health: 4445, jewels: 53 },
        });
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
        expect(cvlodSource.createSession(c.memory)?.poll()).toMatchObject({
            locationId: 'tower-of-ruins',
            position: null,
            counters: { health: 6667, jewels: 59 },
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
        expect(cvlodPack.describeState?.(state)).toEqual(['Villa', 'health 67%, 77 red jewels']);
    });
});

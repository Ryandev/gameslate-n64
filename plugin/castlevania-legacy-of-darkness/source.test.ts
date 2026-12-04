import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A } from './addresses.js';
import { cvlodPack, placeName } from './pack.js';
import { cvlodSource, cvlodState, locationOf } from './source.js';
import { console64 } from '../fake-console.js';

describe('Castlevania: Legacy of Darkness', () => {
    /* TAS 10360S, frame 28518: Castle Wall's left tower, the bar at 44%, 53 jewels on the HUD */
    it('reads the stage, health and jewels', () => {
        expect(cvlodState({ titleScene: 0, map: 0x01, health: 4445, jewels: 53 }, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'castle-wall',
            position: null,
            inventory: [],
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
        const state = cvlodState({ titleScene: 0x2c, map: 0x00, health: 10000, jewels: 0 }, 0);
        expect(state).toMatchObject({ phase: 'title', locationId: 'menus' });
        expect(state.counters).toEqual({});
        expect(cvlodPack.describeState?.(state)).toEqual(['Menus']);
    });

    it('reads the opening and ending scenes as cutscenes, without vitals', () => {
        const state = cvlodState({ titleScene: 0, map: 0x2d, health: 10000, jewels: 0 }, 0);
        expect(state).toMatchObject({ phase: 'cutscene', locationId: 'scene' });
        expect(state.counters).toEqual({});
        expect(cvlodPack.describeState?.(state)).toEqual(['A story scene']);
    });

    it('refuses a map id past the last stage, and health over a full bar', () => {
        expect(() => locationOf(0x2f)).toThrow(/past the last stage/);
        expect(() => cvlodState({ titleScene: 0, map: 0x00, health: 10001, jewels: 0 }, 0)).toThrow(/over 10000/);
        expect(() => placeName('dracula-castle')).toThrow(/not a Legacy of Darkness place/);
    });

    it('polls ND4E.0 memory at the TAS-found addresses', () => {
        const c = console64('ND4E.0');
        c.write(A.map, 1, 0x23);
        c.write(A.health, 2, 6667);
        c.write(A.jewels, 1, 59);
        expect(cvlodSource.createSession(c.memory)?.poll()).toMatchObject({
            locationId: 'tower-of-ruins',
            counters: { health: 6667, jewels: 59 },
        });
    });

    it.each([
        [3333, true],
        [3334, false],
        [10000, false],
    ])('offers the healing chip at health %s: %s', (health, shown) => {
        const chip = cvlodPack.catalogue.chips.find(c => c.id === 'low-health');
        if (!chip?.when) throw new Error('the pack has a low-health chip');
        expect(evaluate(chip.when, cvlodState({ titleScene: 0, map: 0x03, health, jewels: 0 }, 0))).toBe(shown ? 'met' : 'unmet');
    });

    it('describes a stage for the AI', () => {
        const state = cvlodState({ titleScene: 0, map: 0x03, health: 6667, jewels: 77 }, 0);
        expect(cvlodPack.describeState?.(state)).toEqual(['Villa', 'health 67%, 77 red jewels']);
    });
});

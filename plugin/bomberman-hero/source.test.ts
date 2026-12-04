import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A } from './addresses.js';
import { bhPack } from './pack.js';
import { bhSource, bhState, type BhRaw } from './source.js';
import { console64 } from '../fake-console.js';

/* TAS 8700S, frame 5000: the bar at 4 of 4, the HUD's bombs 3, fire 2, 26 gems, score 03500 */
const RAW: BhRaw = { health: 4, healthMax: 4, bombs: 2, fire: 1, gems: 26, scoreTenths: 350 };

describe('Bomberman Hero', () => {
    it('reads the HUD: bombs and fire as shown (one more than stored), the score in tens', () => {
        expect(bhState(RAW, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'playing',
            position: null,
            inventory: [],
            objectives: {},
            flags: {},
            counters: { health: 4, healthMax: 4, bombs: 3, fire: 2, gems: 26, score: 3500 },
        });
    });

    it('refuses health past the bar, and bombs or fire past one digit', () => {
        expect(() => bhState({ ...RAW, health: 5 }, 0)).toThrow(/isn't a health bar/);
        /* the bar starts at 4 and only grows: 0 of 0 is cleared memory, not a HUD */
        expect(() => bhState({ ...RAW, health: 0, healthMax: 0 }, 0)).toThrow(/isn't a health bar/);
        expect(() => bhState({ ...RAW, health: 3, healthMax: 3 }, 0)).toThrow(/isn't a health bar/);
        expect(() => bhState({ ...RAW, bombs: 9 }, 0)).toThrow(/past the HUD's 9/);
        expect(() => bhState({ ...RAW, fire: 9 }, 0)).toThrow(/past the HUD's 9/);
        expect(bhState({ ...RAW, bombs: 8, fire: 8 }, 0).counters).toMatchObject({ bombs: 9, fire: 9 });
    });

    it("refuses a score past the HUD's five digits", () => {
        expect(bhState({ ...RAW, scoreTenths: 9999 }, 0).counters?.score).toBe(99990);
        expect(() => bhState({ ...RAW, scoreTenths: 10000 }, 0)).toThrow(/five digits/);
    });

    it('polls NBDE.0 memory at the TAS-found addresses', () => {
        const c = console64('NBDE.0');
        /* TAS 8700S, frame 15000: 4 of 4, bombs 4 and fire 3 on the HUD, 57 gems, score 01350 */
        c.write(A.health, 1, 4);
        c.write(A.healthMax, 1, 4);
        c.write(A.bombs, 1, 3);
        c.write(A.fire, 1, 2);
        c.write(A.gems, 1, 57);
        c.write(A.scoreTenths, 2, 135);
        expect(bhSource.createSession(c.memory)?.poll()?.counters).toEqual({
            health: 4,
            healthMax: 4,
            bombs: 4,
            fire: 3,
            gems: 57,
            score: 1350,
        });
    });

    it('refuses cleared memory rather than reading it as play', () => {
        expect(() => bhSource.createSession(console64('NBDE.0').memory)?.poll()).toThrow(/isn't a health bar/);
    });

    it('polls nothing while memory cannot be read', () => {
        const memory = { ...console64('NBDE.0').memory, read: () => null };
        expect(bhSource.createSession(memory)?.poll()).toBeNull();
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

    it('describes the HUD for the AI', () => {
        expect(bhPack.describeState?.(bhState(RAW, 0))).toEqual([
            'health 4/4, 3 bombs, fire 2, 26 gems, score 3500',
        ]);
    });
});

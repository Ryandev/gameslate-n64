import { evaluate } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { console64 } from '../fake-console.js';
import { ADDRESSES as A, LEVELS_OPEN_BYTES } from './addresses.js';
import { placeName, ssvPack } from './pack.js';
import { ssvSource, ssvState, type SsvRaw } from './source.js';

/* the replay at frame 62500: Jungle Doldrums, 4750 on the HUD, these 14 levels' bytes on */
const OPEN_AT_62500 = [0, 1, 2, 3, 4, 5, 6, 7, 0x0a, 0x0b, 0x0c, 0x0d, 0x11, 0x12];
const openBytes = (on: readonly number[]) => Array.from({ length: LEVELS_OPEN_BYTES }, (_, i) => (on.includes(i) ? 1 : 0));
const LEVEL: SsvRaw = { level: 0x13, score: 4750, levelsOpen: openBytes(OPEN_AT_62500) };

describe('Space Station Silicon Valley', () => {
    it('reads a level: its place, score and the levels open', () => {
        expect(ssvState(LEVEL, 0)).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 0 },
            locationId: 'level-19',
            position: null,
            inventory: [],
            objectives: {},
            flags: {},
            counters: { score: 4750, levelsOpen: 14 },
        });
    });

    it.each([
        ['the intro', 0x24, 'title', 'intro'],
        ['bank select', 0x00, 'menu', 'bank-select'],
    ])('reads %s', (_, level, phase, locationId) => {
        const state = ssvState({ ...LEVEL, level }, 0);
        expect(state).toMatchObject({ phase, locationId });
        expect(state.counters).toEqual({});
    });

    it.each([
        ['a level byte with no level (0x20)', { level: 0x20 }, /level byte 0x20/],
        ['a glitch level (0x21)', { level: 0x21 }, /level byte 0x21/],
        ['the credits, which the replay ended before (0x23 in the leads)', { level: 0x23 }, /level byte 0x23/],
        ['a level-open byte that is not 0 or 1', { levelsOpen: openBytes([]).map((b, i) => (i === 5 ? 2 : b)) }, /byte 5 is 2/],
        ['a short level-open table', { levelsOpen: [1, 1] }, /2 level-open bytes/],
    ])('refuses %s', (_, change, message) => {
        expect(() => ssvState({ ...LEVEL, ...change }, 0)).toThrow(message);
    });

    it('polls NSVE.0 memory at the addresses', () => {
        const c = console64('NSVE.0');
        c.write(A.level, 1, 0x0c);
        c.write(A.score, 4, 2850);
        [0, 1, 2, 3, 4, 5, 6, 7, 0x0a, 0x0b, 0x15].forEach(i => c.write(A.levelsOpen + i, 1, 1));
        expect(ssvSource.createSession(c.memory)?.poll()).toMatchObject({
            phase: 'in_stage',
            locationId: 'level-12',
            counters: { score: 2850, levelsOpen: 11 },
        });
    });

    it('reads the score unsigned, as the HUD counts it', () => {
        const c = console64('NSVE.0');
        c.write(A.level, 1, 0x01);
        c.write(A.score, 4, -1);
        expect(ssvSource.createSession(c.memory)?.poll()?.counters?.score).toBe(0xffffffff);
    });

    it('polls the last level\'s open byte, and not the GameShark code\'s byte past it', () => {
        const c = console64('NSVE.0');
        c.write(A.level, 1, 0x1f);
        c.write(A.levelsOpen + LEVELS_OPEN_BYTES - 1, 1, 1);
        c.write(A.levelsOpen + LEVELS_OPEN_BYTES, 1, 7);
        expect(ssvSource.createSession(c.memory)?.poll()?.counters).toEqual({ score: 0, levelsOpen: 1 });
    });

    it.each(Object.entries(A))('polls nothing while %s cannot be read', (_, address) => {
        const { memory } = console64('NSVE.0');
        const partial = { ...memory, read: (at: bigint, n: number) => (at === BigInt(address) ? null : memory.read(at, n)) };
        expect(ssvSource.createSession(partial)?.poll()).toBeNull();
    });

    it.each([
        ['in a level', 0x13, 'met'],
        ['not on the intro', 0x24, 'unknown'],
        ['not on bank select', 0x00, 'unknown'],
    ])('offers the level chip %s', (_, level, expected) => {
        const chip = ssvPack.catalogue.chips.find(c => c.id === 'level-help');
        if (!chip?.when) throw new Error('the pack has a level chip');
        expect(evaluate(chip.when, ssvState({ ...LEVEL, level }, 0))).toBe(expected);
    });

    it('refuses a bad level-open table outside a level too', () => {
        const levelsOpen = openBytes([]).map((b, i) => (i === 5 ? 2 : b));
        expect(() => ssvState({ ...LEVEL, level: 0x24, levelsOpen }, 0)).toThrow(/byte 5 is 2/);
    });

    it('names places, and refuses one it does not know', () => {
        expect(placeName('level-01')).toBe('Smashing Start');
        expect(placeName('level-31')).toBe('Big Celebration Parade');
        expect(placeName('bank-select')).toBe('Bank select');
        expect(() => placeName('level-32')).toThrow(/not a Space Station Silicon Valley place/);
    });

    it('describes a level and the menus for the AI', () => {
        expect(ssvPack.describeState?.(ssvState(LEVEL, 0))).toEqual(['Jungle Doldrums', 'score 4750', '14 levels open']);
        expect(ssvPack.describeState?.(ssvState({ ...LEVEL, level: 0x24 }, 0))).toEqual(['The intro']);
        const state = ssvState(LEVEL, 0);
        expect(() => ssvPack.describeState?.({ ...state, counters: { score: 1 } })).toThrow(/open levels/);
    });
});

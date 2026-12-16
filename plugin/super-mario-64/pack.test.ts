import { describe, expect, it } from 'vitest';
import { sm64Pack } from './pack.js';

describe('DESIGN-09: Super Mario 64 star doors', () => {
    const section = sm64Pack.catalogue.reference?.find(s => s.id === 'star-doors');

    it('titles each door by what it opens, with the stars it takes on the Needs line', () => {
        expect(section?.entries.find(e => e.id === 'door-wf')).toMatchObject({ title: "Whomp's Fortress", needsText: '1 star' });
        expect(section?.entries.find(e => e.id === 'door-third-floor')).toMatchObject({ title: 'The third floor', needsText: '50 stars' });
        expect(section?.entries.every(e => !/\d/.test(e.title))).toBe(true);
    });

    it('says once that a door stays unlocked, and only the endless stairs carry a note', () => {
        expect(section?.intro).toMatch(/stays unlocked/);
        expect(section?.entries.filter(e => e.notes !== undefined).map(e => e.id)).toEqual(['door-endless-stairs']);
    });
});

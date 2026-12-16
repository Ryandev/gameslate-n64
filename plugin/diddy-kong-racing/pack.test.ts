import { describe, expect, it } from 'vitest';
import { dkrPack } from './pack.js';

describe('DESIGN-10: Diddy Kong Racing balloon doors', () => {
    it("titles the boss doors by the race they open, with what it takes on the Needs line", () => {
        const entries = dkrPack.catalogue.reference?.find(s => s.id === 'balloon-doors')?.entries ?? [];
        expect(entries.find(e => e.id === 'boss')).toEqual({ id: 'boss', title: "The world's boss race", needsText: 'Four races won in that world' });
        expect(entries.find(e => e.id === 'rematch')).toMatchObject({ title: "The boss's second race", needsText: expect.stringMatching(/^\d+ balloons in that world, the silver coin balloons/) });
        expect(entries.find(e => e.id === 'rematch')?.notes).toBeUndefined();
    });
});

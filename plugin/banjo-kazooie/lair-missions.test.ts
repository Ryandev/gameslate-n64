import { describe, expect, it } from 'vitest';
import { CONSTANTS as C } from './addresses.js';
import { getCauldronStep, getRouteMission } from './lair-missions.js';

describe('Banjo-Kazooie lair missions', () => {
    it('refuses a route that has no mission', () => {
        expect(() => getRouteMission('nope')).toThrow(/lair route nope has no mission/);
    });

    it("refuses the unused cauldron pair's bit, which no setup file places", () => {
        expect(() => getCauldronStep(C.FILEPROG_4F_UNUSED_CAULDRON_1_ACTIVE)).toThrow(/is no warp cauldron's/);
    });

    it("reads the last bit as pair 4's second cauldron", () => {
        expect(getCauldronStep(C.FILEPROG_52_YELLOW_CAULDRON_2_ACTIVE)).toMatchObject({ pair: 4, cauldron: 2 });
    });
});

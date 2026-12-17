import { getCounterView, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { kirby64Pack } from './pack.js';

const stateWith = (counters: Record<string, number>): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId: 'menus',
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    counters,
});

describe('Kirby 64 file percent', () => {
    it('shows the file percent as a percent (the save holds 0..100), not as a count out of 100', () => {
        const counter = kirby64Pack.catalogue.counters.find(c => c.id === 'percent');
        expect(counter).toBeDefined();
        if (!counter) return;
        expect(getCounterView(counter, stateWith({ percent: 37 }))?.text).toBe('37%');
        expect(getCounterView(counter, stateWith({ percent: 100 }))?.text).toBe('100%');
    });
});

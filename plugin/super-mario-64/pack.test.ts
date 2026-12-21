import { createEvaluationContext, evaluate, getMissionReach, spoilerView, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { CAP_COURSES_SECTION, sm64Pack } from './pack.js';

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

describe('DESIGN-13: Super Mario 64 cap courses', () => {
    it('holds each cap course\'s star back on its own cap switch, under a heading naming no cap', () => {
        const capCourses = sm64Pack.catalogue.missions.filter(m => m.section === CAP_COURSES_SECTION);
        expect(capCourses.map(m => [m.id, m.title, m.group, m.revealWhen])).toEqual([
            ['star_cotmc_1', 'Cavern of the Metal Cap', 'side', { has: 'metal-cap' }],
            ['star_totwc_1', 'Tower of the Wing Cap', 'side', { has: 'wing-cap' }],
            ['star_vcutm_1', 'Vanish Cap under the Moat', 'side', { has: 'vanish-cap' }],
        ]);
        /* each gate is the one its cap's Ref entry (How to Play's) carries */
        const caps = sm64Pack.catalogue.reference.find(s => s.id === 'how_to_play')?.entries.filter(e => e.item?.endsWith('-cap'));
        expect(caps?.map(e => e.item)).toEqual(['wing-cap', 'metal-cap', 'vanish-cap']);
        for (const m of capCourses) expect(caps?.some(e => JSON.stringify(e.revealWhen) === JSON.stringify(m.revealWhen))).toBe(true);
        expect(sm64Pack.catalogue.missions.some(m => /Cap/.test(m.section ?? '') && m.section !== CAP_COURSES_SECTION)).toBe(false);
    });
});

describe('DESIGN-13: a cap course star found before its switch', () => {
    const state = (inventory: string[], flags: Record<string, boolean>): GameState => ({
        phase: 'in_stage',
        provenance: { source: 'ram', asOf: 0 },
        locationId: 'cotmc',
        position: null,
        inventory,
        objectives: {},
        flags,
        counters: {},
    });
    const star = sm64Pack.catalogue.missions.find(m => m.id === 'star_cotmc_1');

    it('is shown once collected, switch or not; held back while neither; shown once the switch is pressed', () => {
        expect(star).toBeDefined();
        if (!star?.revealWhen) throw new Error('no cap-course star gate');
        const gate = star.revealWhen;
        const view = (s: GameState) => {
            const ctx = createEvaluationContext(sm64Pack.catalogue, s);
            const reach = getMissionReach(star, s, ctx);
            const found = reach === 'reached' ? 'met' : reach === 'ahead' ? 'unmet' : 'unknown';
            return spoilerView('found', { found, safe: evaluate(gate, s, ctx), kind: 'title' });
        };
        expect(view(state([], { star_cotmc_1: true }))).toBe('shown');
        expect(view(state([], { star_cotmc_1: false }))).toBe('withheld');
        expect(view(state(['metal-cap'], { star_cotmc_1: false }))).toBe('shown');
    });
});

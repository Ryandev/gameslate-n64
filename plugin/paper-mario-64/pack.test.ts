import fs from 'node:fs';
import { checkCatalogue, evaluate, type GameState } from '@gameslate/sdk';
import { CONSTANTS as C } from './addresses.js';
import { describe, expect, it } from 'vitest';
import { pm64Pack } from './pack.js';
import { CHAPTERS } from './data.js';
import { PM64_STAR_SPIRITS } from './manual.js';

const mission = (id: string) => {
    const m = pm64Pack.catalogue.missions.find(x => x.id === id);
    if (!m) throw new Error(`no mission ${id}`);
    return m;
};

describe('DESIGN-03: Paper Mario side quests keep Where, Needs and Reward apart', () => {
    it("gives each side quest's Where, Needs and Reward on the mission's own lines, the Dojo's cards a tier a win, named as Items names them", () => {
        expect(mission('dojo')).toMatchObject({
            where: 'Toad Town',
            reward: [
                { count: 1, text: 'First Degree Card' },
                { count: 2, text: 'Second Degree Card' },
                { count: 3, text: 'Third Degree Card' },
                { count: 4, text: 'Fourth Degree Card' },
                { count: 5, text: 'Diploma' },
            ],
        });
        expect(mission('koopa_koot_credits')).toMatchObject({
            where: 'Koopa Village',
            needsText: "Koopa Koot's favors",
            reward: 'The Silver Credit, then the Gold Credit, for the Toad Town Playroom',
        });
        expect(mission('ultra_stone')).toMatchObject({ where: 'Lavalava Island, from Raphael the Raven', reward: 'Super Blocks can raise a partner to Ultra rank' });
        expect(checkCatalogue(pm64Pack.catalogue)).toEqual([]);
    });

    it('keeps steps to what to do, and no detail or Ref copy of the same facts', () => {
        expect(mission('dojo').steps?.map(s => s.label)).toEqual([
            'Beat Chan',
            'Beat Lee',
            'Beat The Master (1st form)',
            'Beat The Master (2nd form)',
            'Beat The Master (final form)',
        ]);
        expect(mission('koopa_koot_credits').steps?.map(s => s.label)).toEqual(['Silver Credit', 'Gold Credit']);
        for (const m of pm64Pack.catalogue.missions.filter(x => x.group === 'side')) {
            /* the place was the detail before missions had a Where line */
            expect(m.detail).toBeUndefined();
            for (const step of m.steps ?? []) expect(step.label).not.toMatch(/ for the |→|unlocks/);
        }
        expect(pm64Pack.catalogue.reference.map(s => s.id)).not.toContain('side_quests');
    });
});

describe('DESIGN-04: the README says which badges have no pin, and lists all 80 in the checklist', () => {
    it('limits the "no pin" line to pins', () => {
        const readme = fs.readFileSync(new URL('./README.md', import.meta.url), 'utf8');
        expect(readme).not.toMatch(/have no pin and no checklist entry/);
        expect(readme).toMatch(/36 of the 80 badges have no map pin/);
        expect(pm64Pack.catalogue.collectibles.find(c => c.id === 'badges')?.entries).toHaveLength(80);
    });
});

describe('Star Spirits on Items open the seven (design rule 12)', () => {
    const set = pm64Pack.catalogue.collectibles.find(s => s.id === 'star_spirits');
    const state = (spirits: number, story: number): GameState => ({
        phase: 'in_stage',
        provenance: { source: 'ram', asOf: 0 },
        locationId: 'mac_00',
        position: null,
        objectives: {},
        flags: {},
        counters: { starSpirits: spirits, story },
    });
    /* each row as the checklist reads it: ticked, and safe to name */
    const rows = (s: GameState) => (set?.entries ?? []).map(e => [e.name, e.collectedBy && evaluate(e.collectedBy, s), e.revealWhen && evaluate(e.revealWhen, s)]);

    it('is what the Star Spirits counter opens, the spirits in the order the chapters free them', () => {
        expect(set?.counter).toBe('starSpirits');
        expect(set?.entries?.map(e => e.name)).toEqual(['Eldstar', 'Mamar', 'Skolar', 'Muskular', 'Misstar', 'Klevar', 'Kalmar']);
        expect(new Set(set?.entries?.map(e => e.locationName))).toEqual(new Set(['Star Spirits']));
        expect(set?.entries?.[0]?.where).toBe('Freed at the end of Chapter 1: Koopa Bros. Fortress.');
        expect(set?.entries?.[6]?.where).toBe('Freed at the end of Chapter 7: Crystal Palace.');
    });

    /* each spirit's row against its own threshold: ticked from its count, named from its chapter's end */
    it.each(PM64_STAR_SPIRITS.map((id, i) => [id, i] as const))('%s: ticked at its count and not one short, named at its rescue and not before', (_, i) => {
        const end = CHAPTERS[i + 1]?.endsAt ?? Number.NaN;
        const row = (s: GameState) => rows(s)[i]?.slice(1);
        expect(row(state(i + 1, end))).toEqual(['met', 'met']);
        expect(row(state(i, end - 1))).toEqual(['unmet', 'unmet']);
    });

    it('ticks as many rows as the counter counts, and names a spirit only once its chapter has freed it', () => {
        /* the second spirit counted, the story just short of chapter 2's rescue value: seeded
         * apart, so a row ticked by the story or named by the counter fails */
        const s = state(2, C.STORY_CH2_STAR_SPIRIT_RESCUED - 1);
        expect(rows(s)).toEqual([
            ['Eldstar', 'met', 'met'],
            ['Mamar', 'met', 'unmet'],
            ['Skolar', 'unmet', 'unmet'],
            ['Muskular', 'unmet', 'unmet'],
            ['Misstar', 'unmet', 'unmet'],
            ['Klevar', 'unmet', 'unmet'],
            ['Kalmar', 'unmet', 'unmet'],
        ]);
        expect(rows(state(7, C.STORY_EPILOGUE)).every(([, got, named]) => got === 'met' && named === 'met')).toBe(true);
        expect(rows(state(0, C.STORY_CH1_STAR_SPIRIT_RESCUED - 1)).every(([, got, named]) => got === 'unmet' && named === 'unmet')).toBe(true);
    });
});

import fs from 'node:fs';
import { checkCatalogue } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { pm64Pack } from './pack.js';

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

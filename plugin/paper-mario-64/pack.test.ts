import fs from 'node:fs';
import { ReferenceSectionSchema } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { pm64Pack } from './pack.js';

const mission = (id: string) => {
    const m = pm64Pack.catalogue.missions.find(x => x.id === id);
    if (!m) throw new Error(`no mission ${id}`);
    return m;
};

describe('DESIGN-03: Paper Mario side quests keep Where, Needs and Reward apart', () => {
    const ref = pm64Pack.catalogue.reference?.find(s => s.id === 'side_quests');

    it('gives each side quest a mission detail of where it is only, and steps of what to do only', () => {
        expect(mission('dojo').detail).toBe('Toad Town');
        expect(mission('dojo').steps?.map(s => s.label)).toEqual([
            'Beat Chan',
            'Beat Lee',
            'Beat The Master (1st form)',
            'Beat The Master (2nd form)',
            'Beat The Master (final form)',
        ]);
        expect(mission('koopa_koot_credits').detail).toBe('Koopa Village');
        expect(mission('koopa_koot_credits').steps?.map(s => s.label)).toEqual(['Silver Credit', 'Gold Credit']);
        expect(mission('ultra_stone').detail).toBe('Lavalava Island, from Raphael the Raven');
        /* the steps already say where each upgrade is */
        expect(mission('boots_upgrades').detail).toBeUndefined();
        expect(mission('hammer_upgrades').detail).toBeUndefined();
        for (const m of pm64Pack.catalogue.missions.filter(x => x.group === 'side'))
            for (const text of [m.detail ?? '', ...(m.steps ?? []).map(s => s.label)]) expect(text).not.toMatch(/ for the |→|unlocks/);
    });

    it("puts what each one takes and gives on Ref's labelled lines, the Dojo's cards a tier a win, named as Items names them", () => {
        expect(ReferenceSectionSchema.safeParse(ref).success).toBe(true);
        const entry = (id: string) => ref?.entries.find(e => e.id === id);
        expect(entry('dojo')).toMatchObject({
            where: 'Toad Town',
            needsText: 'Beat Chan, then Lee, then The Master in each of his three forms',
            reward: [
                { count: 1, text: 'First Degree Card' },
                { count: 2, text: 'Second Degree Card' },
                { count: 3, text: 'Third Degree Card' },
                { count: 4, text: 'Fourth Degree Card' },
                { count: 5, text: 'Diploma' },
            ],
        });
        expect(entry('koopa_koot')).toMatchObject({ where: 'Koopa Village', reward: 'The Silver Credit, then the Gold Credit, for the Toad Town Playroom' });
        expect(entry('ultra_stone')).toMatchObject({ item: 'item_UltraStone', where: 'Lavalava Island, from Raphael the Raven', reward: 'Super Blocks can raise a partner to Ultra rank' });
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

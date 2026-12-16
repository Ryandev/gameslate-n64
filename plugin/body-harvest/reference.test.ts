import { checkCatalogue } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { bodyHarvestPack } from './pack.js';
import { PLACE_IDS, PLACES } from './places.js';
import { REFERENCE } from './reference.js';

const LEVELS = PLACE_IDS.filter(id => id !== 'frontend');
const LAYOUT = ['structure', 'processor', 'beacons', 'boss', 'crystals', 'artifacts'];
const rewardText = (reward: string | ReadonlyArray<{ text: string }> | undefined) => (reward === undefined ? [] : typeof reward === 'string' ? [reward] : reward.map(t => t.text));

const section = (id: string) => {
    const found = REFERENCE.find(s => s.id === id);
    if (!found) throw new Error(`no section ${id}`);
    return found;
};

describe("Body Harvest's reference", () => {
    it('is the pack\'s, and a valid catalogue with it', () => {
        expect(bodyHarvestPack.catalogue.reference).toBe(REFERENCE);
        expect(checkCatalogue(bodyHarvestPack.catalogue)).toEqual([]);
        expect(REFERENCE.map(s => s.id)).toEqual(['levels', 'vehicles', 'fighting']);
    });

    it('lists the five levels in order, by the names the status strip gives them', () => {
        const order = section('levels').entries.find(e => e.id === 'order');
        expect(order?.rows?.map(r => r.label)).toEqual(LEVELS.map(level => PLACES[level]));
        expect(order?.revealWhen).toBeUndefined();
    });

    it("gives each level its own notes, in order, after the order and layout entries", () => {
        const entries = section('levels').entries;
        expect(entries.map(e => e.id)).toEqual(['order', ...LAYOUT, ...LEVELS]);
        expect(entries.every(e => (e.notes?.length ?? 0) + (e.rows?.length ?? 0) + (e.where === undefined ? 0 : 1) > 0)).toBe(true);
    });

    /* the panel reads revealWhen as progress (an unmet entry is locked), and nothing read records the levels reached */
    it('locks no entry', () => {
        expect(REFERENCE.flatMap(s => s.entries.filter(e => e.revealWhen !== undefined).map(e => `${s.id}/${e.id}`))).toEqual([]);
    });

    it('names every weapon by the items page\'s name, and no number outside a name', () => {
        const text = REFERENCE.flatMap(s =>
            s.entries.flatMap(e => [e.title, e.where ?? '', e.needsText ?? '', ...rewardText(e.reward), ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])]),
        );
        /* the prose names no numbers (README, Limitations): only names hold digits, the Alpha 1's and the levels' years */
        const withoutNames = (t: string) => ['Alpha 1', ...Object.values(PLACES)].reduce((rest, name) => rest.replaceAll(name, ''), t);
        expect(text.filter(t => /\d/.test(withoutNames(t)))).toEqual([]);
        const weapons = section('fighting').entries.find(e => e.id === 'weapons');
        expect(weapons?.rows?.map(r => r.label)).toEqual(['Pistol', 'Shotgun, Rifle, Machine Gun', 'Rocket Launcher', 'TNT and Grenades', 'Sun Shield', "The level's alien weapon"]);
    });
});

describe('DESIGN-12: how a level is laid out, a part an entry', () => {
    it("puts the processors' and the chests' places on Where lines and what they give on Reward lines, all three as a tier", () => {
        const entries = section('levels').entries;
        expect(entries.find(e => e.id === 'processor')).toMatchObject({ where: expect.stringMatching(/stage's missions/), reward: expect.stringMatching(/^Destroyed: a gap in the wall/) });
        expect(entries.find(e => e.id === 'crystals')).toMatchObject({ where: expect.stringMatching(/chests inside buildings/), reward: [{ count: 3, text: expect.stringMatching(/alien weapon/) }] });
        expect(entries.find(e => e.id === 'artifacts')?.reward).toEqual([{ count: 3, text: "A rematch with that level's boss, from the save's options" }]);
        expect(entries.filter(e => LAYOUT.includes(e.id)).flatMap(e => e.notes ?? []).filter(n => /processor|crystals|artifacts/.test(n))).toEqual([]);
    });
});

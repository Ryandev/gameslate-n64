import { checkCatalogue } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { bodyHarvestPack } from './pack.js';
import { PLACE_IDS, PLACES } from './places.js';
import { REFERENCE } from './reference.js';

const LEVELS = PLACE_IDS.filter(id => id !== 'frontend');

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
        expect(entries.map(e => e.id)).toEqual(['order', 'structure', ...LEVELS]);
        expect(entries.every(e => (e.notes?.length ?? 0) + (e.rows?.length ?? 0) > 0)).toBe(true);
    });

    /* the panel reads revealWhen as progress (an unmet entry is locked), and nothing read records the levels reached */
    it('locks no entry', () => {
        expect(REFERENCE.flatMap(s => s.entries.filter(e => e.revealWhen !== undefined).map(e => `${s.id}/${e.id}`))).toEqual([]);
    });

    it('names every weapon by the items page\'s name, and no number outside a name', () => {
        const text = REFERENCE.flatMap(s => s.entries.flatMap(e => [e.title, ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])]));
        /* the prose names no numbers (README, Limitations): only names hold digits, the Alpha 1's and the levels' years */
        const withoutNames = (t: string) => ['Alpha 1', ...Object.values(PLACES)].reduce((rest, name) => rest.replaceAll(name, ''), t);
        expect(text.filter(t => /\d/.test(withoutNames(t)))).toEqual([]);
        const weapons = section('fighting').entries.find(e => e.id === 'weapons');
        expect(weapons?.rows?.map(r => r.label)).toEqual(['Pistol', 'Shotgun, Rifle, Machine Gun', 'Rocket Launcher', 'TNT and Grenades', 'Sun Shield', "The level's alien weapon"]);
    });
});

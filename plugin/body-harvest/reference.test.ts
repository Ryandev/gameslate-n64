import { checkCatalogue, evaluate, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { bodyHarvestPack } from './pack.js';
import { PLACE_IDS, PLACES } from './places.js';
import { REFERENCE } from './reference.js';

const at = (locationId: string): GameState => ({ provenance: { source: 'ram', asOf: 0 }, position: null, objectives: {}, flags: {}, phase: 'in_stage', locationId });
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

    it("shows a level's own notes in that level only", () => {
        const entries = section('levels').entries.filter(e => e.revealWhen !== undefined);
        expect(entries.map(e => e.id)).toEqual(LEVELS);
        for (const entry of entries) {
            if (!entry.revealWhen) throw new Error(`no reveal for ${entry.id}`);
            for (const place of PLACE_IDS) expect([entry.id, place, evaluate(entry.revealWhen, at(place))]).toEqual([entry.id, place, place === entry.id ? 'met' : 'unmet']);
            expect(entry.notes?.length).toBeGreaterThan(0);
        }
    });

    it('names every weapon by the items page\'s name, none left unresolved', () => {
        const text = REFERENCE.flatMap(s => s.entries.flatMap(e => [e.title, ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])]));
        expect(text.filter(t => /undefined|Weapon \d/.test(t))).toEqual([]);
        const weapons = section('fighting').entries.find(e => e.id === 'weapons');
        expect(weapons?.rows?.map(r => r.label)).toEqual(['Pistol', 'Shotgun, Rifle, Machine Gun', 'Rocket Launcher', 'TNT and Grenades', 'Sun Shield', "The level's alien weapon"]);
    });
});

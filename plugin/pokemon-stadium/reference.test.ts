import { describe, expect, it } from 'vitest';
import { stadiumPack } from './pack.js';
import { STADIUM_REFERENCE } from './reference.js';

const entry = (id: string) => STADIUM_REFERENCE[0]?.entries.find(e => e.id === id);

describe("Pokémon Stadium's reference", () => {
    it('is the pack catalogue reference: one modes section, open by default', () => {
        expect(stadiumPack.catalogue.reference).toBe(STADIUM_REFERENCE);
        expect(STADIUM_REFERENCE.map(s => [s.id, s.defaultOpen])).toEqual([['modes', true]]);
        expect(STADIUM_REFERENCE[0]?.entries.map(e => e.id)).toEqual(['cups', 'castle', 'mewtwo', 'game-paks']);
    });

    it("gives each cup its level rule as a row", () => {
        expect(entry('cups')?.rows?.map(r => r.label)).toEqual(['Pika Cup', 'Petit Cup', 'Poké Cup', 'Prime Cup']);
        expect(entry('cups')?.rows?.find(r => r.label === 'Poké Cup')?.detail).toMatch(/^Levels 50 to 55; the three picked may total 155 levels at most/);
        expect(entry('cups')?.rows?.find(r => r.label === 'Petit Cup')?.detail).toContain('total 80 levels at most');
        expect(entry('cups')?.notes?.[0]).toMatch(/pick three of them before each battle/);
    });

    it("lists the castle's leaders in badge order and says what opens VS Mewtwo", () => {
        expect(entry('castle')?.notes?.[0]).toContain('Brock, Misty, Lt. Surge, Erika, Koga, Sabrina, Blaine, Giovanni');
        expect(entry('mewtwo')?.notes?.[0]).toMatch(/every Stadium tournament is won .* and Gym Leader Castle is cleared/);
        expect(entry('game-paks')?.notes).toHaveLength(2);
        expect(entry('game-paks')?.notes?.[0]).toMatch(/^GB Tower/);
        /* no entry waits on a condition: nothing read says which cups are cleared */
        expect(STADIUM_REFERENCE[0]?.entries.filter(e => e.revealWhen)).toEqual([]);
    });
});

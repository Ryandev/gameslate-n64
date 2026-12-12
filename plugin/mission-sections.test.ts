import { describe, expect, it } from 'vitest';
import plugin from './live.js';

/*
 * A sentence every mission of a section would repeat is the section's note, said once under its
 * title (the core's MISSIONS-20, sdk 0.4.5): F-Zero X's "The save keeps the hardest class won…"
 * sat on every cup.
 */
const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter(Boolean);

/** The sentences every mission of a section (two or more, all with a detail) repeats. */
function repeated(pack: (typeof plugin.packs)[number]): string[] {
    const bySection = new Map<string, string[][]>();
    for (const m of pack.catalogue.missions) {
        if (m.section === undefined) continue;
        bySection.set(m.section, [...(bySection.get(m.section) ?? []), sentences(m.detail ?? '')]);
    }
    return [...bySection].flatMap(([section, details]) => {
        if (details.length < 2) return [];
        const [first = [], ...rest] = details;
        return first.filter(s => rest.every(d => d.includes(s))).map(s => `${section}: ${s}`);
    });
}

describe('SECTIONS-01: a sentence shared by a whole section is said once', () => {
    it.each(plugin.packs.map(p => [p.id, p] as const))('%s repeats no sentence on every mission', (_id, pack) => {
        expect(repeated(pack)).toEqual([]);
    });

    it.each([
        ['f-zero-x', 'Grand Prix', /hardest class won/],
        ['star-fox-64', 'Planets', /Falco, Slippy and Peppy still flying/],
        ['conkers-bad-fur-day', 'Chapters', /Chapters menu lists all/],
        ['wave-race-64', 'Championship', /qualify in every race/i],
        ['mario-kart-64', 'Extra (Mirror) Grand Prix', /gold trophy in every 150cc cup/],
    ])('%s says it under "%s", and no mission there says it again', (gameId, section, note) => {
        const catalogue = plugin.packs.find(p => p.id === gameId)?.catalogue;
        expect(catalogue?.missionSections?.find(s => s.section === section)?.note).toMatch(note);
        /* a detail that varies by mission (hit counts, scene counts) slips past the repeat test */
        const inSection = catalogue?.missions.filter(m => m.section === section) ?? [];
        expect(inSection.length).toBeGreaterThan(1);
        expect(inSection.filter(m => note.test(m.detail ?? '')).map(m => m.id)).toEqual([]);
    });
});

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { conkerPack } from './conkers-bad-fur-day/pack.js';

/*
 * A README's `## Caveats` (memory-offsets.md, the maintainer's 2026-12-16 decision: ship untested
 * with a caveat): before Limitations and pointing to it, a line for each thing shipped with a
 * known gap, "(untested)" on each value the decomp names but no screen has shown. The caveat
 * comes off only with a screen check recorded in Verification, in the same change.
 */

const PLUGIN = import.meta.dirname;
const readme = (game: string) => fs.readFileSync(path.join(PLUGIN, game, 'README.md'), 'utf8');

function caveatsOf(game: string): string[] {
    const text = readme(game);
    const start = text.indexOf('\n## Caveats\n');
    const end = text.indexOf('\n## Limitations\n');
    expect(start, game).toBeGreaterThan(0);
    expect(end, game).toBeGreaterThan(start);
    const caveats = text.slice(start, end);
    expect(caveats, game).toContain('](#limitations)');
    return caveats.split('\n- ').slice(1);
}

/* each game's caveats: the topic a line starts with, and whether it is marked untested */
const EXPECTED: Record<string, ReadonlyArray<readonly [topic: RegExp, untested: boolean]>> = {
    'conkers-bad-fur-day': [
        [/^\*\*Missions and the Save slot panel/, true],
        [/^\*\*The Ref's story so far and characters/, true],
        [/^\*\*Chocolate and Squirrel tails/, true],
        [/^\*\*Map and map pins/, false],
    ],
    'goldeneye-007': [
        [/^\*\*The stage's objectives in Missions and their map pins/, true],
        [/^\*\*Collected pickups on the map/, true],
        [/^\*\*17 objective pins/, false],
        [/^\*\*Enemies' health bars and the four bosses'/, true],
        [/^\*\*Items' best times and the Ref's story so far/, true],
    ],
    'castlevania-legacy-of-darkness': [
        [/^\*\*Exit, item and drop pins for Reinhardt, Carrie and Henry/, true],
        [/^\*\*Castle Keep's six drop pins hiding/, true],
        [/^\*\*Your position in the final battle's arena/, false],
        [/^\*\*Options/, true],
        [/^\*\*Reference: Stages/, true],
    ],
    'donkey-kong-64': [
        [/^\*\*Moves bought and Upgrades for every kong/, true],
        [/^\*\*When a checklist's row ticks/, false],
    ],
    'bomberman-hero': [
        [/^\*\*Checked against a TAS replay only/, false],
        [/^\*\*Gold bombs/, true],
        [/^\*\*Treasures/, false],
    ],
};

describe('DESIGN-05: what ships unverified says so in the README\'s Caveats', () => {
    it.each(Object.entries(EXPECTED))('%s: Caveats before Limitations, a line for each gap, "(untested)" where the decomp names it and no screen showed it', (game, expected) => {
        const items = caveatsOf(game);
        expect(items).toHaveLength(expected.length);
        for (const [topic, untested] of expected) {
            const found = items.filter(i => topic.test(i));
            expect(found, String(topic)).toHaveLength(1);
            expect(/\(untested\)/.test(found[0] ?? ''), String(topic)).toBe(untested);
        }
    });

    it('gives every README with a "not checked" feature row or an "unverified" read a Caveats section', () => {
        const games = fs.readdirSync(PLUGIN).filter(d => fs.existsSync(path.join(PLUGIN, d, 'README.md')));
        const needing = games.filter(g => /\| not checked \||[Uu]nverified/.test(readme(g)));
        expect(needing.length).toBeGreaterThan(0);
        expect(needing.filter(g => !readme(g).includes('\n## Caveats\n'))).toEqual([]);
        expect(needing.filter(g => !(g in EXPECTED))).toEqual([]);
    });

    it("Conker: the Chapters section's note tells the player what is still untested", () => {
        expect(conkerPack.catalogue.missionSections?.find(s => s.section === 'Chapters')?.note).toMatch(/untested on one part way through/);
    });
});

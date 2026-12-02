import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import plugin from '../plugin/live.js';

interface Manifest {
    version: string;
    games: { id: string; inputs?: { folders: string[] }[] }[];
}
const manifest: Manifest = JSON.parse(fs.readFileSync(new URL('../plugin/manifest.json', import.meta.url), 'utf8'));
const pkg: { version: string } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const repoReadme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');

const REQUIRED_HEADINGS = [
    '## Builds & Asset Extraction',
    '## Map',
    '## Vitals, Inventory, Missions & Reference',
    '## Known Gaps',
    '## Verification',
];

describe('plugin manifest', () => {
    /* ChimeraOS keeps ROMs in content/<platform> (/usr/libexec/chimera/launcher's CONTENT_DIR);
     * the manifest once offered chimera/roms/n64, which doesn't exist (2026-12-01) */
    it("offers ChimeraOS's N64 content folder for every ROM input", () => {
        const inputs = manifest.games.flatMap(g => g.inputs ?? []);
        expect(inputs.length).toBeGreaterThan(0);
        for (const input of inputs) {
            expect(input.folders).toContain('~/.local/share/chimera/content/n64');
            expect(input.folders).not.toContain('~/.local/share/chimera/roms/n64');
        }
    });

    it('carries the package version (the release checks the tag against both)', () => {
        expect(manifest.version).toBe(pkg.version);
    });

    it('ships a schema-aligned per-game README and summary row for every game', () => {
        const tableMatch =
            /<!-- gameslate:support-table:start -->([\s\S]*?)<!-- gameslate:support-table:end -->/.exec(repoReadme);
        expect(tableMatch).not.toBeNull();
        const tableBlock = tableMatch?.[1] ?? '';

        for (const game of manifest.games) {
            const relPath = `plugin/${game.id}/README.md`;
            const md = fs.readFileSync(new URL(`../${relPath}`, import.meta.url), 'utf8');
            const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(md);
            expect(fmMatch, `${relPath} frontmatter`).not.toBeNull();
            const [, fm = '', body = ''] = fmMatch ?? [];
            expect(fm).toContain(`gameId: ${game.id}`);

            const sources = plugin.sources.filter(s => s.gameId === game.id);
            for (const source of sources) {
                for (const buildId of source.supportedBuildIds.keys()) {
                    expect(fm, `${game.id} build ${buildId}`).toContain(`- id: ${buildId}`);
                }
            }
            if (/^\s*status:\s*(done|partial)\s*$/m.test(fm)) {
                const hasMapCap = sources.some(s => s.capabilities.includes('map_2d'));
                expect(hasMapCap, `${game.id} source declares map_2d`).toBe(true);
            }

            let lastPos = -1;
            for (const heading of REQUIRED_HEADINGS) {
                const idx = body.indexOf(heading);
                expect(idx, `${relPath} missing ${heading}`).toBeGreaterThan(lastPos);
                lastPos = idx;
            }
            expect(tableBlock).toContain(`(${relPath})`);
        }
    });
});

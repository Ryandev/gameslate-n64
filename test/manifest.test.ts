import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

interface Manifest {
    version: string;
    games: { id: string; inputs?: { folders: string[] }[] }[];
}
const manifest: Manifest = JSON.parse(fs.readFileSync(new URL('../plugin/manifest.json', import.meta.url), 'utf8'));
const pkg: { version: string } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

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
});

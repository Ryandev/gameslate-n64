import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GamePack } from '@gameslate/sdk';
import assets from './assets.js';
import plugin from './live.js';

interface Manifest {
    name: string;
    version: string;
    games: {
        id: string;
        inputs?: { folders: string[]; extensions?: string[] }[];
        builds?: { id: string; name: string }[];
    }[];
}
const manifest: Manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
const pkg: { version: string } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const repoReadme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');

const REQUIRED_HEADINGS = [
    '## Builds & Asset Extraction',
    '## Map',
    '## Vitals, Inventory, Missions & Reference',
    '## Limitations',
    '## Verification',
];

const showsRomPictures = (pack: GamePack) =>
    pack.theme?.tabIcons !== undefined ||
    [...pack.catalogue.counters, ...pack.catalogue.items].some(c => c.icon !== undefined);

/* a word in capitals with no lower case ("N64", "PS1", "GC") is an abbreviation */
const ABBREVIATION = /^(?=.*[A-Z])[A-Z0-9]{2,}$/;

describe('plugin manifest', () => {
    /* `name` heads the plugin's card in Settings: what the player knows it as, the console in full
     * or the game or port, with no bracketed note and no bare abbreviation (the maintainer,
     * 2026-12-14: "N64 (emulator)" and "PlayStation (PS1)" sat beside "GameCube") */
    it('is named as the player knows it', () => {
        expect(manifest.name).not.toMatch(/[()[\]{}]/);
        expect(manifest.name.split(/\s+/).filter(w => ABBREVIATION.test(w))).toEqual([]);
    });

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

    /* EmuDeck's ~/Emulation/roms/n64 holds only placeholder .txt files, and the PC offered it under
     * the same name as the folder with the ROMs; naming the ROM types lets the core (sdk >= 0.4.3)
     * offer only folders holding one (the maintainer, 2026-12-10; SOURCE-01) */
    it('names the ROM file types every input takes', () => {
        for (const input of manifest.games.flatMap(g => g.inputs ?? []))
            expect(input.extensions).toEqual(['.z64', '.v64', '.n64']);
    });

    /* the app lists a game for Build only through its inputs' folders: SM64, Diddy Kong Racing,
     * Banjo-Kazooie, Conker and DK64 built maps but had none, so players couldn't build them from
     * the app (2026-12-06) */
    it('gives every game the assets module builds a ROM input to build from', () => {
        for (const gameId of assets.extractors.keys()) {
            const game = manifest.games.find(g => g.id === gameId);
            expect(game?.inputs?.length ?? 0, gameId).toBeGreaterThan(0);
        }
    });

    it('carries the package version (the release checks the tag against both)', () => {
        expect(manifest.version).toBe(pkg.version);
    });

    /* `validate` refuses a build the code matches but the manifest lacks; this is the other way:
     * a listed build nothing reads would ask players for a permission it never uses */
    it("lists exactly the builds each game's sources read", () => {
        for (const game of manifest.games) {
            const read = plugin.sources
                .filter(s => s.gameId === game.id)
                .flatMap(s => [...s.supportedBuildIds.keys()]);
            expect((game.builds ?? []).map(b => b.id).sort(), game.id).toEqual(read.sort());
        }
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

            /* SKIN-03: a tab, counter or item icon is always the game's own picture, built from the ROM
             * (map pins draw the sdk's glyphs, set apart), so a pack naming one builds icons, and its
             * support block must say so (and only then) */
            const icons = /^\s*icons:\s*(\S+)\s*$/m.exec(fm)?.[1];
            const pack = plugin.packs.find(p => p.id === game.id);
            expect(pack, `${game.id} has a pack`).toBeDefined();
            expect(icons, `${relPath} icons`).toBe(pack && showsRomPictures(pack) ? 'rom' : 'none');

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

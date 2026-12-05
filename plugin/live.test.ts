import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogue } from '@gameslate/sdk';
import { buildPlugin } from '@gameslate/sdk/build';
import { inspectPlugin, loadQuickJs, readPluginManifest } from '@gameslate/sdk/host';
import { expect, it } from 'vitest';
import { MK64_FIELDS } from './mario-kart-64/source.js';
import { console64 } from './fake-console.js';

/* The plugin as the core runs it: built, checked and loaded in the core's own sandbox. */
it('builds, passes the core checks, and reads a race in the sandbox', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'n64-'));
    await buildPlugin({
        srcDir: path.resolve(__dirname),
        outDir: out,
        testedWith: ['test'],
    });
    const read = readPluginManifest(out);
    if ('problem' in read) throw new Error(read.problem);
    const plugin = inspectPlugin(await loadQuickJs(), out, read.manifest, {
        coreVersion: 'test',
        log: () => {},
    });
    if (typeof plugin === 'string') throw new Error(plugin);
    expect(plugin.warnings).toEqual([]);
    /* every game ships its registry entry (plugin/registry, written by tools/registry-specs.ts) */
    expect(plugin.registryGames).toEqual(read.manifest.games.map(g => g.id).sort());
    const c = console64('NKTE.0');
    const F = MK64_FIELDS;
    c.write(F.gameState.guest, 4, 4);
    c.write(F.raceState.guest, 4, 3);
    c.write(F.course.guest, 2, 8);
    c.write(F.rank.guest, 2, 2);
    c.write(F.laps.guest, 4, 1);
    const mk64 = plugin.live.sources.find(s => s.gameId === 'mario-kart-64');
    const state = mk64?.createSession(c.memory)?.poll();
    expect(state).toMatchObject({
        phase: 'in_stage',
        locationId: 'luigi-raceway',
        counters: { place: 3, lap: 2 },
    });
    /* the pack contract: every condition, slot and counter names something the catalogue has */
    for (const pack of plugin.live.packs) expect(checkCatalogue(pack.catalogue)).toEqual([]);
    /* a README's puzzle_panel map and the pack's missing map panel say the same thing */
    const readmeMaps = new Map(
        fs
            .readdirSync(__dirname)
            .map(dir => path.join(__dirname, dir, 'README.md'))
            .filter(file => fs.existsSync(file))
            .map(file => fs.readFileSync(file, 'utf8'))
            .map(text => [/^gameId: (.+)$/m.exec(text)?.[1], /^map:\n {2}status: (\w+)$/m.exec(text)?.[1]]),
    );
    const noMapPanel = plugin.live.packs.filter(p => p.panels?.map === false).map(p => p.id);
    const puzzles = plugin.live.packs.filter(p => readmeMaps.get(p.id) === 'puzzle_panel').map(p => p.id);
    expect(noMapPanel).toEqual(puzzles);
    expect(noMapPanel).toEqual(['dr-mario-64', 'pokemon-puzzle-league']);
});

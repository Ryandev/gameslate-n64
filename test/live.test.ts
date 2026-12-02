import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCatalogue } from '@gameslate/sdk';
import { buildPlugin } from '@gameslate/sdk/build';
import { inspectPlugin, loadQuickJs, readPluginManifest } from '@gameslate/sdk/host';
import { expect, it } from 'vitest';
import { MK64_FIELDS } from '../plugin/mario-kart-64/source.js';
import { console64 } from './console.js';

/* The plugin as the core runs it: built, checked and loaded in the core's own sandbox. */
it('builds, passes the core checks, and reads a race in the sandbox', async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'n64-'));
    await buildPlugin({
        srcDir: path.resolve(__dirname, '../plugin'),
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
});

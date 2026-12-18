import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildPlugin } from '@gameslate/sdk/build';
import { AssetSandbox, InputSet, loadQuickJs, readPluginManifest } from '@gameslate/sdk/host';
import { expect, it } from 'vitest';
import assets from './assets.js';

/*
 * A clock that never moves: this test isn't about the sandbox's time budgets, and on the real
 * clock a load or poll slow on a loaded machine was cut off as over its budget (2026-12-18).
 * The core holds each budget with its own test. The plugin's code here must end by itself.
 */
const stillClock = (): number => 0;

/* Building 28 games' bundles and starting the sandbox ran past vitest's 5 s default under load
 * (2026-12-06): this test gets room for its own work. */
const BUILD_AND_SANDBOX_TIMEOUT_MS = 120_000;

/*
 * The assets bundle as the core runs it: built, in the asset sandbox, reading the player's files
 * by range. Each game's extractor, handed a file that is no ROM of it, lists nothing and says
 * why, rather than throwing or reaching for a global the sandbox lacks. Building from a real ROM
 * is each game's own test, with its <GAME>_ROM set.
 */
it(
    "loads every game's extractor in the sandbox, and each lists nothing from a file that isn't its ROM",
    async () => {
        const out = fs.mkdtempSync(path.join(os.tmpdir(), 'n64-assets-'));
        await buildPlugin({ srcDir: path.resolve(__dirname), outDir: out, testedWith: ['test'] });
        const read = readPluginManifest(out);
        if ('problem' in read) throw new Error(read.problem);
        const assetsFile = read.manifest.assets?.file;
        if (assetsFile === undefined) throw new Error('the build made no assets bundle');

        const gameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'n64-files-'));
        const junkPath = path.join(gameDir, 'not-a-rom.z64');
        fs.writeFileSync(junkPath, Uint8Array.from({ length: 64 * 1024 }, (_, i) => i % 251));
        const inputs = new InputSet([junkPath], gameDir);
        const sandbox = new AssetSandbox(await loadQuickJs(), {
            name: 'n64',
            code: fs.readFileSync(path.join(out, assetsFile), 'utf8'),
            inputs,
            log: () => {},
            now: stillClock,
        });
        try {
            expect(sandbox.games().sort()).toEqual([...assets.extractors.keys()].sort());
            const listed = sandbox
                .games()
                .flatMap(id => sandbox.list(id, 'folder').assets.map(a => `${id}: ${a.id}`));
            expect(listed).toEqual([]);
        } finally {
            sandbox.dispose();
            inputs.close();
        }
    },
    BUILD_AND_SANDBOX_TIMEOUT_MS,
);

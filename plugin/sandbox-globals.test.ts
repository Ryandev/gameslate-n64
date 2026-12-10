import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Plugin code runs in the core's QuickJS sandbox, which has no TextDecoder or TextEncoder: decode
 * by hand. Vitest runs on Node, which has both, so only a real job shows the mistake. Why: on
 * 2026-12-10 gameslate-shipofharkinian's icons passed every test and failed their first sandboxed
 * run on `new TextDecoder()` (the sdk template's sandbox-globals.test.ts).
 *
 * Unlike the template's scan of every plugin file, this follows the imports out of the two entry
 * points the bundles are built from (live.ts, assets.ts): this repo's test helpers outside
 * *.test.ts (a synthetic ROM, say) use TextEncoder and never ship.
 */
const PLUGIN = import.meta.dirname;
const ENTRY_POINTS = ['live.ts', 'assets.ts'];
const NODE_ONLY = /\bnew Text(De|En)coder\b/;
/* comments may name them (a file says what it stands in for) */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const RELATIVE_IMPORT = /(?:from|import)\s*\(?\s*'(\.{1,2}\/[^']+)\.js'/g;

/** Every plugin file the entry points reach through relative imports. */
export function shippedFiles(entries: readonly string[], read: (file: string) => string): string[] {
    const seen = new Set<string>();
    const queue = [...entries];
    for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
        if (seen.has(file)) continue;
        seen.add(file);
        for (const [, spec] of read(file).matchAll(RELATIVE_IMPORT)) {
            if (spec) queue.push(path.normalize(path.join(path.dirname(file), `${spec}.ts`)));
        }
    }
    return [...seen].sort();
}

describe('plugin code the sandbox runs', () => {
    it('follows relative imports, static and dynamic, from the entry points', () => {
        const files: Record<string, string> = {
            'live.ts': "import { a } from './x/a.js';\nconst b = await import('./b.js');",
            'x/a.ts': "import type { T } from '../t.js';",
            'b.ts': '',
            't.ts': '',
            'unused.ts': '',
        };
        expect(shippedFiles(['live.ts'], f => files[f] ?? '')).toEqual(['b.ts', 'live.ts', 't.ts', 'x/a.ts']);
    });

    it('uses no TextDecoder or TextEncoder', () => {
        const files = shippedFiles(ENTRY_POINTS, f => fs.readFileSync(path.join(PLUGIN, f), 'utf8'));
        expect(files.length).toBeGreaterThan(100);
        const offenders = files.filter(f => NODE_ONLY.test(code(fs.readFileSync(path.join(PLUGIN, f), 'utf8'))));
        expect(offenders).toEqual([]);
    });
});

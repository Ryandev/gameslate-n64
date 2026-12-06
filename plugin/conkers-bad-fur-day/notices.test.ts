import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The MIT notice must go with the code derived from the decomp, into the bundle too: esbuild keeps a
 * leading `/*!` comment, so each derived file starts with one that points at THIRD_PARTY_NOTICES.md,
 * and that file lists it beside the decomp's licence.
 */
const ROOT = path.resolve(import.meta.dirname, '../..');
const DERIVED = ['rom-table.ts', 'collision.ts', 'level-reader.ts', 'water.ts', 'under-water.ts', 'map.ts', 'actors.ts', 'chapters.ts', 'progress.ts', 'cash.ts', 'task-scripts.ts', 'later-water.ts'].map(f => `plugin/conkers-bad-fur-day/${f}`);
const HEADER = '/*! Derived from sholdee/conker-decomp (MIT, Copyright (c) 2026 sholdee); see THIRD_PARTY_NOTICES.md */';

describe("Conker's Bad Fur Day's third-party notices", () => {
    const notices = fs.readFileSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8');

    it.each(DERIVED)('%s carries the notice header and is listed', file => {
        expect(fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n')[0]).toBe(HEADER);
        expect(notices).toContain(`\`${file}\``);
    });

    it("holds the decomp's licence", () => {
        const from = notices.indexOf('## sholdee/conker-decomp');
        expect(from).toBeGreaterThanOrEqual(0);
        const section = notices.slice(from, notices.indexOf('\n## ', from + 1));
        expect(section).toContain('Derived from it:');
        expect(section).toContain('Copyright (c) 2026 sholdee');
        expect(section).toContain('The above copyright notice and this permission notice shall be included in all');
    });
});

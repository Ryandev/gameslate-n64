import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The MIT notice must go with the code derived from the decomp, into the bundle too: esbuild keeps a
 * leading `/*!` comment, so each derived file starts with one that points at THIRD_PARTY_NOTICES.md,
 * and that file lists it beside the decomp's licence.
 */
const ROOT = path.resolve(import.meta.dirname, '../..');
const DERIVED = ['plugin/mario-golf/lz.ts', 'plugin/mario-golf/hole.ts', 'plugin/mario-golf/golfer-faces.ts'];
const HEADER = '/*! Derived from monde-lointain/mariogolf64 (MIT, Copyright (c) 2023 monde-lointain); see THIRD_PARTY_NOTICES.md */';

describe("Mario Golf's third-party notices", () => {
    const notices = fs.readFileSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8');

    it.each(DERIVED)('%s carries the notice header and is listed', file => {
        expect(fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n')[0]).toBe(HEADER);
        expect(notices).toContain(`\`${file}\``);
    });

    it("holds the decomp's licence", () => {
        expect(notices).toContain('Copyright (c) 2023 monde-lointain');
        expect(notices).toContain('The above copyright notice and this permission notice shall be included in all');
    });
});

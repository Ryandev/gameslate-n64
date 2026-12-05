import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/* zlib's licence: an altered puff.c is marked as altered, and its notice goes with every copy */
const ROOT = path.resolve(import.meta.dirname, '..');

describe("inflate.ts's notice for puff.c", () => {
    it('starts with a kept /*! header that marks it as altered', () => {
        const first = fs.readFileSync(path.join(ROOT, 'plugin/inflate.ts'), 'utf8').split('\n')[0];
        expect(first).toMatch(/^\/\*! Derived from puff\.c .*Mark Adler\), altered; see THIRD_PARTY_NOTICES\.md \*\/$/);
    });

    it('is listed with the full zlib licence', () => {
        const notices = fs.readFileSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8');
        expect(notices).toContain('`plugin/inflate.ts`');
        expect(notices).toContain('Copyright (C) 2002-2013 Mark Adler');
        expect(notices).toContain('3. This notice may not be removed or altered from any source distribution.');
    });
});

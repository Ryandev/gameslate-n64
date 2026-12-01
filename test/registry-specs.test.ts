import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/* The spec writer runs under plain node (type stripping), which doesn't map a `.js` import to its
 * `.ts` file; vitest does, so only running it catches a data module that imports that way
 * (GoldenEye's ge-data.ts, 2026-12-01). */
describe('tools/registry-specs.ts', () => {
    it('runs under plain node and writes a spec per game', () => {
        const out = fs.mkdtempSync(path.join(os.tmpdir(), 'specs-'));
        execFileSync(process.execPath, ['tools/registry-specs.ts', out], { stdio: 'pipe' });
        expect(fs.readdirSync(out)).toContain('goldeneye-007.json');
    });
});

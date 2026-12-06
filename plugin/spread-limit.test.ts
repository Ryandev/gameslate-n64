import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * The core runs plugin code in QuickJS, which refuses a call of more than 65535 arguments; Node
 * takes far more, so `Math.min(...xs)` over a big map passes vitest and throws in extraction (DK64's
 * Frantic Factory, 2026-12-06). This fails on any argument spread in the code the bundle ships (what
 * live.ts and assets.ts import), unless the spread is listed below with why it stays small. Use
 * `extent` and `append` (arrays.ts) instead.
 */
const ENTRIES = ['live.ts', 'assets.ts'];

interface Allowed {
    file: string;
    /** the spread expression's text, without the `...` */
    spread: string;
    /** how many times it appears in the file, so a new spread of the same name still fails */
    count: number;
    why: string;
}

const ALLOWED: Allowed[] = [
    { file: 'rom.ts', spread: 'bytes.subarray(GAME_CODE, GAME_CODE + 4)', count: 1, why: 'four header bytes' },
    { file: 'doom-64/wad.ts', spread: 'bytes.subarray(0, 4)', count: 1, why: 'four header bytes' },
    { file: 'f-zero-x/map.ts', spread: 'segPaths', count: 2, why: 'a literal pair of edge paths' },
    { file: 'goldeneye-007/map.ts', spread: 'ys', count: 2, why: "one triangle's three corners (tri.map)" },
    { file: 'goldeneye-007/map.ts', spread: 'xs', count: 2, why: "one triangle's three corners (tri.map)" },
    { file: 'goldeneye-007/map.ts', spread: 'zs', count: 2, why: "one triangle's three corners (tri.map)" },
    { file: 'kirby-64/map.ts', spread: 'xs', count: 2, why: 'a literal triple of corner x values' },
    { file: 'mario-golf/map.ts', spread: 'texelOf(ground, p[0], p[2])', count: 1, why: 'a [column, row] tuple' },
    { file: 'mario-golf/map.ts', spread: 'from', count: 2, why: 'a [column, row] tuple' },
    { file: 'mario-golf/map.ts', spread: 'next', count: 2, why: 'a [column, row] tuple' },
    { file: 'wave-race-64/map.ts', spread: 'ys', count: 2, why: "one ground triangle's three corners" },
];

interface Spread {
    file: string;
    line: number;
    spread: string;
}

/** Every spread into a call's or a constructor's arguments in this source. */
function findSpreads(file: string, text: string): Spread[] {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    const found: Spread[] = [];
    const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
            for (const arg of node.arguments ?? []) {
                if (!ts.isSpreadElement(arg)) continue;
                const line = source.getLineAndCharacterOfPosition(arg.getStart(source)).line + 1;
                found.push({ file, line, spread: arg.expression.getText(source) });
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
    return found;
}

/** The plugin's own sources the bundle takes, following relative imports from the entries. */
function shippedSources(root: string): string[] {
    const seen = new Set<string>();
    const pending = ENTRIES.map(entry => join(root, entry));
    for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
        if (seen.has(path)) continue;
        seen.add(path);
        for (const { fileName } of ts.preProcessFile(readFileSync(path, 'utf8')).importedFiles) {
            if (fileName.startsWith('.')) pending.push(resolve(dirname(path), fileName).replace(/\.js$/, '.ts'));
        }
    }
    return [...seen].sort();
}

const sameSite = (a: Pick<Spread, 'file' | 'spread'>, b: Pick<Spread, 'file' | 'spread'>) => a.file === b.file && a.spread === b.spread;

describe('spread arguments in shipped plugin code (spread-limit.test.ts)', () => {
    const root = import.meta.dirname;
    const spreads = shippedSources(root).flatMap(path => findSpreads(relative(root, path), readFileSync(path, 'utf8')));

    it('finds a spread into a call or a constructor, and not one into an array or an object', () => {
        const text = [
            'const a = Math.min(...xs);',
            'out.push(1, ...more);',
            'const d = new Date(...parts);',
            'const b = [...xs, ...ys];',
            'const c = { ...o };',
            'f(xs);',
        ].join('\n');
        expect(findSpreads('t.ts', text)).toEqual([
            { file: 't.ts', line: 1, spread: 'xs' },
            { file: 't.ts', line: 2, spread: 'more' },
            { file: 't.ts', line: 3, spread: 'parts' },
        ]);
    });

    it('reaches the games through the entries', () => {
        expect(spreads.length).toBeGreaterThan(0);
        expect(shippedSources(root).map(p => relative(root, p))).toEqual(expect.arrayContaining(['arrays.ts', 'donkey-kong-64/map.ts', 'topdown.ts']));
    });

    it('has none beyond the allowlist', () => {
        const unlisted = spreads.filter(s => !ALLOWED.some(a => sameSite(a, s)));
        expect(unlisted.map(s => `${s.file}:${s.line}: ...${s.spread}`)).toEqual([]);
    });

    it('lists each allowed spread as many times as it appears', () => {
        const miscounted = ALLOWED.map(a => ({ a, lines: spreads.filter(s => sameSite(a, s)).map(s => s.line) })).filter(({ a, lines }) => lines.length !== a.count);
        expect(miscounted.map(({ a, lines }) => `${a.file}: ...${a.spread} allowed ${a.count}, found at lines [${lines.join(', ')}]`)).toEqual([]);
    });
});

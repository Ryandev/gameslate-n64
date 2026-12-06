import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * The core runs plugin code in QuickJS, which refuses a call of more than 65535 arguments; Node
 * takes far more, so `Math.min(...xs)` over a big map passes vitest and throws in extraction (DK64's
 * Frantic Factory, 2026-12-06). This fails on any argument spread, `fn.apply(x, list)` or
 * `Reflect.apply(fn, x, list)` in the code the bundle ships (what live.ts and assets.ts import).
 * Use `extent` and `append` (arrays.ts). A spread whose length the code fixes (a triangle's
 * corners, four header bytes) stays only with a `/* spread-ok: <why> *\/` comment on the line
 * above its statement.
 */
const ENTRIES = ['live.ts', 'assets.ts'];
const MARKER = /^\/\*\s*spread-ok\b:?\s*(.*?)\s*\*\/$/s;

interface Spread {
    file: string;
    line: number;
    /** the spread expression, or the list handed to apply */
    spread: string;
    /** the marker's reason: undefined with no marker, '' with an empty one */
    ok: string | undefined;
}

const isStatement = (n: ts.Node) => n.kind >= ts.SyntaxKind.FirstStatement && n.kind <= ts.SyntaxKind.LastStatement;

/* the statement the expression is in, and any enclosing one that starts on the same line (`for (…) f(...xs)`) */
function statementsOf(node: ts.Node, source: ts.SourceFile): ts.Node[] {
    const lineOf = (n: ts.Node) => source.getLineAndCharacterOfPosition(n.getStart(source)).line;
    const found: ts.Node[] = [];
    for (let n = node.parent; n !== undefined && !ts.isSourceFile(n); n = n.parent) {
        if (!isStatement(n)) continue;
        const first = found[0];
        if (first !== undefined && lineOf(n) !== lineOf(first)) break;
        found.push(n);
    }
    return found;
}

function markerOf(node: ts.Node, source: ts.SourceFile): string | undefined {
    for (const statement of statementsOf(node, source)) {
        for (const range of ts.getLeadingCommentRanges(source.text, statement.getFullStart()) ?? []) {
            const reason = MARKER.exec(source.text.slice(range.pos, range.end))?.[1];
            if (reason !== undefined) return reason;
        }
    }
    return undefined;
}

/* the list an apply call spreads: fn.apply(x, list) or Reflect.apply(fn, x, list) */
function appliedList(call: ts.CallExpression): ts.Expression | undefined {
    const callee = call.expression;
    if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== 'apply') return undefined;
    const isReflect = ts.isIdentifier(callee.expression) && callee.expression.text === 'Reflect';
    const list = call.arguments[isReflect ? 2 : 1];
    return list === undefined || ts.isArrayLiteralExpression(list) ? undefined : list;
}

/** Every spread into a call's or a constructor's arguments, and every apply of a list, in this source. */
function findSpreads(file: string, text: string): Spread[] {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    const found: Spread[] = [];
    const record = (at: ts.Node, spread: ts.Expression) => {
        const line = source.getLineAndCharacterOfPosition(at.getStart(source)).line + 1;
        found.push({ file, line, spread: spread.getText(source), ok: markerOf(at, source) });
    };
    const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
            for (const arg of node.arguments ?? []) if (ts.isSpreadElement(arg)) record(arg, arg.expression);
        }
        if (ts.isCallExpression(node)) {
            const list = appliedList(node);
            if (list) record(list, list);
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

const where = (s: Spread) => `${s.file}:${s.line}: ${s.spread}`;

describe('spread arguments in shipped plugin code (spread-limit.test.ts)', () => {
    const root = import.meta.dirname;
    const shipped = shippedSources(root).map(path => relative(root, path));
    const spreads = shipped.flatMap(file => findSpreads(file, readFileSync(join(root, file), 'utf8')));

    it('finds spreads into calls and constructors and applied lists, and not array or object spreads', () => {
        const text = [
            'const a = Math.min(...xs);',
            'out.push(1, ...more);',
            'const d = new Date(...parts);',
            'const b = [...xs, ...ys];',
            'const c = { ...o };',
            'f(xs);',
            'Math.max.apply(null, heights);',
            'Reflect.apply(Math.max, null, depths);',
            'g.apply(null, [1, 2]);',
            'Reflect.apply(g, null, [1, 2]);',
        ].join('\n');
        expect(findSpreads('t.ts', text).map(s => [s.line, s.spread])).toEqual([
            [1, 'xs'],
            [2, 'more'],
            [3, 'parts'],
            [7, 'heights'],
            [8, 'depths'],
        ]);
    });

    it("reads a marker on the line above the spread's statement, and only there", () => {
        const text = [
            '/* spread-ok: three corners */',
            'const low = Math.min(...ys);',
            'const high = Math.max(...ys);',
            '/* spread-ok: a pair */',
            'for (const p of ps) take(...p);',
            '/* spread-ok: the loop header only */',
            'for (let i = Math.min(...xs); i < 3; i++)',
            '    f(...zs);',
            '/* spread-ok: */',
            'g(...ws);',
            '/* spread-ok: an apply */',
            'Math.max.apply(null, hs);',
        ].join('\n');
        expect(findSpreads('t.ts', text).map(s => [s.line, s.ok])).toEqual([
            [2, 'three corners'],
            [3, undefined],
            [5, 'a pair'],
            [7, 'the loop header only'],
            [8, undefined],
            [10, ''],
            [12, 'an apply'],
        ]);
    });

    it('follows the entries to the shared helpers and the games', () => {
        expect(shipped).toEqual(expect.arrayContaining(['arrays.ts', 'topdown.ts']));
        expect(shipped.some(file => /^[a-z0-9-]+\/[^/]+\.ts$/.test(file))).toBe(true);
    });

    it('has none without a marker', () => {
        expect(spreads.filter(s => s.ok === undefined).map(where)).toEqual([]);
    });

    it('has no marker without a reason', () => {
        expect(spreads.filter(s => s.ok === '').map(where)).toEqual([]);
    });
});

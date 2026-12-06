import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import plugin from './live.js';

/*
 * The map offers a toggle only for the categories a pack declares (catalogue.pinCategories), and
 * the core's chips, nudge and AI pin list skip a categorised pin whose category isn't shown. So
 * every category a pack's pin code can emit must be declared. A pack's categories live in its
 * pin-categories.ts (PIN_CATEGORIES), read by both its pins and its pack; this also catches a
 * pin file that writes a category as a string literal instead.
 */

/* a file that builds pins says so: MapLandmark, landmarks, layoutLandmarks… */
const PIN_CODE = /landmark/i;
const LITERAL_CATEGORY = /\bcategory\s*:\s*(['"`])([^'"`]*)\1/g;

function sourceFiles(dir: string): string[] {
    return fs
        .readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.includes('fixtures'))
        .map(f => path.join(dir, f));
}

/** The string-literal categories written in a pack folder's pin code. */
function literalPinCategories(sources: readonly string[]): string[] {
    return sources
        .filter(src => PIN_CODE.test(src))
        .flatMap(src => [...src.matchAll(LITERAL_CATEGORY)].map(m => m[2] ?? ''));
}

async function sharedPinCategories(dir: string): Promise<string[]> {
    const file = path.join(dir, 'pin-categories.ts');
    if (!fs.existsSync(file)) return [];
    const mod: { PIN_CATEGORIES?: Readonly<Record<string, string>> } = await import(file);
    if (!mod.PIN_CATEGORIES) throw new Error(`${file} exports no PIN_CATEGORIES`);
    return Object.values(mod.PIN_CATEGORIES);
}

it('finds a literal category only in pin code', () => {
    expect(literalPinCategories(["const p: MapLandmark = { category: 'Buoys' };", "items: [{ category: 'Rider' }]"])).toEqual(['Buoys']);
});

it.each(plugin.packs.map(p => [p.id, p] as const))('%s declares every pin category its pins can emit', async (id, pack) => {
    const dir = path.join(__dirname, id);
    const sources = sourceFiles(dir).map(f => fs.readFileSync(f, 'utf8'));
    const shared = await sharedPinCategories(dir);
    const emitted = new Set([...shared, ...literalPinCategories(sources)]);
    const declared = (pack.catalogue.pinCategories ?? []).map(c => c.id);
    expect([...emitted].filter(c => !declared.includes(c))).toEqual([]);
    /* a declared toggle with no pins behind it is a toggle that does nothing */
    expect(declared.filter(c => !shared.includes(c))).toEqual([]);
});

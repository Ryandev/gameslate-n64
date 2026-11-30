#!/usr/bin/env node
/*
 * Paper Mario's item ids, names and categories, from the pmret/papermario decompilation's
 * src/item_table.yaml (an item's id is its index there; its name is the decomp's identifier,
 * spaced: FireFlower → Fire Flower). Run from a checkout of the decomp:
 *
 *   node tools/gen-pm64-items.mjs "$PM64_DECOMP" > plugin/pm64-items.ts
 */
import fs from 'node:fs';
import path from 'node:path';

const decomp = process.argv[2];
if (!decomp) throw new Error('usage: gen-pm64-items.mjs <papermario decomp>');
const yaml = fs.readFileSync(path.join(decomp, 'src/item_table.yaml'), 'utf8');

const items = [];
for (const line of yaml.split('\n')) {
    const name = /^- ([A-Za-z0-9_]+):\s*$/.exec(line);
    if (name) items.push({ id: name[1], category: '' });
    const category = /^\s+category:\s*([A-Z_]+)\s*$/.exec(line);
    if (category && items.length) items[items.length - 1].category = category[1];
}
if (items.length < 300 || items.some(i => !i.category)) throw new Error('item_table.yaml has changed shape');

/* FireFlower → Fire Flower, POWBlock → POW Block, KoopaFortressKey → Koopa Fortress Key */
const spaced = id =>
    id
        .replace(/_/g, ' ')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');

const out = [
    '/*',
    " * Paper Mario's items by id (pmret/papermario src/item_table.yaml: the index is the id). Generated",
    ' * by tools/gen-pm64-items.mjs; rerun it rather than editing.',
    ' */',
    '',
    '/** [identifier, display name, category] by item id */',
    'export const PM64_ITEMS: ReadonlyArray<readonly [string, string, string]> = [',
    ...items.map(i => `    [${JSON.stringify(i.id)}, ${JSON.stringify(spaced(i.id))}, ${JSON.stringify(i.category)}],`),
    '];',
    '',
];
process.stdout.write(out.join('\n'));

#!/usr/bin/env node
/*
 * Paper Mario's item ids, names, categories and badge BP costs, from the pmret/papermario
 * decompilation's src/item_table.yaml (an item's id is its index there; its name is the decomp's
 * identifier, spaced: FireFlower → Fire Flower) and src/move_table.yaml (a badge's moveID names the
 * move whose costBP it takes). Run from a checkout of the decomp:
 *
 *   node tools/gen-pm64-items.mjs "$PM64_DECOMP" > plugin/paper-mario-64/items.ts
 */
import fs from 'node:fs';
import path from 'node:path';

const decomp = process.argv[2];
if (!decomp) throw new Error('usage: gen-pm64-items.mjs <papermario decomp>');
const yaml = fs.readFileSync(path.join(decomp, 'src/item_table.yaml'), 'utf8');

/* each `- Name:` block's fields, in order */
function entries(text) {
    const out = [];
    for (const line of text.split('\n')) {
        const name = /^- ([A-Za-z0-9_]+):\s*$/.exec(line);
        if (name) out.push({ id: name[1], fields: {} });
        const field = /^\s+([A-Za-z]+):\s*(\S.*?)\s*$/.exec(line);
        if (field && out.length) out[out.length - 1].fields[field[1]] = field[2];
    }
    return out;
}

/* the MOVE_ enum names a move in upper snake case (HPPlus → MOVE_HP_PLUS): compare names with
 * underscores dropped and letters upper-cased */
const key = name => name.replace(/^MOVE_/, '').replace(/_/g, '').toUpperCase();

const moves = new Map();
for (const m of entries(fs.readFileSync(path.join(decomp, 'src/move_table.yaml'), 'utf8'))) {
    if (moves.has(key(m.id))) throw new Error(`two moves are named ${key(m.id)}`);
    moves.set(key(m.id), Number(m.fields.costBP ?? 0));
}
const items = entries(yaml).map(i => {
    const move = i.fields.moveID ?? 'MOVE_NONE';
    const bp = moves.get(key(move));
    if (i.fields.category === 'BADGE' && move !== 'MOVE_NONE' && bp === undefined)
        throw new Error(`${i.id}: no move ${move} in move_table.yaml`);
    return { id: i.id, category: i.fields.category ?? '', bp: i.fields.category === 'BADGE' ? (bp ?? 0) : 0 };
});
if (items.length < 300 || items.some(i => !i.category)) throw new Error('item_table.yaml has changed shape');

/* FireFlower → Fire Flower, POWBlock → POW Block, KoopaFortressKey → Koopa Fortress Key */
const spaced = id =>
    id
        .replace(/_/g, ' ')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');

const toItemConst = s =>
    'ITEM_' +
    s
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
        .toUpperCase()
        .replace(/__/g, '_');

function readWorldSources(dir, acc = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) readWorldSources(full, acc);
        else if (/\.(c|inc\.c)$/.test(entry.name)) acc.push(fs.readFileSync(full, 'utf8'));
    }
    return acc;
}

const worldCode = readWorldSources(path.join(decomp, 'src/world')).join('\n');
const obtainableBadges = items
    .filter(i => i.category === 'BADGE' && worldCode.includes(toItemConst(i.id)))
    .map(i => i.id);
if (obtainableBadges.length !== 80) {
    throw new Error(`expected 80 obtainable badges in src/world, found ${obtainableBadges.length}`);
}

const out = [
    '/*',
    " * Paper Mario's items by id (pmret/papermario src/item_table.yaml: the index is the id). Generated",
    ' * by tools/gen-pm64-items.mjs; rerun it rather than editing.',
    ' */',
    '',
    '/** [identifier, display name, category, BP cost (badges; 0 otherwise)] by item id */',
    'export const PM64_ITEMS: ReadonlyArray<readonly [string, string, string, number]> = [',
    ...items.map(
        i => `    [${JSON.stringify(i.id)}, ${JSON.stringify(spaced(i.id))}, ${JSON.stringify(i.category)}, ${i.bp}],`,
    ),
    '];',
    '',
    '/** The 80 badges actually placed/sold in `src/world` (excludes the 37 unused beta badge slots). */',
    'export const PM64_OBTAINABLE_BADGES: ReadonlySet<string> = new Set([',
    ...obtainableBadges.map(id => `    ${JSON.stringify(id)},`),
    ']);',
    '',
];
process.stdout.write(out.join('\n'));

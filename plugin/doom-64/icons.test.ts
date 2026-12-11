import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { d64Extractor, ICON_ASSET } from './assets.js';
import { d64Pack } from './pack.js';
import { D64_ICON_SPRITES } from './sprite.js';
import { validOutput } from '../valid-output.js';

/* ICONS-12 */
describe('ICONS-12: which picture each weapon and key slot shows', () => {
    it('every pickup and key with a sprite shows it, and the Items tab the shotgun', () => {
        const shown = Object.fromEntries(d64Pack.catalogue.items.flatMap(i => (i.icon === undefined ? [] : [[i.id, i.icon]])));
        expect(shown).toEqual(Object.fromEntries(Object.keys(D64_ICON_SPRITES).map(id => [id, id])));
        expect(d64Pack.theme?.tabIcons).toEqual({ inventory: 'weapon_shotgun' });
    });

    it('names a sprite only for an item the pack has', () => {
        const items = new Set(d64Pack.catalogue.items.map(i => i.id));
        expect(Object.keys(D64_ICON_SPRITES).filter(id => !items.has(id))).toEqual([]);
    });
});

const ROM_PATH = process.env.D64_ROM;

describe.runIf(ROM_PATH)("ICONS-12: the pickups' and keys' icons, from the player's ROM", () => {
    it('builds all 14, each one the core takes and a different picture', () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const file = { name: 'd64.z64', size: bytes.length, read: (o: number, n: number) => bytes.subarray(o, o + n) };
        const extractor = d64Extractor();
        expect(extractor.listAssets([file], 'files').assets.map(a => a.id)).toContain(ICON_ASSET);
        const out = extractor.buildAsset(ICON_ASSET, [file]);
        expect(out.map(o => o.id).sort()).toEqual(Object.keys(D64_ICON_SPRITES).sort());
        expect(out.filter(o => !validOutput(o)).map(o => o.id)).toEqual([]);
        expect(new Set(out.map(o => (o.kind === 'image' ? o.pixels.join() : ''))).size).toBe(out.length);
    });
});

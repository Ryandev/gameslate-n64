import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildIcons, d64Extractor, ICON_ASSET } from './assets.js';
import { packedSpriteLump } from './synthetic-sprite.js';
import { buildWad } from './synthetic-wad.js';
import { readWad } from './wad.js';
import { d64Pack } from './pack.js';
import { D64_ICON_SPRITES } from './sprite.js';
import { validOutput } from '../valid-output.js';

/* ICONS-14: the core draws a grid of four columns or fewer as wide rounded cards */
const WIDE_CARD_COLUMNS = 4;

it('ICONS-14: the weapons are four columns of wide cards, as the keys and artifacts are', () => {
    const grids = d64Pack.catalogue.inventoryLayouts.flatMap(l => (l.kind === 'slotGrid' ? [l] : []));
    expect(grids.map(g => [g.id, g.columns])).toEqual([
        ['weapons', 4],
        ['keys', 3],
    ]);
    expect(grids.every(g => g.columns <= WIDE_CARD_COLUMNS)).toBe(true);
});

/* ICONS-12 */
describe('ICONS-12: which picture each weapon and key slot shows', () => {
    it('every pickup and key with a sprite shows it, and the Items tab the shotgun', () => {
        const shown = Object.fromEntries(
            d64Pack.catalogue.items.flatMap(i => (i.icon === undefined ? [] : [[i.id, i.icon]])),
        );
        const withPickups = [
            'weapon_chainsaw',
            'weapon_shotgun',
            'weapon_super_shotgun',
            'weapon_chaingun',
            'weapon_rocket_launcher',
            'weapon_plasma_rifle',
            'weapon_bfg_9000',
            'weapon_unmaker',
            'key_blue_card',
            'key_yellow_card',
            'key_red_card',
            'key_blue_skull',
            'key_yellow_skull',
            'key_red_skull',
        ];
        expect(shown).toEqual(Object.fromEntries(withPickups.map(id => [id, id])));
        const bare = d64Pack.catalogue.items.filter(
            i => i.id === 'weapon_fist' || i.id === 'weapon_pistol',
        );
        expect(bare.map(i => [i.id, i.icon])).toEqual([
            ['weapon_fist', undefined],
            ['weapon_pistol', undefined],
        ]);
        expect(d64Pack.theme?.tabIcons).toEqual({ inventory: 'weapon_shotgun' });
    });

    it('names a sprite only for an item the pack has', () => {
        const items = new Set(d64Pack.catalogue.items.map(i => i.id));
        expect(Object.keys(D64_ICON_SPRITES).filter(id => !items.has(id))).toEqual([]);
    });
});

describe('ICONS-12: building the icons from a WAD', () => {
    const sprites = Object.values(D64_ICON_SPRITES).map((name, i) =>
        packedSpriteLump(name, (i + 1) << 11),
    );
    const end = { name: 'ENDOFWAD', data: new Uint8Array(0) };

    it('builds one icon per pickup and key, under its item id, from its own sprite', () => {
        const out = buildIcons(readWad(buildWad([...sprites, end]), 'test'));
        expect(out.map(o => o.id)).toEqual(Object.keys(D64_ICON_SPRITES));
        expect(out.filter(o => !validOutput(o)).map(o => o.id)).toEqual([]);
        expect(new Set(out.map(o => (o.kind === 'image' ? o.pixels.join() : o.kind))).size).toBe(
            out.length,
        );
    });

    it('refuses a WAD missing one of the sprites, naming it', () => {
        expect(() => buildIcons(readWad(buildWad([...sprites.slice(1), end]), 'test'))).toThrow(
            /no sprite SHOTA0/,
        );
    });
});

const ROM_PATH = process.env.D64_ROM;

describe.runIf(ROM_PATH)("ICONS-12: the pickups' and keys' icons, from the player's ROM", () => {
    it('builds all 14, each one the core takes and a different picture', () => {
        const bytes = new Uint8Array(fs.readFileSync(ROM_PATH ?? ''));
        const file = {
            name: 'd64.z64',
            size: bytes.length,
            read: (o: number, n: number) => bytes.subarray(o, o + n),
        };
        const extractor = d64Extractor();
        expect(extractor.listAssets([file], 'files').assets.map(a => a.id)).toContain(ICON_ASSET);
        const out = extractor.buildAsset(ICON_ASSET, [file]);
        expect(out.map(o => o.id).sort()).toEqual(Object.keys(D64_ICON_SPRITES).sort());
        expect(out.filter(o => !validOutput(o)).map(o => o.id)).toEqual([]);
        expect(new Set(out.map(o => (o.kind === 'image' ? o.pixels.join() : ''))).size).toBe(
            out.length,
        );
    });
});

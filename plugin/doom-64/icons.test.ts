import fs from 'node:fs';
import { MIN_ICON_CONTRAST, slotIconContrast, type AssetOutput } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { buildIcons, d64Extractor, ICON_ASSET } from './assets.js';
import { packedSpriteLump } from './synthetic-sprite.js';
import { buildWad } from './synthetic-wad.js';
import { readWad } from './wad.js';
import { d64Pack } from './pack.js';
import { D64_ICON_SPRITES } from './sprite.js';
import { validOutput } from '../valid-output.js';

/* ICONS-14: the core's own check owns how a grid of this width is drawn (wide cards); this
 * holds only the widths the pack asks for */
it('ICONS-14: the weapons are four columns of wide cards, as the keys and artifacts are', () => {
    const grids = d64Pack.catalogue.inventoryLayouts.flatMap(l => (l.kind === 'slotGrid' ? [l] : []));
    expect(grids.map(g => [g.id, g.columns])).toEqual([
        ['weapons', 4],
        ['keys', 3],
    ]);
});

/* ICONS-12 */
describe('ICONS-12: which picture each weapon and key slot shows', () => {
    it('ICONS-18: every pickup, key, artifact and the backpack with a sprite shows it, and the Items tab the shotgun', () => {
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
            'artifact_1',
            'artifact_2',
            'artifact_3',
            'backpack',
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

/* the 18 pictures' mean WCAG luminance over their opaque pixels, measured from the US ROM by the
 * test below: dark gun-metal, keys, artifacts and the backpack */
const D64_ICON_LUMINANCE = 0.0189;
/* the Items tab's icon, the shotgun, the darkest of them */
const D64_TAB_ICON_LUMINANCE = 0.0058;

/* the mean luminance of every opaque pixel in the pictures */
function meanIconLuminance(icons: readonly AssetOutput[]): number {
    const lin = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    let sum = 0;
    let count = 0;
    for (const icon of icons) {
        if (icon.kind !== 'image') throw new Error(`${icon.id} isn't a picture`);
        const px = icon.pixels;
        for (let i = 0; i + 3 < px.length; i += 4) {
            if ((px[i + 3] ?? 0) < 128) continue;
            sum += 0.2126 * lin(px[i] ?? 0) + 0.7152 * lin(px[i + 1] ?? 0) + 0.0722 * lin(px[i + 2] ?? 0);
            count += 1;
        }
    }
    return sum / count;
}

/* THEME-08 (the core): the maintainer, 2026-12-12: "the iconography is dark against a dark theme.
 * Lighter tiles to show the icons over it would work better". On the theme's surface they stood
 * 1.13:1 */
it('THEME-08: the weapons and keys stand at 3:1 or better off their slots', () => {
    expect(slotIconContrast(d64Pack.theme ?? {}, D64_ICON_LUMINANCE)).toBeGreaterThanOrEqual(
        MIN_ICON_CONTRAST,
    );
});

/* THEME-08: the bar puts the game's own tab icons on a chip of the slots' colour (the maintainer,
 * 2026-12-12: the dark shotgun was lost on the dark bar) */
it('THEME-08: the Items tab icon stands at 3:1 or better off its chip in the bar', () => {
    expect(d64Pack.theme?.tabIcons?.inventory).toBe('weapon_shotgun');
    expect(slotIconContrast(d64Pack.theme ?? {}, D64_TAB_ICON_LUMINANCE)).toBeGreaterThanOrEqual(
        MIN_ICON_CONTRAST,
    );
});

const ROM_PATH = process.env.D64_ROM;

describe.runIf(ROM_PATH)("ICONS-12: the pickups' and keys' icons, from the player's ROM", () => {
    it('builds all 18, each one the core takes and a different picture', () => {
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
        /* the figure the slots' test pins */
        expect(meanIconLuminance(out)).toBeCloseTo(D64_ICON_LUMINANCE, 3);
        expect(meanIconLuminance(out.filter(o => o.id === 'weapon_shotgun'))).toBeCloseTo(
            D64_TAB_ICON_LUMINANCE,
            3,
        );
    });
});

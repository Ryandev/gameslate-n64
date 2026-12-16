import { AssetIdSchema } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { iconUse } from '../icon-use.js';
import type { Rom } from '../rom.js';
import { PM64_ICON_TABLE, PM64_ITEM_ICONS } from './icon-table.js';
import { buildMenuIcons, builtIconNames, findItemIconId, ICON_BLOCK_END, ICON_BLOCK_START, iconIdOf, MENU_ICONS } from './menu-icons.js';
import { pm64Pack } from './pack.js';

const entryOf = (name: string) => {
    const entry = PM64_ICON_TABLE[name];
    if (!entry) throw new Error(`no ${name}`);
    return entry;
};

/* a ROM whose every icon has an opaque palette colour 1 and its first pixel set to it */
function romWithIcons(): Rom {
    const bytes = new Uint8Array(ICON_BLOCK_END);
    for (const name of builtIconNames()) {
        const [offset, width, height] = entryOf(name);
        const at = ICON_BLOCK_START + offset;
        bytes[at] = 0x10;
        bytes.set([0xff, 0xff], at + (width * height) / 2 + 2);
    }
    return { bytes } as Rom;
}

describe('Paper Mario menu icons', () => {
    /* ICONS-02 */
    it('builds each icon from its CI4 picture and palette', () => {
        const out = buildMenuIcons(romWithIcons());
        expect(out.map(o => o.id).slice(0, 7)).toEqual(Object.keys(MENU_ICONS));
        const coin = out.find(o => o.id === 'coin');
        if (coin?.kind !== 'image') throw new Error('no coin image');
        expect([coin.width, coin.height]).toEqual([96, 96]);
        expect([...coin.pixels.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    });

    it("finds the menu's seven pictures where they were first summed by hand from icon.yaml", () => {
        const offsets = Object.fromEntries(Object.entries(MENU_ICONS).map(([id, name]) => [id, entryOf(name).slice(0, 2)]));
        expect(offsets).toEqual({
            boots: [0x1320, 32],
            hammer: [0x1980, 32],
            heart: [0x2d440, 24],
            coin: [0x2d580, 24],
            star_point: [0x2d800, 24],
            flower: [0x2ef60, 32],
            star_piece: [0x30400, 32],
        });
    });

    it('keeps every icon inside the block', () => {
        for (const [offset, width, height] of Object.values(PM64_ICON_TABLE))
            expect(ICON_BLOCK_START + offset + (width * height) / 2 + 32).toBeLessThanOrEqual(ICON_BLOCK_END);
    });

    it('refuses a ROM that ends before the icons', () => {
        expect(() => buildMenuIcons({ bytes: new Uint8Array(ICON_BLOCK_START + 16) } as Rom)).toThrow(/runs past/);
    });

    it('refuses a block with nothing there: not the US ROM', () => {
        expect(() => buildMenuIcons({ bytes: new Uint8Array(ICON_BLOCK_END) } as Rom)).toThrow(/is empty/);
    });

    it('gives one picture one id, a valid asset id, and the menu its own ids', () => {
        expect(iconIdOf('gear/boots_1')).toBe('boots');
        expect(iconIdOf('food/Mushroom')).toBe('food.mushroom');
        const ids = builtIconNames().map(iconIdOf);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(AssetIdSchema.safeParse(id).success, id).toBe(true);
        expect(findItemIconId('NotAnItem')).toBeUndefined();
    });

    it('builds every icon the pack names: its tabs, counters, items and checklist entries', () => {
        const built = new Set(buildMenuIcons(romWithIcons()).map(o => o.id));
        const named = [
            ...Object.values(pm64Pack.theme?.tabIcons ?? {}),
            ...pm64Pack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
            ...pm64Pack.catalogue.items.flatMap(i => (i.icon === undefined ? [] : [i.icon])),
            ...pm64Pack.catalogue.collectibles.flatMap(s => (s.entries ?? []).flatMap(e => (e.icon === undefined ? [] : [e.icon]))),
        ];
        expect(named.length).toBeGreaterThan(300);
        expect(named.filter(id => !built.has(id))).toEqual([]);
    });
});

describe('ICONS-02: which picture each tab and counter shows', () => {
    it('the heart, flower, coin, Star Point, Star Piece, boots and hammer, each where the criterion puts it', () => {
        expect(iconUse(pm64Pack)).toEqual({"tabs": {"missions": "star_point", "inventory": "hammer"}, "counters": {"hp": "heart", "fp": "flower", "starPoints": "star_point", "coins": "coin", "starPieces": "star_piece", "boots": "boots", "hammer": "hammer"}});
    });
});

describe('ICONS-15: every item and badge shows the picture its menu draws', () => {
    it('gives each item in Items its item_table icon, the gear the same picture as its counter', () => {
        const items = pm64Pack.catalogue.items.filter(i => i.id.startsWith('item_'));
        expect(items.length).toBeGreaterThan(300);
        for (const item of items) expect(item.icon, item.id).toBe(iconIdOf(PM64_ITEM_ICONS[item.id.slice('item_'.length)] ?? 'none'));
        expect(items.find(i => i.id === 'item_Boots')?.icon).toBe('boots');
        expect(items.find(i => i.id === 'item_Mushroom')?.icon).toBe('food.mushroom');
    });

    it("gives each of the 80 badges in Missions' Badges checklist the same picture as the badge in Items", () => {
        const badges = pm64Pack.catalogue.collectibles.find(s => s.id === 'badges')?.entries ?? [];
        expect(badges).toHaveLength(80);
        const items = new Map(pm64Pack.catalogue.items.map(i => [i.id, i.icon]));
        for (const b of badges) {
            expect(b.icon, b.id).toBeDefined();
            expect(b.icon).toBe(items.get(`item_${b.id.slice('badge_'.length)}`));
        }
    });

    /* pause_partners.c draws each partner's world sprite, animated; pm_icons has no partner picture */
    it('keeps the partners as names: the game has no icon for them', () => {
        expect(pm64Pack.catalogue.items.filter(i => i.id.startsWith('partner_') && i.icon !== undefined)).toEqual([]);
    });
});

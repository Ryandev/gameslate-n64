import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { iconUse } from '../icon-use.js';
import type { AssetSegment } from './asset-table.js';
import { buildHudIcons, DK64_ICONS } from './hud-icons.js';
import { dk64Pack } from './pack.js';


/*
 * An asset segment with two tables, 7 and 0x19, each long enough for the icons' ids: icon i's
 * picture starts with one opaque pixel whose red channel is i + 1, so a picture says which icon's
 * asset it came from; table 0x19's are gzipped as the game stores them.
 */
const red = (k: number) => (k << 3) | (k >> 2);

function segmentWith(picture: (id: string, bytes: Uint8Array) => Uint8Array): { rom: Uint8Array; segment: AssetSegment } {
    const byTable = new Map<number, Map<number, Uint8Array>>();
    for (const [i, [id, s]] of Object.entries(DK64_ICONS).entries()) {
        const wide = 'rgba32' in s;
        const pixels = new Uint8Array(s.width * s.height * (wide ? 4 : 2));
        if (wide) pixels.set([red(i + 1), 0, 0, 255]);
        else new DataView(pixels.buffer).setUint16(0, ((i + 1) << 11) | 1);
        const stored = s.table === 0x19 ? new Uint8Array(zlib.gzipSync(pixels)) : pixels;
        const tableAssets = byTable.get(s.table) ?? new Map<number, Uint8Array>();
        tableAssets.set(s.asset, picture(id, stored));
        byTable.set(s.table, tableAssets);
    }
    const parts: Uint8Array[] = [new Uint8Array(0x80)];
    const dir = new DataView(parts[0]!.buffer);
    let at = 0x80;
    for (const [table, assets] of byTable) {
        dir.setUint32(table * 4, at);
        const count = Math.max(...assets.keys()) + 1;
        const list = new DataView(new ArrayBuffer((count + 1) * 4));
        let offset = at + (count + 1) * 4;
        const data: Uint8Array[] = [];
        for (let i = 0; i < count; i++) {
            list.setUint32(i * 4, offset);
            const bytes = assets.get(i);
            if (bytes) {
                data.push(bytes);
                offset += bytes.length;
            }
        }
        list.setUint32(count * 4, offset);
        parts.push(new Uint8Array(list.buffer), ...data);
        at = offset;
    }
    const rom = new Uint8Array(at);
    let o = 0;
    for (const p of parts) {
        rom.set(p, o);
        o += p.length;
    }
    return { rom, segment: { start: 0, end: rom.length } };
}

describe('Donkey Kong 64 HUD icons', () => {
    it('builds each picture from its asset, raw from table 7 and gunzipped from table 0x19', () => {
        const { rom, segment } = segmentWith((_, b) => b);
        const out = buildHudIcons(rom, segment);
        expect(out.map(o => o.id)).toEqual(Object.keys(DK64_ICONS));
        out.forEach((o, i) => {
            const s = Object.entries(DK64_ICONS).find(([id]) => id === o.id)?.[1];
            if (o.kind !== 'image' || !s) throw new Error(`${o.id} is not a known picture`);
            expect([o.id, o.width, o.height, ...o.pixels.subarray(0, 4)]).toEqual([o.id, s.width * 4, s.height * 4, red(i + 1), 0, 0, 255]);
        });
    });

    it('refuses an empty picture, a missing asset, and one of the wrong size', () => {
        expect(() => buildHudIcons(segmentWith((id, b) => (id === 'film' ? new Uint8Array(b.length) : b)).rom, segmentWith((_, b) => b).segment)).toThrow(/film/);
        const short = segmentWith((id, b) => (id === 'orange' ? b.subarray(0, 100) : b));
        expect(() => buildHudIcons(short.rom, short.segment)).toThrow(/the orange picture is 100 bytes/);
        const gone = segmentWith((id, b) => (id === 'crystal_coconut' ? new Uint8Array() : b));
        expect(() => buildHudIcons(gone.rom, gone.segment)).toThrow(/crystal_coconut picture \(asset 378 in table 7\) is empty/);
    });

    /* ICONS-08 */
    it('has a picture for every icon the pack names', () => {
        const named = [
            ...Object.values(dk64Pack.theme?.tabIcons ?? {}),
            ...dk64Pack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
        ];
        expect(named.length).toBeGreaterThan(0);
        expect(named.filter(id => !(id in DK64_ICONS))).toEqual([]);
    });
});

describe('ICONS-08: which picture each tab and counter shows', () => {
    it('the melon, banana coin, orange, crystal coconut, film and golden banana, each where the criterion puts it', () => {
        expect(iconUse(dk64Pack)).toMatchObject({"tabs": {"inventory": "melon", "missions": "golden_banana"}, "counters": {"melons": "melon", "coins": "banana_coin", "oranges": "orange", "crystals": "crystal_coconut", "film": "film", "goldenBananas": "golden_banana"}});
    });
});

describe('ICONS-16: Progress, the keys, the coins, the blueprints and the medals show the pause menu\'s and HUD\'s pictures', () => {
    it("gives Progress's counters the key, crown, medal, fairy and DK's blueprint", () => {
        expect(iconUse(dk64Pack).counters).toMatchObject({ keys: 'boss_key', crowns: 'battle_crown', medals: 'banana_medal', fairies: 'banana_fairy', blueprints: 'blueprint_dk' });
    });

    it("gives every key slot the key, every medal slot the medal, each blueprint its kong's colour in both grids, each special coin its own; the freed kongs stay names", () => {
        const icon = (id: string) => dk64Pack.catalogue.items.find(i => i.id === id)?.icon;
        const items = dk64Pack.catalogue.items;
        for (const i of items.filter(x => x.category === 'keys')) expect(i.icon).toBe('boss_key');
        for (const i of items.filter(x => x.category === 'medals')) expect(i.icon).toBe('banana_medal');
        expect(icon('nintendo-coin')).toBe('nintendo_coin');
        expect(icon('rareware-coin')).toBe('rareware_coin');
        const blueprints = items.filter(x => x.category === 'blueprints' || x.category === 'blueprints turned in');
        expect(blueprints).toHaveLength(80);
        for (const kong of ['dk', 'diddy', 'lanky', 'tiny', 'chunky'])
            for (const i of blueprints.filter(x => x.id.endsWith(`-${kong}`))) expect(i.icon).toBe(`blueprint_${kong}`);
        expect(items.filter(x => x.category === 'kongs').map(x => x.icon)).toEqual([undefined, undefined, undefined, undefined]);
        expect(items.flatMap(i => (i.icon && !(i.icon in DK64_ICONS) ? [i.icon] : []))).toEqual([]);
    });
});

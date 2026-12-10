import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { AssetSegment } from './asset-table.js';
import { buildHudIcons, DK64_ICONS } from './hud-icons.js';
import { dk64Pack } from './pack.js';

const RGBA16_WHITE = [0xff, 0xff];

/*
 * An asset segment with two tables, 7 and 0x19, each long enough for the icons' ids: every icon's
 * picture starts with one opaque white pixel, table 0x19's gzipped as the game stores them.
 */
function segmentWith(picture: (id: string, bytes: Uint8Array) => Uint8Array): { rom: Uint8Array; segment: AssetSegment } {
    const byTable = new Map<number, Map<number, Uint8Array>>();
    for (const [id, s] of Object.entries(DK64_ICONS)) {
        const pixels = new Uint8Array(s.width * s.height * 2);
        pixels.set(RGBA16_WHITE);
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
        const banana = out.find(o => o.id === 'golden_banana');
        const film = out.find(o => o.id === 'film');
        if (banana?.kind !== 'image' || film?.kind !== 'image') throw new Error('missing pictures');
        expect([banana.width, banana.height, film.width, film.height]).toEqual([176, 176, 192, 168]);
        expect([...banana.pixels.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    });

    it('refuses an empty picture, a missing asset, and one of the wrong size', () => {
        expect(() => buildHudIcons(segmentWith((id, b) => (id === 'film' ? new Uint8Array(b.length) : b)).rom, segmentWith((_, b) => b).segment)).toThrow(/film/);
        const short = segmentWith((id, b) => (id === 'orange' ? b.subarray(0, 100) : b));
        expect(() => buildHudIcons(short.rom, short.segment)).toThrow(/the orange picture is 100 bytes/);
        const gone = segmentWith((id, b) => (id === 'crystal_coconut' ? new Uint8Array() : b));
        expect(() => buildHudIcons(gone.rom, gone.segment)).toThrow(/crystal_coconut picture \(asset 378 in table 7\) is empty/);
    });

    it('has a picture for every icon the pack names', () => {
        const named = [
            ...Object.values(dk64Pack.theme?.tabIcons ?? {}),
            ...dk64Pack.catalogue.counters.flatMap(c => (c.icon === undefined ? [] : [c.icon])),
        ];
        expect(named.length).toBeGreaterThan(0);
        expect(named.filter(id => !(id in DK64_ICONS))).toEqual([]);
    });
});

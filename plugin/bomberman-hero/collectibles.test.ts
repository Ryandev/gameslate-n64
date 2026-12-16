import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADDRESSES as A, OBJECT, OBJECT_TYPE, SAVE_SLOT } from './addresses.js';
import { GOLD_BOMB_SET, GOLD_BOMBS, GOLD_BOMBS_SET, TREASURE_SET, TREASURES, type Placed } from './collectibles.js';
import { isPlayMap, readMapRecords } from './maps.js';
import { readPlacements } from './placements.js';
import { bhSource } from './source.js';
import { rdramMemory, romFile } from './synthetic-rom.js';
import { readRom } from '../rom.js';

/*
 * Against the player's ROM and the TAS replay's snapshots, when given (BMH_ROM, BMH_SNAPSHOTS:
 * map.test.ts): the committed bit tables are the ROM's placement lists, and the replay's objects and
 * rising bits agree with them.
 */
const ROM_PATH = process.env.BMH_ROM;
const SNAPSHOTS = process.env.BMH_SNAPSHOTS;
/* object slots scanned in a snapshot: past these the types read beyond the type table (README) */
const SLOTS_SCANNED = 160;
const RDRAM_MASK = 0x1fffffff;

const key = (p: Placed) => `${p.map}:${p.planet}/${p.area}/${p.stage}`;

describe('Bomberman Hero gold bombs and treasures', () => {
    it('lists 24 gold bombs and 3 sets of 8 treasures, with unique ids', () => {
        expect(GOLD_BOMBS).toHaveLength(24);
        expect(TREASURES.map(set => set.length)).toEqual([8, 8, 8]);
        expect(new Set(GOLD_BOMB_SET.entries?.map(e => e.id)).size).toBe(24);
        expect(new Set(TREASURE_SET.entries?.map(e => e.id)).size).toBe(24);
    });

    it('names each by its number, the stage on its Where line', () => {
        expect(GOLD_BOMB_SET.entries?.[0]).toMatchObject({ id: 'gold-bomb-01', where: 'Planet 1, area 1, stage 4', locationId: 'map-04' });
        expect(GOLD_BOMB_SET.entries?.[1]).toMatchObject({ id: 'gold-bomb-02', where: 'Planet 1, area 1, stage 5', locationId: 'map-05' });
        expect(TREASURE_SET.entries?.[18]).toMatchObject({ id: 'treasure-3-3', name: 'Treasure 3 of set 3', where: 'Planet 2, area 1, stage 1', locationId: 'map-68' });
    });

    it.runIf(ROM_PATH)("copies the bit tables from the ROM's placement lists", () => {
        const rom = readRom(romFile(new Uint8Array(fs.readFileSync(ROM_PATH ?? ''))));
        const gold: string[][] = GOLD_BOMBS.map(() => []);
        const treasures: string[][][] = TREASURES.map(set => set.map(() => []));
        /* the test maps (planet 0) hold every bomb and treasure; only a planet's maps count */
        for (const record of readMapRecords(rom).filter(r => r.planet > 0)) {
            const placed: Placed = { map: record.index, planet: record.planet, area: record.area, stage: record.stage };
            for (const p of readPlacements(rom, record.index)) {
                if (p.type === OBJECT_TYPE.goldBomb) gold[p.param]?.push(key(placed));
                const set = OBJECT_TYPE.treasures.findIndex(t => t === p.type);
                if (set >= 0) treasures[set]?.[p.param]?.push(key(placed));
                if (p.type === OBJECT_TYPE.goldBomb || set >= 0) expect(isPlayMap(record), `map ${record.index}`).toBe(true);
            }
        }
        expect(gold).toEqual(GOLD_BOMBS.map(p => [key(p)]));
        expect(treasures).toEqual(TREASURES.map(set => set.map(p => [key(p)])));
    });

    it.runIf(SNAPSHOTS)("finds each gold bomb object the replay shows on a map its bit's table names, and each bit rising there", () => {
        const frames = fs.readdirSync(SNAPSHOTS ?? '').filter(f => fs.existsSync(path.join(SNAPSHOTS ?? '', f, 'rdram.bin')) && Number(f) % 2500 === 0);
        const seen: string[] = [];
        let previous: { frame: string; map: number; bits: number[] } | null = null;
        const risen: string[] = [];
        for (const frame of frames) {
            const ram = new Uint8Array(fs.readFileSync(path.join(SNAPSHOTS ?? '', frame, 'rdram.bin')));
            const view = new DataView(ram.buffer);
            const map = view.getUint32(A.mapIndex & RDRAM_MASK);
            for (let slot = 0; slot < SLOTS_SCANNED; slot++) {
                const at = (A.playerPosition & RDRAM_MASK) + slot * OBJECT.stride;
                if (view.getInt16(at + OBJECT.type) !== OBJECT_TYPE.goldBomb) continue;
                const bit = view.getInt16(at + OBJECT.param);
                expect(GOLD_BOMBS[bit]?.map, `${frame}: bit ${bit} on map ${map}`).toBe(map);
                seen.push(`${frame}:${bit}`);
            }
            const state = bhSource.createSession(rdramMemory(ram))?.poll();
            const bytes = state?.flagSets?.[GOLD_BOMBS_SET];
            if (!bytes) throw new Error(`${frame}: no gold bombs read`);
            expect(bytes, frame).toHaveLength(SAVE_SLOT.setBytes);
            const byteAt = (i: number): number => {
                const byte = bytes[i];
                if (byte === undefined) throw new Error(`${frame}: no gold bomb byte ${i}`);
                return byte;
            };
            const bits = GOLD_BOMBS.map((_, n) => (byteAt(n >> 3) >> (n & 7)) & 1);
            if (previous) {
                const was = previous;
                const rose = bits.flatMap((b, n) => (b && !was.bits[n] ? [n] : []));
                /* one at a time, each while the game was on a map its placements name */
                expect(rose.length, `${frame}`).toBeLessThanOrEqual(1);
                for (const n of rose) {
                    expect([was.map, map], `bit ${n} rose between ${was.frame} and ${frame}`).toContain(GOLD_BOMBS[n]?.map);
                    risen.push(`${n}@${frame}`);
                }
                expect(bits.every((b, n) => b >= (was.bits[n] ?? 0)), `${frame}: no bit falls`).toBe(true);
            }
            previous = { frame, map, bits };
        }
        /* 24 sightings of 17 bombs (README), and bits 0 to 20 rising in order */
        /* the 17 bombs: bits 1 to 6, 8, 10 to 18 and 20 (README) */
        const bitsSeen = [...new Set(seen.map(s => Number(s.split(':')[1])))].sort((x, y) => x - y);
        expect(bitsSeen).toEqual([1, 2, 3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20]);
        expect(seen).toHaveLength(24);
        expect(risen.map(r => Number(r.split('@')[0]))).toEqual(Array.from({ length: 21 }, (_, n) => n));
    });
});

describe('DESIGN-11: Bomberman Hero rows named for the thing, the stage on the Where line', () => {
    it('names gold bombs and treasures by number, with the stage apart', () => {
        expect(GOLD_BOMB_SET.entries?.[0]).toMatchObject({ name: 'Gold bomb 1', where: 'Planet 1, area 1, stage 4' });
        expect(TREASURE_SET.entries?.[0]).toMatchObject({ name: 'Treasure 1 of set 1', where: expect.stringMatching(/^Planet \d, area \d, stage \d$/) });
        expect([...(GOLD_BOMB_SET.entries ?? []), ...(TREASURE_SET.entries ?? [])].filter(e => /Planet/.test(e.name))).toEqual([]);
    });
});

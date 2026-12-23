import fs from 'node:fs';
import { AssetOutputSchema, CollectibleEntrySchema, collectibleRowStatus, evaluate, findCounterChecklist, progressCountProblems, type CollectibleEntry, type GameState } from '@gameslate/sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildLists, d64Extractor } from './assets.js';
import { levelLists, LISTS_ASSET } from './checklists.js';
import { readLevel, type Level, type Thing } from './level.js';
import { levelLandmarks } from './map.js';
import { d64Pack } from './pack.js';
import { MAPS, mapId } from './places.js';
import { romOrder, toBigEndian } from '../rom.js';
import { SKILLS } from './source.js';
import { buildWad, roomLevel } from './synthetic-wad.js';
import { IWAD_ROM_OFFSET, mapLumpName, mapWad, readWad, romWad, type Wad } from './wad.js';

const ListsSchema = z.object({ items: z.array(CollectibleEntrySchema), secrets: z.array(CollectibleEntrySchema) }).strict();

/* the lists as the app reads them from the built file */
function builtLists(wad: Wad) {
    const [out] = buildLists(wad);
    if (out?.kind !== 'notes') throw new Error('no lists built');
    return { id: out.id, ...ListsSchema.parse(JSON.parse(out.json)) };
}

const thing = (x: number, type: number, options: number, tid = 0): Thing => ({ x, y: 64, z: 0, angle: 0, type, options, tid });
/* the synthetic room (its east half a secret sector) with these things in it */
const roomWith = (things: Thing[]): Level => ({ ...readLevel(readWad(buildWad(roomLevel()), 'test'), 'MAP01'), things });

const inLevel = (locationId: string, more: Partial<GameState> = {}): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 0 },
    locationId,
    difficulty: 'watch-me-die',
    position: null,
    inventory: [],
    objectives: {},
    flags: {},
    ...more,
});
const statuses = (rows: readonly CollectibleEntry[], state: GameState) => rows.map(r => collectibleRowStatus(r, state));

describe('D64ITEMS-01: Items and Secrets this level open lists of what is left (design rule 12)', () => {
    it('opens a list from both counts, and none from Kills', () => {
        expect(progressCountProblems(d64Pack.catalogue)).toEqual([]);
        const opened = ['kills', 'items', 'secrets'].map(id => findCounterChecklist(d64Pack.catalogue, id)?.localSource);
        expect(opened).toEqual([undefined, { file: `notes/${LISTS_ASSET}.json`, key: 'items' }, { file: `notes/${LISTS_ASSET}.json`, key: 'secrets' }]);
    });

    it('lists what the game counts: MF_COUNTITEM things as items, secret sectors and MTF_SECRET things as secrets', () => {
        /* a health bonus, a box of shells (no item), a soulsphere that is a secret too, a shotgun that is a secret */
        const { items, secrets } = levelLists(roomWith([thing(8, 2014, 7), thing(16, 2049, 7), thing(24, 2013, 0x107), thing(40, 2001, 0x107)]), 'map-01');
        expect(items.map(r => [r.name, r.where, r.revealWhen])).toEqual([
            ['Health bonus', 'Pinned on the Map.', { at: 'map-01' }],
            ['Soulsphere', 'Pinned on the Map. Picking it up counts as a secret.', undefined],
        ]);
        expect(secrets.map(r => [r.name, r.where, r.revealWhen])).toEqual([
            ['Secret area 1', 'Pinned on the Map. Step into it.', undefined],
            ['Secret pickup 1', 'Pinned on the Map. Picking it up counts as a secret.', undefined],
            ['Secret pickup 2', 'Pinned on the Map. Picking it up counts as a secret.', undefined],
        ]);
    });

    it('ticks a row by its pin: each tracked row is collected by the condition of a pin of its level', () => {
        const level = roomWith([thing(8, 2014, 7), thing(24, 2013, 0x107)]);
        const pins = levelLandmarks(level, 'map-01').map(p => JSON.stringify(p.collectedBy));
        const { items, secrets } = levelLists(level, 'map-01');
        for (const row of [...items, ...secrets]) expect(pins, row.id).toContain(JSON.stringify(row.collectedBy));
        const state = inLevel('map-01', { flags: { 'map-01-item-8-64-49': true, 'map-01-item-24-64-62': false }, flagSets: { 'map-01-secret-sectors': [0b10] } });
        expect([statuses(items, state), statuses(secrets, state)]).toEqual([
            ['missing', 'collected'],
            ['missing', 'collected'],
        ]);
    });

    it('is in the list only in its level, on the skills it is placed on', () => {
        const { items } = levelLists(roomWith([thing(8, 2014, 4), thing(16, 2014, 7)]), 'map-01');
        const flags = { 'map-01-item-8-64-49': true, 'map-01-item-16-64-49': true };
        expect(statuses(items, inLevel('map-01', { flags }))).toEqual(['missing', 'missing']);
        expect(statuses(items, inLevel('map-01', { flags, difficulty: 'be-gentle' }))).toEqual([null, 'missing']);
        expect(statuses(items, inLevel('map-02', { flags }))).toEqual([null, null]);
    });

    it('says when a row is not tracked: a thing with a tid can go without being picked up', () => {
        const [row] = levelLists(roomWith([thing(8, 2014, 0x27, 5)]), 'map-01').items;
        expect(row?.collectedBy).toBeUndefined();
        expect(row?.where).toMatch(/Appears when something in the level spawns it\. An action in the level can remove it/);
    });

    it('builds every level into one file, no row id twice', () => {
        const wadBytes = buildWad([...MAPS.map((_, i) => ({ name: mapLumpName(i + 1), data: buildWad([{ name: mapLumpName(i + 1), data: new Uint8Array(0) }, ...roomLevel().slice(1)]) })), { name: 'ENDOFWAD', data: new Uint8Array(0) }]);
        const { id, items, secrets } = builtLists(readWad(wadBytes, 'test'));
        expect([id, items.length]).toEqual([LISTS_ASSET, 0]);
        /* the room's secret sector and its secret medikit, in each level */
        expect(secrets.map(r => r.locationId)).toEqual(MAPS.flatMap((_, i) => [mapId(i + 1), mapId(i + 1)]));
        expect(new Set(secrets.map(r => r.id)).size).toBe(secrets.length);

        /* the same lists through the extractor, from a US 1.0 ROM holding that WAD */
        const rom = new Uint8Array(IWAD_ROM_OFFSET['NDME.0'] + wadBytes.length);
        rom.set([0x80, 0x37, 0x12, 0x40]);
        rom.set([0x4e, 0x44, 0x4d, 0x45, 0x00], 0x3b);
        rom.set(wadBytes, IWAD_ROM_OFFSET['NDME.0']);
        const outputs = d64Extractor().buildAsset(LISTS_ASSET, [{ name: 'doom64.z64', size: rom.length, read: (offset, length) => rom.subarray(offset, offset + length) }]);
        expect(outputs).toEqual(buildLists(readWad(wadBytes, 'test')));
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
    });

    /* doominfo.c's nine MF_COUNTITEM rows */
    it.each([2013, 2014, 2015, 2022, 2023, 2024, 2026, 2045, 83])('lists doomednum %s as an item', type => {
        expect(levelLists(roomWith([thing(8, type, 7)]), 'map-01').items).toHaveLength(1);
    });

    it('lists a secret key, and a secret pickup only on the skills it is placed on', () => {
        /* a blue keycard, and a shotgun on Watch me die! only: both MTF_SECRET */
        const { secrets } = levelLists(roomWith([thing(8, 5, 0x107), thing(16, 2001, 0x104)]), 'map-01');
        const listedOn = (difficulty: string) => secrets.filter(r => r.when && evaluate(r.when, inLevel('map-01', { difficulty })) === 'met').map(r => r.name);
        expect(listedOn('watch-me-die')).toEqual(['Secret area 1', 'Secret pickup 1', 'Secret pickup 2']);
        expect(listedOn('be-gentle')).toEqual(['Secret area 1', 'Secret pickup 1']);
    });
});

/* mobjinfo[] as pins.test.ts reads it from the ROM: 131 rows of 0x60 bytes, doomednum first, flags at 0x54 */
const MOBJINFO = { address: 0x80051238, rows: 131, rowBytes: 0x60, flags: 0x54 } as const;
const MF_COUNTITEM = 0x800000;
const MTF_SECRET = 0x100;
const SKILL_BIT = [1, 1, 2, 4];

describe.runIf(process.env['D64_ROM'])('D64ITEMS-01 against the player\'s own US 1.0 ROM', () => {
    let wad: Wad | undefined;
    const counted = new Set<number>();
    beforeAll(() => {
        const file = new Uint8Array(fs.readFileSync(process.env['D64_ROM'] ?? ''));
        const order = romOrder(file.subarray(0, 4));
        if (!order) throw new Error('not an N64 ROM');
        const rom = toBigEndian(file, order);
        wad = romWad(rom, 'NDME.0');
        const v = new DataView(rom.buffer, rom.byteOffset, rom.byteLength);
        const base = MOBJINFO.address - v.getUint32(8) + 0x1000;
        for (let i = 0; i < MOBJINFO.rows; i++) {
            const row = base + i * MOBJINFO.rowBytes;
            if (v.getInt32(row + MOBJINFO.flags) & MF_COUNTITEM) counted.add(v.getInt32(row));
        }
    });

    it('has a row for all the game adds to its totals, in every level on every skill', () => {
        if (!wad) throw new Error('no ROM');
        expect(counted.size).toBeGreaterThan(0);
        const lists = builtLists(wad);
        let compared = 0;
        for (const [i] of MAPS.entries()) {
            const level = readLevel(mapWad(wad, i + 1), mapLumpName(i + 1));
            for (const [skill, difficulty] of SKILLS.entries()) {
                const state = inLevel(mapId(i + 1), { difficulty });
                const listed = (rows: CollectibleEntry[]) => rows.filter(r => r.when && evaluate(r.when, state) === 'met').length;
                const placed = level.things.filter(t => t.options & (SKILL_BIT[skill] ?? 0));
                const want = {
                    items: placed.filter(t => counted.has(t.type)).length,
                    secrets: level.sectors.filter(s => s.flags & 0x20).length + placed.filter(t => t.options & MTF_SECRET).length,
                };
                expect({ items: listed(lists.items), secrets: listed(lists.secrets) }, `${mapId(i + 1)} ${difficulty}`).toEqual(want);
                compared += want.items + want.secrets;
            }
        }
        expect(compared).toBeGreaterThan(0);
    });
});

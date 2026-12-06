import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { readGlobalData, readGlobalTables } from './global-data.js';

/*
 * A hand-made global segment at the US ROM's place: a first member that only has to start with the
 * gzip magic and end with its size (nothing unpacks it), then the data member, gzipped, ending the
 * segment. The data holds hand-made tables at the symbols' addresses.
 */
const CODE_BYTES = 0x149160;
const DATA_BYTES = S.global_BSS_START - S.global_VRAM - CODE_BYTES;
const DATA_BASE = S.global_VRAM + CODE_BYTES;
const MAGIC = [0x1f, 0x8b, 0x08];

function romWith(data: Uint8Array, opts: { codeBytes?: number; extraMagicAt?: number } = {}): Uint8Array {
    const rom = new Uint8Array(S.global_ROM_END);
    const member = new Uint8Array(zlib.gzipSync(data));
    const second = S.global_ROM_END - member.length;
    rom.set(MAGIC, S.global_ROM_START);
    new DataView(rom.buffer).setUint32(second - 4, opts.codeBytes ?? CODE_BYTES, true);
    rom.set(member, second);
    if (opts.extraMagicAt !== undefined) rom.set(MAGIC, S.global_ROM_START + opts.extraMagicAt);
    return rom;
}

/** The data member, with `write` given a view by VRAM address. */
function dataWith(write: (at: (vram: number) => number, v: DataView) => void): Uint8Array {
    const data = new Uint8Array(DATA_BYTES);
    write(vram => vram - DATA_BASE, new DataView(data.buffer));
    return data;
}

const flagRow = (v: DataView, at: number, row: { map: number; id: number; flag: number; value: number }) => {
    v.setUint8(at + O['FlagTableEntry.map'], row.map);
    v.setInt16(at + O['FlagTableEntry.id'], row.id);
    v.setInt16(at + O['FlagTableEntry.flag'], row.flag);
    v.setUint8(at + O['FlagTableEntry.value'], row.value);
};

const END_ROW = { map: 0xff, id: 0, flag: 0, value: 0 };
const TABLES = dataWith((at, v) => {
    flagRow(v, at(S.gMapObjectFlags), { map: 7, id: 3, flag: 0x41, value: 3 });
    flagRow(v, at(S.gMapObjectFlags) + SIZES.FlagTableEntry, { map: 0x11, id: -2, flag: 0x248, value: 6 });
    flagRow(v, at(S.gSpawnFlagConditions), { map: 7, id: 12, flag: 0x24d, value: 0 });
    flagRow(v, at(S.gSpawnFlagConditions) + SIZES.FlagTableEntry, END_ROW);
    flagRow(v, at(S.gSpawnFlagConditions) + 2 * SIZES.FlagTableEntry, { map: 8, id: 1, flag: 0x24e, value: 0 });
    v.setInt16(at(S.gRewardDropFlags) + O['FlagTableEntry4.id'], 0x60);
    v.setUint8(at(S.gRewardDropFlags) + O['FlagTableEntry4.value'], 4);
    v.setUint8(at(S.gMapHubWorldIndex) + 0x26, 1);
    v.setUint16(at(S.gWorldLobbyMaps), 0xa9);
    v.setUint16(at(S.gWorldLobbyMaps) + 8 * 2, 0xaa);
    v.setUint16(at(S.gWorldBossMaps), 0x08);
    v.setUint16(at(S.gWorldBossMaps) + 7 * 2, 0xcb);
    /* the word past the table: not a boss map */
    v.setUint16(at(S.gWorldBossMaps) + 8 * 2, 0x99);
    v.setUint16(at(S.gVolumeTriggerHooks) + 3 * SIZES.VolumeTriggerHook + O['VolumeTriggerHook.actorType'], 12);
    v.setUint8(at(S.gVolumeTriggerHooks) + 3 * SIZES.VolumeTriggerHook + O['VolumeTriggerHook.subtype'], 5);
    v.setUint16(at(S.gSpawnEntryTable) + 200 * SIZES.SpawnEntry + O['SpawnEntry.actorType'], 241);
});

describe("the global segment's data (global-data.ts)", () => {
    it('unpacks the second member, based past the first one\'s size', () => {
        const { view, base } = readGlobalData(romWith(TABLES));
        expect(base).toBe(DATA_BASE);
        expect(view.byteLength).toBe(DATA_BYTES);
        expect(view.getUint16(S.gWorldLobbyMaps - base)).toBe(0xa9);
    });

    it('refuses a third magic, members that do not unpack up to the bss, and a ROM too short', () => {
        expect(() => readGlobalData(romWith(TABLES, { extraMagicAt: 0x100 }))).toThrow(/isn't two gzip members \(3 magics\)/);
        expect(() => readGlobalData(romWith(TABLES, { codeBytes: CODE_BYTES + 4 }))).toThrow(/not up to its bss/);
        expect(() => readGlobalData(new Uint8Array(S.global_ROM_END - 1))).toThrow(/ends before the global segment/);
        expect(() => readGlobalData(new Uint8Array(S.global_ROM_END))).toThrow(/isn't two gzip members/);
    });

    it('reads each table, its rows up to the next symbol, and the spawn flags up to their end row', () => {
        const tables = readGlobalTables(romWith(TABLES));
        expect(tables.mapObjectFlags).toHaveLength((S.gSpawnFlagConditions - S.gMapObjectFlags) / SIZES.FlagTableEntry);
        expect(tables.mapObjectFlags.slice(0, 2)).toEqual([
            { map: 7, id: 3, flag: 0x41, value: 3 },
            { map: 0x11, id: -2, flag: 0x248, value: 6 },
        ]);
        /* the row past the end row isn't read */
        expect(tables.spawnFlags).toEqual([{ map: 7, id: 12, flag: 0x24d, value: 0 }]);
        expect(tables.rewardDrops).toHaveLength((S.gFlagRangeRewards - S.gRewardDropFlags) / SIZES.FlagTableEntry4);
        expect(tables.rewardDrops[0]).toEqual({ flag: 0x60, value: 4 });
        expect(tables.mapWorld).toHaveLength(221);
        expect(tables.mapWorld[0x26]).toBe(1);
        expect(tables.lobbies).toEqual([0xa9, 0, 0, 0, 0, 0, 0, 0, 0xaa]);
        expect(tables.bossMaps).toEqual([0x08, 0, 0, 0, 0, 0, 0, 0xcb]);
        expect(tables.hooks).toHaveLength(39);
        expect(tables.hooks[3]).toEqual({ actorType: 12, subtype: 5 });
        expect(tables.spawnEntryType(200)).toBe(241);
    });

    it('refuses spawn flags with no end row', () => {
        const noEnd = dataWith((at, v) => flagRow(v, at(S.gSpawnFlagConditions), { map: 7, id: 12, flag: 0x24d, value: 0 }));
        expect(() => readGlobalTables(romWith(noEnd))).toThrow(/gSpawnFlagConditions has no end row/);
    });
});

/*! Derived from Unstripped/decomp_dk64 (CC0 1.0, its contributors); see THIRD_PARTY_NOTICES.md */
import { OFFSETS as O, SIZES, SYMBOLS as S } from './addresses.js';
import { gunzipAsset } from './asset-table.js';
import { MAP_COUNT } from './maps.js';

/*
 * The tables of the global segment's .data a map's collectibles are looked up in, read from the
 * player's ROM (never committed). bootMainThread unpacks the segment from global_ROM_START at
 * global_VRAM by decompressGlobal: two gzip members back to back, the code and then the data, up
 * to the bss (src/boot/main.c). Only the second is unpacked here: it starts at the one gzip magic
 * inside the segment, and the two members' sizes (each member's ISIZE, RFC 1952) must add up to
 * global_BSS_START - global_VRAM, so a wrong split fails loud. The data then sits at global_VRAM
 * plus the code's size.
 */

/** One row of gMapObjectFlags or gSpawnFlagConditions (FlagTableEntry, actor.h). */
export interface MapFlagRow {
    map: number;
    id: number;
    flag: number;
    value: number;
}

/** One row of gRewardDropFlags (FlagTableEntry4, 135D30_flags.c): the flag a reward sets and its kong value. */
export interface RewardDrop {
    flag: number;
    value: number;
}

/** One hook of gVolumeTriggerHooks (VolumeTriggerHook, 1332B0_volume_trigger.c). */
export interface TriggerHook {
    actorType: number;
    subtype: number;
}

export interface GlobalTables {
    /** gMapObjectFlags: a placed model's save flag and kong, by map and mapObjectId (flagGetForMapObject) */
    mapObjectFlags: MapFlagRow[];
    /** gSpawnFlagConditions: a spawn node's flag, by map and node id (spawnFlagLookup) */
    spawnFlags: MapFlagRow[];
    /** gRewardDropFlags: index n - 1 is reward index n (flagLookupIdByIndex) */
    rewardDrops: RewardDrop[];
    /** gMapHubWorldIndex: each map's world */
    mapWorld: number[];
    /** gWorldLobbyMaps' first nine, the maps mapIsLobby tests */
    lobbies: number[];
    /** gWorldBossMaps: each world's boss map, the one its boss door leads to (8F4B0.c) */
    bossMaps: number[];
    /** gVolumeTriggerHooks */
    hooks: TriggerHook[];
    /** the actor type of a row of gSpawnEntryTable (spawnNodeInitActorFromEntry) */
    spawnEntryType: (entryIndex: number) => number;
}

const GZIP_MAGIC = [0x1f, 0x8b, 0x08];
const ISIZE_BYTES = 4;
/* mapIsLobby tests the first nine of gWorldLobbyMaps (3C10_map_transition.c) */
const LOBBY_COUNT = 9;
/* gWorldBossMaps[8] (3C10_map_transition.c) */
const BOSS_MAP_COUNT = 8;
/* gVolumeTriggerHooks[39] (1332B0_volume_trigger.c) */
const HOOK_COUNT = 39;
/* gSpawnFlagConditions ends at a row of map 0xFF (hudPauseMenu's scan, ACDC0_pause_menu.c) */
const SPAWN_FLAGS_END = 0xff;

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The global segment's .data, unpacked from the ROM: a reader by VRAM address. */
export function readGlobalData(rom: Uint8Array): { view: DataView; base: number } {
    if (S.global_ROM_END > rom.length) throw new Error('the ROM ends before the global segment');
    const seg = rom.subarray(S.global_ROM_START, S.global_ROM_END);
    const starts: number[] = [];
    for (let i = 1; i + GZIP_MAGIC.length <= seg.length; i++) {
        if (GZIP_MAGIC.every((b, k) => seg[i + k] === b)) starts.push(i);
    }
    const second = starts[0];
    if (seg[0] !== GZIP_MAGIC[0] || second === undefined || starts.length !== 1) {
        throw new Error(`the global segment isn't two gzip members (${starts.length + 1} magics)`);
    }
    const view = viewOf(seg);
    const codeSize = view.getUint32(second - ISIZE_BYTES, true);
    const dataSize = view.getUint32(seg.length - ISIZE_BYTES, true);
    if (codeSize + dataSize !== S.global_BSS_START - S.global_VRAM) {
        throw new Error(`the global segment's members unpack to 0x${codeSize.toString(16)} + 0x${dataSize.toString(16)} bytes, not up to its bss`);
    }
    return { view: viewOf(gunzipAsset(seg.subarray(second), dataSize, "the global segment's data")), base: S.global_VRAM + codeSize };
}

/** The tables, checked against what the game can hold. */
export function readGlobalTables(rom: Uint8Array): GlobalTables {
    const { view, base } = readGlobalData(rom);
    const at = (vram: number, bytes: number) => {
        const offset = vram - base;
        if (offset < 0 || offset + bytes > view.byteLength) throw new Error(`0x${vram.toString(16)} is outside the global segment's data`);
        return offset;
    };
    const flagRow = (vram: number): MapFlagRow => {
        const o = at(vram, SIZES.FlagTableEntry);
        return {
            map: view.getUint8(o + O['FlagTableEntry.map']),
            id: view.getInt16(o + O['FlagTableEntry.id']),
            flag: view.getInt16(o + O['FlagTableEntry.flag']),
            value: view.getUint8(o + O['FlagTableEntry.value']),
        };
    };
    /* each table runs up to the symbol after it in .data */
    const rows = (first: number, next: number, size: number) => {
        const count = (next - first) / size;
        if (!Number.isInteger(count) || count <= 0) throw new Error(`0x${first.toString(16)}-0x${next.toString(16)} isn't a table of ${size}-byte rows`);
        return Array.from({ length: count }, (_, i) => first + i * size);
    };
    const spawnFlags: MapFlagRow[] = [];
    for (const vram of rows(S.gSpawnFlagConditions, S.gTriggerOnceFlags, SIZES.FlagTableEntry)) {
        const row = flagRow(vram);
        if (row.map === SPAWN_FLAGS_END) break;
        spawnFlags.push(row);
    }
    if (spawnFlags.length === rows(S.gSpawnFlagConditions, S.gTriggerOnceFlags, SIZES.FlagTableEntry).length) throw new Error('gSpawnFlagConditions has no end row');
    return {
        mapObjectFlags: rows(S.gMapObjectFlags, S.gSpawnFlagConditions, SIZES.FlagTableEntry).map(flagRow),
        spawnFlags,
        rewardDrops: rows(S.gRewardDropFlags, S.gFlagRangeRewards, SIZES.FlagTableEntry4).map(vram => {
            const o = at(vram, SIZES.FlagTableEntry4);
            return { flag: view.getInt16(o + O['FlagTableEntry4.id']), value: view.getUint8(o + O['FlagTableEntry4.value']) };
        }),
        mapWorld: Array.from({ length: MAP_COUNT }, (_, i) => view.getUint8(at(S.gMapHubWorldIndex + i, 1))),
        lobbies: Array.from({ length: LOBBY_COUNT }, (_, i) => view.getUint16(at(S.gWorldLobbyMaps + i * 2, 2))),
        bossMaps: Array.from({ length: BOSS_MAP_COUNT }, (_, i) => view.getUint16(at(S.gWorldBossMaps + i * 2, 2))),
        hooks: Array.from({ length: HOOK_COUNT }, (_, i) => {
            const o = at(S.gVolumeTriggerHooks + i * SIZES.VolumeTriggerHook, SIZES.VolumeTriggerHook);
            return { actorType: view.getUint16(o + O['VolumeTriggerHook.actorType']), subtype: view.getUint8(o + O['VolumeTriggerHook.subtype']) };
        }),
        /* SpawnNode.baseEntryIndex is a u8, so every row it can name lies in .data */
        spawnEntryType: entryIndex => view.getUint16(at(S.gSpawnEntryTable + entryIndex * SIZES.SpawnEntry, SIZES.SpawnEntry) + O['SpawnEntry.actorType']),
    };
}

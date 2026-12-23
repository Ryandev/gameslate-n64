import type { Bytes } from '@gameslate/sdk';
import { WORLDS } from './maps.js';

/*
 * The save file's flags, as the pause menu counts them. A file flag n is bit n & 7 of byte n >> 3
 * of the current file's slot in sEepromSlotBuffer (flagGet, 135D30_flags.c); the slot sits in the
 * sector gEepromSectorSlot maps the file to, each EEPROM_SLOT_BITS / 8 bytes long
 * (eepromGetSectionBuffer, 104F0_eeprom.c). Saving swaps sectors (eepromCopySlot), so the sector is
 * looked up every poll. The flag ids are the decomp's own tables, cited at each.
 */

/** What one poll reads of the save. */
export interface Dk64SaveRaw {
    /** gModelCountTotal: sets the slot's size */
    modelCount: number;
    /** gEepromCurrentSlot: the file being played */
    currentSlot: number;
    /** gEepromSectorSlot: the file held in each of the four sectors */
    sectors: readonly number[];
    /** sEepromSlotBuffer, all 0x800 bytes */
    buffer: Bytes;
}

export const SLOT_BUFFER_BYTES = 0x800;
const SECTORS = 4;
/* file flags are bits 0..0x31F: the model bits start at 0x320 (eepromCalculateTotalModelCount) */
const FILE_FLAG_BYTES = 0x320 / 8;

/* gWorldClearedFlags (3C10_map_transition.c): the boss keys, 1 to 8, the pause menu's "keys" */
export const KEY_FLAGS = [0x1a, 0x4a, 0x8a, 0xa8, 0xec, 0x124, 0x13d, 0x17c] as const;
/* sPauseKongTables.unlockFlag[1..4] (ACDC0_pause_menu.c): the kongs freed; Donkey Kong's entry is 0, he is never caged */
export const KONG_FLAGS = { diddy: 0x6, lanky: 0x46, tiny: 0x42, chunky: 0x75 } as const;
/* sPauseCrownFlags (ACDC0_pause_menu.c): the battle crowns */
export const CROWN_FLAGS = [0x261, 0x262, 0x263, 0x264, 0x265, 0x268, 0x269, 0x266, 0x26a, 0x267] as const;
/* hudPauseMenuRefreshTotals' flagCountRange calls: first flag and count */
const MEDALS = { first: 0x225, count: 40 };
const FAIRIES = { first: 0x24d, count: 20 };
/* blueprints turned in at Snide's: menuCalculateBonusDuration adds a second for each */
const BLUEPRINTS = { first: 0x1fd, count: 40 };
/* the pause menu's two single-flag totals; the arcade sets 0x84 (arcade/0_game.c), Jetpac at Cranky's the other */
const NINTENDO_COIN_FLAG = 0x84;
const RAREWARE_COIN_FLAG = 0x17b;

/** The five kongs in enum CharacterId's order, which every per-kong table follows. */
export const KONGS = [
    { id: 'dk', name: 'Donkey Kong' },
    { id: 'diddy', name: 'Diddy Kong' },
    { id: 'lanky', name: 'Lanky Kong' },
    { id: 'tiny', name: 'Tiny Kong' },
    { id: 'chunky', name: 'Chunky Kong' },
] as const;

/*
 * The per-level grids (flagGridIndex, 135D30_flags.c): flag base + row × 5 + kong, rows 0-7. The
 * rows are the worlds (mapGetHubWorldIndex), the lobbies counting as DK Isles, row 7: a blueprint
 * picked up from a Kasplat (kongItemEnemyUpdate) and turned in at Snide's, which adds the golden
 * banana to that kong's count for that world (menu/0_main_state.c). The medals' row 7 is Hideout
 * Helm's five medals (gMapObjectFlags places them there with flags 0x248-0x24C).
 */
export const BLUEPRINT_FLAG_BASE = 0x1d5;
const BLUEPRINT_TURNED_BASE = 0x1fd;
const MEDAL_FLAG_BASE = 0x225;
const GRID_ROWS = 8;
/** A per-level grid's flag (flagGridIndex). */
export const gridFlag = (base: number, row: number, kong: number) => base + row * KONGS.length + kong;

/** A level's slug and name, by world (WORLDS' names). */
const worldLevel = (world: number) => {
    const name = WORLDS.find(w => w.index === world)?.name;
    if (name === undefined) throw new Error(`no world ${world}`);
    return { world, id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name };
};
/** The worlds with golden bananas and blueprints: the seven levels and DK Isles. */
export const BANANA_LEVELS = Array.from({ length: GRID_ROWS }, (_, w) => worldLevel(w));
/** The medals' grid: the seven levels, then Hideout Helm. */
export const MEDAL_LEVELS = [...BANANA_LEVELS.slice(0, GRID_ROWS - 1), worldLevel(8)];
/** The seven levels, where the coloured bananas are (the pause menu shows them for these only). */
export const LEVELS = BANANA_LEVELS.slice(0, GRID_ROWS - 1);

const firstName = (kong: (typeof KONGS)[number]) => kong.name.split(' ')[0] ?? kong.name;
/* one grid's items, level by level and kong by kong as its flags run */
const gridItems = (levels: readonly { id: string; name: string }[], base: number, item: { prefix: string; noun: string; category: string }) =>
    levels.flatMap((level, row) =>
        KONGS.map((kong, k) => ({ id: `${item.prefix}-${level.id}-${kong.id}`, label: `${level.name}: ${kong.name}'s ${item.noun}`, short: firstName(kong), category: item.category, flag: gridFlag(base, row, k) })),
    );

const GRID_ITEMS = [
    ...gridItems(BANANA_LEVELS, BLUEPRINT_FLAG_BASE, { prefix: 'blueprint', noun: 'blueprint', category: 'blueprints' }),
    ...gridItems(BANANA_LEVELS, BLUEPRINT_TURNED_BASE, { prefix: 'blueprint-turned', noun: 'blueprint turned in', category: 'blueprints turned in' }),
    ...gridItems(MEDAL_LEVELS, MEDAL_FLAG_BASE, { prefix: 'medal', noun: 'banana medal', category: 'medals' }),
];

/** The keys, kongs and coins, as pack items and the flag that holds each: one table for both. */
export const SAVE_ITEMS: ReadonlyArray<{ id: string; label: string; short: string; category: string; flag: number }> = [
    ...KEY_FLAGS.map((flag, i) => ({ id: `key-${i + 1}`, label: `Boss Key ${i + 1}`, short: `Key ${i + 1}`, category: 'keys', flag })),
    { id: 'kong-diddy', label: 'Diddy Kong freed', short: 'Diddy', category: 'kongs', flag: KONG_FLAGS.diddy },
    { id: 'kong-lanky', label: 'Lanky Kong freed', short: 'Lanky', category: 'kongs', flag: KONG_FLAGS.lanky },
    { id: 'kong-tiny', label: 'Tiny Kong freed', short: 'Tiny', category: 'kongs', flag: KONG_FLAGS.tiny },
    { id: 'kong-chunky', label: 'Chunky Kong freed', short: 'Chunky', category: 'kongs', flag: KONG_FLAGS.chunky },
    { id: 'nintendo-coin', label: 'Nintendo Coin', short: 'Nintendo', category: 'coins', flag: NINTENDO_COIN_FLAG },
    { id: 'rareware-coin', label: 'Rareware Coin', short: 'Rareware', category: 'coins', flag: RAREWARE_COIN_FLAG },
    ...GRID_ITEMS,
];

export const SAVE_TOTALS = {
    keys: KEY_FLAGS.length,
    crowns: CROWN_FLAGS.length,
    medals: MEDALS.count,
    fairies: FAIRIES.count,
    blueprints: BLUEPRINTS.count,
} as const;

/** EEPROM_SLOT_BITS / 8 (104F0_eeprom.c). */
export function slotBytes(modelCount: number): number {
    return ((((modelCount + 0x6b7) & ~0x3f) + 0x27) & ~7) / 8;
}

/** The current file's whole slot: its flags, then its model bits; throws where the game's own tables can't hold, as the read is wrong. */
export function fileSlot(save: Dk64SaveRaw): Bytes {
    /* eepromCopySlot swaps two sectors by three XORs: a read landing between them (a few
     * instructions a save) sees a repeat and throws for that one poll */
    const sorted = [...save.sectors].sort((a, b) => a - b);
    if (save.sectors.length !== SECTORS || sorted.some((file, i) => file !== i)) {
        throw new Error(`DK64 gEepromSectorSlot ${save.sectors.join(',')} is not an order of the 4 files`);
    }
    const sector = save.sectors.indexOf(save.currentSlot);
    if (sector < 0) throw new Error(`DK64 gEepromCurrentSlot ${save.currentSlot} is not a file`);
    const size = slotBytes(save.modelCount);
    if (save.modelCount <= 0 || size * SECTORS > SLOT_BUFFER_BYTES) {
        throw new Error(`DK64 gModelCountTotal ${save.modelCount} doesn't fit 4 slots in the save buffer`);
    }
    if (save.buffer.length !== SLOT_BUFFER_BYTES) throw new Error(`DK64 save buffer is ${save.buffer.length} bytes, not ${SLOT_BUFFER_BYTES}`);
    return save.buffer.subarray(sector * size, (sector + 1) * size);
}

/** The current file's flag bytes (fileSlot's first FILE_FLAG_BYTES). */
export function fileFlags(save: Dk64SaveRaw): Bytes {
    return fileSlot(save).subarray(0, FILE_FLAG_BYTES);
}

function flagSet(flags: Bytes, flag: number): boolean {
    return ((flags.readUInt8(flag >> 3) >> (flag & 7)) & 1) === 1;
}

const countOf = (flags: Bytes, ids: readonly number[]) => ids.filter(id => flagSet(flags, id)).length;
const run = (r: { first: number; count: number }) => Array.from({ length: r.count }, (_, i) => r.first + i);

/** The Banana Fairies' flags, one each (gSpawnFlagConditions names the spawn node of each). */
export const FAIRY_FLAGS: readonly number[] = run(FAIRIES);

/** The flag set the file's slot is streamed as, for `{ bit }` conditions on its flags and model bits. */
export const FILE_FLAG_SET = 'file';

/** Where file flag n sits in the slot: bit n & 7 of byte n >> 3 (flagGet). */
export function fileFlagBit(flag: number): { index: number; mask: number } {
    return { index: flag >> 3, mask: 1 << (flag & 7) };
}

/** Where model bit n sits in the slot: eepromReadBitfield reads bit n & 31 of big-endian word n >> 5. */
export function modelBit(bit: number): { index: number; mask: number } {
    return { index: (bit >> 5) * 4 + 3 - ((bit & 31) >> 3), mask: 1 << (bit & 7) };
}

/** The pause menu's totals and the keys, kongs and coins held, by the pack's ids. */
export function saveProgress(flags: Bytes): { counters: Record<string, number>; items: string[] } {
    return {
        counters: {
            keys: countOf(flags, KEY_FLAGS),
            crowns: countOf(flags, CROWN_FLAGS),
            medals: countOf(flags, run(MEDALS)),
            fairies: countOf(flags, run(FAIRIES)),
            blueprints: countOf(flags, run(BLUEPRINTS)),
        },
        items: SAVE_ITEMS.filter(item => flagSet(flags, item.flag)).map(item => item.id),
    };
}

/** A count per kong (0-4) and world slot (14 each), as KongInventory holds them. */
export type PerKongWorld = readonly (readonly number[])[];

/** Each kong's banana counts per world (KongInventory). */
export interface KongCounts {
    goldenBananas: PerKongWorld;
    /** coloured bananas held */
    coloredBananas: PerKongWorld;
    /** coloured bananas fed to Troff 'n' Scoff */
    bananasDelivered: PerKongWorld;
}

const at2 = (rows: PerKongWorld, kong: number, world: number, what: string): number => {
    const value = rows[kong]?.[world];
    if (value === undefined) throw new Error(`DK64 ${what} has no kong ${kong} world ${world}`);
    return value;
};

/**
 * The counts per level and kong, as the pause menu's level pages show them: golden bananas
 * (goldenBananas[world]) for the levels and DK Isles, and coloured bananas for the seven levels,
 * held and fed to Troff 'n' Scoff together (coloredBananas + bananasDelivered, ACDC0_pause_menu.c),
 * the sum the medal threshold is tested on (FCCD0_slot_queue.c). Each level also gets its five kongs' total.
 */
export function levelCounters(counts: KongCounts): Record<string, number> {
    const out: Record<string, number> = {};
    for (const level of BANANA_LEVELS) {
        let total = 0;
        KONGS.forEach((kong, k) => {
            const n = at2(counts.goldenBananas, k, level.world, 'golden bananas');
            out[`gb-${level.id}-${kong.id}`] = n;
            total += n;
        });
        out[`gb-${level.id}`] = total;
    }
    for (const level of LEVELS) {
        let total = 0;
        KONGS.forEach((kong, k) => {
            const n = at2(counts.coloredBananas, k, level.world, 'coloured bananas') + at2(counts.bananasDelivered, k, level.world, 'bananas delivered');
            out[`cb-${level.id}-${kong.id}`] = n;
            total += n;
        });
        out[`cb-${level.id}`] = total;
    }
    return out;
}
